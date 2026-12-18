const express = require('express');
const Inventory = require('../models/Inventory');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/', protect, authorize('admin', 'kitchen'), async (_req, res, next) => {
  try {
    const items = await Inventory.find().sort({ itemName: 1 });
    const enriched = items.map((item) => ({
      ...item.toObject(),
      isLowStock: item.quantity <= item.reorderLevel,
    }));
    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

router.get('/reports/summary', protect, authorize('admin'), async (_req, res, next) => {
  try {
    const items = await Inventory.find().sort({ quantity: 1 });
    const lowStockItems = items.filter((i) => i.quantity <= i.reorderLevel);
    const totalValuation = items.reduce(
      (sum, i) => sum + Number(i.quantity || 0) * Number(i.costPerUnit || 0),
      0
    );
    res.json({
      totalItems: items.length,
      lowStockCount: lowStockItems.length,
      totalValuation: Math.round(totalValuation * 100) / 100,
      lowStockItems,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', protect, authorize('admin'), async (req, res, next) => {
  try {
    const {
      itemName,
      category = 'Ingredients',
      quantity,
      unit = 'kg',
      reorderLevel = 5,
      costPerUnit = 0,
      supplier = '',
    } = req.body;

    if (!itemName || !itemName.trim()) {
      return res.status(400).json({ message: 'Inventory item name is required' });
    }
    const qty = Number(quantity);
    if (Number.isNaN(qty) || qty < 0) {
      return res.status(400).json({ message: 'Quantity cannot be negative' });
    }
    const reorder = Number(reorderLevel);
    const cost = Number(costPerUnit);
    if (reorder < 0 || cost < 0) {
      return res.status(400).json({ message: 'Reorder level and cost must be zero or positive' });
    }

    const created = await Inventory.create({
      itemName: itemName.trim(),
      category: String(category).trim(),
      quantity: qty,
      unit: String(unit).trim() || 'kg',
      reorderLevel: reorder,
      costPerUnit: cost,
      supplier: String(supplier).trim(),
      usageLogs: [
        {
          change: qty,
          reason: 'Initial stock entry',
          updatedBy: req.user.name,
        },
      ],
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const { itemName, category, unit, reorderLevel, costPerUnit, supplier } = req.body;
    if (reorderLevel !== undefined && Number(reorderLevel) < 0) {
      return res.status(400).json({ message: 'Reorder level cannot be negative' });
    }
    if (costPerUnit !== undefined && Number(costPerUnit) < 0) {
      return res.status(400).json({ message: 'Cost per unit cannot be negative' });
    }

    const update = {};
    if (itemName !== undefined) update.itemName = itemName.trim();
    if (category !== undefined) update.category = category.trim();
    if (unit !== undefined) update.unit = unit.trim();
    if (reorderLevel !== undefined) update.reorderLevel = Number(reorderLevel);
    if (costPerUnit !== undefined) update.costPerUnit = Number(costPerUnit);
    if (supplier !== undefined) update.supplier = supplier.trim();

    const updated = await Inventory.findByIdAndUpdate(req.params.id, update, {
      returnDocument: 'after',
      runValidators: true,
    });
    if (!updated) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/adjust', protect, authorize('admin', 'kitchen'), async (req, res, next) => {
  try {
    const delta = Number(req.body.delta);
    const reason = String(req.body.reason || '').trim() || (delta >= 0 ? 'Restock' : 'Kitchen usage');
    if (Number.isNaN(delta) || delta === 0) {
      return res.status(400).json({ message: 'Provide a non-zero numeric stock adjustment delta' });
    }

    const item = await Inventory.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }

    const nextQty = Math.round((item.quantity + delta) * 1000) / 1000;
    if (nextQty < 0) {
      return res.status(400).json({
        message: `Invalid stock update: cannot deduct ${Math.abs(delta)} ${item.unit} when only ${item.quantity} ${item.unit} remain`,
      });
    }

    item.quantity = nextQty;
    if (delta > 0) item.lastRestockedAt = new Date();
    item.usageLogs.unshift({
      change: delta,
      reason,
      updatedBy: req.user.name,
    });
    if (item.usageLogs.length > 50) item.usageLogs = item.usageLogs.slice(0, 50);
    await item.save();

    res.json({
      ...item.toObject(),
      isLowStock: item.quantity <= item.reorderLevel,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const deleted = await Inventory.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    res.json({ message: 'Inventory item deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
