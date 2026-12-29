const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const c = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { z, validate, text, optional, email, password, mobile, pincode } = require('../middleware/validate');

const limiter = (limit) => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes.' } },
});
const code = z.string().trim().regex(/^\d{6}$/, 'enter the 6 digit code');

router.post('/register', limiter(10), validate(z.object({
  restaurantName: text(160), ownerName: text(120), email, mobile, password,
  address: text(255), city: text(80), state: text(80), pincode,
  gstNumber: optional(20), fssaiNumber: optional(20), outletCount: z.coerce.number().int().min(1).max(500).default(1),
})), c.register);
router.post('/verify-email', limiter(20), validate(z.object({ email, code })), c.verifyEmail);
router.post('/resend-code', limiter(8), validate(z.object({ email })), c.resendCode);
router.post('/forgot-password', limiter(8), validate(z.object({ email })), c.forgotPassword);
router.post('/reset-password', limiter(20), validate(z.object({ email, code, password })), c.resetPassword);
router.post('/login', limiter(30), validate(z.object({ email, password: z.string().min(1).max(72) })), c.login);
router.post('/refresh', c.refresh);
router.post('/logout', c.logout);
router.get('/me', authenticate, c.me);
router.post('/change-password', authenticate, limiter(10),
  validate(z.object({ currentPassword: z.string().min(1).max(72), newPassword: password })), c.changePassword);

module.exports = router;
