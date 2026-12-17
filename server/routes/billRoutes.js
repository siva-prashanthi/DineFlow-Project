const express = require('express');
const crypto = require('crypto');
const Bill = require('../models/Bill');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const KOT = require('../models/KOT');
const { protect, optionalAuth, authorize } = require('../middleware/authMiddleware');
const { calculateBillTotals, roundMoney } = require('../utils/pricing');
const { syncTableStatusIfIdle } = require('../utils/orderService');

const router = express.Router();

function genId(prefix) {
  return `${prefix}-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

router.get('/', protect, async (req, res, next) => {
  try {
    let filter = {};
    if (req.user.role === 'customer') {
      const ownOrders = await Order.find({ customerId: req.user._id }).select('_id');
      filter = { orderId: { $in: ownOrders.map((o) => o._id) } };
    }
    const bills = await Bill.find(filter)
      .populate('generatedBy', 'name role')
      .sort({ createdAt: -1 });
    res.json(bills);
  } catch (err) {
    next(err);
  }
});

router.get('/payments/history', protect, authorize('admin', 'waiter'), async (_req, res, next) => {
  try {
    const payments = await Payment.find()
      .populate('billId', 'billNumber tableNumber totalAmount')
      .populate('orderId', 'orderNumber customerName')
      .populate('recordedBy', 'name role')
      .sort({ createdAt: -1 });
    res.json(payments);
  } catch (err) {
    next(err);
  }
});

router.get('/order/:orderId', optionalAuth, async (req, res, next) => {
  try {
    const bill = await Bill.findOne({ orderId: req.params.orderId }).populate(
      'generatedBy',
      'name role'
    );
    if (!bill) {
      return res.status(404).json({ message: 'Bill has not been generated for this order yet' });
    }
    const payments = await Payment.find({ billId: bill._id }).sort({ createdAt: -1 });
    res.json({ bill, payments });
  } catch (err) {
    next(err);
  }
});

router.post('/', protect, authorize('waiter', 'admin'), async (req, res, next) => {
  try {
    const { orderId, discountAmount = 0, taxRate, serviceChargeRate } = req.body;
    if (!orderId) {
      return res.status(400).json({ message: 'orderId is required' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot generate a bill for a cancelled order' });
    }

    const existingBill = await Bill.findOne({ orderId: order._id });
    if (existingBill) {
      return res.status(200).json(existingBill);
    }

    const totals = calculateBillTotals({
      items: order.items,
      taxRate: taxRate !== undefined ? taxRate : order.taxRate,
      serviceChargeRate: serviceChargeRate !== undefined ? serviceChargeRate : order.serviceChargeRate,
      discountAmount,
    });

    const billItems = order.items.map((item) => ({
      name: item.name,
      qty: item.qty,
      price: item.price,
      lineTotal: roundMoney(item.price * item.qty),
    }));

    const bill = await Bill.create({
      billNumber: genId('BILL'),
      orderId: order._id,
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      customerName: order.customerName,
      items: billItems,
      ...totals,
      paymentMethod: 'Unpaid',
      paymentStatus: 'pending',
      generatedBy: req.user._id,
    });

    order.isBilled = true;
    order.billId = bill._id;
    Object.assign(order, totals);
    await order.save();

    const io = req.app.get('io');
    if (io) io.emit('bill:generated', bill);

    res.status(201).json(bill);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/pay', optionalAuth, async (req, res, next) => {
  try {
    const { paymentMethod = 'Cash', referenceNote = '', completeOrder = true } = req.body;
    if (!['Cash', 'Card', 'UPI'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Payment method must be Cash, Card, or UPI' });
    }

    const bill = await Bill.findById(req.params.id);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }
    if (bill.paymentStatus === 'paid') {
      return res.status(400).json({ message: 'This bill has already been paid' });
    }

    const order = await Order.findById(bill.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Linked order not found' });
    }

    const isStaff = req.user && ['waiter', 'admin'].includes(req.user.role);
    const isOrderOwner =
      req.user && order.customerId && String(order.customerId) === String(req.user._id);
    const isGuestOrderMatch =
      req.body.orderNumber &&
      String(req.body.orderNumber).trim().toUpperCase() === order.orderNumber;

    if (!isStaff && !isOrderOwner && !isGuestOrderMatch) {
      return res.status(403).json({ message: 'Not authorized to record payment for this bill' });
    }

    // Without live payment gateway credentials, UPI/Card payments run in explicit TEST MODE
    const isGatewayMethod = paymentMethod === 'UPI' || paymentMethod === 'Card';
    const mode = isGatewayMethod ? 'test' : 'live';
    const prefix = isGatewayMethod ? `TEST-${paymentMethod.toUpperCase()}` : 'CASH';

    const payment = await Payment.create({
      transactionId: genId(prefix),
      billId: bill._id,
      orderId: order._id,
      amount: bill.totalAmount,
      method: paymentMethod,
      mode,
      status: 'completed',
      referenceNote:
        referenceNote ||
        (isGatewayMethod
          ? `Simulated ${paymentMethod} payment (Test Mode - no real charge processed)`
          : 'Cash received at counter/table'),
      recordedBy: req.user ? req.user._id : null,
    });

    bill.paymentMethod = paymentMethod;
    bill.paymentStatus = 'paid';
    bill.paidAt = new Date();
    await bill.save();

    if (completeOrder && order.status !== 'Cancelled') {
      order.status = 'Completed';
      order.kotStatus = 'Completed';
      await order.save();
      await KOT.findOneAndUpdate(
        { orderId: order._id },
        { status: 'Completed', completedAt: new Date() }
      );
      await syncTableStatusIfIdle(order.tableId);
    }

    const populatedOrder = await Order.findById(order._id)
      .populate('tableId', 'tableNumber capacity location status')
      .populate('billId');

    const io = req.app.get('io');
    if (io) {
      io.emit('bill:paid', { bill, payment });
      io.emit('order:updated', populatedOrder);
    }

    res.json({ bill, payment, order: populatedOrder });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
