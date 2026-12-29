const db = require('../config/db');
const { adapters, adapterFor, isOtherApp, usesWebhook, PROVIDERS } = require('../integrations');

const MAX_OTHER_APPS = 10;
const settingKey = (provider) => (isOtherApp(provider) ? 'other' : provider);
const { encrypt, decrypt, randomToken } = require('../utils/crypto');
const { assertPublicUrl } = require('../utils/safeHttp');
const { ownedBranch } = require('../models/tenantModel');
const { bad, notFound, forbidden, conflict } = require('../utils/errors');

async function context(integrationId) {
  const integration = await db.one('SELECT * FROM integrations WHERE id=?', [integrationId]);
  if (!integration) throw notFound('Integration not found');
  const row = await db.one('SELECT encrypted_payload FROM integration_credentials WHERE integration_id=?', [integrationId]);
  return { integration, credentials: row ? decrypt(row.encrypted_payload) : null };
}

/** Calls an adapter method and records the outcome for health monitoring. */
async function call(ctx, action, fn) {
  const started = Date.now();
  const adapter = adapterFor(ctx.integration.provider);
  const record = async (ok, http, message) => {
    await db.query('INSERT INTO integration_logs (integration_id,direction,action,success,http_status,duration_ms,message) VALUES (?,?,?,?,?,?,?)',
      [ctx.integration.id, 'outbound', action, ok ? 1 : 0, http || null, Date.now() - started, message ? message.slice(0, 500) : null]);
    await db.query(
      `UPDATE integrations SET last_request_at=UTC_TIMESTAMP(), last_error=?, last_sync_at=IF(?, UTC_TIMESTAMP(), last_sync_at) WHERE id=?`,
      [ok ? null : (message || 'Request failed').slice(0, 500), ok ? 1 : 0, ctx.integration.id]);
  };
  try {
    const result = await fn(adapter);
    await record(true, result.httpStatus);
    return result;
  } catch (e) {
    await record(false, null, e.message);
    throw e;
  }
}

async function enabledProviders() {
  const rows = await db.query("SELECT name, value FROM platform_settings WHERE name LIKE 'provider\\_%\\_enabled'");
  return new Set(rows.filter((r) => r.value === '1').map((r) => r.name.split('_')[1]));
}

async function list(restaurantId) {
  const rows = await db.query(
    `SELECT id, provider, mode, status, public_key, commission_percent, last_sync_at, last_request_at, last_error
       FROM integrations WHERE restaurant_id=?`, [restaurantId]);
  const outlets = await db.query(
    `SELECT o.id, o.integration_id, o.branch_id, o.external_outlet_id, b.name AS branch_name
       FROM provider_outlets o JOIN integrations i ON i.id=o.integration_id JOIN restaurant_branches b ON b.id=o.branch_id
      WHERE i.restaurant_id=?`, [restaurantId]);
  const enabled = await enabledProviders();
  const added = rows.map((r) => r.provider).filter(isOtherApp).sort();
  return [...PROVIDERS, ...added].map((p) => {
    const row = rows.find((r) => r.provider === p);
    const a = adapterFor(p);
    return {
      provider: p, label: a.label, modes: a.modes, partnerNote: a.partnerNote, enabled: enabled.has(settingKey(p)),
      connection: row ? { ...row, outlets: outlets.filter((o) => o.integration_id === row.id) } : null,
    };
  });
}

