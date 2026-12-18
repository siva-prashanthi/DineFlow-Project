const express = require('express');
const KOT = require('../models/KOT');
const { protect, authorize } = require('../middleware/authMiddleware');
const { updateOrderAndKotStatus } = require('../utils/orderService');

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/', protect, authorize('kitchen', 'waiter', 'admin'), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.active === 'true') {
      filter.status = { $nin: ['Completed', 'Cancelled'] };
    } else if (req.query.status) {
      filter.status = req.query.status;
    }

    const kots = await KOT.find(filter)
      .populate('acceptedBy', 'name')
      .sort({ createdAt: -1 });
    res.json(kots);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', protect, authorize('kitchen', 'waiter', 'admin'), async (req, res, next) => {
  try {
    const kot = await KOT.findById(req.params.id);
    if (!kot) {
      return res.status(404).json({ message: 'KOT not found' });
    }
    const result = await updateOrderAndKotStatus({
      orderId: kot.orderId,
      newStatus: req.body.status,
      user: req.user,
      io: req.app.get('io'),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
