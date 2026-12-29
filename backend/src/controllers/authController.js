const env = require('../config/env');
const auth = require('../services/authService');
const { forbidden } = require('../utils/errors');

const COOKIE = 'oo_refresh';
const cookieOptions = () => ({
  httpOnly: true,
  secure: env.isProd || env.cookieSameSite === 'none',
  sameSite: env.cookieSameSite,
  path: '/', // Passenger may or may not strip the app's base path, so do not scope by path
});
const meta = (req) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

// CSRF defence for the two cookie-authenticated endpoints: a custom header
// forces a CORS preflight, which only allow-listed origins pass.
function requireAjax(req) {
  if (req.headers['x-requested-with'] !== 'OneOrder') throw forbidden('Invalid request origin');
}

async function startSession(res, { userId, refreshToken }) {
  res.cookie(COOKIE, refreshToken, { ...cookieOptions(), maxAge: auth.REFRESH_DAYS * 86400000 });
  res.json({ accessToken: auth.signAccess({ id: userId }), user: await auth.publicUser(userId) });
}

module.exports = {
  async register(req, res) {
    await auth.register(req.body);
    res.status(201).json({ message: 'Account created. Enter the code we emailed you.' });
  },
  async verifyEmail(req, res) {
    await auth.verifyEmail(req.body.email, req.body.code);
    res.json({ message: 'Email verified. You can sign in now.' });
  },
  async resendCode(req, res) {
    await auth.sendCode(req.body.email, 'verify_email');
    res.json({ message: 'If that account needs verification, a code has been sent.' });
  },
  async forgotPassword(req, res) {
    await auth.sendCode(req.body.email, 'reset_password');
    res.json({ message: 'If that account exists, a code has been sent.' });
  },
  async resetPassword(req, res) {
    await auth.resetPassword(req.body.email, req.body.code, req.body.password);
    res.json({ message: 'Password updated. Sign in with the new password.' });
  },
  async login(req, res) {
    await startSession(res, await auth.login(req.body.email, req.body.password, meta(req)));
  },
  async refresh(req, res) {
    requireAjax(req);
    await startSession(res, await auth.refresh(req.cookies[COOKIE], meta(req)));
  },
  async logout(req, res) {
    requireAjax(req);
    await auth.logout(req.cookies[COOKIE]);
    res.clearCookie(COOKIE, cookieOptions()).json({ message: 'Signed out' });
  },
  async me(req, res) {
    res.json({ user: req.user });
  },
  async changePassword(req, res) {
    await auth.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword);
    res.clearCookie(COOKIE, cookieOptions()).json({ message: 'Password changed. Please sign in again.' });
  },
};
