const mongoose = require('mongoose');

const billSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    subtotal: { type: Number, required: true },
    taxAmount: { type: Number, required: true, default: 0 },
    serviceCharge: { type: Number, required: true, default: 0 },
    discountAmount: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'Card', 'UPI'],
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ['paid', 'pending'],
      default: 'paid',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Bill', billSchema);