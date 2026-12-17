const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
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
const User = require('../models/User');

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

test('DineFlow End-to-End API & Socket.IO Workflow', async (t) => {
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
    customerEmail: `testcust_${Date.now()}@dineflow.local`,
  };

  let adminToken = '';
  let waiterToken = '';
  let kitchenToken = '';
  let customerToken = '';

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
    await User.deleteMany({ email: createdIds.customerEmail });
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  await t.test('Health check responds ok', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
  });

  await t.test('Customer registration and role logins work', async () => {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Test Diner',
        email: createdIds.customerEmail,
        phone: '9998887776',
        password: demoPassword,
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'customer');
    customerToken = reg.data.token;

    const [a, w, k] = await Promise.all([
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'admin@dineflow.local', password: demoPassword }),
      }),
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'waiter@dineflow.local', password: demoPassword }),
      }),
      req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'kitchen@dineflow.local', password: demoPassword }),
      }),
    ]);

    assert.equal(a.status, 200);
    assert.equal(w.status, 200);
    assert.equal(k.status, 200);
    adminToken = a.data.token;
    waiterToken = w.data.token;
    kitchenToken = k.data.token;
  });

  await t.test('Role-based authorization blocks unauthorized access', async () => {
    const r1 = await req('/api/admin/overview', {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(r1.status, 403);

    const r2 = await req('/api/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(r2.status, 200);
    assert.ok(typeof r2.data.totalOrders === 'number');
  });

  await t.test('QR table validation and guest menu retrieval work', async () => {
    const tablesRes = await req('/api/tables');
    assert.equal(tablesRes.status, 200);
    assert.ok(tablesRes.data.length >= 1);
    const tbl = tablesRes.data[0];

    const qrRes = await req(`/api/tables/by-number/${tbl.tableNumber}?token=${tbl.qrToken}`);
    assert.equal(qrRes.status, 200);
    assert.equal(qrRes.data.tableNumber, tbl.tableNumber);

    const menuRes = await req('/api/menu?available=true');
    assert.equal(menuRes.status, 200);
    assert.ok(menuRes.data.length >= 1);
  });

  await t.test('Reservation booking, lookup, and cancellation work', async () => {
    const futureDate = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const createRes = await req('/api/reservations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        customerName: 'Test Diner',
        phone: '9998887776',
        date: futureDate,
        timeSlot: '20:30',
        partySize: 2,
      }),
    });
    assert.equal(createRes.status, 201);
    createdIds.reservationId = createRes.data._id;

    const lookup = await req(`/api/reservations/lookup/${createRes.data.reservationCode}`);
    assert.equal(lookup.status, 200);
    assert.equal(lookup.data.status, 'booked');

    const cancel = await req(`/api/reservations/${createRes.data._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.status, 'cancelled');
  });

  await t.test('Full Order -> KOT -> Socket.IO -> Kitchen -> Waiter -> Bill -> Test Payment workflow', async () => {
    const [tablesRes, menuRes] = await Promise.all([req('/api/tables'), req('/api/menu?available=true')]);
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
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        tableNumber: table.tableNumber,
        customerName: 'Test Diner',
        specialInstructions: 'Less oil please',
        idempotencyKey: idemKey,
        items: [{ menuItemId: dish._id, qty: 2, note: 'Extra hot' }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { order, kot } = orderRes.data;
    createdIds.orderId = order._id;

    // Duplicate check
    const dupRes = await req('/api/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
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

    // Kitchen cannot mark Completed (role enforcement)
    const forbidden = await req(`/api/kots/${kot._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${kitchenToken}` },
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(forbidden.status, 403);

    // Kitchen progresses Accepted -> Preparing -> Ready
    for (const nextStatus of ['Accepted', 'Preparing', 'Ready']) {
      const kUpd = await req(`/api/kots/${kot._id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${kitchenToken}` },
        body: JSON.stringify({ status: nextStatus }),
      });
      assert.equal(kUpd.status, 200);
      assert.equal(kUpd.data.order.status, nextStatus);
    }

    // Waiter marks Served
    const served = await req(`/api/orders/${order._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${waiterToken}` },
      body: JSON.stringify({ status: 'Served' }),
    });
    assert.equal(served.status, 200);
    assert.equal(served.data.order.status, 'Served');

    // Waiter generates bill with ₹20 discount
    const billRes = await req('/api/bills', {
      method: 'POST',
      headers: { Authorization: `Bearer ${waiterToken}` },
      body: JSON.stringify({ orderId: order._id, discountAmount: 20 }),
    });
    assert.equal(billRes.status, 201);
    const bill = billRes.data;
    const expectedSub = dish.price * 2;
    assert.equal(bill.subtotal, expectedSub);
    assert.equal(bill.discountAmount, 20);

    // Pay in Test UPI mode
    const payRes = await req(`/api/bills/${bill._id}/pay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${waiterToken}` },
      body: JSON.stringify({ paymentMethod: 'UPI', completeOrder: true }),
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.bill.paymentStatus, 'paid');
    assert.equal(payRes.data.payment.mode, 'test');
    assert.equal(payRes.data.order.status, 'Completed');

    socket.disconnect();
  });

  await t.test('Inventory prevents negative stock adjustment', async () => {
    const invList = await req('/api/inventory', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(invList.status, 200);
    const item = invList.data[0];

    const badAdj = await req(`/api/inventory/${item._id}/adjust`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ delta: -(item.quantity + 100), reason: 'Invalid over-deduct' }),
    });
    assert.equal(badAdj.status, 400);
  });
});
