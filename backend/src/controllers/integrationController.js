const s = require('../services/integrationService');
const orders = require('../services/orderService');
const { audit } = require('../services/auditService');

module.exports = {
  async list(req, res) { res.json({ platforms: await s.list(req.tenant.restaurantId) }); },
  async connect(req, res) {
    const out = await s.connect(req.tenant, req.params.provider, req.body);
    await audit(req, `integration.connect.${req.params.provider}`, 'integration', out.integrationId);
    res.json(out);
  },
  async verify(req, res) {
    await s.verify(req.tenant, req.params.id);
    res.json({ message: 'Connection verified' });
  },
  async disconnect(req, res) {
    await s.disconnect(req.tenant, req.params.id);
    await audit(req, 'integration.disconnect', 'integration', req.params.id);
    res.json({ message: 'Disconnected' });
  },
  async addOutlet(req, res) {
    await s.addOutlet(req.tenant, req.params.id, req.body.branchId, req.body.externalOutletId);
    res.status(201).json({ message: 'Outlet mapped' });
  },
  async removeOutlet(req, res) {
    await s.removeOutlet(req.tenant, req.params.id, req.params.outletId);
    res.json({ message: 'Mapping removed' });
  },
  async logs(req, res) { res.json({ logs: await s.logs(req.tenant, req.params.id) }); },
  async demoOrder(req, res) {
    res.status(201).json(await orders.createDemo(req.tenant, req.params.id, req.body.branchId));
  },
};
