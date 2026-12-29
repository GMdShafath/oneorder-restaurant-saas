const mysql = require('mysql2/promise');
const env = require('./env');

let pool;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...env.db,
      waitForConnections: true,
      timezone: 'Z',
      decimalNumbers: true,
      charset: 'utf8mb4_unicode_ci',
    });
    // Keep CURRENT_TIMESTAMP in UTC regardless of the server's local timezone.
    pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  }
  return pool;
}

const query = async (sql, params = []) => (await getPool().query(sql, params))[0];
const one = async (sql, params) => (await query(sql, params))[0] || null;

/** Runs fn inside a transaction. `tx` has the same query/one helpers. */
async function transaction(fn) {
  const conn = await getPool().getConnection();
  const tx = {
    query: async (sql, params = []) => (await conn.query(sql, params))[0],
    one: async (sql, params) => (await tx.query(sql, params))[0] || null,
  };
  try {
    await conn.beginTransaction();
    const result = await fn(tx);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function close() {
  if (pool) await pool.end();
  pool = undefined;
}

module.exports = { getPool, query, one, transaction, close };
