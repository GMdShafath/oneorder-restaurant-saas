const router = require('express').Router();
const c = require('../controllers/billingController');
const { authenticate, tenant, can } = require('../middleware/auth');
const { z, validate, numericParam, text, id } = require('../middleware/validate');

numericParam(router, 'id');
router.use(authenticate, tenant, can('billing.manage'));

router.get('/', c.overview);
router.post('/checkout', validate(z.object({ planId: id, cycle: z.enum(['monthly', 'annual']) })), c.checkout);
router.post('/verify', validate(z.object({ orderId: text(64), paymentId: text(64), signature: text(128) })), c.verify);
router.post('/downgrade', validate(z.object({ planId: id })), c.downgrade);
router.post('/cancel', c.cancel);
router.post('/resume', c.resume);
router.get('/invoices/:id', c.invoice);

module.exports = router;
