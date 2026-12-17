const express = require('express');
const router = express.Router();
const Reservation = require('../models/Reservation');

// Get all reservations
router.get('/', async (req, res) => {
  try {
    const reservations = await Reservation.find()
      .populate('tableId', 'tableNumber capacity status')
      .sort({ createdAt: -1 });
    res.json(reservations);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create a new reservation
router.post('/', async (req, res) => {
  try {
    const reservation = new Reservation({
      customerName: req.body.customerName,
      phone: req.body.phone,
      guests: req.body.guests,
      date: req.body.date || req.body.reservationDate,
      timeSlot: req.body.timeSlot,
      tableId: req.body.tableId,
      status: req.body.status || 'Booked',
    });

    const saved = await reservation.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Update reservation status (e.g. Seated, Completed, Cancelled)
router.patch('/:id/status', async (req, res) => {
  try {
    const updated = await Reservation.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;