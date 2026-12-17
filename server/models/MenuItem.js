const mongoose = require('mongoose');

const stockRequirementSchema = new mongoose.Schema(
  {
    inventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Inventory',
      required: true,
    },
    quantityRequired: { type: Number, required: true, min: 0.01 },
  },
  { _id: false }
);

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    category: { type: String, required: true, trim: true },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    price: { type: Number, required: true, min: 0 },
    isAvailable: { type: Boolean, default: true },
    isVeg: { type: Boolean, default: true },
    prepTimeMinutes: { type: Number, default: 15, min: 1 },
    spiceLevel: {
      type: String,
      enum: ['None', 'Mild', 'Medium', 'Hot'],
      default: 'Mild',
    },
    imageUrl: { type: String, default: '' },
    stockTracking: [stockRequirementSchema],
    popularityCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MenuItem', menuItemSchema);
