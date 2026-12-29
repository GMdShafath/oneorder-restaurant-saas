// End-to-end API tests against a real MySQL/MariaDB database.
// TEST_DB_* must point at a DISPOSABLE database: every table in it is dropped.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const mysql = require('mysql2/promise');

const DB = {
  host: process.env.TEST_DB_HOST || '127.0.0.1', port: process.env.TEST_DB_PORT || '3306',
  user: process.env.TEST_DB_USER || 'root', password: process.env.TEST_DB_PASSWORD || '',
  database: process.env.TEST_DB_NAME || 'oneorder_test',
};
if (!DB.database.endsWith('_test')) throw new Error('TEST_DB_NAME must end with _test');

Object.assign(process.env, {
  NODE_ENV: 'test', DB_HOST: DB.host, DB_PORT: DB.port, DB_USER: DB.user, DB_PASSWORD: DB.password, DB_NAME: DB.database,
  JWT_SECRET: 'test-secret-test-secret-test-secret-000', ENCRYPTION_KEY: 'ab'.repeat(32), CRON_SECRET: 'c'.repeat(32),
  CORS_ORIGINS: 'http://localhost:5173', ALLOW_PRIVATE_CALLBACKS: 'true', SMTP_HOST: '',
  RAZORPAY_KEY_ID: 'rzp_test_stub', RAZORPAY_KEY_SECRET: 'stubsecret', RAZORPAY_WEBHOOK_SECRET: 'whsecret',
});

let base; let server; let stub; let db; let env;
let callbackFails = false;
const callbacks = [];
const gateway = {}; // fake Razorpay payments by id

const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', () => resolve(s.address().port)));
const readBody = (req) => new Promise((resolve) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => resolve(d)); });

test.before(async () => {
  const conn = await mysql.createConnection({ ...DB, port: Number(DB.port), multipleStatements: true });
  const [tables] = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema=?', [DB.database]);
  await conn.query('SET FOREIGN_KEY_CHECKS=0');
  for (const { t } of tables) await conn.query(`DROP TABLE \`${t}\``);
  await conn.query(fs.readFileSync(path.join(__dirname, '../../database/database-schema.sql'), 'utf8'));
  await conn.end();

  // One stub plays both the restaurant's website and the payment gateway.
  let n = 0;
  stub = http.createServer(async (req, res) => {
    const body = await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/callback') {
      callbacks.push({ headers: req.headers, body });
      res.statusCode = callbackFails ? 500 : 200;
      return res.end('{}');
    }
    if (req.url === '/rzp/orders') { n += 1; return res.end(JSON.stringify({ id: `order_${n}`, amount: JSON.parse(body).amount })); }
    const id = req.url.replace('/rzp/payments/', '');
    res.statusCode = gateway[id] ? 200 : 404;
    return res.end(JSON.stringify(gateway[id] || {}));
  });
  const stubPort = await listen(stub);
  process.env.RAZORPAY_API_BASE = `http://127.0.0.1:${stubPort}/rzp`;
  process.env.STUB_URL = `http://127.0.0.1:${stubPort}`;

  env = require('../src/config/env');
  db = require('../src/config/db');
  server = http.createServer(require('../src/server')());
  base = `http://127.0.0.1:${await listen(server)}/api/v1`;
});

test.after(async () => {
  server.close();
  stub.close();
  await db.close();
});

