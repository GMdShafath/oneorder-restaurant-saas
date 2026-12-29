const router = require('express').Router();
const multer = require('multer');
const c = require('../controllers/restaurantController');
const { authenticate, tenant, can, activeSubscription } = require('../middleware/auth');
const { z, validate, numericParam, text, optional, email, password, mobile, pincode, id, webUrl } = require('../middleware/validate');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
numericParam(router, 'id');
router.use(authenticate, tenant);

const address = { name: text(160), address: text(255), city: text(80), state: text(80), pincode };
const branch = z.object({ ...address, phone: optional(20), isActive: z.boolean().default(true) });
const role = z.enum(['manager', 'kitchen']);

router.get('/profile', c.profile);
router.put('/profile', can('restaurant.manage'), validate(z.object({
  ...address, gstNumber: optional(20), fssaiNumber: optional(20), logoUrl: webUrl, imageUrl: webUrl,
  outletCount: z.coerce.number().int().min(1).max(500),
})), c.updateProfile);
router.get('/onboarding', can('restaurant.manage'), c.onboarding);
router.post('/uploads', can('restaurant.manage', 'menu.manage'), upload.single('image'), c.upload);

router.get('/branches', c.branches);
router.post('/branches', can('branches.manage'), activeSubscription, validate(branch), c.createBranch);
router.put('/branches/:id', can('branches.manage'), activeSubscription, validate(branch), c.updateBranch);

router.get('/staff', can('staff.manage'), c.staff);
router.post('/staff', can('staff.manage'), activeSubscription,
  validate(z.object({ name: text(120), email, mobile: mobile.nullish(), password, role, branchId: id })), c.createStaff);
router.put('/staff/:id', can('staff.manage'),
  validate(z.object({ name: text(120), role, branchId: id, status: z.enum(['active', 'disabled']) })), c.updateStaff);
router.delete('/staff/:id', can('staff.manage'), c.removeStaff);

module.exports = router;
