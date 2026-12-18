const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { io: ioClient } = require('socket.io-client');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const connectDB = require('../config/db');
const { server } = require('../server');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const KOT = require('../models/KOT');
const Bill = require('../models/Bill');
const Payment = require('../models/Payment');
const Reservation = require('../models/Reservation');

let baseUrl = '';
const demoPassword = process.env.SEED_DEMO_PASSWORD || 'DineFlow@123';

async function req(endpoint, options = {}) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('DineFlow Admin-Only End-to-End API & Socket.IO Workflow', async (t) => {
  await connectDB();
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const createdIds = {
    orderId: null,
    reservationId: null,
  };

  let adminToken = '';

  t.after(async () => {
    if (createdIds.orderId) {
      await Payment.deleteMany({ orderId: createdIds.orderId });
      await Bill.deleteMany({ orderId: createdIds.orderId });
      await KOT.deleteMany({ orderId: createdIds.orderId });
      await Order.deleteMany({ _id: createdIds.orderId });
    }
    if (createdIds.reservationId) {
      await Reservation.deleteMany({ _id: createdIds.reservationId });
    }
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  await t.test('Health check responds ok', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
  });

  await t.test('Customer registration is disabled and only Admin login succeeds', async () => {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Blocked Customer',
        email: `blocked_${Date.now()}@dineflow.local`,
        password: demoPassword,
      }),
    });
    assert.equal(reg.status, 403);

    const [nonAdminCustomer, nonAdminWaiter, nonAdminKitchen, wrongPass] = await Promise.all([
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'customer@dineflow.local', password: demoPassword }),
      }),
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'waiter@dineflow.local', password: demoPassword }),
      }),
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'kitchen@dineflow.local', password: demoPassword }),
      }),
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'admin@dineflow.local', password: 'WrongPassword!' }),
      }),
    ]);

    assert.equal(nonAdminCustomer.status, 403);
    assert.equal(nonAdminWaiter.status, 403);
    assert.equal(nonAdminKitchen.status, 403);
    assert.equal(wrongPass.status, 401);

    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin@dineflow.local', password: demoPassword }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;

    const meRes = await req('/api/auth/me', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.role, 'admin');
  });

  await t.test('All admin operational endpoints block unauthenticated access', async () => {
    const endpoints = [
      '/api/admin/overview',
      '/api/admin/users',
      '/api/orders',
      '/api/menu',
      '/api/categories',
      '/api/tables',
      '/api/reservations',
      '/api/inventory',
      '/api/bills',
    ];
    for (const ep of endpoints) {
      const r = await req(ep);
      assert.equal(r.status, 401, `Expected 401 for unauthenticated GET ${ep}`);
    }

    const overview = await req('/api/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overview.status, 200);
    assert.ok(typeof overview.data.totalOrders === 'number');
  });

  await t.test('Admin table QR validation and menu retrieval work', async () => {
    const headers = { Authorization: `Bearer ${adminToken}` };
    const tablesRes = await req('/api/tables', { headers });
    assert.equal(tablesRes.status, 200);
    assert.ok(tablesRes.data.length >= 1);
    const tbl = tablesRes.data[0];

    const qrRes = await req(`/api/tables/by-number/${tbl.tableNumber}?token=${tbl.qrToken}`, { headers });
    assert.equal(qrRes.status, 200);
    assert.equal(qrRes.data.tableNumber, tbl.tableNumber);

    const menuRes = await req('/api/menu?available=true', { headers });
    assert.equal(menuRes.status, 200);
    assert.ok(menuRes.data.length >= 1);
  });

  await t.test('Admin reservation booking, lookup, and cancellation work', async () => {
    const headers = { Authorization: `Bearer ${adminToken}` };
    const futureDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const createRes = await req('/api/reservations', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customerName: 'Admin Test Guest',
        phone: '9998887776',
        date: futureDate,
        timeSlot: '20:30',
        partySize: 2,
      }),
    });
    assert.equal(createRes.status, 201);
    createdIds.reservationId = createRes.data._id;

    const lookup = await req(`/api/reservations/lookup/${createRes.data.reservationCode}`, { headers });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.data.status, 'booked');

    const cancel = await req(`/api/reservations/${createRes.data._id}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'cancelled' }),
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.status, 'cancelled');
  });

  await t.test('Full Order -> KOT -> Socket.IO -> Status -> Bill -> Test Payment workflow (Admin)', async () => {
    const headers = { Authorization: `Bearer ${adminToken}` };
    const [tablesRes, menuRes] = await Promise.all([
      req('/api/tables', { headers }),
      req('/api/menu?available=true', { headers }),
    ]);
    const table = tablesRes.data[0];
    const dish = menuRes.data[0];

    const socket = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise((resolve) => socket.on('connect', resolve));

    const kotPromise = new Promise((resolve) => {
      socket.once('kot:new', (kot) => resolve(kot));
    });

    const idemKey = `test-idem-${Date.now()}`;
    const orderRes = await req('/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        tableNumber: table.tableNumber,
        customerName: 'Admin Test Diner',
        specialInstructions: 'Less oil please',
        idempotencyKey: idemKey,
        items: [{ menuItemId: dish._id, qty: 2, note: 'Extra hot' }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { order, kot } = orderRes.data;
    createdIds.orderId = order._id;

    const dupRes = await req('/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        tableNumber: table.tableNumber,
        items: [{ menuItemId: dish._id, qty: 2 }],
        idempotencyKey: idemKey,
      }),
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.data.deduplicated, true);

    const emittedKot = await kotPromise;
    assert.equal(emittedKot.kotNumber, kot.kotNumber);

    for (const nextStatus of ['Accepted', 'Preparing', 'Ready', 'Served']) {
      const upd = await req(`/api/orders/${order._id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: nextStatus }),
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.data.order.status, nextStatus);
    }

    const billRes = await req('/api/bills', {
      method: 'POST',
      headers,
      body: JSON.stringify({ orderId: order._id, discountAmount: 20 }),
    });
    assert.equal(billRes.status, 201);
    const bill = billRes.data;
    assert.equal(bill.subtotal, dish.price * 2);
    assert.equal(bill.discountAmount, 20);

    const payRes = await req(`/api/bills/${bill._id}/pay`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ paymentMethod: 'UPI', completeOrder: true }),
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.bill.paymentStatus, 'paid');
    assert.equal(payRes.data.payment.mode, 'test');
    assert.equal(payRes.data.order.status, 'Completed');

    socket.disconnect();
  });

  await t.test('Inventory prevents negative stock adjustment', async () => {
    const headers = { Authorization: `Bearer ${adminToken}` };
    const invList = await req('/api/inventory', { headers });
    assert.equal(invList.status, 200);
    const item = invList.data[0];

    const badAdj = await req(`/api/inventory/${item._id}/adjust`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ delta: -(item.quantity + 100), reason: 'Invalid over-deduct' }),
    });
    assert.equal(badAdj.status, 400);
  });
});
