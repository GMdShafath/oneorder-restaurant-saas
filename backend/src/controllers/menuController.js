const menu = require('../services/menuService');
const inventory = require('../services/inventoryService');
const { audit } = require('../services/auditService');

module.exports = {
  async get(req, res) { res.json(await menu.menu(req.tenant, req.q.branchId)); },
  async createCategory(req, res) { res.status(201).json(await menu.createCategory(req.tenant, req.body)); },
  async updateCategory(req, res) { await menu.updateCategory(req.tenant, req.params.id, req.body); res.json({ message: 'Saved' }); },
  async deleteCategory(req, res) { await menu.deleteCategory(req.tenant, req.params.id); res.json({ message: 'Deleted' }); },
  async createItem(req, res) { res.status(201).json(await menu.saveItem(req.tenant, null, req.body)); },
  async updateItem(req, res) { res.json(await menu.saveItem(req.tenant, req.params.id, req.body)); },
  async availability(req, res) {
    await menu.setAvailability(req.tenant, req.params.id, req.body.available);
    res.json({ message: 'Availability updated' });
  },
  async deleteItem(req, res) {
    await menu.deleteItem(req.tenant, req.params.id);
    await audit(req, 'menu.item.delete', 'menu_item', req.params.id);
    res.json({ message: 'Deleted' });
  },
  async mapping(req, res) {
    await menu.setMapping(req.tenant, req.params.id, req.params.integrationId, req.body.externalItemId);
    res.json({ message: 'Mapping saved' });
  },
  async sync(req, res) { res.json(await menu.sync(req.tenant, req.params.integrationId)); },

  async inventory(req, res) { res.json({ items: await inventory.list(req.tenant, req.q.branchId) }); },
  async createStock(req, res) { res.status(201).json(await inventory.create(req.tenant, req.body, req.user.id)); },
  async updateStock(req, res) { await inventory.update(req.tenant, req.params.id, req.body); res.json({ message: 'Saved' }); },
  async adjustStock(req, res) { res.json(await inventory.adjust(req.tenant, req.params.id, req.body, req.user.id)); },
  async stockHistory(req, res) { res.json({ history: await inventory.history(req.tenant, req.params.id) }); },
  async deleteStock(req, res) { await inventory.remove(req.tenant, req.params.id); res.json({ message: 'Deleted' }); },
};
