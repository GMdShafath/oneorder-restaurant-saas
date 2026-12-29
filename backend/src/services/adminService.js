const db = require('../config/db');
const mail = require('./mailService');
const { revokeAll } = require('./authService');
const { bad, notFound } = require('../utils/errors');

async function overview() {
  const totals = await db.one(
    `SELECT (SELECT COUNT(*) FROM restaurants) AS restaurants,
            (SELECT COUNT(*) FROM restaurants WHERE status='pending') AS pending,
            (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM orders WHERE is_mock=0) AS orders,
            (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid') AS revenue,
            (SELECT COUNT(*) FROM subscriptions WHERE status='active') AS active_subscriptions,
            (SELECT COUNT(*) FROM support_tickets WHERE status='open') AS open_tickets,
            (SELECT COUNT(*) FROM failed_events WHERE resolved_at IS NULL) AS failed_events`);
  const monthly = await db.query(
    `SELECT DATE_FORMAT(paid_at,'%Y-%m') AS month, SUM(amount) AS amount FROM payments WHERE status='paid'
      GROUP BY month ORDER BY month DESC LIMIT 12`);
  const lastCron = await db.one("SELECT value FROM platform_settings WHERE name='cron_last_run'");
  return { totals, monthly: monthly.reverse(), cronLastRun: lastCron?.value || null };
}

const restaurants = () => db.query(
  `SELECT r.id,r.name,r.city,r.state,r.status,r.status_reason,r.gst_number,r.fssai_number,r.created_at,
          u.name AS owner_name,u.email,u.mobile,u.email_verified_at,
          p.name AS plan_name,s.status AS subscription_status,s.current_period_end
     FROM restaurants r JOIN users u ON u.id=r.owner_user_id
     LEFT JOIN subscriptions s ON s.restaurant_id=r.id LEFT JOIN subscription_plans p ON p.id=s.plan_id
    ORDER BY (r.status='pending') DESC, r.id DESC LIMIT 500`);

const STATUS = { approve: 'approved', reject: 'rejected', suspend: 'suspended', reactivate: 'approved' };

async function restaurantAction(id, action, reason) {
  const r = await db.one('SELECT r.*, u.email FROM restaurants r JOIN users u ON u.id=r.owner_user_id WHERE r.id=?', [id]);
  if (!r) throw notFound('Restaurant not found');
  const status = STATUS[action];
  if (!status) throw notFound('Unknown action');
  await db.query('UPDATE restaurants SET status=?, status_reason=? WHERE id=?', [status, reason || null, id]);
  if (status === 'suspended' || status === 'rejected') {
    await db.query("UPDATE integrations SET status='disconnected' WHERE restaurant_id=? AND mode<>'demo'", [id]);
  }
  await mail.send(r.email, `Your OneOrder restaurant is ${status}`, `${r.name} is now ${status}.${reason ? `\nReason: ${reason}` : ''}`);
}

const users = () => db.query(
  `SELECT u.id,u.name,u.email,u.mobile,u.status,u.last_login_at,u.created_at,r.name AS role,
          COALESCE(o.name, sr.name) AS restaurant_name
     FROM users u JOIN roles r ON r.id=u.role_id
     LEFT JOIN restaurants o ON o.owner_user_id=u.id
     LEFT JOIN restaurant_staff s ON s.user_id=u.id LEFT JOIN restaurants sr ON sr.id=s.restaurant_id
    ORDER BY u.id DESC LIMIT 500`);

async function setUserStatus(actingId, id, status) {
  if (Number(id) === actingId) throw bad('You cannot change your own status');
  const r = await db.query('UPDATE users SET status=? WHERE id=?', [status, id]);
  if (!r.affectedRows) throw notFound('User not found');
  if (status !== 'active') await revokeAll(id);
}

const integrations = () => db.query(
  `SELECT i.id,i.provider,i.mode,i.status,i.last_sync_at,i.last_request_at,i.last_error,r.name AS restaurant_name
     FROM integrations i JOIN restaurants r ON r.id=i.restaurant_id ORDER BY (i.status='error') DESC, i.id DESC LIMIT 500`);

