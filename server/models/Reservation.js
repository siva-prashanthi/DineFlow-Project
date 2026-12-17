const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema(
  {
    customerName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    tableId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      required: true,
    },
    date: { type: String, required: true },
    timeSlot: { type: String, required: true },
    partySize: { type: Number, required: true, min: 1 },
    reservationCode: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['booked', 'seated', 'cancelled', 'completed'],
      default: 'booked',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Reservation', reservationSchema);