const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Order = require('../models/Order');
const Bill = require('../models/Bill');
const Table = require('../models/Table');
const Reservation = require('../models/Reservation');
const Inventory = require('../models/Inventory');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

// Dashboard overview & date-filtered sales analytics using MongoDB aggregation
router.get('/overview', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const dateMatch = {};
    if (startDate || endDate) {
      dateMatch.createdAt = {};
      if (startDate) dateMatch.createdAt.$gte = new Date(`${startDate}T00:00:00.000Z`);
      if (endDate) dateMatch.createdAt.$lte = new Date(`${endDate}T23:59:59.999Z`);
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      totalOrders,
      pendingOrders,
      totalCustomers,
      totalTables,
      availableTables,
      pendingReservations,
      lowStockItems,
      revenueAgg,
      todayRevenueAgg,
      popularItems,
      dailySales,
      paymentBreakdown,
    ] = await Promise.all([
      Order.countDocuments(dateMatch),
      Order.countDocuments({ status: { $in: ['Pending', 'Accepted', 'Preparing'] } }),
      User.countDocuments({ role: 'customer' }),
      Table.countDocuments(),
      Table.countDocuments({ status: 'available' }),
      Reservation.countDocuments({ status: 'booked' }),
      Inventory.countDocuments({ $expr: { $lte: ['$quantity', '$reorderLevel'] } }),
      Bill.aggregate([
        { $match: { paymentStatus: 'paid', ...dateMatch } },
        { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      ]),
      Bill.aggregate([
        { $match: { paymentStatus: 'paid', createdAt: { $gte: startOfToday } } },
        { $group: { _id: null, total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' }, ...dateMatch } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.name',
            totalQty: { $sum: '$items.qty' },
            revenue: { $sum: { $multiply: ['$items.qty', '$items.price'] } },
          },
        },
        { $sort: { totalQty: -1 } },
        { $limit: 6 },
      ]),
      Bill.aggregate([
        { $match: { paymentStatus: 'paid', ...dateMatch } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            sales: { $sum: '$totalAmount' },
            bills: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 14 },
      ]),
      Bill.aggregate([
        { $match: { paymentStatus: 'paid', ...dateMatch } },
        {
          $group: {
            _id: '$paymentMethod',
            amount: { $sum: '$totalAmount' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    res.json({
      totalOrders,
      pendingOrders,
      totalCustomers,
      totalTables,
      availableTables,
      pendingReservations,
      lowStockItems,
      totalRevenue: Math.round((revenueAgg[0]?.total || 0) * 100) / 100,
      paidBillsCount: revenueAgg[0]?.count || 0,
      todaySales: Math.round((todayRevenueAgg[0]?.total || 0) * 100) / 100,
      popularItems,
      dailySales,
      paymentBreakdown,
    });
  } catch (err) {
    next(err);
  }
});

// User / Staff / Customer Management
router.get('/users', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    const users = await User.find(filter)
      .select('-passwordHash')
      .populate('assignedTables', 'tableNumber location status')
      .sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    next(err);
  }
});

router.post('/users', async (req, res, next) => {
  try {
    const { name, email, password, phone = '', role = 'waiter', assignedTables = [] } = req.body;
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({
        message: 'Name, valid email, and password (min 6 chars) are required',
      });
    }
    if (!['customer', 'waiter', 'kitchen', 'admin'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      phone: String(phone).trim(),
      passwordHash,
      role,
      assignedTables,
    });

    if (role === 'waiter' && Array.isArray(assignedTables) && assignedTables.length > 0) {
      await Table.updateMany({ _id: { $in: assignedTables } }, { assignedWaiterId: user._id });
    }

    res.status(201).json(user);
  } catch (err) {
    next(err);
  }
});

router.put('/users/:id', async (req, res, next) => {
  try {
    const { name, phone, role, isActive, assignedTables, password } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (name !== undefined) user.name = name.trim();
    if (phone !== undefined) user.phone = String(phone).trim();
    if (role !== undefined) user.role = role;
    if (isActive !== undefined) user.isActive = Boolean(isActive);
    if (assignedTables !== undefined) {
      user.assignedTables = assignedTables;
      await Table.updateMany({ assignedWaiterId: user._id }, { assignedWaiterId: null });
      if (Array.isArray(assignedTables) && assignedTables.length > 0) {
        await Table.updateMany({ _id: { $in: assignedTables } }, { assignedWaiterId: user._id });
      }
    }
    if (password && password.length >= 6) {
      user.passwordHash = await bcrypt.hash(password, 10);
    }

    await user.save();
    const populated = await User.findById(user._id)
      .select('-passwordHash')
      .populate('assignedTables', 'tableNumber location status');
    res.json(populated);
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:id', async (req, res, next) => {
  try {
    if (String(req.user._id) === String(req.params.id)) {
      return res.status(400).json({ message: 'You cannot delete your own active admin account' });
    }
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'User not found' });
    }
    await Table.updateMany({ assignedWaiterId: deleted._id }, { assignedWaiterId: null });
    res.json({ message: 'User deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
