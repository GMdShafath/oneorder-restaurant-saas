const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const env = require('../config/env');
const mail = require('./mailService');
const { sha256, randomToken, otp, safeEqual } = require('../utils/crypto');
const { bad, unauthorized, conflict, AppError } = require('../utils/errors');

const ROLE = { super_admin: 1, owner: 2, manager: 3, kitchen: 4 };
const REFRESH_DAYS = 14;
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 11);

const hashPassword = (p) => bcrypt.hash(p, 11);
const signAccess = (user) => jwt.sign({ sub: String(user.id) }, env.jwtSecret, { expiresIn: '15m', algorithm: 'HS256' });

async function publicUser(id) {
  const u = await db.one(
    `SELECT u.id, u.name, u.email, u.mobile, u.status, u.email_verified_at, r.name AS role,
            COALESCE(o.id, s.restaurant_id) AS restaurant_id, s.branch_id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN restaurants o ON o.owner_user_id = u.id
       LEFT JOIN restaurant_staff s ON s.user_id = u.id
      WHERE u.id = ?`, [id]);
  if (!u) return null;
  const permissions = (await db.query(
    `SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
       JOIN users u ON u.role_id = rp.role_id WHERE u.id = ?`, [id])).map((r) => r.code);
  return {
    id: u.id, name: u.name, email: u.email, mobile: u.mobile, role: u.role, status: u.status,
    emailVerified: !!u.email_verified_at, restaurantId: u.restaurant_id, branchId: u.branch_id, permissions,
  };
}

async function issueCode(userId, email, purpose) {
  const code = otp();
  await db.query('UPDATE auth_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id=? AND purpose=? AND used_at IS NULL', [userId, purpose]);
  await db.query('INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (?,?,?, UTC_TIMESTAMP() + INTERVAL 30 MINUTE)',
    [userId, purpose, sha256(`${userId}:${code}`)]);
  const what = purpose === 'verify_email' ? 'verify your email' : 'reset your password';
  await mail.send(email, `Your OneOrder code to ${what}`, `Your code is ${code}. It expires in 30 minutes.\nIf you did not request this, ignore this email.`);
}

async function consumeCode(userId, purpose, code) {
  const row = await db.one(
    `SELECT id, token_hash, attempts FROM auth_tokens
      WHERE user_id=? AND purpose=? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1`, [userId, purpose]);
  if (!row) throw bad('The code is invalid or has expired', 'INVALID_CODE');
  // Count the attempt atomically so parallel guesses cannot exceed the limit.
  const counted = await db.query('UPDATE auth_tokens SET attempts = attempts + 1 WHERE id=? AND attempts < 5', [row.id]);
  if (!counted.affectedRows || !safeEqual(row.token_hash, sha256(`${userId}:${code}`))) {
    throw bad('The code is invalid or has expired', 'INVALID_CODE');
  }
  const used = await db.query('UPDATE auth_tokens SET used_at = UTC_TIMESTAMP() WHERE id=? AND used_at IS NULL', [row.id]);
  if (!used.affectedRows) throw bad('The code is invalid or has expired', 'INVALID_CODE');
}

