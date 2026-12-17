const mongoose = require('mongoose');

const usageLogSchema = new mongoose.Schema(
  {
    change: { type: Number, required: true },
    reason: { type: String, default: 'Manual adjustment', trim: true },
    updatedBy: { type: String, default: 'System' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const inventorySchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true, unique: true, trim: true },
    category: { type: String, default: 'Ingredients', trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, default: 'kg', trim: true },
    reorderLevel: { type: Number, default: 5, min: 0 },
    costPerUnit: { type: Number, default: 0, min: 0 },
    supplier: { type: String, default: '', trim: true },
    lastRestockedAt: { type: Date, default: Date.now },
    usageLogs: { type: [usageLogSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Inventory', inventorySchema);
