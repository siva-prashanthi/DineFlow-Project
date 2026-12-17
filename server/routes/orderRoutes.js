const express = require('express');
const router = express.Router();
const Order = require('../models/Order');

router.get('/', async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('tableId', 'tableNumber status')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const orderNumber = 'ORD-' + Date.now();
    const order = new Order({
      orderNumber,
      tableId: req.body.tableId,
      items: req.body.items,
      kotStatus: 'Pending',
    });

    const saved = await order.save();
    const io = req.app.get('io');
    if (io) {
      io.emit('new-kot', saved);
    }

    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.patch('/:id/kot', async (req, res) => {
  try {
    const updated = await Order.findByIdAndUpdate(
      req.params.id,
      { kotStatus: req.body.kotStatus },
      { new: true }
    );
    const io = req.app.get('io');
    if (io) {
      io.emit('kot-updated', updated);
    }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;