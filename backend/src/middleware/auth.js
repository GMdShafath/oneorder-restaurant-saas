const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');
const { publicUser } = require('../services/authService');
const { unauthorized, forbidden, AppError } = require('../utils/errors');

/** The user is reloaded on every request, so suspensions and role changes apply immediately. */
async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  let payload;
  try {
    payload = jwt.verify(header.replace(/^Bearer /, ''), env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized();
  }
  const user = await publicUser(Number(payload.sub));
  if (!user || user.status !== 'active') throw unauthorized();
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

const can = (...codes) => (req, res, next) => {
  if (!codes.some((c) => req.user.permissions.includes(c))) throw forbidden();
  next();
};

/** Establishes the tenant from the signed-in user — never from request input. */
async function tenant(req, res, next) {
  if (!req.user.restaurantId) throw forbidden('No restaurant is linked to this account');
  const restaurant = await db.one('SELECT id, name, status FROM restaurants WHERE id=?', [req.user.restaurantId]);
  if (restaurant.status === 'suspended') throw new AppError(403, 'This restaurant account is suspended. Contact support.', 'SUSPENDED');
  req.tenant = {
    restaurantId: restaurant.id,
    restaurantStatus: restaurant.status,
    // Staff assigned to a branch only ever see that branch.
    branchId: req.user.role === 'owner' ? null : req.user.branchId || null,
  };
  next();
}

/** Blocks growth features once a subscription lapses. Live order handling is never blocked. */
async function activeSubscription(req, res, next) {
  if (req.method === 'GET') return next();
  const sub = await db.one('SELECT status, current_period_end FROM subscriptions WHERE restaurant_id=?', [req.tenant.restaurantId]);
  // Past-due paid plans keep a three day grace period.
  const grace = sub?.status === 'past_due' ? 3 * 86400000 : 0;
  const live = sub && ['trialing', 'active', 'past_due'].includes(sub.status) && sub.current_period_end.getTime() + grace > Date.now();
  if (!live) throw new AppError(402, 'Your subscription has expired. Renew it to make changes.', 'SUBSCRIPTION_REQUIRED');
  next();
}

module.exports = { authenticate, requireRole, can, tenant, activeSubscription };
