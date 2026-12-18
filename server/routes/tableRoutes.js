const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
const Table = require('../models/Table');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));

function buildMenuUrl(tableNumber, qrToken, tableId = '') {
  const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const params = new URLSearchParams({ table: String(tableNumber) });
  if (tableId) params.set('tableId', String(tableId));
  if (qrToken) params.set('token', String(qrToken));
  return `${clientBase}/menu?${params.toString()}`;
}

async function generateTableQR(tableNumber, qrToken, tableId = '') {
  const menuUrl = buildMenuUrl(tableNumber, qrToken, tableId);
  const qrCodeDataUrl = await QRCode.toDataURL(menuUrl, { width: 300, margin: 2 });
  return { menuUrl, qrCodeDataUrl };
}

router.get('/', async (_req, res, next) => {
  try {
    const tables = await Table.find()
      .populate('assignedWaiterId', 'name email')
      .sort({ tableNumber: 1 });

    // Ensure every stored table has a valid qrToken and QR code containing tableId + tableNumber
    for (const table of tables) {
      if (!table.qrToken || !table.qrCodeDataUrl) {
        if (!table.qrToken) table.qrToken = crypto.randomBytes(6).toString('hex');
        const { qrCodeDataUrl } = await generateTableQR(table.tableNumber, table.qrToken, table._id);
        table.qrCodeDataUrl = qrCodeDataUrl;
        if (!table.location) table.location = 'Indoor';
        await table.save();
      }
    }

    res.json(tables);
  } catch (err) {
    next(err);
  }
});

// Validate scanned QR payload against existing restaurant tables in MongoDB
router.post('/verify-qr', async (req, res, next) => {
  try {
    const { tableId = '', tableNumber = '', token = '' } = req.body || {};
    const cleanId = String(tableId || '').trim();
    const cleanToken = String(token || '').trim();
    const hasTableNum = tableNumber !== undefined && tableNumber !== null && String(tableNumber).trim() !== '';
    const num = hasTableNum ? Number(tableNumber) : null;

    if (hasTableNum && (!Number.isInteger(num) || num < 1)) {
      return res.status(400).json({ message: 'Invalid table number in QR code.' });
    }

    if (cleanId && !mongoose.Types.ObjectId.isValid(cleanId)) {
      return res.status(400).json({ message: 'Invalid restaurant table ID in QR code.' });
    }

    let table = null;
    if (cleanId) {
      table = await Table.findById(cleanId).populate('assignedWaiterId', 'name');
    }
    if (!table && num !== null) {
      table = await Table.findOne({ tableNumber: num }).populate('assignedWaiterId', 'name');
    }
    if (!table && cleanToken) {
      table = await Table.findOne({ qrToken: cleanToken }).populate('assignedWaiterId', 'name');
    }

    if (!table) {
      const label = num !== null ? `Table #${num}` : 'This QR code';
      return res.status(404).json({
        message: `${label} was not found in our restaurant tables. Please scan a valid DineFlow table QR or select manually.`,
      });
    }

    if (cleanId && String(table._id) !== cleanId) {
      return res.status(400).json({ message: 'QR code table ID does not match the restaurant table.' });
    }
    if (num !== null && table.tableNumber !== num) {
      return res.status(400).json({
        message: `QR code mismatch: expected Table #${table.tableNumber} but scanned Table #${num}.`,
      });
    }
    if (cleanToken && table.qrToken && cleanToken !== table.qrToken) {
      return res.status(400).json({
        message: 'QR code token is invalid or outdated. Please scan the current table QR code or select manually.',
      });
    }

    res.json(table);
  } catch (err) {
    next(err);
  }
});

// Validate scanned QR table number (and optional token / tableId)
router.get('/by-number/:tableNumber', async (req, res, next) => {
  try {
    const num = Number(req.params.tableNumber);
    if (!Number.isInteger(num) || num < 1) {
      return res.status(400).json({ message: 'Invalid table number' });
    }
    const table = await Table.findOne({ tableNumber: num }).populate('assignedWaiterId', 'name');
    if (!table) {
      return res.status(404).json({ message: `Table ${num} was not found` });
    }
    if (req.query.tableId && String(table._id) !== String(req.query.tableId)) {
      return res.status(400).json({ message: 'QR table ID mismatch for this table' });
    }
    if (req.query.token && table.qrToken && req.query.token !== table.qrToken) {
      return res.status(400).json({ message: 'QR token mismatch for this table' });
    }
    res.json(table);
  } catch (err) {
    next(err);
  }
});

