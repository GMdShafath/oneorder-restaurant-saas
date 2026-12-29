const router = require('express').Router();
const c = require('../controllers/analyticsController');
const { authenticate, tenant, can } = require('../middleware/auth');
const { z, validate, id, date } = require('../middleware/validate');

router.use(authenticate, tenant, can('analytics.view'), validate(z.object({
  from: date.optional(), to: date.optional(), branchId: id.optional(),
  includeDemo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
}), 'query'));
router.get('/summary', c.summary);
router.get('/overview', c.overview);
router.get('/export.csv', c.csv);
router.get('/export.pdf', c.pdf);

module.exports = router;
