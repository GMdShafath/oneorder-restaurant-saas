const db = require('../config/db');
const { hashPassword, ROLE, revokeAll } = require('./authService');
const { ownedBranch } = require('../models/tenantModel');
const { AppError, conflict, notFound } = require('../utils/errors');

async function profile(restaurantId) {
  return db.one(
    `SELECT id, name, address, city, state, pincode, gst_number, fssai_number, logo_url, image_url,
            outlet_count, status, status_reason, created_at FROM restaurants WHERE id=?`, [restaurantId]);
}

async function updateProfile(restaurantId, p) {
  await db.query(
    `UPDATE restaurants SET name=?, address=?, city=?, state=?, pincode=?, gst_number=?, fssai_number=?,
            logo_url=?, image_url=?, outlet_count=? WHERE id=?`,
    [p.name, p.address, p.city, p.state, p.pincode, p.gstNumber, p.fssaiNumber, p.logoUrl, p.imageUrl, p.outletCount, restaurantId]);
  return profile(restaurantId);
}

async function onboarding(restaurantId) {
  const r = await db.one(
    `SELECT r.status, r.logo_url, r.fssai_number, u.email_verified_at,
       (SELECT COUNT(*) FROM menu_items m WHERE m.restaurant_id=r.id) AS items,
       (SELECT COUNT(*) FROM restaurant_staff s WHERE s.restaurant_id=r.id) AS staff,
       (SELECT COUNT(*) FROM integrations i WHERE i.restaurant_id=r.id AND i.status='connected') AS connected,
       (SELECT COUNT(*) FROM provider_outlets o JOIN integrations i ON i.id=o.integration_id WHERE i.restaurant_id=r.id) AS outlets
     FROM restaurants r JOIN users u ON u.id=r.owner_user_id WHERE r.id=?`, [restaurantId]);
  const steps = [
    { key: 'verify', label: 'Verify your email', done: !!r.email_verified_at, link: '/app/settings' },
    { key: 'profile', label: 'Complete your profile (logo and FSSAI)', done: !!(r.logo_url && r.fssai_number), link: '/app/settings' },
    { key: 'approval', label: 'Approval by OneOrder', done: r.status === 'approved', link: '/app/support' },
    { key: 'menu', label: 'Add menu items', done: r.items > 0, link: '/app/menu' },
    { key: 'platform', label: 'Connect a platform', done: r.connected > 0, link: '/app/platforms' },
    { key: 'outlet', label: 'Map a branch to a platform outlet', done: r.outlets > 0, link: '/app/platforms' },
    { key: 'staff', label: 'Invite your team', done: r.staff > 0, link: '/app/staff' },
  ];
  return { status: r.status, steps, completed: steps.filter((s) => s.done).length };
}

async function planLimit(tx, restaurantId, column, table) {
  // Lock the subscription row so parallel requests cannot both pass the limit.
  const row = await tx.one(
    `SELECT p.${column} AS max_, p.name FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id
      WHERE s.restaurant_id=? FOR UPDATE`, [restaurantId]);
  const used = await tx.one(`SELECT COUNT(*) AS n FROM ${table} WHERE restaurant_id=?`, [restaurantId]);
  if (used.n >= row.max_) throw new AppError(402, `The ${row.name} plan allows ${row.max_}. Upgrade to add more.`, 'PLAN_LIMIT');
}

async function branches(tenant) {
  return db.query(
    `SELECT * FROM restaurant_branches WHERE restaurant_id=?${tenant.branchId ? ' AND id=?' : ''} ORDER BY id`,
    tenant.branchId ? [tenant.restaurantId, tenant.branchId] : [tenant.restaurantId]);
}

async function createBranch(tenant, b) {
  return db.transaction(async (tx) => {
    await planLimit(tx, tenant.restaurantId, 'max_branches', 'restaurant_branches');
    const r = await tx.query('INSERT INTO restaurant_branches (restaurant_id,name,address,city,state,pincode,phone) VALUES (?,?,?,?,?,?,?)',
      [tenant.restaurantId, b.name, b.address, b.city, b.state, b.pincode, b.phone]);
    return { id: r.insertId };
  });
}

async function updateBranch(tenant, id, b) {
  await ownedBranch(tenant, id);
  await db.query('UPDATE restaurant_branches SET name=?,address=?,city=?,state=?,pincode=?,phone=?,is_active=? WHERE id=?',
    [b.name, b.address, b.city, b.state, b.pincode, b.phone, b.isActive ? 1 : 0, id]);
}

async function staff(tenant) {
  return db.query(
    `SELECT u.id, u.name, u.email, u.mobile, u.status, r.name AS role, s.branch_id, b.name AS branch_name, u.last_login_at
       FROM restaurant_staff s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
       LEFT JOIN restaurant_branches b ON b.id=s.branch_id WHERE s.restaurant_id=? ORDER BY u.name`, [tenant.restaurantId]);
}

async function createStaff(tenant, s) {
  await ownedBranch(tenant, s.branchId);
  const hash = await hashPassword(s.password);
  try {
    return await db.transaction(async (tx) => {
      await planLimit(tx, tenant.restaurantId, 'max_staff', 'restaurant_staff');
      // The owner creates the account and shares the password, so the email is treated as verified.
      const u = await tx.query('INSERT INTO users (role_id,name,email,mobile,password_hash,email_verified_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',
        [ROLE[s.role], s.name, s.email, s.mobile, hash]);
      await tx.query('INSERT INTO restaurant_staff (restaurant_id,branch_id,user_id) VALUES (?,?,?)', [tenant.restaurantId, s.branchId, u.insertId]);
      return { id: u.insertId };
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    throw e;
  }
}

async function ownedStaff(tenant, userId) {
  const row = await db.one('SELECT user_id FROM restaurant_staff WHERE user_id=? AND restaurant_id=?', [userId, tenant.restaurantId]);
  if (!row) throw notFound('Staff member not found');
}

async function updateStaff(tenant, userId, s) {
  await ownedStaff(tenant, userId);
  await ownedBranch(tenant, s.branchId);
  await db.query('UPDATE users SET name=?, role_id=?, status=? WHERE id=?', [s.name, ROLE[s.role], s.status, userId]);
  await db.query('UPDATE restaurant_staff SET branch_id=? WHERE user_id=?', [s.branchId, userId]);
  if (s.status !== 'active') await revokeAll(userId);
}

async function removeStaff(tenant, userId) {
  await ownedStaff(tenant, userId);
  await db.query('DELETE FROM users WHERE id=?', [userId]);
}

module.exports = { profile, updateProfile, onboarding, branches, createBranch, updateBranch, staff, createStaff, updateStaff, removeStaff };
