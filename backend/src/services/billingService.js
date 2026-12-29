const PDFDocument = require('pdfkit');
const db = require('../config/db');
const env = require('../config/env');
const jobs = require('./jobService');
const mail = require('./mailService');
const { hmac, safeEqual, sha256 } = require('../utils/crypto');
const { AppError, bad, notFound, unauthorized, conflict } = require('../utils/errors');

const configured = () => !!(env.razorpay.keyId && env.razorpay.keySecret);
const priceOf = (plan, cycle) => Number(cycle === 'annual' ? plan.price_annual : plan.price_monthly);
const addPeriod = (date, cycle) => {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + (cycle === 'annual' ? 12 : 1));
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 Jan + 1 month = end of Feb
  return d;
};

async function razorpay(path, options = {}) {
  if (!configured()) throw new AppError(503, 'Online payments are not configured yet. Please contact support.', 'NOT_CONFIGURED');
  let res;
  try {
    res = await fetch(`${env.razorpay.apiBase}${path}`, {
      ...options,
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new AppError(502, 'The payment gateway did not respond. Please try again.', 'GATEWAY_ERROR');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(502, body.error?.description || 'The payment gateway rejected the request', 'GATEWAY_ERROR');
  return body;
}

const subscription = (restaurantId, runner = db, lock = '') => runner.one(
  `SELECT s.*, p.code AS plan_code, p.name AS plan_name, p.price_monthly, p.price_annual, p.max_branches, p.max_staff
     FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.restaurant_id=?${lock}`, [restaurantId]);

const plans = () => db.query('SELECT * FROM subscription_plans WHERE is_active=1 ORDER BY sort_order');

async function overview(restaurantId) {
  return {
    configured: configured(),
    subscription: await subscription(restaurantId),
    plans: await plans(),
    payments: await db.query(
      `SELECT y.id,y.amount,y.status,y.billing_cycle,y.invoice_number,y.failure_reason,y.paid_at,y.created_at,p.name AS plan_name
         FROM payments y JOIN subscription_plans p ON p.id=y.plan_id WHERE y.restaurant_id=? ORDER BY y.id DESC LIMIT 100`, [restaurantId]),
  };
}

async function assertFits(restaurantId, plan) {
  const used = await db.one(
    `SELECT (SELECT COUNT(*) FROM restaurant_branches WHERE restaurant_id=?) AS branches,
            (SELECT COUNT(*) FROM restaurant_staff WHERE restaurant_id=?) AS staff`, [restaurantId, restaurantId]);
  if (used.branches > plan.max_branches || used.staff > plan.max_staff) {
    throw conflict(`${plan.name} allows ${plan.max_branches} branch(es) and ${plan.max_staff} staff. Reduce usage first.`, 'PLAN_LIMIT');
  }
}

const paidAndCurrent = (sub) => sub.status === 'active' && sub.current_period_end > new Date();

/** Price for moving to a plan now. An upgrade mid-period costs the pro-rated difference. */
function quote(sub, plan, cycle) {
  if (paidAndCurrent(sub) && plan.id !== sub.plan_id && priceOf(plan, sub.billing_cycle) > priceOf(sub, sub.billing_cycle)) {
    if (cycle !== sub.billing_cycle) throw bad(`Upgrade on your current ${sub.billing_cycle} cycle; you can change cycle at renewal.`);
    const remaining = (sub.current_period_end - Date.now()) / (sub.current_period_end - sub.current_period_start);
    const difference = priceOf(plan, cycle) - priceOf(sub, cycle);
    return { kind: 'upgrade', amount: Math.max(1, Math.round(difference * Math.min(1, remaining) * 100) / 100) };
  }
  if (paidAndCurrent(sub) && plan.id !== sub.plan_id && sub.current_period_end - Date.now() > 7 * 86400000) {
    throw conflict('To move to a lower plan, schedule a downgrade. It applies when the current period ends.', 'USE_DOWNGRADE');
  }
  return { kind: 'period', amount: priceOf(plan, cycle) };
}

async function checkout(restaurantId, planId, cycle) {
  const sub = await subscription(restaurantId);
  const plan = await db.one('SELECT * FROM subscription_plans WHERE id=? AND is_active=1', [planId]);
  if (!plan) throw notFound('Plan not found');
  await assertFits(restaurantId, plan);
  const { kind, amount } = quote(sub, plan, cycle);
  const order = await razorpay('/orders', {
    method: 'POST',
    body: JSON.stringify({ amount: Math.round(amount * 100), currency: 'INR', receipt: `oo_${restaurantId}_${Date.now()}`, notes: { restaurantId: String(restaurantId) } }),
  });
  await db.query('INSERT INTO payments (restaurant_id,plan_id,billing_cycle,amount,razorpay_order_id) VALUES (?,?,?,?,?)',
    [restaurantId, plan.id, cycle, amount, order.id]);
  return { keyId: env.razorpay.keyId, orderId: order.id, amount: order.amount, currency: 'INR', planName: plan.name, kind };
}

/** Grants the subscription for a confirmed payment. Safe to call repeatedly. */
async function activate(razorpayOrderId, razorpayPaymentId) {
  return db.transaction(async (tx) => {
    const payment = await tx.one('SELECT * FROM payments WHERE razorpay_order_id=? FOR UPDATE', [razorpayOrderId]);
    if (!payment) throw notFound('Payment not found');
    if (payment.status === 'paid') return payment.id;
    const sub = await subscription(payment.restaurant_id, tx, ' FOR UPDATE');
    const plan = await tx.one('SELECT * FROM subscription_plans WHERE id=?', [payment.plan_id]);
    const invoice = `OO-${new Date().getUTCFullYear()}-${String(payment.id).padStart(6, '0')}`;
    await tx.query(
      "UPDATE payments SET status='paid', razorpay_payment_id=?, invoice_number=?, paid_at=UTC_TIMESTAMP(), failure_reason=NULL WHERE id=?",
      [razorpayPaymentId, invoice, payment.id]);

    const upgrade = paidAndCurrent(sub) && plan.id !== sub.plan_id && payment.amount < priceOf(plan, payment.billing_cycle);
    if (upgrade) {
      // Pro-rated upgrades change the plan but never extend the period.
      await tx.query("UPDATE subscriptions SET plan_id=?, pending_plan_id=NULL, status='active', cancel_at_period_end=0 WHERE id=?", [plan.id, sub.id]);
    } else {
      const moreExpensive = priceOf(plan, payment.billing_cycle) > priceOf(sub, payment.billing_cycle);
      const start = paidAndCurrent(sub) && !moreExpensive ? sub.current_period_end : new Date();
      await tx.query(
        `UPDATE subscriptions SET plan_id=?, pending_plan_id=NULL, billing_cycle=?, status='active', cancel_at_period_end=0,
                current_period_start=?, current_period_end=? WHERE id=?`,
        [plan.id, payment.billing_cycle, start, addPeriod(start, payment.billing_cycle), sub.id]);
    }
    return payment.id;
  });
}

/** Browser callback: trusted only after the signature AND the gateway both confirm it. */
async function verify(restaurantId, { orderId, paymentId, signature }) {
  const payment = await db.one('SELECT * FROM payments WHERE razorpay_order_id=? AND restaurant_id=?', [orderId, restaurantId]);
  if (!payment) throw notFound('Payment not found');
  if (!configured() || !safeEqual(signature, hmac(env.razorpay.keySecret, `${orderId}|${paymentId}`))) throw bad('Payment signature is invalid', 'BAD_SIGNATURE');
  let remote = await razorpay(`/payments/${encodeURIComponent(paymentId)}`);
  const expected = Math.round(payment.amount * 100);
  if (remote.order_id !== orderId || remote.amount !== expected) throw bad('Payment does not match the order', 'MISMATCH');
  if (remote.status === 'authorized') {
    remote = await razorpay(`/payments/${encodeURIComponent(paymentId)}/capture`, { method: 'POST', body: JSON.stringify({ amount: expected, currency: 'INR' }) });
  }
  if (remote.status !== 'captured') throw bad(`Payment is ${remote.status}; the plan activates once it is captured`, 'NOT_CAPTURED');
  await activate(orderId, paymentId);
}

async function markFailed(orderId, reason) {
  const r = await db.query("UPDATE payments SET status='failed', failure_reason=? WHERE razorpay_order_id=? AND status<>'paid'",
    [String(reason || 'Payment failed').slice(0, 255), orderId]);
  if (!r.affectedRows) return;
  const owner = await db.one(
    `SELECT u.email FROM payments y JOIN restaurants r ON r.id=y.restaurant_id JOIN users u ON u.id=r.owner_user_id WHERE y.razorpay_order_id=?`, [orderId]);
  if (owner) await mail.send(owner.email, 'Your OneOrder payment failed', 'Your subscription payment did not go through. You can retry it from the Subscription page.');
}

async function webhook(headers, rawBody) {
  if (!env.razorpay.webhookSecret || !Buffer.isBuffer(rawBody)
      || !safeEqual(headers['x-razorpay-signature'] || '', hmac(env.razorpay.webhookSecret, rawBody))) {
    throw unauthorized('Invalid signature');
  }
  const event = JSON.parse(rawBody.toString('utf8'));
  const eventId = String(headers['x-razorpay-event-id'] || sha256(rawBody)).slice(0, 120);
  await db.query('INSERT IGNORE INTO webhook_events (source,scope_id,event_id,event_type,payload) VALUES (?,0,?,?,?)',
    ['razorpay', eventId, String(event.event).slice(0, 60), rawBody.toString('utf8')]);
  const row = await db.one("SELECT * FROM webhook_events WHERE source='razorpay' AND scope_id=0 AND event_id=?", [eventId]);
  if (row.status === 'processed') return { duplicate: true };
  try {
    await processStored(row.id);
  } catch (e) {
    await jobs.enqueue('razorpay.process', { id: row.id }, { dedupeKey: `razorpay:${row.id}`, delaySeconds: 30 });
  }
  return { accepted: true };
}

async function processStored(id) {
  const row = await db.one('SELECT * FROM webhook_events WHERE id=?', [id]);
  if (!row || row.status === 'processed') return;
  const event = JSON.parse(row.payload);
  const entity = event.payload?.payment?.entity;
  try {
    if (entity?.order_id && await db.one('SELECT id FROM payments WHERE razorpay_order_id=?', [entity.order_id])) {
      if ((event.event === 'payment.captured' || event.event === 'order.paid') && entity.status === 'captured') {
        await activate(entity.order_id, entity.id);
      } else if (event.event === 'payment.failed') {
        await markFailed(entity.order_id, entity.error_description);
      }
    }
    await db.query("UPDATE webhook_events SET status='processed', processed_at=UTC_TIMESTAMP(), error=NULL WHERE id=?", [id]);
  } catch (e) {
    await db.query("UPDATE webhook_events SET status='failed', error=? WHERE id=?", [e.message.slice(0, 500), id]);
    throw e;
  }
}
jobs.register('razorpay.process', ({ id }) => processStored(id));

async function downgrade(restaurantId, planId) {
  const sub = await subscription(restaurantId);
  const plan = await db.one('SELECT * FROM subscription_plans WHERE id=? AND is_active=1', [planId]);
  if (!plan) throw notFound('Plan not found');
  if (priceOf(plan, sub.billing_cycle) >= priceOf(sub, sub.billing_cycle)) throw bad('Choose a lower plan to downgrade');
  await assertFits(restaurantId, plan);
  // Trials have no paid period to protect, so they switch immediately.
  if (sub.status === 'trialing') await db.query('UPDATE subscriptions SET plan_id=?, pending_plan_id=NULL WHERE id=?', [plan.id, sub.id]);
  else await db.query('UPDATE subscriptions SET pending_plan_id=? WHERE id=?', [plan.id, sub.id]);
}

/** Cancelling only stops renewal; a trial stays a trial and a paid period stays paid. */
async function setCancel(restaurantId, cancel) {
  const sub = await subscription(restaurantId);
  if (!['trialing', 'active'].includes(sub.status) || sub.current_period_end <= new Date()) {
    throw conflict('There is no running subscription to change');
  }
  await db.query('UPDATE subscriptions SET cancel_at_period_end=? WHERE id=?', [cancel ? 1 : 0, sub.id]);
}

async function invoice(restaurantId, paymentId, res) {
  const p = await db.one(
    `SELECT y.*, p.name AS plan_name, r.name, r.address, r.city, r.state, r.pincode, r.gst_number
       FROM payments y JOIN subscription_plans p ON p.id=y.plan_id JOIN restaurants r ON r.id=y.restaurant_id
      WHERE y.id=? AND y.restaurant_id=? AND y.status='paid'`, [paymentId, restaurantId]);
  if (!p) throw notFound('Invoice not found');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${p.invoice_number}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  doc.pipe(res);
  doc.fontSize(20).text('OneOrder').fontSize(12).text('Payment invoice').moveDown();
  doc.fontSize(10).text(`Invoice: ${p.invoice_number}`).text(`Paid on: ${p.paid_at.toISOString().slice(0, 10)}`)
    .text(`Payment reference: ${p.razorpay_payment_id}`).moveDown();
  doc.text('Billed to:').text(p.name).text(`${p.address}, ${p.city}, ${p.state} ${p.pincode}`);
  if (p.gst_number) doc.text(`GSTIN: ${p.gst_number}`);
  doc.moveDown().fontSize(12).text(`${p.plan_name} plan (${p.billing_cycle}): Rs ${p.amount.toFixed(2)}`);
  doc.end();
}

module.exports = {
  configured, plans, overview, checkout, verify, webhook, activate, downgrade, setCancel, invoice, quote, addPeriod,
};
