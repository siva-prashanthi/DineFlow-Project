const mongoose = require('mongoose');

const billItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const billSchema = new mongoose.Schema(
  {
    billNumber: { type: String, required: true, unique: true },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true,
    },
    orderNumber: { type: String, required: true },
    tableNumber: { type: Number, required: true },
    customerName: { type: String, default: 'Guest' },
    items: [billItemSchema],
    subtotal: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, required: true, default: 5 },
    taxAmount: { type: Number, required: true, default: 0 },
    serviceChargeRate: { type: Number, required: true, default: 5 },
    serviceCharge: { type: Number, required: true, default: 0 },
    discountAmount: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'Card', 'UPI', 'Unpaid'],
      default: 'Unpaid',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid'],
      default: 'pending',
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Bill', billSchema);
