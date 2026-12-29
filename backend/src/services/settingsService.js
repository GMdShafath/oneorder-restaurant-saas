const db = require('../config/db');

async function all() {
  const rows = await db.query("SELECT name, value FROM platform_settings WHERE name NOT LIKE 'remind:%'");
  return Object.fromEntries(rows.map((r) => [r.name, r.value]));
}

async function pollInterval() {
  const row = await db.one("SELECT value FROM platform_settings WHERE name='poll_interval_seconds'");
  return Math.min(Math.max(Number(row?.value) || 10, 5), 120);
}

async function save(values) {
  for (const [name, value] of Object.entries(values)) {
    await db.query('INSERT INTO platform_settings (name,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [name, String(value)]);
  }
}

module.exports = { all, pollInterval, save };