async function connect(tenant, provider, { mode, callbackUrl, commissionPercent }) {
  const adapter = adapterFor(provider);
  if (!adapter) throw notFound('Unknown provider. App names use 2 to 40 letters and numbers.');
  if (isOtherApp(provider)) {
    // A listed platform must not be re-added by name, where it would skip partner approval.
    const compact = adapter.label.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (PROVIDERS.some((p) => compact.includes(p))) throw bad('Use the listed platform instead of adding it by name');
    const others = await db.query("SELECT provider FROM integrations WHERE restaurant_id=? AND provider LIKE 'app:%' AND provider<>?", [tenant.restaurantId, provider]);
    if (others.length >= MAX_OTHER_APPS) throw bad(`You can add up to ${MAX_OTHER_APPS} other apps`);
  }
  if (!(await enabledProviders()).has(settingKey(provider))) throw forbidden(`${adapter.label} is currently disabled on OneOrder`);
  if (!adapter.modes.includes(mode)) throw adapter.unavailable();
  if (mode !== 'demo' && tenant.restaurantStatus !== 'approved') {
    throw forbidden('Your restaurant must be approved before using sandbox or live connections');
  }
  let credentials = null;
  if (mode !== 'demo') {
    if (!callbackUrl) throw bad('A callback URL is required');
    try { assertPublicUrl(callbackUrl); } catch (e) { throw bad(`Callback URL: ${e.message}`); }
    credentials = { callbackUrl, webhookSecret: randomToken(32) };
  }

  await db.query(
    `INSERT INTO integrations (restaurant_id,provider,mode,status,public_key,commission_percent) VALUES (?,?,?,'disconnected',?,?)
     ON DUPLICATE KEY UPDATE mode=VALUES(mode), commission_percent=VALUES(commission_percent), status='disconnected', last_error=NULL`,
    [tenant.restaurantId, provider, mode, randomToken(16), commissionPercent]);
  const row = await db.one('SELECT id FROM integrations WHERE restaurant_id=? AND provider=?', [tenant.restaurantId, provider]);
  if (credentials) {
    await db.query(
      'INSERT INTO integration_credentials (integration_id, encrypted_payload) VALUES (?,?) ON DUPLICATE KEY UPDATE encrypted_payload=VALUES(encrypted_payload)',
      [row.id, encrypt(credentials)]);
  } else {
    await db.query('DELETE FROM integration_credentials WHERE integration_id=?', [row.id]);
  }
  const verified = await verify(tenant, row.id).catch((e) => ({ ok: false, message: e.message }));
  const integration = await db.one('SELECT id, public_key, mode, status FROM integrations WHERE id=?', [row.id]);
  return {
    integrationId: row.id, status: integration.status, verified: verified.ok, error: verified.ok ? null : verified.message,
    // The secret is returned once, at connection time, and never again.
    webhookSecret: credentials?.webhookSecret || null,
    webhookPath: usesWebhook(provider) ? `/v1/webhooks/website/${integration.public_key}` : null,
  };
}

async function owned(tenant, integrationId) {
  const row = await db.one('SELECT * FROM integrations WHERE id=? AND restaurant_id=?', [integrationId, tenant.restaurantId]);
  if (!row) throw notFound('Integration not found');
  return row;
}

async function verify(tenant, integrationId) {
  await owned(tenant, integrationId);
  const ctx = await context(integrationId);
  try {
    await call(ctx, 'verify', (a) => a.verifyConnection(ctx));
    await db.query("UPDATE integrations SET status='connected' WHERE id=?", [integrationId]);
    return { ok: true };
  } catch (e) {
    await db.query("UPDATE integrations SET status='error' WHERE id=?", [integrationId]);
    throw e;
  }
}

async function disconnect(tenant, integrationId) {
  await owned(tenant, integrationId);
  await db.query('DELETE FROM integration_credentials WHERE integration_id=?', [integrationId]);
  await db.query("UPDATE integrations SET status='disconnected', last_error=NULL WHERE id=?", [integrationId]);
}

async function addOutlet(tenant, integrationId, branchId, externalOutletId) {
  await owned(tenant, integrationId);
  await ownedBranch(tenant, branchId);
  try {
    await db.query(
      `INSERT INTO provider_outlets (integration_id, branch_id, external_outlet_id) VALUES (?,?,?)`,
      [integrationId, branchId, externalOutletId]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw conflict('That branch or outlet ID is already mapped');
    throw e;
  }
}

async function removeOutlet(tenant, integrationId, outletId) {
  await owned(tenant, integrationId);
  await db.query('DELETE FROM provider_outlets WHERE id=? AND integration_id=?', [outletId, integrationId]);
}

async function logs(tenant, integrationId) {
  await owned(tenant, integrationId);
  return db.query('SELECT id,direction,action,success,http_status,duration_ms,message,created_at FROM integration_logs WHERE integration_id=? ORDER BY id DESC LIMIT 50', [integrationId]);
}

module.exports = { context, call, list, connect, verify, disconnect, addOutlet, removeOutlet, logs, owned, enabledProviders };
