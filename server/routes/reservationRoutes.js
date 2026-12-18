const express = require('express');
const crypto = require('crypto');
const Reservation = require('../models/Reservation');
const Table = require('../models/Table');
const { protect, authorize } = require('../middleware/authMiddleware');
const { syncTableStatusIfIdle } = require('../utils/orderService');

const router = express.Router();

router.use(protect, authorize('admin'));

function generateReservationCode() {
  return 'RES-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

router.get('/', protect, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.$or = [{ customerId: req.user._id }];
      if (req.user.phone) {
        filter.$or.push({ phone: req.user.phone });
      }
    }
    if (req.query.status) filter.status = req.query.status;
    if (req.query.date) filter.date = req.query.date;

    const reservations = await Reservation.find(filter)
      .populate('tableId', 'tableNumber capacity location status')
      .sort({ date: -1, timeSlot: 1, createdAt: -1 });
    res.json(reservations);
  } catch (err) {
    next(err);
  }
});

router.get('/lookup/:code', async (req, res, next) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const reservation = await Reservation.findOne({ reservationCode: code }).populate(
      'tableId',
      'tableNumber capacity location status'
    );
    if (!reservation) {
      return res.status(404).json({ message: `No reservation found with code ${code}` });
    }
    res.json(reservation);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      customerName,
      phone,
      date,
      timeSlot,
      partySize,
      tableId,
      specialRequests = '',
    } = req.body;

    if (!customerName || !customerName.trim() || !phone || !phone.trim() || !date || !timeSlot) {
      return res.status(400).json({
        message: 'Customer name, phone number, date, and time slot are required',
      });
    }

    const guests = Number(partySize || req.body.guests);
    if (!Number.isInteger(guests) || guests < 1) {
      return res.status(400).json({ message: 'Party size must be at least 1' });
    }

    let selectedTable = null;

    if (tableId) {
      selectedTable = await Table.findById(tableId);
      if (!selectedTable) {
        return res.status(404).json({ message: 'Selected table not found' });
      }
      if (selectedTable.capacity < guests) {
        return res.status(400).json({
          message: `Table ${selectedTable.tableNumber} seats ${selectedTable.capacity}, which is too small for ${guests} guests`,
        });
      }
      const conflict = await Reservation.findOne({
        tableId: selectedTable._id,
        date,
        timeSlot,
        status: { $in: ['booked', 'seated'] },
      });
      if (conflict) {
        return res.status(409).json({
          message: `Table ${selectedTable.tableNumber} is already reserved for ${date} at ${timeSlot}`,
        });
      }
    } else {
      const busyReservations = await Reservation.find({
        date,
        timeSlot,
        status: { $in: ['booked', 'seated'] },
      }).select('tableId');
      const busyIds = busyReservations.map((r) => r.tableId);

      selectedTable = await Table.findOne({
        _id: { $nin: busyIds },
        capacity: { $gte: guests },
      }).sort({ capacity: 1, tableNumber: 1 });

      if (!selectedTable) {
        return res.status(409).json({
          message: 'No available table matches that party size and time slot. Please try another slot.',
        });
      }
    }

    const reservation = await Reservation.create({
      customerId: req.user ? req.user._id : null,
      customerName: customerName.trim(),
      phone: String(phone).trim(),
      tableId: selectedTable._id,
      date,
      timeSlot,
      partySize: guests,
      specialRequests: String(specialRequests).trim(),
      reservationCode: generateReservationCode(),
      status: 'booked',
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    if (date === todayStr && selectedTable.status === 'available') {
      await Table.findByIdAndUpdate(selectedTable._id, { status: 'reserved' });
    }

    const populated = await Reservation.findById(reservation._id).populate(
      'tableId',
      'tableNumber capacity location status'
    );

    const io = req.app.get('io');
    if (io) io.emit('reservation:new', populated);

    res.status(201).json(populated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const { status, phone, reservationCode } = req.body;
    const valid = ['booked', 'seated', 'cancelled', 'completed'];
    if (!valid.includes(status)) {
      return res.status(400).json({ message: 'Invalid reservation status' });
    }

    const reservation = await Reservation.findById(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: 'Reservation not found' });
    }

    const isStaff = req.user && ['admin', 'waiter'].includes(req.user.role);
    const isOwnerCustomer =
      req.user && reservation.customerId && String(reservation.customerId) === String(req.user._id);
    const isVerifiedGuestCancel =
      status === 'cancelled' &&
      reservationCode &&
      phone &&
      reservation.reservationCode === String(reservationCode).trim().toUpperCase() &&
      reservation.phone === String(phone).trim();

    if (!isStaff) {
      if (!(status === 'cancelled' && (isOwnerCustomer || isVerifiedGuestCancel))) {
        return res.status(403).json({
          message: 'Not authorized to change this reservation status',
        });
      }
    }

    reservation.status = status;
    await reservation.save();

    if (status === 'seated') {
      await Table.findByIdAndUpdate(reservation.tableId, { status: 'occupied' });
    } else if (status === 'cancelled' || status === 'completed') {
      await syncTableStatusIfIdle(reservation.tableId);
    }

    const populated = await Reservation.findById(reservation._id).populate(
      'tableId',
      'tableNumber capacity location status'
    );

    const io = req.app.get('io');
    if (io) io.emit('reservation:updated', populated);

    res.json(populated);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
