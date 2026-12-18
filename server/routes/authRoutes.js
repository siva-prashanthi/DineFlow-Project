const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// Public customer registration is disabled in Admin-only mode
router.post('/register', (_req, res) => {
  res.status(403).json({
    message: 'Customer registration is disabled. Administrator login only.',
  });
});

// Admin-only Login (accepts Admin Username/name or email + password)
router.post('/login', async (req, res, next) => {
  try {
    const { username, email, password } = req.body;
    const identifier = String(username || email || '').trim();

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Admin username and password are required' });
    }

    const user = await User.findOne({
      $or: [{ email: identifier.toLowerCase() }, { name: identifier }],
    }).populate('assignedTables', 'tableNumber capacity location status');

    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Invalid admin credentials or inactive account' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Administrator account required.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid admin username or password' });
    }

    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

// Logout
router.post('/logout', (_req, res) => {
  res.json({ message: 'Logged out successfully' });
});

// Current authenticated admin user
router.get('/me', protect, authorize('admin'), async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-passwordHash')
      .populate('assignedTables', 'tableNumber capacity location status');
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
