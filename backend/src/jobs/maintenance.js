// Time-based housekeeping, run by every cron invocation.
const db = require('../config/db');
const mail = require('../services/mailService');
const jobs = require('../services/jobService');
const settings = require('../services/settingsService');

jobs.register('mail.send', ({ to, subject, text }) => mail.send(to, subject, text));

async function maintenance() {
  await db.query(`UPDATE subscriptions SET status='cancelled' WHERE cancel_at_period_end=1 AND status IN ('trialing','active')
                   AND current_period_end < UTC_TIMESTAMP()`);
  await db.query("UPDATE subscriptions SET status='expired' WHERE status='trialing' AND current_period_end < UTC_TIMESTAMP()");
  // Paid plans get three days of "past due" before expiring.
  await db.query("UPDATE subscriptions SET status='past_due' WHERE status='active' AND current_period_end < UTC_TIMESTAMP()");
  await db.query("UPDATE subscriptions SET status='expired' WHERE status='past_due' AND current_period_end < UTC_TIMESTAMP() - INTERVAL 3 DAY");

  const due = await db.query(
    `SELECT s.id, s.current_period_end, u.email FROM subscriptions s
       JOIN restaurants r ON r.id=s.restaurant_id JOIN users u ON u.id=r.owner_user_id
      WHERE s.status IN ('trialing','active') AND s.cancel_at_period_end=0 AND s.current_period_end BETWEEN UTC_TIMESTAMP() AND UTC_TIMESTAMP() + INTERVAL 3 DAY`);
  for (const s of due) {
    const day = s.current_period_end.toISOString().slice(0, 10);
    // platform_settings doubles as a "already sent" marker so each period is reminded once.
    const marker = await db.query('INSERT IGNORE INTO platform_settings (name,value) VALUES (?,?)', [`remind:${s.id}:${day}`, '1']);
    if (marker.affectedRows) {
      await jobs.enqueue('mail.send', { to: s.email, subject: 'Your OneOrder plan is due for renewal', text: `Your plan ends on ${day}. Renew it from the Subscription page.` });
    }
  }

  await db.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
  await db.query('DELETE FROM auth_tokens WHERE expires_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
  await db.query("DELETE FROM background_jobs WHERE status='done' AND created_at < UTC_TIMESTAMP() - INTERVAL 7 DAY");
  await db.query('DELETE FROM integration_logs WHERE created_at < UTC_TIMESTAMP() - INTERVAL 90 DAY');
  await db.query('DELETE FROM error_logs WHERE created_at < UTC_TIMESTAMP() - INTERVAL 90 DAY');
  await settings.save({ cron_last_run: new Date().toISOString() });
}

module.exports = maintenance;
