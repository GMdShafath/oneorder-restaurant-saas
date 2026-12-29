const analytics = require('../services/analyticsService');
const db = require('../config/db');

module.exports = {
  async summary(req, res) { res.json(await analytics.summary(req.tenant, req.q)); },
  async overview(req, res) {
    const today = analytics.today();
    res.json(await analytics.summary(req.tenant, { ...req.q, from: today, to: today }));
  },
  async csv(req, res) {
    const out = await analytics.csv(req.tenant, req.q);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="oneorder-orders.csv"');
    res.send(`\uFEFF${out}`);
  },
  async pdf(req, res) {
    const r = await db.one('SELECT name FROM restaurants WHERE id=?', [req.tenant.restaurantId]);
    await analytics.pdf(req.tenant, req.q, r.name, res);
  },
};