async function call(method, url, { token, body, raw, headers = {}, cookie } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body || raw ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
const ok = async (promise, status = 200) => {
  const r = await promise;
  assert.equal(r.status, status, JSON.stringify(r.data));
  return r.data;
};
const lastCode = (email) => {
  const { outbox } = require('../src/services/mailService');
  return [...outbox].reverse().find((m) => m.to === email && /code is/.test(m.text)).text.match(/\d{6}/)[0];
};
const ajax = { 'X-Requested-With': 'OneOrder' };

const signup = (email, name) => ({
  restaurantName: name, ownerName: 'Asha Rao', email, mobile: '9876543210', password: 'Str0ngPassword!',
  address: '1 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', outletCount: 1,
});

async function newOwner(email, name) {
  await ok(call('POST', '/auth/register', { body: signup(email, name) }), 201);
  await ok(call('POST', '/auth/verify-email', { body: { email, code: lastCode(email) } }));
  return login(email);
}
async function login(email, password = 'Str0ngPassword!') {
  const r = await call('POST', '/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { token: r.data.accessToken, user: r.data.user, cookie: r.headers.get('set-cookie').split(';')[0] };
}

const ctx = {};

test('registration requires email verification', async () => {
  await ok(call('POST', '/auth/register', { body: signup('a@example.com', 'Alpha Kitchen') }), 201);
  await ok(call('POST', '/auth/register', { body: signup('a@example.com', 'Again') }), 409);
  await ok(call('POST', '/auth/login', { body: { email: 'a@example.com', password: 'Str0ngPassword!' } }), 403);
  await ok(call('POST', '/auth/verify-email', { body: { email: 'a@example.com', code: '000000' } }), 400);
  await ok(call('POST', '/auth/verify-email', { body: { email: 'a@example.com', code: lastCode('a@example.com') } }));
  ctx.a = await login('a@example.com');
  assert.equal(ctx.a.user.role, 'owner');
  ctx.b = await newOwner('b@example.com', 'Beta Kitchen');
  await ok(call('POST', '/auth/register', { body: { ...signup('c@example.com', 'x'), password: 'short' } }), 400);
});

test('refresh rotates the cookie and detects reuse', async () => {
  const s = await login('a@example.com');
  await ok(call('POST', '/auth/refresh', { cookie: s.cookie }), 403); // missing CSRF header
  const first = await call('POST', '/auth/refresh', { cookie: s.cookie, headers: ajax });
  assert.equal(first.status, 200);
  const next = first.headers.get('set-cookie').split(';')[0];
  assert.notEqual(next, s.cookie);
  await db.query('UPDATE sessions SET revoked_at = revoked_at - INTERVAL 1 MINUTE WHERE revoked_at IS NOT NULL');
  await ok(call('POST', '/auth/refresh', { cookie: s.cookie, headers: ajax }), 401); // replayed
  await ok(call('POST', '/auth/refresh', { cookie: next, headers: ajax }), 401); // family revoked
});

test('password recovery replaces the password and ends sessions', async () => {
  await ok(call('POST', '/auth/forgot-password', { body: { email: 'nobody@example.com' } }));
  await db.query("DELETE FROM auth_tokens");
  await ok(call('POST', '/auth/forgot-password', { body: { email: 'b@example.com' } }));
  await ok(call('POST', '/auth/reset-password', { body: { email: 'b@example.com', code: lastCode('b@example.com'), password: 'An0therPassword!' } }));
  await ok(call('POST', '/auth/refresh', { cookie: ctx.b.cookie, headers: ajax }), 401);
  ctx.b = await login('b@example.com', 'An0therPassword!');
});

test('branches, plan limits, staff and role permissions', async () => {
  const { token } = ctx.a;
  ctx.branchA = (await ok(call('GET', '/restaurant/branches', { token }))).branches[0].id;
  const branch = { name: 'Second', address: 'x', city: 'y', state: 'z', pincode: '560002' };
  await ok(call('POST', '/restaurant/branches', { token, body: branch }), 402); // Basic allows one
  for (const [role, email] of [['kitchen', 'k@example.com'], ['manager', 'm@example.com']]) {
    await ok(call('POST', '/restaurant/staff', { token, body: { name: role, email, password: 'Str0ngPassword!', role, branchId: ctx.branchA } }), 201);
  }
  ctx.kitchen = await login('k@example.com');
  ctx.manager = await login('m@example.com');
  await ok(call('GET', '/restaurant/staff', { token: ctx.manager.token }), 403);
  await ok(call('GET', '/orders', { token: ctx.kitchen.token }), 403);
  await ok(call('GET', '/analytics/summary', { token: ctx.kitchen.token }), 403);
  await ok(call('GET', '/admin/overview', { token }), 403);
  await ok(call('GET', '/restaurant/profile', {}), 401);
});

test('one restaurant cannot reach another restaurant\'s records', async () => {
  const { token } = ctx.b;
  await ok(call('PUT', `/restaurant/branches/${ctx.branchA}`, { token, body: { name: 'x', address: 'x', city: 'x', state: 'x', pincode: '560001' } }), 404);
  await ok(call('GET', `/menu?branchId=${ctx.branchA}`, { token }), 404);
  await ok(call('POST', '/menu/categories', { token, body: { branchId: ctx.branchA, name: 'Sneaky' } }), 404);
  await ok(call('DELETE', `/restaurant/staff/${ctx.kitchen.user.id}`, { token }), 404);
});

test('menu and inventory', async () => {
  const { token } = ctx.a;
  const cat = await ok(call('POST', '/menu/categories', { token, body: { branchId: ctx.branchA, name: 'Mains' } }), 201);
  const rice = await ok(call('POST', '/inventory', { token, body: { branchId: ctx.branchA, name: 'Rice', unit: 'kg', quantity: 1, minQuantity: 0.5 } }), 201);
  const item = await ok(call('POST', '/menu/items', {
    token,
    body: {
      categoryId: cat.id, name: 'Biryani', price: 250, isVeg: false, variants: [{ name: 'Large', price: 320 }],
      customizations: [{ name: 'Extra raita', extraPrice: 20 }], ingredients: [{ inventoryId: rice.id, quantity: 0.4 }],
    },
  }), 201);
  Object.assign(ctx, { rice: rice.id, item: item.id, category: cat.id });
  await ok(call('POST', `/inventory/${rice.id}/adjust`, { token, body: { change: -5, reason: 'waste' } }), 409);
  await ok(call('PATCH', `/menu/items/${item.id}/availability`, { token: ctx.manager.token, body: { available: true } }));
  await ok(call('DELETE', `/menu/items/${item.id}`, { token: ctx.manager.token }), 403);
  await ok(call('POST', '/menu/categories', { token: ctx.manager.token, body: { branchId: ctx.branchA, name: 'No' } }), 403);
});

test('demo platform: connect, mock order, full status flow with stock', async () => {
  const { token } = ctx.a;
  await ok(call('POST', '/integrations/swiggy/connect', { token, body: { mode: 'live' } }), 501); // never faked
  const conn = await ok(call('POST', '/integrations/swiggy/connect', { token, body: { mode: 'demo', commissionPercent: 20 } }));
  assert.equal(conn.status, 'connected');
  ctx.swiggy = conn.integrationId;
  const made = await ok(call('POST', `/integrations/${ctx.swiggy}/demo-order`, { token, body: {} }), 201);
  let order = (await ok(call('GET', `/orders/${made.id}`, { token }))).order;
  assert.equal(order.is_mock, 1);
  assert.equal(order.status, 'new');
  await ok(call('GET', `/orders/${made.id}`, { token: ctx.b.token }), 404);
  await ok(call('POST', `/orders/${made.id}/ready`, { token }), 409);
  await ok(call('POST', `/orders/${made.id}/accept`, { token: ctx.kitchen.token }), 403);
  const before = (await ok(call('GET', '/inventory', { token }))).items[0].quantity;
  order = (await ok(call('POST', `/orders/${made.id}/accept`, { token: ctx.manager.token }))).order;
  assert.equal(order.status, 'accepted');
  const qty = order.items.reduce((s, i) => s + i.quantity, 0);
  const after = (await ok(call('GET', '/inventory', { token }))).items[0].quantity;
  assert.equal(Number((before - after).toFixed(3)), Number((0.4 * qty).toFixed(3)));
  await ok(call('POST', `/orders/${made.id}/prepare`, { token: ctx.kitchen.token }));
  const kitchenView = (await ok(call('GET', `/orders/${made.id}`, { token: ctx.kitchen.token }))).order;
  assert.equal(kitchenView.total, undefined);
  assert.equal(kitchenView.customer_name, undefined);
  await ok(call('POST', `/orders/${made.id}/ready`, { token: ctx.kitchen.token }));
  order = (await ok(call('POST', `/orders/${made.id}/complete`, { token }))).order;
  assert.equal(order.status, 'completed');
  assert.equal(order.history.length, 5);
  const live = await ok(call('GET', '/orders/live', { token }));
  assert.equal(live.orders.length, 0);
  assert.ok(live.notifications.unread >= 1);
});

async function sendWebhook(payload, { secret = ctx.secret, timestamp = Math.floor(Date.now() / 1000), path = ctx.webhookPath } = {}) {
  const { adapters } = require('../src/integrations');
  const raw = JSON.stringify(payload);
  return call('POST', path.replace('/v1', ''), {
    raw, headers: { 'X-OneOrder-Timestamp': String(timestamp), 'X-OneOrder-Signature': adapters.website.sign(secret, timestamp, raw) },
  });
}
const webOrder = (eventId, orderId, quantity = 1) => ({
  eventId, type: 'order.created',
  data: { orderId, total: 250 * quantity, items: [{ itemId: String(ctx.item), name: 'Biryani', quantity, unitPrice: 250 }] },
});

test('website integration needs approval, then verifies signatures and deduplicates', async () => {
  const { token } = ctx.a;
  const body = { mode: 'sandbox', callbackUrl: `${process.env.STUB_URL}/callback` };
  await ok(call('POST', '/integrations/website/connect', { token, body }), 403);

  const { hashPassword } = require('../src/services/authService');
  await db.query("INSERT INTO users (role_id,name,email,password_hash,email_verified_at) VALUES (1,'Admin','admin@example.com',?,UTC_TIMESTAMP())",
    [await hashPassword('Adm1nPassword!!')]);
  ctx.admin = await login('admin@example.com', 'Adm1nPassword!!');
  const rid = ctx.a.user.restaurantId;
  await ok(call('POST', `/admin/restaurants/${rid}/approve`, { token: ctx.admin.token, body: {} }));

  const conn = await ok(call('POST', '/integrations/website/connect', { token, body }));
  assert.equal(conn.status, 'connected');
  assert.ok(conn.webhookSecret);
  Object.assign(ctx, { secret: conn.webhookSecret, webhookPath: conn.webhookPath, web: conn.integrationId });
  const listed = JSON.stringify(await ok(call('GET', '/integrations', { token })));
  assert.ok(!listed.includes(conn.webhookSecret));
  const stored = await db.one('SELECT encrypted_payload FROM integration_credentials WHERE integration_id=?', [ctx.web]);
  assert.ok(!stored.encrypted_payload.includes(conn.webhookSecret));

  assert.equal((await sendWebhook(webOrder('e1', 'W1'), { secret: 'wrong' })).status, 401);
  assert.equal((await sendWebhook(webOrder('e1', 'W1'), { timestamp: Math.floor(Date.now() / 1000) - 3600 })).status, 401);
  await ok(sendWebhook(webOrder('e1', 'W1')));
  assert.equal((await ok(sendWebhook(webOrder('e1', 'W1')))).duplicate, true);
  await ok(sendWebhook(webOrder('e2', 'W1'))); // new event id, same order
  const rows = await db.query("SELECT * FROM orders WHERE provider_order_id='W1'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].is_mock, 0);
  ctx.order = rows[0].id;
});

test('another delivery app can be added by name, within limits', async () => {
  const { token } = ctx.a;
  const connect = (name, extra) => call('POST', `/integrations/${encodeURIComponent(`app:${name}`)}/connect`, { token, body: { mode: 'demo', ...extra } });
  await ok(connect('Swiggy'), 400);
  await ok(connect('Zomato Gold'), 400);
  await ok(connect('<b>'), 404);

  const added = await ok(connect('EatSure'));
  assert.equal(added.status, 'connected');
  await ok(call('POST', `/integrations/${added.integrationId}/demo-order`, { token, body: {} }), 201);
  const { platforms } = await ok(call('GET', '/integrations', { token }));
  assert.equal(platforms.find((p) => p.provider === 'app:EatSure').label, 'EatSure');
  const { orders } = await ok(call('GET', '/orders?provider=app%3AEatSure', { token }));
  assert.equal(orders.length, 1);
  assert.equal(orders[0].is_mock, 1);

  // Live-style connection uses the same signed webhook as the restaurant website.
  const live = await ok(connect('LocalBites', { mode: 'sandbox', callbackUrl: `${process.env.STUB_URL}/callback` }));
  assert.equal(live.status, 'connected');
  assert.ok(live.webhookSecret && live.webhookPath);
  await ok(sendWebhook(webOrder('o1', 'LB1'), { secret: live.webhookSecret, path: live.webhookPath }));
  assert.equal((await db.one("SELECT provider FROM orders WHERE provider_order_id='LB1'")).provider, 'app:LocalBites');
  // Remove the imported order so later totals are unaffected.
  await db.query("DELETE FROM orders WHERE provider IN ('app:EatSure','app:LocalBites')");
});

test('status only changes when the provider confirms; stock is restored on failure', async () => {
  const { token } = ctx.a;
  await db.query('UPDATE inventory SET quantity=1 WHERE id=?', [ctx.rice]);
  callbackFails = true;
  await ok(call('POST', `/orders/${ctx.order}/accept`, { token }), 502);
  callbackFails = false;
  assert.equal((await db.one('SELECT status FROM orders WHERE id=?', [ctx.order])).status, 'new');
  assert.equal((await db.one('SELECT quantity FROM inventory WHERE id=?', [ctx.rice])).quantity, 1);
  await ok(call('POST', `/orders/${ctx.order}/accept`, { token }));
  assert.equal((await db.one('SELECT quantity FROM inventory WHERE id=?', [ctx.rice])).quantity, 0.6);
  assert.match(callbacks.at(-1).body, /"status":"accepted"/);

  await ok(sendWebhook({ eventId: 'e3', type: 'order.cancelled', data: { orderId: 'W1' } }));
  assert.equal((await db.one('SELECT status FROM orders WHERE id=?', [ctx.order])).status, 'cancelled');
  assert.equal((await db.one('SELECT quantity FROM inventory WHERE id=?', [ctx.rice])).quantity, 1);
});

test('refunds are recorded once and never exceed the total', async () => {
  await ok(sendWebhook({ eventId: 'r1', type: 'order.refunded', data: { orderId: 'W1', amount: 9999 } }));
  assert.equal((await db.one("SELECT refund FROM orders WHERE provider_order_id='W1'")).refund, 250);
});

test('overselling is blocked', async () => {
  await ok(sendWebhook(webOrder('e4', 'W2', 5)));
  const { id } = await db.one("SELECT id FROM orders WHERE provider_order_id='W2'");
  const r = await ok(call('POST', `/orders/${id}/accept`, { token: ctx.a.token }), 409);
  assert.equal(r.error.code, 'INSUFFICIENT_STOCK');
  assert.equal((await db.one('SELECT quantity FROM inventory WHERE id=?', [ctx.rice])).quantity, 1);
});

test('out-of-order events are retried by cron', async () => {
  const r = await ok(sendWebhook({ eventId: 'e5', type: 'order.cancelled', data: { orderId: 'W3' } }));
  assert.equal(r.queued, true);
  await ok(sendWebhook(webOrder('e6', 'W3')));
  await db.query("UPDATE background_jobs SET run_at=UTC_TIMESTAMP() WHERE status='pending'");
  await ok(call('POST', '/cron/run', {}), 401);
  const run = await ok(call('POST', '/cron/run', { headers: { 'X-Cron-Secret': env.cronSecret } }));
  assert.ok(run.processed >= 1);
  assert.equal((await db.one("SELECT status FROM orders WHERE provider_order_id='W3'")).status, 'cancelled');
});

test('failed jobs back off and end up in failed events', async () => {
  const jobs = require('../src/services/jobService');
  assert.deepEqual([1, 2, 3, 20].map(jobs.backoffSeconds), [60, 120, 240, 3600]);
  jobs.register('boom', async () => { throw new Error('nope'); });
  await jobs.enqueue('boom', {}, { maxAttempts: 2 });
  await jobs.runDue();
  await db.query("UPDATE background_jobs SET run_at=UTC_TIMESTAMP() WHERE type='boom'");
  await jobs.runDue();
  assert.equal((await db.one("SELECT status FROM background_jobs WHERE type='boom'")).status, 'failed');
  assert.equal((await db.one("SELECT COUNT(*) AS n FROM failed_events WHERE type='boom'")).n, 1);
});

test('menu sync reports status per provider', async () => {
  const { token } = ctx.a;
  assert.equal((await ok(call('POST', `/menu/sync/${ctx.swiggy}`, { token }))).simulated, true);
  callbackFails = true;
  await ok(call('POST', `/menu/sync/${ctx.web}`, { token }), 502);
  callbackFails = false;
  const menu = await ok(call('GET', '/menu', { token }));
  const statuses = Object.fromEntries(menu.categories[0].items[0].mappings.map((m) => [m.provider, m.sync_status]));
  assert.deepEqual(statuses, { swiggy: 'synced', website: 'failed' });
});

test('analytics separate real and demo orders and export', async () => {
  const { token } = ctx.a;
  const real = await ok(call('GET', '/analytics/summary', { token }));
  assert.equal(real.demoIncluded, false);
  const all = await ok(call('GET', '/analytics/summary?includeDemo=true', { token }));
  assert.ok(all.totalOrders > real.totalOrders);
  assert.ok(all.money.grossOrderValue > 0);
  assert.equal(all.money.commissionIsEstimate, true);
  const csv = await ok(call('GET', '/analytics/export.csv?includeDemo=true', { token }));
  assert.match(csv.toString(), /DEMO-/);
  const pdf = await ok(call('GET', '/analytics/export.pdf', { token }));
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
});

test('billing activates only on a verified payment', async () => {
  const { token } = ctx.a;
  // Cancelling and resuming a trial must not turn it into a paid plan.
  await ok(call('POST', '/billing/cancel', { token }));
  await ok(call('POST', '/billing/resume', { token }));
  assert.equal((await ok(call('GET', '/billing', { token }))).subscription.status, 'trialing');
  const { hmac } = require('../src/utils/crypto');
  const plan = (await ok(call('GET', '/public/plans'))).plans.find((p) => p.code === 'standard');
  const order = await ok(call('POST', '/billing/checkout', { token, body: { planId: plan.id, cycle: 'monthly' } }));
  assert.equal(order.amount, 99900);
  const paymentId = 'pay_1';
  await ok(call('POST', '/billing/verify', { token, body: { orderId: order.orderId, paymentId, signature: 'forged' } }), 400);
  gateway[paymentId] = { id: paymentId, order_id: order.orderId, amount: 100, status: 'captured' };
  const signature = hmac('stubsecret', `${order.orderId}|${paymentId}`);
  await ok(call('POST', '/billing/verify', { token, body: { orderId: order.orderId, paymentId, signature } }), 400); // amount mismatch
  assert.equal((await ok(call('GET', '/billing', { token }))).subscription.status, 'trialing');
  gateway[paymentId].amount = 99900;
  await ok(call('POST', '/billing/verify', { token: ctx.b.token, body: { orderId: order.orderId, paymentId, signature } }), 404);
  await ok(call('POST', '/billing/verify', { token, body: { orderId: order.orderId, paymentId, signature } }));
  const billing = await ok(call('GET', '/billing', { token }));
  assert.equal(billing.subscription.plan_code, 'standard');
  assert.equal(billing.subscription.status, 'active');
  const invoice = await ok(call('GET', `/billing/invoices/${billing.payments[0].id}`, { token }));
  assert.equal(invoice.subarray(0, 4).toString(), '%PDF');
  await ok(call('POST', '/restaurant/branches', { token, body: { name: 'Second', address: 'x', city: 'y', state: 'z', pincode: '560002' } }), 201);
  const basic = billing.plans.find((p) => p.code === 'basic');
  await ok(call('POST', '/billing/downgrade', { token, body: { planId: basic.id } }), 409); // two branches
});

test('payment webhooks are signed, idempotent and handle failures', async () => {
  const { token } = ctx.a;
  const { hmac } = require('../src/utils/crypto');
  const premium = (await ok(call('GET', '/billing', { token }))).plans.find((p) => p.code === 'premium');
  const order = await ok(call('POST', '/billing/checkout', { token, body: { planId: premium.id, cycle: 'monthly' } }));
  assert.equal(order.kind, 'upgrade');
  assert.ok(order.amount <= 50000 && order.amount > 49000); // pro-rated difference
  const send = (event, eventId, signature) => {
    const raw = JSON.stringify(event);
    return call('POST', '/webhooks/razorpay', { raw, headers: { 'X-Razorpay-Signature': signature || hmac('whsecret', raw), 'X-Razorpay-Event-Id': eventId } });
  };
  const event = (type, status) => ({ event: type, payload: { payment: { entity: { id: 'pay_2', order_id: order.orderId, status } } } });
  await ok(send(event('payment.captured', 'captured'), 'evt_0', 'bad'), 401);
  await ok(send(event('payment.failed', 'failed'), 'evt_1'));
  assert.equal((await db.one('SELECT status FROM payments WHERE razorpay_order_id=?', [order.orderId])).status, 'failed');
  const periodBefore = (await db.one('SELECT current_period_end AS e FROM subscriptions WHERE restaurant_id=?', [ctx.a.user.restaurantId])).e;
  await ok(send(event('payment.captured', 'captured'), 'evt_2'));
  assert.equal((await ok(send(event('payment.captured', 'captured'), 'evt_2'))).duplicate, true);
  const sub = (await ok(call('GET', '/billing', { token }))).subscription;
  assert.equal(sub.plan_code, 'premium');
  assert.equal(new Date(sub.current_period_end).getTime(), periodBefore.getTime());
});

test('expired subscriptions block growth but not order handling', async () => {
  const { token } = ctx.a;
  await db.query('UPDATE subscriptions SET current_period_end = UTC_TIMESTAMP() - INTERVAL 10 DAY WHERE restaurant_id=?', [ctx.a.user.restaurantId]);
  await ok(call('POST', '/menu/categories', { token, body: { branchId: ctx.branchA, name: 'Later' } }), 402);
  // Two branches and no outlet mapping: the order is held for retry and the owner is told.
  assert.equal((await ok(sendWebhook(webOrder('e7a', 'W4a')))).queued, true);
  assert.ok((await db.one("SELECT COUNT(*) AS n FROM notifications WHERE type='import_failed'")).n >= 1);
  await ok(call('POST', `/integrations/${ctx.web}/outlets`, { token, body: { branchId: ctx.branchA, externalOutletId: 'OUT1' } }), 201);
  const mapped = webOrder('e7', 'W4');
  mapped.data.outletId = 'OUT1';
  await ok(sendWebhook(mapped));
  const { id } = await db.one("SELECT id FROM orders WHERE provider_order_id='W4'");
  await ok(call('POST', `/orders/${id}/reject`, { token }));
  await db.query('UPDATE subscriptions SET current_period_end = UTC_TIMESTAMP() + INTERVAL 30 DAY WHERE restaurant_id=?', [ctx.a.user.restaurantId]);
});

test('support tickets, admin panel and suspension', async () => {
  const { token } = ctx.a;
  const t = await ok(call('POST', '/support/tickets', { token, body: { subject: 'Help', message: 'Printer' } }), 201);
  await ok(call('GET', `/support/tickets/${t.id}`, { token: ctx.b.token }), 404);
  const admin = ctx.admin.token;
  await ok(call('POST', `/admin/tickets/${t.id}/reply`, { token: admin, body: { message: 'On it' } }));
  assert.equal((await ok(call('GET', `/support/tickets/${t.id}`, { token }))).ticket.messages.length, 2);
  for (const url of ['overview', 'restaurants', 'users', 'integrations', 'payments', 'plans', 'monitoring', 'settings', 'tickets',
    'logs/webhooks', 'logs/api', 'logs/errors', 'logs/audit']) {
    await ok(call('GET', `/admin/${url}`, { token: admin }));
  }
  const failed = (await ok(call('GET', '/admin/monitoring', { token: admin }))).failed[0];
  await ok(call('POST', `/admin/failed-events/${failed.id}/retry`, { token: admin }));
  await ok(call('PUT', '/admin/settings', { token: admin, body: { provider_zomato_enabled: '0' } }));
  await ok(call('POST', '/integrations/zomato/connect', { token, body: { mode: 'demo' } }), 403);
  const csv = await ok(call('GET', '/admin/reports/restaurants', { token: admin }));
  assert.match(csv.toString(), /Alpha Kitchen/);
  await ok(call('POST', `/admin/restaurants/${ctx.a.user.restaurantId}/suspend`, { token: admin, body: { reason: 'test' } }));
  await ok(call('GET', '/orders', { token }), 403);
  assert.equal((await sendWebhook(webOrder('e8', 'W5'))).status, 401);
});

test('website callbacks cannot target private networks in production mode', async () => {
  const { assertPublicUrl, isPrivate } = require('../src/utils/safeHttp');
  env.allowPrivateCallbacks = false;
  for (const url of ['http://example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://169.254.169.254/', 'https://10.1.2.3/']) {
    assert.throws(() => assertPublicUrl(url), url);
  }
  assert.ok(isPrivate('::ffff:192.168.1.1'));
  assert.doesNotThrow(() => assertPublicUrl('https://example.com/hook'));
  env.allowPrivateCallbacks = true;
});

test('repeated wrong passwords lock the account', async () => {
  for (let i = 0; i < 8; i += 1) await ok(call('POST', '/auth/login', { body: { email: 'b@example.com', password: 'wrong' } }), 401);
  await ok(call('POST', '/auth/login', { body: { email: 'b@example.com', password: 'An0therPassword!' } }), 429);
});
