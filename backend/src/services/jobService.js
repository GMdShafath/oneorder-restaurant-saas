// MySQL-backed job queue drained by cPanel Cron (cron/worker.js).
const db = require('../config/db');
const env = require('../config/env');
const { randomToken } = require('../utils/crypto');

const handlers = {};
const register = (type, fn) => { handlers[type] = fn; };

async function enqueue(type, payload, { dedupeKey = null, delaySeconds = 0, maxAttempts = 6 } = {}) {
  await db.query(
    'INSERT IGNORE INTO background_jobs (type,payload,dedupe_key,max_attempts,run_at) VALUES (?,?,?,?, UTC_TIMESTAMP() + INTERVAL ? SECOND)',
    [type, JSON.stringify(payload), dedupeKey, maxAttempts, delaySeconds]);
}

const backoffSeconds = (attempt) => Math.min(60 * 2 ** (attempt - 1), 3600);

async function runOne() {
  const lock = randomToken(16);
  const claimed = await db.query(
    `UPDATE background_jobs SET status='running', locked_by=?, locked_at=UTC_TIMESTAMP(), attempts=attempts+1
      WHERE status='pending' AND run_at <= UTC_TIMESTAMP() ORDER BY run_at, id LIMIT 1`, [lock]);
  if (!claimed.affectedRows) return false;
  const job = await db.one("SELECT * FROM background_jobs WHERE locked_by=? AND status='running'", [lock]);
  const started = Date.now();
  let error = null;
  try {
    if (!handlers[job.type]) throw new Error(`No handler for job type ${job.type}`);
    await handlers[job.type](JSON.parse(job.payload));
  } catch (e) {
    error = String(e.message).slice(0, 500);
  }
  await db.query('INSERT INTO job_attempts (job_id,attempt,success,error,duration_ms) VALUES (?,?,?,?,?)',
    [job.id, job.attempts, error ? 0 : 1, error, Date.now() - started]);
  if (!error) {
    await db.query("UPDATE background_jobs SET status='done', dedupe_key=NULL, locked_by=NULL, last_error=NULL WHERE id=?", [job.id]);
  } else if (job.attempts >= job.max_attempts) {
    await db.query("UPDATE background_jobs SET status='failed', dedupe_key=NULL, locked_by=NULL, last_error=? WHERE id=?", [error, job.id]);
    await db.query('INSERT INTO failed_events (job_id,type,payload,error) VALUES (?,?,?,?)', [job.id, job.type, job.payload, error]);
  } else {
    await db.query(
      "UPDATE background_jobs SET status='pending', locked_by=NULL, last_error=?, run_at=UTC_TIMESTAMP() + INTERVAL ? SECOND WHERE id=?",
      [error, backoffSeconds(job.attempts), job.id]);
  }
  return true;
}

/** Processes due jobs within a time budget. A MySQL named lock prevents overlapping cron runs. */
async function runDue({ budgetMs = 45000, maintenance } = {}) {
  const conn = await db.getPool().getConnection();
  const name = `oneorder:${env.db.database}`.slice(0, 64); // lock names are server-wide
  try {
    const [[row]] = await conn.query('SELECT GET_LOCK(?, 0) AS ok', [name]);
    if (!row.ok) return { skipped: true, processed: 0 };
    try {
      await db.query("UPDATE background_jobs SET status='pending', locked_by=NULL WHERE status='running' AND locked_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE");
      if (maintenance) await maintenance();
      const deadline = Date.now() + budgetMs;
      let processed = 0;
      while (Date.now() < deadline && (await runOne())) processed += 1;
      return { skipped: false, processed };
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [name]);
    }
  } finally {
    conn.release();
  }
}

module.exports = { register, enqueue, runDue, backoffSeconds };
