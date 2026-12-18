const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const connectDB = require('../config/db');
const User = require('../models/User');
const Category = require('../models/Category');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const Inventory = require('../models/Inventory');
const Reservation = require('../models/Reservation');

function ensureSeedImages() {
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  const menuUploadsDir = path.join(uploadsDir, 'menu');
  if (!fs.existsSync(menuUploadsDir)) {
    fs.mkdirSync(menuUploadsDir, { recursive: true });
  }

  const clientAssetsMenuDir = path.join(__dirname, '..', '..', 'client', 'public', 'assets', 'menu');
  if (fs.existsSync(clientAssetsMenuDir)) {
    for (const file of fs.readdirSync(clientAssetsMenuDir)) {
      if (file === 'food-fallback.jpg') continue;
      const src = path.join(clientAssetsMenuDir, file);
      const dest = path.join(menuUploadsDir, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(src, dest);
      }
    }
  }
}

async function migrateLegacyCollections() {
  const db = mongoose.connection.db;

  // Drop stale unique indexes from earlier prototype schemas if present
  const dropIfExists = async (collectionName, indexName) => {
    const col = db.collection(collectionName);
    const indexes = await col.indexes().catch(() => []);
    if (indexes.some((idx) => idx.name === indexName)) {
      await col.dropIndex(indexName);
    }
  };
  await dropIfExists('tables', 'number_1');
  await dropIfExists('reservations', 'code_1');

  // Migrate any legacy table docs that used `number` instead of `tableNumber`
  const tablesCol = db.collection('tables');
  const legacyTables = await tablesCol.find({ tableNumber: { $exists: false } }).toArray();
  for (const doc of legacyTables) {
    if (doc.number !== undefined) {
      await tablesCol.updateOne(
        { _id: doc._id },
        {
          $set: {
            tableNumber: Number(doc.number),
            status: (doc.status || 'available').toLowerCase(),
          },
        }
      );
    } else {
      await tablesCol.deleteOne({ _id: doc._id });
    }
  }

  // Migrate any legacy reservation docs lacking reservationCode
  const resCol = db.collection('reservations');
  const legacyRes = await resCol.find({ reservationCode: { $exists: false } }).toArray();
  for (const doc of legacyRes) {
    if (doc.code) {
      await resCol.updateOne(
        { _id: doc._id },
        {
          $set: {
            reservationCode: String(doc.code).toUpperCase(),
            timeSlot: doc.timeSlot || doc.time || '19:30',
            partySize: doc.partySize || doc.guests || 2,
          },
        }
      );
    } else {
      await resCol.deleteOne({ _id: doc._id });
    }
  }

  // Migrate any legacy order docs lacking orderNumber or using quantity instead of qty
  const ordersCol = db.collection('orders');
  const legacyOrders = await ordersCol.find({ orderNumber: { $exists: false } }).toArray();
  for (const doc of legacyOrders) {
    const normalizedItems = (doc.items || []).map((i) => ({
      ...i,
      qty: Number(i.qty || i.quantity || 1),
      price: Number(i.price || 0),
    }));
    const subtotal = Number(
      doc.subtotal || normalizedItems.reduce((s, i) => s + i.qty * i.price, 0)
    );
    const totalAmount = Number(doc.totalAmount || doc.total || subtotal);
    await ordersCol.updateOne(
      { _id: doc._id },
      {
        $set: {
          orderNumber: `ORD-LEGACY-${String(doc._id).slice(-6).toUpperCase()}`,
          items: normalizedItems,
          subtotal,
          taxAmount: Number(doc.taxAmount || doc.tax || 0),
          discountAmount: Number(doc.discountAmount || doc.discount || 0),
          totalAmount,
          kotStatus: doc.kotStatus || doc.status || 'Served',
          status: doc.status || 'Served',
        },
      }
    );
  }
}

