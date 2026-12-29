const db = require('../config/db');

async function audit(req, action, entity, entityId) {
  await db.query('INSERT INTO audit_logs (user_id, restaurant_id, action, entity, entity_id, ip) VALUES (?,?,?,?,?,?)', [
    req.user?.id || null, req.user?.restaurantId || null, action, entity || null, entityId || null, req.ip || null,
  ]);
}

async function logError(source, err, request) {
  try {
    await db.query('INSERT INTO error_logs (source, message, stack, request) VALUES (?,?,?,?)', [
      source, String(err.message || err).slice(0, 500), String(err.stack || '').slice(0, 4000), request ? request.slice(0, 255) : null,
    ]);
  } catch (e) {
    console.error('Could not write error log:', e.message);
  }
}

module.exports = { audit, logError };
