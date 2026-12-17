const mongoose = require('mongoose');

const ORDER_STATUSES = [
  'Pending',
  'Accepted',
  'Preparing',
  'Ready',
  'Served',
  'Completed',
  'Cancelled',
];

const orderItemSchema = new mongoose.Schema(
  {
    menuItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: true,
    },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, unique: true, sparse: true },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      required: true,
    },
    tableNumber: { type: Number, required: true },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    customerName: { type: String, default: 'Guest', trim: true },
    waiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    orderType: {
      type: String,
      enum: ['qr-order', 'dine-in', 'takeaway'],
      default: 'dine-in',
    },
    items: {
      type: [orderItemSchema],
      validate: [(arr) => arr.length > 0, 'Order must contain at least one item'],
    },
    specialInstructions: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Pending',
    },
    kotStatus: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Pending',
    },
    subtotal: { type: Number, required: true, min: 0, default: 0 },
    taxRate: { type: Number, default: 5, min: 0 },
    taxAmount: { type: Number, required: true, min: 0, default: 0 },
    serviceChargeRate: { type: Number, default: 5, min: 0 },
    serviceCharge: { type: Number, required: true, min: 0, default: 0 },
    discountAmount: { type: Number, required: true, min: 0, default: 0 },
    totalAmount: { type: Number, required: true, min: 0, default: 0 },
    isBilled: { type: Boolean, default: false },
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bill',
      default: null,
    },
  },
  { timestamps: true }
);

orderSchema.statics.ORDER_STATUSES = ORDER_STATUSES;

module.exports = mongoose.model('Order', orderSchema);
