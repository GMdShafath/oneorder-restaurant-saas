const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const db = require('../config/db');
const billing = require('../services/billingService');
const settings = require('../services/settingsService');
const support = require('../services/supportService');
const { authenticate, tenant, can } = require('../middleware/auth');
const { z, validate, numericParam, text, email } = require('../middleware/validate');

numericParam(router, 'id');
const limiter = rateLimit({ windowMs: 3600000, limit: 5, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest });

router.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});
router.get('/public/plans', async (req, res) => res.json({ plans: await billing.plans() }));
router.get('/public/settings', async (req, res) => res.json({ supportEmail: (await settings.all()).support_email }));
router.post('/public/contact', limiter,
  validate(z.object({ name: text(120), email, subject: text(160), message: text(5000) })), async (req, res) => {
    await support.create(req.body);
    res.status(201).json({ message: 'Thanks. We will reply by email.' });
  });

const mine = [authenticate, tenant, can('support.use')];
const message = validate(z.object({ message: text(5000) }));
router.get('/support/tickets', mine, async (req, res) => res.json({ tickets: await support.list(req.tenant.restaurantId) }));
router.post('/support/tickets', mine, validate(z.object({ subject: text(160), message: text(5000) })), async (req, res) => {
  res.status(201).json(await support.create({ ...req.body, restaurantId: req.tenant.restaurantId, userId: req.user.id }));
});
router.get('/support/tickets/:id', mine, async (req, res) => res.json({ ticket: await support.get(req.tenant.restaurantId, req.params.id) }));
router.post('/support/tickets/:id/reply', mine, message, async (req, res) => {
  await support.reply(req.tenant.restaurantId, req.params.id, req.user.id, req.body.message);
  res.json({ message: 'Reply sent' });
});

module.exports = router;
