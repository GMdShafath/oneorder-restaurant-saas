const billing = require('../services/billingService');
const { audit } = require('../services/auditService');

module.exports = {
  async overview(req, res) { res.json(await billing.overview(req.tenant.restaurantId)); },
  async checkout(req, res) { res.json(await billing.checkout(req.tenant.restaurantId, req.body.planId, req.body.cycle)); },
  async verify(req, res) {
    await billing.verify(req.tenant.restaurantId, req.body);
    await audit(req, 'billing.payment', 'payment');
    res.json({ message: 'Payment confirmed. Your plan is active.' });
  },
  async downgrade(req, res) {
    await billing.downgrade(req.tenant.restaurantId, req.body.planId);
    await audit(req, 'billing.downgrade', 'plan', req.body.planId);
    res.json({ message: 'Plan change saved' });
  },
  async cancel(req, res) {
    await billing.setCancel(req.tenant.restaurantId, true);
    await audit(req, 'billing.cancel', 'subscription');
    res.json({ message: 'Your plan stays active until the period ends' });
  },
  async resume(req, res) {
    await billing.setCancel(req.tenant.restaurantId, false);
    res.json({ message: 'Cancellation removed' });
  },
  async invoice(req, res) { await billing.invoice(req.tenant.restaurantId, req.params.id, res); },
};