router.post('/', protect, authorize('admin'), async (req, res, next) => {
  try {
    const { tableNumber, capacity, location = 'Indoor', status = 'available', assignedWaiterId = null } = req.body;
    const num = Number(tableNumber);
    const cap = Number(capacity);
    if (!Number.isInteger(num) || num < 1) {
      return res.status(400).json({ message: 'Table number must be a positive integer' });
    }
    if (!Number.isInteger(cap) || cap < 1) {
      return res.status(400).json({ message: 'Capacity must be at least 1' });
    }

    const tableId = new mongoose.Types.ObjectId();
    const qrToken = crypto.randomBytes(6).toString('hex');
    const { qrCodeDataUrl } = await generateTableQR(num, qrToken, tableId);

    const table = await Table.create({
      _id: tableId,
      tableNumber: num,
      capacity: cap,
      location,
      status,
      assignedWaiterId: assignedWaiterId || null,
      qrToken,
      qrCodeDataUrl,
    });

    if (assignedWaiterId) {
      await User.findByIdAndUpdate(assignedWaiterId, { $addToSet: { assignedTables: table._id } });
    }

    const populated = await Table.findById(table._id).populate('assignedWaiterId', 'name email');
    res.status(201).json(populated);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const table = await Table.findById(req.params.id);
    if (!table) {
      return res.status(404).json({ message: 'Table not found' });
    }

    const prevWaiter = table.assignedWaiterId ? String(table.assignedWaiterId) : null;
    const { tableNumber, capacity, location, status, assignedWaiterId } = req.body;

    if (tableNumber !== undefined) {
      table.tableNumber = Number(tableNumber);
      if (!table.qrToken) table.qrToken = crypto.randomBytes(6).toString('hex');
      const { qrCodeDataUrl } = await generateTableQR(table.tableNumber, table.qrToken, table._id);
      table.qrCodeDataUrl = qrCodeDataUrl;
    }
    if (capacity !== undefined) table.capacity = Number(capacity);
    if (location !== undefined) table.location = location;
    if (status !== undefined) table.status = status;
    if (assignedWaiterId !== undefined) table.assignedWaiterId = assignedWaiterId || null;

    await table.save();

    if (assignedWaiterId !== undefined && prevWaiter !== String(assignedWaiterId || '')) {
      if (prevWaiter) {
        await User.findByIdAndUpdate(prevWaiter, { $pull: { assignedTables: table._id } });
      }
      if (assignedWaiterId) {
        await User.findByIdAndUpdate(assignedWaiterId, { $addToSet: { assignedTables: table._id } });
      }
    }

    const populated = await Table.findById(table._id).populate('assignedWaiterId', 'name email');
    res.json(populated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', protect, authorize('waiter', 'admin'), async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['available', 'occupied', 'reserved'].includes(status)) {
      return res.status(400).json({ message: 'Invalid table status' });
    }
    const table = await Table.findByIdAndUpdate(
      req.params.id,
      { status },
      { returnDocument: 'after', runValidators: true }
    ).populate('assignedWaiterId', 'name email');
    if (!table) {
      return res.status(404).json({ message: 'Table not found' });
    }
    const io = req.app.get('io');
    if (io) io.emit('table:updated', table);
    res.json(table);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/regenerate-qr', protect, authorize('admin'), async (req, res, next) => {
  try {
    const table = await Table.findById(req.params.id);
    if (!table) {
      return res.status(404).json({ message: 'Table not found' });
    }
    table.qrToken = crypto.randomBytes(6).toString('hex');
    const { qrCodeDataUrl, menuUrl } = await generateTableQR(table.tableNumber, table.qrToken, table._id);
    table.qrCodeDataUrl = qrCodeDataUrl;
    await table.save();
    res.json({ table, menuUrl });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const deleted = await Table.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Table not found' });
    }
    await User.updateMany({ assignedTables: deleted._id }, { $pull: { assignedTables: deleted._id } });
    res.json({ message: 'Table deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
