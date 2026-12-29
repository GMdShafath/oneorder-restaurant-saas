const admin = require('../services/adminService');
const support = require('../services/supportService');
const settings = require('../services/settingsService');
const { audit } = require('../services/auditService');
const { toCsv } = require('../utils/csv');
const { notFound } = require('../utils/errors');

const send = (fn, key) => async (req, res) => res.json({ [key]: await fn(req) });

module.exports = {
  async overview(req, res) { res.json(await admin.overview()); },
  restaurants: send(() => admin.restaurants(), 'restaurants'),
  async restaurantAction(req, res) {
    await admin.restaurantAction(req.params.id, req.params.action, req.body.reason);
    await audit(req, `admin.restaurant.${req.params.action}`, 'restaurant', req.params.id);
    res.json({ message: 'Restaurant updated' });
  },
  users: send(() => admin.users(), 'users'),
  async userStatus(req, res) {
    await admin.setUserStatus(req.user.id, req.params.id, req.body.status);
    await audit(req, `admin.user.${req.body.status}`, 'user', req.params.id);
    res.json({ message: 'User updated' });
  },
  integrations: send(() => admin.integrations(), 'integrations'),
  payments: send(() => admin.payments(), 'payments'),
  plans: send(() => admin.plans(), 'plans'),
  async updatePlan(req, res) {
    await admin.updatePlan(req.params.id, req.body);
    await audit(req, 'admin.plan.update', 'plan', req.params.id);
    res.json({ message: 'Plan saved' });
  },
  async extend(req, res) {
    await admin.extendSubscription(req.params.id, req.body.planId, req.body.days);
    await audit(req, 'admin.subscription.extend', 'restaurant', req.params.id);
    res.json({ message: 'Subscription updated' });
  },
  async monitoring(req, res) { res.json(await admin.monitoring()); },
  async retry(req, res) {
    await admin.retryFailed(req.params.id);
    res.json({ message: 'Queued for retry' });
  },
  logs: send((req) => admin.logs(req.params.kind), 'logs'),
  async settings(req, res) { res.json({ settings: await settings.all() }); },
  async saveSettings(req, res) {
    await settings.save(req.body);
    await audit(req, 'admin.settings.update');
    res.json({ message: 'Settings saved' });
  },
  tickets: send(() => support.list(null), 'tickets'),
  ticket: send((req) => support.get(null, req.params.id), 'ticket'),
  async reply(req, res) {
    await support.reply(null, req.params.id, req.user.id, req.body.message);
    res.json({ message: 'Reply sent' });
  },
  async ticketStatus(req, res) {
    await support.setStatus(req.params.id, req.body.status);
    res.json({ message: 'Ticket updated' });
  },
  async report(req, res) {
    const sources = { restaurants: admin.restaurants, payments: admin.payments, users: admin.users };
    const source = sources[req.params.kind];
    if (!source) throw notFound('Unknown report');
    const rows = await source();
    const headers = rows.length ? Object.keys(rows[0]) : ['empty'];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.kind}.csv"`);
    res.send(toCsv(headers, rows.map((r) => headers.map((h) => r[h]))));
  },
};