async function register(input) {
  const passwordHash = await hashPassword(input.password);
  let userId;
  try {
    userId = await db.transaction(async (tx) => {
      const user = await tx.query('INSERT INTO users (role_id, name, email, mobile, password_hash) VALUES (?,?,?,?,?)',
        [ROLE.owner, input.ownerName, input.email, input.mobile, passwordHash]);
      const rest = await tx.query(
        `INSERT INTO restaurants (owner_user_id, name, address, city, state, pincode, gst_number, fssai_number, outlet_count)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [user.insertId, input.restaurantName, input.address, input.city, input.state, input.pincode,
          input.gstNumber || null, input.fssaiNumber || null, input.outletCount]);
      await tx.query('INSERT INTO restaurant_branches (restaurant_id, name, address, city, state, pincode, phone) VALUES (?,?,?,?,?,?,?)',
        [rest.insertId, 'Main Branch', input.address, input.city, input.state, input.pincode, input.mobile]);
      const plan = await tx.one('SELECT id, trial_days FROM subscription_plans WHERE is_active=1 ORDER BY sort_order LIMIT 1');
      await tx.query(
        `INSERT INTO subscriptions (restaurant_id, plan_id, status, current_period_start, current_period_end)
         VALUES (?,?,'trialing', UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL ? DAY)`, [rest.insertId, plan.id, plan.trial_days]);
      return user.insertId;
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    throw e;
  }
  await issueCode(userId, input.email, 'verify_email');
  return userId;
}

async function createSession(userId, meta, family = randomToken(16)) {
  const token = randomToken(32);
  await db.query(
    'INSERT INTO sessions (user_id, family, token_hash, user_agent, ip, expires_at) VALUES (?,?,?,?,?, UTC_TIMESTAMP() + INTERVAL ? DAY)',
    [userId, family, sha256(token), (meta.userAgent || '').slice(0, 255), meta.ip || null, REFRESH_DAYS]);
  return token;
}

async function login(email, password, meta) {
  const user = await db.one('SELECT id, password_hash, status, locked_until, email_verified_at FROM users WHERE email=?', [email]);
  if (user?.locked_until && user.locked_until > new Date()) {
    throw new AppError(429, 'Too many failed attempts. Try again in 15 minutes.', 'LOCKED');
  }
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) {
    if (user) {
      await db.query(
        `UPDATE users SET locked_until = IF(failed_logins + 1 >= 8, UTC_TIMESTAMP() + INTERVAL 15 MINUTE, NULL),
                failed_logins = IF(failed_logins + 1 >= 8, 0, failed_logins + 1) WHERE id=?`, [user.id]);
    }
    throw unauthorized('Incorrect email or password');
  }
  if (user.status !== 'active') throw new AppError(403, 'This account is not active. Contact support.', 'ACCOUNT_INACTIVE');
  if (!user.email_verified_at) throw new AppError(403, 'Verify your email to continue', 'EMAIL_UNVERIFIED');
  await db.query('UPDATE users SET failed_logins=0, locked_until=NULL, last_login_at=UTC_TIMESTAMP() WHERE id=?', [user.id]);
  return { userId: user.id, refreshToken: await createSession(user.id, meta) };
}

/** Rotates the refresh token. Reuse of an old token revokes the whole family. */
async function refresh(token, meta) {
  if (!token) throw unauthorized();
  const s = await db.one(
    `SELECT s.id, s.user_id, s.family, s.revoked_at, s.expires_at, u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`,
    [sha256(token)]);
  if (!s || s.expires_at < new Date() || s.status !== 'active') throw unauthorized();
  const claimed = await db.query('UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND revoked_at IS NULL', [s.id]);
  if (!claimed.affectedRows) {
    // Two tabs refreshing at once is normal; only treat older reuse as theft.
    const recent = s.revoked_at && Date.now() - s.revoked_at.getTime() < 10000;
    if (!recent) await db.query('UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE family=? AND revoked_at IS NULL', [s.family]);
    throw unauthorized();
  }
  return { userId: s.user_id, refreshToken: await createSession(s.user_id, meta, s.family) };
}

async function logout(token) {
  if (!token) return;
  const s = await db.one('SELECT family FROM sessions WHERE token_hash=?', [sha256(token)]);
  if (s) await db.query('UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE family=? AND revoked_at IS NULL', [s.family]);
}

const revokeAll = (userId) => db.query('UPDATE sessions SET revoked_at=UTC_TIMESTAMP() WHERE user_id=? AND revoked_at IS NULL', [userId]);

async function verifyEmail(email, code) {
  const user = await db.one('SELECT id FROM users WHERE email=?', [email]);
  if (!user) throw bad('The code is invalid or has expired', 'INVALID_CODE');
  await consumeCode(user.id, 'verify_email', code);
  await db.query('UPDATE users SET email_verified_at=UTC_TIMESTAMP() WHERE id=?', [user.id]);
}

/** Silent for unknown addresses so the API does not reveal who has an account. */
async function sendCode(email, purpose) {
  const user = await db.one('SELECT id, email_verified_at FROM users WHERE email=?', [email]);
  if (!user || (purpose === 'verify_email' && user.email_verified_at)) return;
  const recent = await db.one(
    'SELECT id FROM auth_tokens WHERE user_id=? AND purpose=? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 MINUTE', [user.id, purpose]);
  if (!recent) await issueCode(user.id, email, purpose);
}

async function resetPassword(email, code, password) {
  const user = await db.one('SELECT id FROM users WHERE email=?', [email]);
  if (!user) throw bad('The code is invalid or has expired', 'INVALID_CODE');
  await consumeCode(user.id, 'reset_password', code);
  await db.query(
    'UPDATE users SET password_hash=?, failed_logins=0, locked_until=NULL, email_verified_at=COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id=?',
    [await hashPassword(password), user.id]);
  await revokeAll(user.id);
}

async function changePassword(userId, current, next) {
  const user = await db.one('SELECT password_hash FROM users WHERE id=?', [userId]);
  if (!(await bcrypt.compare(current, user.password_hash))) throw bad('Current password is incorrect');
  await db.query('UPDATE users SET password_hash=? WHERE id=?', [await hashPassword(next), userId]);
  await revokeAll(userId);
}

module.exports = {
  ROLE, REFRESH_DAYS, hashPassword, signAccess, publicUser, register, login, refresh, logout, revokeAll,
  verifyEmail, sendCode, resetPassword, changePassword,
};
