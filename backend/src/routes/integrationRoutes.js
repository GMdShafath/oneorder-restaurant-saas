const router = require('express').Router();
const c = require('../controllers/integrationController');
const { authenticate, tenant, can, activeSubscription } = require('../middleware/auth');
const { z, validate, numericParam, text, id } = require('../middleware/validate');

numericParam(router, 'id', 'outletId');
router.use(authenticate, tenant, can('integrations.manage'));

router.get('/', c.list);
router.post('/:provider/connect', activeSubscription, validate(z.object({
  mode: z.enum(['demo', 'sandbox', 'live']),
  callbackUrl: z.string().trim().url().max(500).optional(),
  commissionPercent: z.coerce.number().min(0).max(60).default(0),
})), c.connect);
router.post('/:id/verify', c.verify);
router.post('/:id/disconnect', c.disconnect);
router.post('/:id/outlets', validate(z.object({ branchId: id, externalOutletId: text(100) })), c.addOutlet);
router.delete('/:id/outlets/:outletId', c.removeOutlet);
router.get('/:id/logs', c.logs);
router.post('/:id/demo-order', validate(z.object({ branchId: id.optional() })), c.demoOrder);

module.exports = router;
