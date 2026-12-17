const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const Table = require('../models/Table');

// Get all tables
router.get('/', async (req, res) => {
  try {
    const tables = await Table.find().sort({ tableNumber: 1 });
    res.json(tables);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create table + auto-generate QR code URL
router.post('/', async (req, res) => {
  try {
    const { tableNumber, capacity, status } = req.body;
    const menuUrl = `http://localhost:5173/menu?table=${tableNumber}`;
    const qrCodeDataUrl = await QRCode.toDataURL(menuUrl);

    const table = new Table({
      tableNumber,
      capacity,
      status: status || 'available',
      qrCodeDataUrl,
    });

    const saved = await table.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;