const payments = () => db.query(
  `SELECT y.id,y.amount,y.status,y.billing_cycle,y.invoice_number,y.razorpay_order_id,y.razorpay_payment_id,y.failure_reason,
          y.created_at,y.paid_at,r.name AS restaurant_name,p.name AS plan_name
     FROM payments y JOIN restaurants r ON r.id=y.restaurant_id JOIN subscription_plans p ON p.id=y.plan_id ORDER BY y.id DESC LIMIT 500`);

const plans = () => db.query('SELECT * FROM subscription_plans ORDER BY sort_order');
const updatePlan = (id, p) => db.query(
  `UPDATE subscription_plans SET name=?,price_monthly=?,price_annual=?,max_branches=?,max_staff=?,trial_days=?,is_active=? WHERE id=?`,
  [p.name, p.priceMonthly, p.priceAnnual, p.maxBranches, p.maxStaff, p.trialDays, p.isActive ? 1 : 0, id]);

/** Manual grant, e.g. for offline payment or a goodwill extension. */
async function extendSubscription(restaurantId, planId, days) {
  const plan = await db.one('SELECT id FROM subscription_plans WHERE id=?', [planId]);
  if (!plan) throw notFound('Plan not found');
  const r = await db.query(
    `UPDATE subscriptions SET plan_id=?, pending_plan_id=NULL, status='active', cancel_at_period_end=0,
            current_period_end=GREATEST(current_period_end, UTC_TIMESTAMP()) + INTERVAL ? DAY WHERE restaurant_id=?`,
    [planId, days, restaurantId]);
  if (!r.affectedRows) throw notFound('Subscription not found');
}

async function monitoring() {
  const api = await db.query(
    `SELECT i.provider, l.direction, COUNT(*) AS requests, SUM(l.success=0) AS failures, ROUND(AVG(l.duration_ms)) AS avg_ms
       FROM integration_logs l JOIN integrations i ON i.id=l.integration_id
      WHERE l.created_at > UTC_TIMESTAMP() - INTERVAL 24 HOUR GROUP BY i.provider, l.direction`);
  const jobsByStatus = await db.query('SELECT status, COUNT(*) AS count FROM background_jobs GROUP BY status');
  const failed = await db.query('SELECT id,job_id,type,error,created_at,resolved_at FROM failed_events ORDER BY id DESC LIMIT 100');
  return { api, jobs: jobsByStatus, failed };
}

async function retryFailed(id) {
  const f = await db.one('SELECT * FROM failed_events WHERE id=? AND resolved_at IS NULL', [id]);
  if (!f) throw notFound('Failed event not found');
  await db.query("UPDATE background_jobs SET status='pending', attempts=0, run_at=UTC_TIMESTAMP(), last_error=NULL WHERE id=?", [f.job_id]);
  await db.query('UPDATE failed_events SET resolved_at=UTC_TIMESTAMP() WHERE id=?', [id]);
}

const LOGS = {
  webhooks: 'SELECT id,source,event_id,event_type,status,error,received_at FROM webhook_events ORDER BY id DESC LIMIT 200',
  api: `SELECT l.id,i.provider,r.name AS restaurant_name,l.direction,l.action,l.success,l.http_status,l.duration_ms,l.message,l.created_at
          FROM integration_logs l JOIN integrations i ON i.id=l.integration_id JOIN restaurants r ON r.id=i.restaurant_id ORDER BY l.id DESC LIMIT 200`,
  errors: 'SELECT id,source,message,request,created_at FROM error_logs ORDER BY id DESC LIMIT 200',
  audit: `SELECT a.id,u.email AS user_email,a.action,a.entity,a.entity_id,a.ip,a.created_at FROM audit_logs a
            LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200`,
};
const logs = (kind) => {
  if (!LOGS[kind]) throw notFound('Unknown log');
  return db.query(LOGS[kind]);
};

module.exports = {
  overview, restaurants, restaurantAction, users, setUserStatus, integrations, payments, plans, updatePlan,
  extendSubscription, monitoring, retryFailed, logs,
};
