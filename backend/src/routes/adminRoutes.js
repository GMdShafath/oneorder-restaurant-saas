const router = require('express').Router();
const c = require('../controllers/adminController');
const { authenticate, requireRole } = require('../middleware/auth');
const { z, validate, numericParam, text, optional, money, id } = require('../middleware/validate');

numericParam(router, 'id');
router.use(authenticate, requireRole('super_admin'));

const count = z.coerce.number().int().min(0).max(100000);
const flag = z.enum(['0', '1']);

router.get('/overview', c.overview);
router.get('/restaurants', c.restaurants);
router.post('/restaurants/:id/subscription', validate(z.object({ planId: id, days: z.coerce.number().int().min(1).max(730) })), c.extend);
router.post('/restaurants/:id/:action', validate(z.object({ reason: optional(255) })), c.restaurantAction);
router.get('/users', c.users);
router.post('/users/:id/status', validate(z.object({ status: z.enum(['active', 'suspended']) })), c.userStatus);
router.get('/integrations', c.integrations);
router.get('/payments', c.payments);
router.get('/plans', c.plans);
router.put('/plans/:id', validate(z.object({
  name: text(60), priceMonthly: money, priceAnnual: money, maxBranches: count, maxStaff: count, trialDays: count, isActive: z.boolean(),
})), c.updatePlan);
router.get('/monitoring', c.monitoring);
router.post('/failed-events/:id/retry', c.retry);
router.get('/logs/:kind', c.logs);
router.get('/settings', c.settings);
router.put('/settings', validate(z.object({
  poll_interval_seconds: z.coerce.number().int().min(5).max(120),
  support_email: z.string().max(190),
  provider_swiggy_enabled: flag, provider_zomato_enabled: flag, provider_magicpin_enabled: flag, provider_website_enabled: flag, provider_other_enabled: flag,
}).partial()), c.saveSettings);
router.get('/tickets', c.tickets);
router.get('/tickets/:id', c.ticket);
router.post('/tickets/:id/reply', validate(z.object({ message: text(5000) })), c.reply);
router.post('/tickets/:id/status', validate(z.object({ status: z.enum(['open', 'answered', 'closed']) })), c.ticketStatus);
router.get('/reports/:kind', c.report);

module.exports = router;
