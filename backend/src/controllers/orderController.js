const orders = require('../services/orderService');
const notifications = require('../services/notificationService');
const settings = require('../services/settingsService');
const { audit } = require('../services/auditService');

module.exports = {
  async list(req, res) { res.json(await orders.list(req.tenant, req.user, req.q)); },
  async live(req, res) {
    const [active, notes, poll] = await Promise.all([
      orders.active(req.tenant, req.user, req.q), notifications.list(req.tenant), settings.pollInterval(),
    ]);
    res.json({ orders: active, notifications: notes, pollSeconds: poll });
  },
  async readNotifications(req, res) {
    await notifications.markAllRead(req.tenant);
    res.json({ message: 'Marked as read' });
  },
  async get(req, res) { res.json({ order: await orders.get(req.tenant, req.user, req.params.id) }); },
  async act(req, res) {
    const order = await orders.act(req.tenant, req.user, req.params.id, req.params.action);
    await audit(req, `order.${req.params.action}`, 'order', order.id);
    res.json({ order });
  },
};