async function runSeed() {
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_SEED_IN_PROD) {
    throw new Error('Refusing to run seed in production without ALLOW_SEED_IN_PROD=true');
  }

  await connectDB();
  await migrateLegacyCollections();
  ensureSeedImages();

  const demoPassword = process.env.SEED_DEMO_PASSWORD || 'DineFlow@123';
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  // 1. Seed Demo Users (Admin, Waiter, Kitchen, Customer)
  const demoUsers = [
    { name: 'Aarav Mehta (Admin)', email: 'admin@dineflow.local', phone: '9876543210', role: 'admin' },
    { name: 'Rohan Sharma (Waiter)', email: 'waiter@dineflow.local', phone: '9876543211', role: 'waiter' },
    { name: 'Chef Priya Nair (Kitchen)', email: 'kitchen@dineflow.local', phone: '9876543212', role: 'kitchen' },
    { name: 'Ananya Verma (Customer)', email: 'customer@dineflow.local', phone: '9876543213', role: 'customer' },
  ];

  const userMap = {};
  for (const u of demoUsers) {
    let existing = await User.findOne({ email: u.email });
    if (!existing) {
      existing = await User.create({ ...u, passwordHash });
    }
    userMap[u.role] = existing;
  }

  // 2. Seed Tables 1..8 with QR Codes
  const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const tableSpecs = [
    { tableNumber: 1, capacity: 2, location: 'Window' },
    { tableNumber: 2, capacity: 4, location: 'Window' },
    { tableNumber: 3, capacity: 4, location: 'Indoor' },
    { tableNumber: 4, capacity: 6, location: 'Indoor' },
    { tableNumber: 5, capacity: 2, location: 'Patio' },
    { tableNumber: 6, capacity: 4, location: 'Patio' },
    { tableNumber: 7, capacity: 6, location: 'VIP Lounge' },
    { tableNumber: 8, capacity: 8, location: 'VIP Lounge' },
  ];

  const seededTables = [];
  for (const spec of tableSpecs) {
    let tbl = await Table.findOne({ tableNumber: spec.tableNumber });
    const tableId = tbl?._id || new mongoose.Types.ObjectId();
    const qrToken = tbl?.qrToken || crypto.randomBytes(6).toString('hex');
    const menuUrl = `${clientBase}/menu?table=${spec.tableNumber}&tableId=${tableId}&token=${qrToken}`;
    const qrCodeDataUrl = await QRCode.toDataURL(menuUrl, { width: 300, margin: 2 });

    if (!tbl) {
      tbl = await Table.create({
        _id: tableId,
        ...spec,
        status: 'available',
        assignedWaiterId: spec.tableNumber <= 4 ? userMap.waiter._id : null,
        qrToken,
        qrCodeDataUrl,
      });
    } else if (!tbl.qrCodeDataUrl || !tbl.qrToken) {
      tbl.qrToken = qrToken;
      tbl.qrCodeDataUrl = qrCodeDataUrl;
      if (!tbl.location) tbl.location = spec.location;
      if (!tbl.assignedWaiterId && spec.tableNumber <= 4) {
        tbl.assignedWaiterId = userMap.waiter._id;
      }
      await tbl.save();
    }
    seededTables.push(tbl);
  }

  // Assign tables 1-4 to demo waiter if empty
  if (userMap.waiter.assignedTables.length === 0) {
    userMap.waiter.assignedTables = seededTables.slice(0, 4).map((t) => t._id);
    await userMap.waiter.save();
  }

  // 3. Seed Categories
  const catSpecs = [
    { name: 'Starters', slug: 'starters', description: 'Crisp appetizers & tandoor bites', displayOrder: 1 },
    { name: 'Main Course', slug: 'main-course', description: 'Signature curries & chef specials', displayOrder: 2 },
    { name: 'Breads & Rice', slug: 'breads-rice', description: 'Artisan naans & aromatic biryanis', displayOrder: 3 },
    { name: 'Desserts', slug: 'desserts', description: 'Warm sweets & classic patisserie', displayOrder: 4 },
    { name: 'Beverages', slug: 'beverages', description: 'Craft coolers, lassi & coffee', displayOrder: 5 },
  ];

  const catMap = {};
  for (const c of catSpecs) {
    let cat = await Category.findOne({ slug: c.slug });
    if (!cat) cat = await Category.create(c);
    catMap[c.name] = cat;
  }

  // 4. Seed Inventory
  const invSpecs = [
    { itemName: 'Fresh Paneer', category: 'Dairy', quantity: 18, unit: 'kg', reorderLevel: 5, costPerUnit: 360, supplier: 'Amul Fresh Hub' },
    { itemName: 'Basmati Rice', category: 'Grains', quantity: 35, unit: 'kg', reorderLevel: 10, costPerUnit: 120, supplier: 'Royal Harvest' },
    { itemName: 'Chicken Breast', category: 'Poultry', quantity: 14, unit: 'kg', reorderLevel: 6, costPerUnit: 290, supplier: 'FarmDirect Meats' },
    { itemName: 'Tomato Puree', category: 'Produce', quantity: 22, unit: 'liters', reorderLevel: 6, costPerUnit: 95, supplier: 'GreenValley Farms' },
    { itemName: 'Cooking Cream', category: 'Dairy', quantity: 4, unit: 'liters', reorderLevel: 5, costPerUnit: 240, supplier: 'Amul Fresh Hub' },
    { itemName: 'Alphonso Mango Pulp', category: 'Beverages', quantity: 12, unit: 'liters', reorderLevel: 4, costPerUnit: 280, supplier: 'Konkan Orchards' },
    { itemName: 'Whole Wheat Flour', category: 'Grains', quantity: 25, unit: 'kg', reorderLevel: 8, costPerUnit: 55, supplier: 'Royal Harvest' },
    { itemName: 'Espresso Beans', category: 'Beverages', quantity: 3, unit: 'kg', reorderLevel: 4, costPerUnit: 950, supplier: 'Coorg Roasters' },
  ];

  const invMap = {};
  for (const inv of invSpecs) {
    let existing = await Inventory.findOne({ itemName: inv.itemName });
    if (!existing) {
      existing = await Inventory.create({
        ...inv,
        usageLogs: [{ change: inv.quantity, reason: 'Initial seed stock', updatedBy: 'Seed Script' }],
      });
    }
    invMap[inv.itemName] = existing;
  }

  // 5. Seed Menu Items
  const menuSpecs = [
    {
      name: 'Smoked Paneer Tikka',
      description: 'Char-grilled cottage cheese cubes marinated in hung curd, Kashmiri chili & carom seeds.',
      category: 'Starters',
      price: 295,
      isVeg: true,
      prepTimeMinutes: 15,
      spiceLevel: 'Medium',
      imageUrl: '/uploads/menu/smoked-paneer-tikka.jpg',
      stockTracking: [{ inventoryItemId: invMap['Fresh Paneer']._id, quantityRequired: 0.2 }],
    },
    {
      name: 'Crispy Pepper Corn',
      description: 'Wok-tossed sweet corn kernels with crushed black pepper, scallions & chili oil.',
      category: 'Starters',
      price: 225,
      isVeg: true,
      prepTimeMinutes: 12,
      spiceLevel: 'Medium',
      imageUrl: '/uploads/menu/crispy-pepper-corn.jpg',
    },
    {
      name: 'Old Delhi Butter Chicken',
      description: 'Tandoor-roasted chicken simmered in velvety tomato-fenugreek makhani gravy.',
      category: 'Main Course',
      price: 420,
      isVeg: false,
      prepTimeMinutes: 20,
      spiceLevel: 'Mild',
      imageUrl: '/uploads/menu/old-delhi-butter-chicken.jpg',
      stockTracking: [
        { inventoryItemId: invMap['Chicken Breast']._id, quantityRequired: 0.25 },
        { inventoryItemId: invMap['Tomato Puree']._id, quantityRequired: 0.15 },
      ],
    },
    {
      name: '24-Hour Dal Makhani',
      description: 'Slow-simmered black urad lentils finished with white butter & cream.',
      category: 'Main Course',
      price: 340,
      isVeg: true,
      prepTimeMinutes: 18,
      spiceLevel: 'Mild',
      imageUrl: '/uploads/menu/dal-makhani.jpg',
    },
    {
      name: 'Lehsuni Palak Paneer',
      description: 'Silky baby spinach puree tempered with roasted garlic & soft paneer cubes.',
      category: 'Main Course',
      price: 360,
      isVeg: true,
      prepTimeMinutes: 16,
      spiceLevel: 'Mild',
      imageUrl: '/uploads/menu/lehsuni-palak-paneer.jpg',
      stockTracking: [{ inventoryItemId: invMap['Fresh Paneer']._id, quantityRequired: 0.2 }],
    },
    {
      name: 'Hyderabadi Subz Dum Biryani',
      description: 'Fragrant saffron basmati rice layered with seasonal vegetables, mint & caramelized onions.',
      category: 'Breads & Rice',
      price: 330,
      isVeg: true,
      prepTimeMinutes: 22,
      spiceLevel: 'Medium',
      imageUrl: '/uploads/menu/hyderabadi-subz-dum-biryani.jpg',
      stockTracking: [{ inventoryItemId: invMap['Basmati Rice']._id, quantityRequired: 0.2 }],
    },
    {
      name: 'Butter Garlic Naan',
      description: 'Blistered tandoor flatbread brushed with cultured butter & minced garlic.',
      category: 'Breads & Rice',
      price: 85,
      isVeg: true,
      prepTimeMinutes: 8,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/butter-garlic-naan.jpg',
      stockTracking: [{ inventoryItemId: invMap['Whole Wheat Flour']._id, quantityRequired: 0.1 }],
    },
    {
      name: 'Warm Gulab Jamun',
      description: 'Golden khoya dumplings steeped in saffron-cardamom rose syrup.',
      category: 'Desserts',
      price: 160,
      isVeg: true,
      prepTimeMinutes: 8,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/warm-gulab-jamun.jpg',
    },
    {
      name: 'Espresso Tiramisu',
      description: 'Layered savoiardi biscuits, whipped mascarpone & dark cocoa dust.',
      category: 'Desserts',
      price: 260,
      isVeg: true,
      prepTimeMinutes: 10,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/espresso-tiramisu.jpg',
    },
    {
      name: 'Alphonso Mango Lassi',
      description: 'Chilled churned yogurt blended with Ratnagiri Alphonso mango puree.',
      category: 'Beverages',
      price: 150,
      isVeg: true,
      prepTimeMinutes: 5,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/alphonso-mango-lassi.jpg',
      stockTracking: [{ inventoryItemId: invMap['Alphonso Mango Pulp']._id, quantityRequired: 0.12 }],
    },
    {
      name: 'Spiced Masala Chai',
      description: 'Assam black tea brewed with crushed ginger, green cardamom & whole milk.',
      category: 'Beverages',
      price: 90,
      isVeg: true,
      prepTimeMinutes: 6,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/spiced-masala-chai.jpg',
    },
    {
      name: 'Citrus Espresso Cold Brew',
      description: '18-hour cold-steeped Coorg Arabica topped with fresh orange zest.',
      category: 'Beverages',
      price: 185,
      isVeg: true,
      prepTimeMinutes: 5,
      spiceLevel: 'None',
      imageUrl: '/uploads/menu/citrus-espresso-cold-brew.jpg',
    },
  ];

  for (const item of menuSpecs) {
    const existing = await MenuItem.findOne({ name: item.name });
    if (!existing) {
      await MenuItem.create({
        ...item,
        categoryId: catMap[item.category]?._id || null,
        isAvailable: true,
      });
    } else if (!existing.imageUrl || existing.imageUrl.startsWith('/uploads/seed-')) {
      existing.imageUrl = item.imageUrl;
      await existing.save();
    }
  }

  // 6. Seed one sample reservation if none exist for demo customer
  const existingCustomerRes = await Reservation.findOne({ customerId: userMap.customer._id });
  if (!existingCustomerRes && seededTables[1]) {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await Reservation.create({
      customerId: userMap.customer._id,
      customerName: userMap.customer.name,
      phone: userMap.customer.phone,
      tableId: seededTables[1]._id,
      date: tomorrow,
      timeSlot: '19:30',
      partySize: 4,
      specialRequests: 'Window table preferred',
      reservationCode: 'RES-DEMO01',
      status: 'booked',
    });
  }

  console.log('Seed completed successfully.');
  console.log('Demo accounts created/verified (password from SEED_DEMO_PASSWORD or local dev default).');
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
