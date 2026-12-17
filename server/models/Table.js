const mongoose = require('mongoose');

const tableSchema = new mongoose.Schema(
  {
    tableNumber: { type: Number, required: true, unique: true, min: 1 },
    capacity: { type: Number, required: true, min: 1 },
    location: {
      type: String,
      enum: ['Indoor', 'Patio', 'Window', 'VIP Lounge'],
      default: 'Indoor',
    },
    status: {
      type: String,
      enum: ['available', 'occupied', 'reserved'],
      default: 'available',
    },
    assignedWaiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    qrToken: { type: String, default: '' },
    qrCodeDataUrl: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Table', tableSchema);
