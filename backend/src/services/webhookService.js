const db = require('../config/db');
const orders = require('./orderService');
const integrations = require('./integrationService');
const jobs = require('./jobService');
const { notify } = require('./notificationService');
const { adapters } = require('../integrations');
const { z, text, money } = require('../middleware/validate');
const { unauthorized, bad } = require('../utils/errors');

const orderSchema = z.object({
  orderId: text(100),
  outletId: z.string().max(100).optional(),
  customer: z.object({ name: z.string().max(120).optional(), phone: z.string().max(30).optional() }).optional(),
  notes: z.string().max(500).optional(),
  placedAt: z.iso.datetime({ offset: true }).optional(),
  total: money,
  commission: money.optional(),
  payout: money.optional(),
  items: z.array(z.object({
    itemId: z.coerce.string().max(100).optional(),
    name: text(160),
    quantity: z.number().int().min(1).max(999),
    unitPrice: money,
    notes: z.string().max(255).optional(),
  })).min(1).max(100),
});
const eventSchema = z.object({
  eventId: text(120),
  type: z.enum(['order.created', 'order.cancelled', 'order.refunded']),
  data: z.object({ orderId: text(100) }).passthrough(),
});

async function dispatch(integration, event) {
  if (event.type === 'order.cancelled') return orders.cancelFromProvider(integration, event.data.orderId);
  if (event.type === 'order.refunded') {
    const amount = money.safeParse(event.data.amount);
    if (!amount.success) throw bad('Refund amount is required');
    return orders.refundFromProvider(integration, event.data.orderId, amount.data);
  }
  const parsed = orderSchema.safeParse(event.data);
  if (!parsed.success) throw bad(`Invalid order: ${parsed.error.issues[0].path.join('.')} ${parsed.error.issues[0].message}`);
  return orders.ingest(integration, parsed.data);
}

async function mark(rowId, error) {
  await db.query('UPDATE webhook_events SET status=?, error=?, processed_at=UTC_TIMESTAMP() WHERE id=?',
    [error ? 'failed' : 'processed', error ? String(error).slice(0, 500) : null, rowId]);
}

async function processStored(rowId) {
  const row = await db.one('SELECT * FROM webhook_events WHERE id=?', [rowId]);
  if (!row || row.status === 'processed') return;
  const integration = await db.one('SELECT * FROM integrations WHERE id=?', [row.scope_id]);
  if (!integration) return;
  try {
    await dispatch(integration, JSON.parse(row.payload));
    await mark(rowId);
  } catch (e) {
    await mark(rowId, e.message);
    throw e;
  }
}

jobs.register('webhook.process', ({ webhookEventId }) => processStored(webhookEventId));

async function receiveWebsite(publicKey, headers, rawBody) {
  const integration = await db.one("SELECT * FROM integrations WHERE public_key=? AND (provider='website' OR provider LIKE 'app:%')", [publicKey]);
  // Same response for unknown key and bad signature.
  if (!integration || integration.mode === 'demo' || integration.status === 'disconnected') throw unauthorized('Invalid signature');
  const ctx = await integrations.context(integration.id);
  if (!ctx.credentials || !Buffer.isBuffer(rawBody) || !adapters.website.verifySignature(ctx.credentials.webhookSecret, headers, rawBody)) {
    throw unauthorized('Invalid signature');
  }
  let json;
  try { json = JSON.parse(rawBody.toString('utf8')); } catch { throw bad('Invalid JSON'); }
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) throw bad('Body must contain eventId, type and data.orderId');
  const event = parsed.data;

  let rowId;
  try {
    const r = await db.query('INSERT INTO webhook_events (source,scope_id,event_id,event_type,payload) VALUES (?,?,?,?,?)',
      ['website', integration.id, event.eventId, event.type, JSON.stringify(event)]);
    rowId = r.insertId;
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return { duplicate: true };
    throw e;
  }
  await db.query('INSERT INTO integration_logs (integration_id,direction,action,success) VALUES (?,?,?,1)', [integration.id, 'inbound', event.type]);
  await db.query('UPDATE integrations SET last_sync_at=UTC_TIMESTAMP() WHERE id=?', [integration.id]);
  try {
    await processStored(rowId);
    return { accepted: true };
  } catch (e) {
    // Stored safely; cron retries with backoff.
    if (event.type === 'order.created') {
      await notify(db, integration.restaurant_id, null, 'import_failed', 'An incoming order could not be imported', e.message);
    }
    await jobs.enqueue('webhook.process', { webhookEventId: rowId }, { dedupeKey: `webhook:${rowId}`, delaySeconds: 30 });
    return { accepted: true, queued: true };
  }
}

module.exports = { receiveWebsite, processStored };
