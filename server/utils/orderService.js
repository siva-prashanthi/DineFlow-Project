const Order = require('../models/Order');
const KOT = require('../models/KOT');
const Table = require('../models/Table');

const VALID_STATUSES = [
  'Pending',
  'Accepted',
  'Preparing',
  'Ready',
  'Served',
  'Completed',
  'Cancelled',
];

const ROLE_ALLOWED_STATUSES = {
  kitchen: ['Accepted', 'Preparing', 'Ready'],
  waiter: ['Accepted', 'Served', 'Completed', 'Cancelled'],
  admin: VALID_STATUSES,
};

async function syncTableStatusIfIdle(tableId) {
  if (!tableId) return;
  const activeOrders = await Order.countDocuments({
    tableId,
    status: { $nin: ['Completed', 'Cancelled'] },
  });
  if (activeOrders === 0) {
    await Table.findByIdAndUpdate(tableId, { status: 'available' });
  }
}

async function updateOrderAndKotStatus({ orderId, newStatus, user, io }) {
  if (!VALID_STATUSES.includes(newStatus)) {
    const err = new Error(`Invalid status: ${newStatus}`);
    err.statusCode = 400;
    throw err;
  }

  const allowed = ROLE_ALLOWED_STATUSES[user.role] || [];
  if (!allowed.includes(newStatus)) {
    const err = new Error(`Role '${user.role}' is not authorized to mark order as '${newStatus}'`);
    err.statusCode = 403;
    throw err;
  }

  const order = await Order.findById(orderId);
  if (!order) {
    const err = new Error('Order not found');
    err.statusCode = 404;
    throw err;
  }

  order.status = newStatus;
  order.kotStatus = newStatus;
  await order.save();

  const now = new Date();
  const kotUpdate = { status: newStatus };
  if (newStatus === 'Accepted') {
    kotUpdate.acceptedBy = user._id;
    kotUpdate.acceptedAt = now;
  } else if (newStatus === 'Ready') {
    kotUpdate.readyAt = now;
  } else if (newStatus === 'Served') {
    kotUpdate.servedAt = now;
  } else if (newStatus === 'Completed') {
    kotUpdate.completedAt = now;
  }

  const kot = await KOT.findOneAndUpdate({ orderId: order._id }, kotUpdate, { returnDocument: 'after' });

  if (newStatus === 'Completed' || newStatus === 'Cancelled') {
    await syncTableStatusIfIdle(order.tableId);
  }

  const populatedOrder = await Order.findById(order._id)
    .populate('tableId', 'tableNumber capacity location status')
    .populate('waiterId', 'name email')
    .populate('billId');

  if (io) {
    io.emit('order:updated', populatedOrder);
    io.emit('kot:updated', kot || populatedOrder);
    io.emit('kot-updated', populatedOrder);
  }

  return { order: populatedOrder, kot };
}

module.exports = {
  VALID_STATUSES,
  ROLE_ALLOWED_STATUSES,
  syncTableStatusIfIdle,
  updateOrderAndKotStatus,
};
