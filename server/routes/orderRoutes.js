const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const KOT = require('../models/KOT');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const Inventory = require('../models/Inventory');
const { protect, authorize } = require('../middleware/authMiddleware');
const { calculateBillTotals } = require('../utils/pricing');
const { updateOrderAndKotStatus } = require('../utils/orderService');

const router = express.Router();

router.use(protect, authorize('admin'));

function genNumber(prefix) {
  return `${prefix}-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

async function resolveValidatedItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    const err = new Error('Order must contain at least one menu item');
    err.statusCode = 400;
    throw err;
  }

  const resolved = [];
  const inventoryDeductions = new Map();

  for (const entry of rawItems) {
    const qty = Number(entry.qty || entry.quantity);
    if (!entry.menuItemId || !Number.isInteger(qty) || qty < 1) {
      const err = new Error('Each order item requires a valid menuItemId and positive integer qty');
      err.statusCode = 400;
      throw err;
    }

    const menuDoc = await MenuItem.findById(entry.menuItemId);
    if (!menuDoc) {
      const err = new Error(`Menu item not found: ${entry.menuItemId}`);
      err.statusCode = 404;
      throw err;
    }
    if (!menuDoc.isAvailable) {
      const err = new Error(`'${menuDoc.name}' is currently unavailable`);
      err.statusCode = 400;
      throw err;
    }

    if (Array.isArray(menuDoc.stockTracking)) {
      for (const reqStock of menuDoc.stockTracking) {
        const key = String(reqStock.inventoryItemId);
        const needed = Number(reqStock.quantityRequired || 0) * qty;
        inventoryDeductions.set(key, (inventoryDeductions.get(key) || 0) + needed);
      }
    }

    resolved.push({
      menuItemId: menuDoc._id,
      name: menuDoc.name,
      qty,
      price: menuDoc.price,
      note: String(entry.note || '').trim(),
    });
  }

  // Validate stock levels before mutating any inventory records
  const invUpdates = [];
  for (const [invId, needed] of inventoryDeductions.entries()) {
    const inv = await Inventory.findById(invId);
    if (inv) {
      if (inv.quantity < needed) {
        const err = new Error(
          `Insufficient stock for ingredient '${inv.itemName}' (available: ${inv.quantity} ${inv.unit}, required: ${needed} ${inv.unit})`
        );
        err.statusCode = 400;
        throw err;
      }
      invUpdates.push({ inv, needed });
    }
  }

  return { resolved, invUpdates };
}

router.get('/', protect, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customerId = req.user._id;
    }
    if (req.query.status) filter.status = req.query.status;
    if (req.query.tableNumber) filter.tableNumber = Number(req.query.tableNumber);
    if (req.query.tableId) filter.tableId = req.query.tableId;

    const orders = await Order.find(filter)
      .populate('tableId', 'tableNumber capacity location status')
      .populate('waiterId', 'name email')
      .populate('billId')
      .sort({ createdAt: -1 });
    res.set('Cache-Control', 'no-store');
    res.json(orders);
  } catch (err) {
    next(err);
  }
});

router.get('/track/:orderNumber', async (req, res, next) => {
  try {
    const rawIdentifier = String(req.params.orderNumber || '').trim();
    const query = mongoose.Types.ObjectId.isValid(rawIdentifier)
      ? { $or: [{ _id: rawIdentifier }, { orderNumber: rawIdentifier.toUpperCase() }] }
      : { orderNumber: rawIdentifier.toUpperCase() };

    const order = await Order.findOne(query)
      .populate('tableId', 'tableNumber location status')
      .populate('billId');
    if (!order) {
      return res.status(404).json({ message: `Order ${rawIdentifier.toUpperCase()} not found` });
    }
    const kot = await KOT.findOne({ orderId: order._id });
    res.set('Cache-Control', 'no-store');
    res.json({ order, kot });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('tableId', 'tableNumber capacity location status')
      .populate('waiterId', 'name email')
      .populate('billId');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const isStaff = req.user && ['admin', 'waiter', 'kitchen'].includes(req.user.role);
    const isOwner = req.user && order.customerId && String(order.customerId) === String(req.user._id);
    const matchesOrderNumber =
      req.query.orderNumber &&
      String(req.query.orderNumber).trim().toUpperCase() === order.orderNumber;

    if (!isStaff && !isOwner && !matchesOrderNumber) {
      return res.status(403).json({ message: 'Not authorized to view this order' });
    }

    const kot = await KOT.findOne({ orderId: order._id });
    res.json({ order, kot });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      tableId,
      tableNumber,
      items,
      customerName = 'Guest',
      specialInstructions = '',
      orderType,
      discountAmount = 0,
      idempotencyKey,
    } = req.body;

    if (idempotencyKey) {
      const existingOrder = await Order.findOne({ idempotencyKey })
        .populate('tableId', 'tableNumber capacity location status')
        .populate('billId');
      if (existingOrder) {
        const existingKot = await KOT.findOne({ orderId: existingOrder._id });
        return res.status(200).json({ order: existingOrder, kot: existingKot, deduplicated: true });
      }
    }

    let table = null;
    if (tableId) {
      table = await Table.findById(tableId);
    } else if (tableNumber !== undefined && tableNumber !== '') {
      table = await Table.findOne({ tableNumber: Number(tableNumber) });
    }
    if (!table) {
      return res.status(400).json({ message: 'A valid dining table is required to place an order' });
    }

    const { resolved, invUpdates } = await resolveValidatedItems(items);

    const isStaff = req.user && ['admin', 'waiter'].includes(req.user.role);
    const allowedDiscount = isStaff ? Number(discountAmount || 0) : 0;
    const totals = calculateBillTotals({ items: resolved, discountAmount: allowedDiscount });

    // Deduct linked inventory & increment popularity
    for (const { inv, needed } of invUpdates) {
      inv.quantity = Math.max(0, Number((inv.quantity - needed).toFixed(3)));
      inv.usageLogs.unshift({
        change: -needed,
        reason: `Order for Table ${table.tableNumber}`,
        updatedBy: req.user ? req.user.name : 'QR Guest',
      });
      if (inv.usageLogs.length > 50) inv.usageLogs = inv.usageLogs.slice(0, 50);
      await inv.save();
    }

    for (const item of resolved) {
      await MenuItem.findByIdAndUpdate(item.menuItemId, { $inc: { popularityCount: item.qty } });
    }

    const orderNumber = genNumber('ORD');
    const resolvedType = orderType || (req.user && req.user.role === 'waiter' ? 'dine-in' : 'qr-order');

    const order = await Order.create({
      orderNumber,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      tableId: table._id,
      tableNumber: table.tableNumber,
      customerId: req.user && req.user.role === 'customer' ? req.user._id : null,
      customerName:
        (customerName && String(customerName).trim()) || (req.user ? req.user.name : 'Guest'),
      waiterId:
        req.user && ['waiter', 'admin'].includes(req.user.role)
          ? req.user._id
          : table.assignedWaiterId || null,
      orderType: resolvedType,
      items: resolved,
      specialInstructions: String(specialInstructions).trim(),
      status: 'Pending',
      kotStatus: 'Pending',
      ...totals,
    });

    const kot = await KOT.create({
      kotNumber: genNumber('KOT'),
      orderId: order._id,
      orderNumber: order.orderNumber,
      tableId: table._id,
      tableNumber: table.tableNumber,
      items: resolved.map(({ menuItemId, name, qty, note }) => ({ menuItemId, name, qty, note })),
      specialInstructions: order.specialInstructions,
      status: 'Pending',
    });

    if (table.status !== 'occupied') {
      table.status = 'occupied';
      await table.save();
    }

    const populatedOrder = await Order.findById(order._id)
      .populate('tableId', 'tableNumber capacity location status')
      .populate('waiterId', 'name email');

    const io = req.app.get('io');
    if (io) {
      io.emit('order:new', populatedOrder);
      io.emit('kot:new', kot);
      io.emit('new-kot', kot);
      io.emit('table:updated', table);
    }

    res.status(201).json({ order: populatedOrder, kot });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/items', protect, authorize('waiter', 'admin'), async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.isBilled) {
      return res.status(400).json({ message: 'Cannot modify items after a bill has been generated' });
    }
    if (['Completed', 'Cancelled'].includes(order.status)) {
      return res.status(400).json({ message: 'Cannot modify a completed or cancelled order' });
    }

    const { resolved } = await resolveValidatedItems(req.body.items);
    const totals = calculateBillTotals({
      items: resolved,
      discountAmount: req.body.discountAmount !== undefined ? req.body.discountAmount : order.discountAmount,
    });

    order.items = resolved;
    if (req.body.specialInstructions !== undefined) {
      order.specialInstructions = String(req.body.specialInstructions).trim();
    }
    Object.assign(order, totals);
    await order.save();

    const kot = await KOT.findOneAndUpdate(
      { orderId: order._id },
      {
        items: resolved.map(({ menuItemId, name, qty, note }) => ({ menuItemId, name, qty, note })),
        specialInstructions: order.specialInstructions,
      },
      { returnDocument: 'after' }
    );

    const populated = await Order.findById(order._id)
      .populate('tableId', 'tableNumber capacity location status')
      .populate('waiterId', 'name email');

    const io = req.app.get('io');
    if (io) {
      io.emit('order:updated', populated);
      if (kot) io.emit('kot:updated', kot);
    }

    res.json({ order: populated, kot });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', protect, authorize('kitchen', 'waiter', 'admin'), async (req, res, next) => {
  try {
    const newStatus = req.body.status || req.body.kotStatus;
    const result = await updateOrderAndKotStatus({
      orderId: req.params.id,
      newStatus,
      user: req.user,
      io: req.app.get('io'),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Keep legacy /:id/kot endpoint working with role protection
router.patch('/:id/kot', protect, authorize('kitchen', 'waiter', 'admin'), async (req, res, next) => {
  try {
    const newStatus = req.body.kotStatus || req.body.status;
    const result = await updateOrderAndKotStatus({
      orderId: req.params.id,
      newStatus,
      user: req.user,
      io: req.app.get('io'),
    });
    res.json(result.order);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
