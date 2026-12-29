const s = require('../services/restaurantService');
const { uploadImage } = require('../services/uploadService');
const { audit } = require('../services/auditService');

module.exports = {
  async profile(req, res) { res.json({ restaurant: await s.profile(req.tenant.restaurantId) }); },
  async updateProfile(req, res) {
    const restaurant = await s.updateProfile(req.tenant.restaurantId, req.body);
    await audit(req, 'restaurant.update', 'restaurant', restaurant.id);
    res.json({ restaurant });
  },
  async onboarding(req, res) { res.json(await s.onboarding(req.tenant.restaurantId)); },
  async upload(req, res) {
    res.json({ url: await uploadImage(req.file, `oneorder/restaurant-${req.tenant.restaurantId}`) });
  },
  async branches(req, res) { res.json({ branches: await s.branches(req.tenant) }); },
  async createBranch(req, res) {
    const out = await s.createBranch(req.tenant, req.body);
    await audit(req, 'branch.create', 'branch', out.id);
    res.status(201).json(out);
  },
  async updateBranch(req, res) {
    await s.updateBranch(req.tenant, req.params.id, req.body);
    await audit(req, 'branch.update', 'branch', req.params.id);
    res.json({ message: 'Branch updated' });
  },
  async staff(req, res) { res.json({ staff: await s.staff(req.tenant) }); },
  async createStaff(req, res) {
    const out = await s.createStaff(req.tenant, req.body);
    await audit(req, 'staff.create', 'user', out.id);
    res.status(201).json(out);
  },
  async updateStaff(req, res) {
    await s.updateStaff(req.tenant, req.params.id, req.body);
    await audit(req, 'staff.update', 'user', req.params.id);
    res.json({ message: 'Staff member updated' });
  },
  async removeStaff(req, res) {
    await s.removeStaff(req.tenant, req.params.id);
    await audit(req, 'staff.remove', 'user', req.params.id);
    res.json({ message: 'Staff member removed' });
  },
};
