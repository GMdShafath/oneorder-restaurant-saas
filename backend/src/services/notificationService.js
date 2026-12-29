const db = require('../config/db');
const { scope } = require('../models/tenantModel');

const notify = (runner, restaurantId, branchId, type, title, body) => runner.query(
  'INSERT INTO notifications (restaurant_id, branch_id, type, title, body) VALUES (?,?,?,?,?)',
  [restaurantId, branchId, type, title.slice(0, 160), body ? body.slice(0, 255) : null]);

function branchFilter(tenant) {
  return tenant.branchId
    ? { sql: 'restaurant_id=? AND (branch_id=? OR branch_id IS NULL)', params: [tenant.restaurantId, tenant.branchId] }
    : scope(tenant);
}

async function list(tenant) {
  const f = branchFilter(tenant);
  const items = await db.query(`SELECT id, type, title, body, read_at, created_at FROM notifications WHERE ${f.sql} ORDER BY id DESC LIMIT 20`, f.params);
  const unread = await db.one(`SELECT COUNT(*) AS n FROM notifications WHERE ${f.sql} AND read_at IS NULL`, f.params);
  return { items, unread: unread.n };
}

async function markAllRead(tenant) {
  const f = branchFilter(tenant);
  await db.query(`UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE ${f.sql} AND read_at IS NULL`, f.params);
}

module.exports = { notify, list, markAllRead };
