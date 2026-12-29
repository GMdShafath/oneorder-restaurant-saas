// Creates (or resets) the Super Admin from ADMIN_EMAIL and ADMIN_PASSWORD.
const env = require('../src/config/env');
const db = require('../src/config/db');
const { hashPassword, ROLE, revokeAll } = require('../src/services/authService');

(async () => {
  env.validate();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email.includes('@') || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters), run this once, then remove ADMIN_PASSWORD.');
  }
  const hash = await hashPassword(password);
  const existing = await db.one('SELECT id, role_id FROM users WHERE email=?', [email]);
  if (existing && existing.role_id !== ROLE.super_admin) throw new Error('That email already belongs to a restaurant account.');
  if (existing) {
    await db.query("UPDATE users SET password_hash=?, status='active', failed_logins=0, locked_until=NULL WHERE id=?", [hash, existing.id]);
    await revokeAll(existing.id);
  } else {
    await db.query('INSERT INTO users (role_id,name,email,password_hash,email_verified_at) VALUES (?,?,?,?,UTC_TIMESTAMP())',
      [ROLE.super_admin, 'Super Admin', email, hash]);
  }
  console.log('Super Admin is ready. Remove ADMIN_PASSWORD from the environment now.');
  await db.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
