const express = require('express');
const MenuItem = require('../models/MenuItem');
const Category = require('../models/Category');
const upload = require('../middleware/uploadMiddleware');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

function parseBoolean(value, fallback = true) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
}

function parseStockTracking(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

router.get('/', async (req, res, next) => {
  try {
    const { category, search, available, veg } = req.query;
    const filter = {};

    if (category && category !== 'All') {
      filter.category = category;
    }
    if (available === 'true') {
      filter.isAvailable = true;
    }
    if (veg === 'true') {
      filter.isVeg = true;
    }
    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ name: regex }, { description: regex }, { category: regex }];
    }

    const items = await MenuItem.find(filter)
      .populate('categoryId', 'name slug')
      .populate('stockTracking.inventoryItemId', 'itemName quantity unit')
      .sort({ category: 1, name: 1 });
    res.json(items);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const item = await MenuItem.findById(req.params.id)
      .populate('categoryId', 'name slug')
      .populate('stockTracking.inventoryItemId', 'itemName quantity unit');
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found' });
    }
    res.json(item);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  protect,
  authorize('admin'),
  upload.single('image'),
  async (req, res, next) => {
    try {
      const {
        name,
        description = '',
        category,
        price,
        isAvailable,
        isVeg,
        prepTimeMinutes,
        spiceLevel,
        imageUrl = '',
        stockTracking,
      } = req.body;

      if (!name || !name.trim() || !category || !String(category).trim() || price === undefined || price === '') {
        return res.status(400).json({ message: 'Name, category, and price are required' });
      }
      const numericPrice = Number(price);
      if (Number.isNaN(numericPrice) || numericPrice < 0) {
        return res.status(400).json({ message: 'Price must be a valid non-negative number' });
      }

      const categoryDoc = await Category.findOne({ name: category.trim() });
      const resolvedImageUrl = req.file ? `/uploads/${req.file.filename}` : String(imageUrl).trim();

      const item = await MenuItem.create({
        name: name.trim(),
        description: String(description).trim(),
        category: category.trim(),
        categoryId: categoryDoc ? categoryDoc._id : null,
        price: numericPrice,
        isAvailable: parseBoolean(isAvailable, true),
        isVeg: parseBoolean(isVeg, true),
        prepTimeMinutes: Number(prepTimeMinutes) || 15,
        spiceLevel: spiceLevel || 'Mild',
        imageUrl: resolvedImageUrl,
        stockTracking: parseStockTracking(stockTracking),
      });

      res.status(201).json(item);
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  protect,
  authorize('admin'),
  upload.single('image'),
  async (req, res, next) => {
    try {
      const existing = await MenuItem.findById(req.params.id);
      if (!existing) {
        return res.status(404).json({ message: 'Menu item not found' });
      }

      const updates = {};
      if (req.body.name !== undefined) updates.name = req.body.name.trim();
      if (req.body.description !== undefined) updates.description = String(req.body.description).trim();
      if (req.body.category !== undefined) {
        updates.category = req.body.category.trim();
        const cat = await Category.findOne({ name: updates.category });
        updates.categoryId = cat ? cat._id : null;
      }
      if (req.body.price !== undefined) {
        const numericPrice = Number(req.body.price);
        if (req.body.price === '' || Number.isNaN(numericPrice) || numericPrice < 0) {
          return res.status(400).json({ message: 'Price must be a valid non-negative number' });
        }
        updates.price = numericPrice;
      }
      if (req.body.isAvailable !== undefined) updates.isAvailable = parseBoolean(req.body.isAvailable, true);
      if (req.body.isVeg !== undefined) updates.isVeg = parseBoolean(req.body.isVeg, true);
      if (req.body.prepTimeMinutes !== undefined) updates.prepTimeMinutes = Number(req.body.prepTimeMinutes);
      if (req.body.spiceLevel !== undefined) updates.spiceLevel = req.body.spiceLevel;
      if (req.body.stockTracking !== undefined) updates.stockTracking = parseStockTracking(req.body.stockTracking);

      if (req.file) {
        updates.imageUrl = `/uploads/${req.file.filename}`;
      } else if (req.body.imageUrl !== undefined) {
        updates.imageUrl = String(req.body.imageUrl).trim();
      }

      const updated = await MenuItem.findByIdAndUpdate(req.params.id, updates, {
        returnDocument: 'after',
        runValidators: true,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

router.patch('/:id/availability', protect, authorize('admin', 'kitchen'), async (req, res, next) => {
  try {
    const item = await MenuItem.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found' });
    }
    item.isAvailable = req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : !item.isAvailable;
    await item.save();
    res.json(item);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const deleted = await MenuItem.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Menu item not found' });
    }
    res.json({ message: 'Menu item deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
