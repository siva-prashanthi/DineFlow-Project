const mongoose = require('mongoose');

const inventorySchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true, unique: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, default: 'kg' },
    reorderLevel: { type: Number, default: 5 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Inventory', inventorySchema);