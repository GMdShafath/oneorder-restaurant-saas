const router = require('express').Router();
const c = require('../controllers/orderController');
const { authenticate, tenant, can } = require('../middleware/auth');
const { z, validate, numericParam, id } = require('../middleware/validate');

numericParam(router, 'id');
router.use(authenticate, tenant);

router.get('/', can('orders.view'), validate(z.object({
  status: z.enum(['new', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled']).optional(),
  provider: z.string().regex(/^(swiggy|zomato|magicpin|website|app:.{2,40})$/).optional(),
  branchId: id.optional(), search: z.string().max(60).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20),
}), 'query'), c.list);
router.get('/live', can('orders.view', 'orders.kitchen'), validate(z.object({ branchId: id.optional() }), 'query'), c.live);
router.post('/notifications/read', can('orders.view', 'orders.kitchen'), c.readNotifications);
router.get('/:id', can('orders.view', 'orders.kitchen'), c.get);
router.post('/:id/:action', can('orders.manage', 'orders.kitchen'), c.act);

module.exports = router;
