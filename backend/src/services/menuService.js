const db = require('../config/db');
const integrations = require('./integrationService');
const jobs = require('./jobService');
const { ownedBranch, scope } = require('../models/tenantModel');
const { bad, notFound, conflict } = require('../utils/errors');

async function menu(tenant, branchId) {
  const branch = branchId || tenant.branchId
    || (await db.one('SELECT id FROM restaurant_branches WHERE restaurant_id=? ORDER BY id', [tenant.restaurantId])).id;
  await ownedBranch(tenant, branch);
  const categories = await db.query('SELECT id,name,sort_order FROM menu_categories WHERE branch_id=? ORDER BY sort_order,name', [branch]);
  const items = await db.query(
    'SELECT m.* FROM menu_items m JOIN menu_categories c ON c.id=m.category_id WHERE c.branch_id=? ORDER BY m.name', [branch]);
  const ids = items.map((i) => i.id);
  const child = (sql) => (ids.length ? db.query(sql, [ids]) : []);
  const [variants, customizations, ingredients, mappings] = await Promise.all([
    child('SELECT * FROM menu_variants WHERE menu_item_id IN (?) ORDER BY id'),
    child('SELECT * FROM menu_customizations WHERE menu_item_id IN (?) ORDER BY id'),
    child('SELECT * FROM menu_item_ingredients WHERE menu_item_id IN (?)'),
    child(`SELECT p.*, i.provider FROM provider_menu_mappings p JOIN integrations i ON i.id=p.integration_id WHERE p.menu_item_id IN (?)`),
  ]);
  const of = (list, id) => list.filter((x) => x.menu_item_id === id);
  return {
    branchId: Number(branch),
    categories: categories.map((c) => ({
      ...c,
      items: items.filter((i) => i.category_id === c.id).map((i) => ({
        ...i, variants: of(variants, i.id), customizations: of(customizations, i.id),
        ingredients: of(ingredients, i.id), mappings: of(mappings, i.id),
      })),
    })),
  };
}

async function createCategory(tenant, { branchId, name, sortOrder }) {
  await ownedBranch(tenant, branchId);
  const r = await db.query('INSERT INTO menu_categories (restaurant_id,branch_id,name,sort_order) VALUES (?,?,?,?)',
    [tenant.restaurantId, branchId, name, sortOrder]);
  return { id: r.insertId };
}

async function ownedCategory(tenant, id, runner = db) {
  const f = scope(tenant);
  const row = await runner.one(`SELECT * FROM menu_categories WHERE id=? AND ${f.sql}`, [id, ...f.params]);
  if (!row) throw notFound('Category not found');
  return row;
}

async function updateCategory(tenant, id, { name, sortOrder }) {
  await ownedCategory(tenant, id);
  await db.query('UPDATE menu_categories SET name=?, sort_order=? WHERE id=?', [name, sortOrder, id]);
}

async function deleteCategory(tenant, id) {
  await ownedCategory(tenant, id);
  await db.query('DELETE FROM menu_categories WHERE id=?', [id]);
}

async function ownedItem(tenant, id) {
  const f = scope(tenant, 'c');
  const row = await db.one(
    `SELECT m.*, c.branch_id FROM menu_items m JOIN menu_categories c ON c.id=m.category_id WHERE m.id=? AND ${f.sql}`, [id, ...f.params]);
  if (!row) throw notFound('Menu item not found');
  return row;
}

/** Creates (id omitted) or replaces a menu item together with its options and recipe. */
async function saveItem(tenant, id, input) {
  const existing = id ? await ownedItem(tenant, id) : null;
  const category = await ownedCategory(tenant, input.categoryId);
  if (existing && existing.branch_id !== category.branch_id) throw bad('Items cannot be moved between branches');
  for (const ing of input.ingredients) {
    const ok = await db.one('SELECT id FROM inventory WHERE id=? AND restaurant_id=? AND branch_id=?', [ing.inventoryId, tenant.restaurantId, category.branch_id]);
    if (!ok) throw notFound('Ingredient not found in this branch');
  }
  const itemId = await db.transaction(async (tx) => {
    const values = [category.id, input.name, input.description, input.price, input.imageUrl, input.isVeg ? 1 : 0, input.isAvailable ? 1 : 0];
    let key = id;
    if (key) {
      await tx.query('UPDATE menu_items SET category_id=?,name=?,description=?,price=?,image_url=?,is_veg=?,is_available=? WHERE id=?', [...values, key]);
      await tx.query('DELETE FROM menu_variants WHERE menu_item_id=?', [key]);
      await tx.query('DELETE FROM menu_customizations WHERE menu_item_id=?', [key]);
      await tx.query('DELETE FROM menu_item_ingredients WHERE menu_item_id=?', [key]);
    } else {
      const r = await tx.query(
        'INSERT INTO menu_items (category_id,name,description,price,image_url,is_veg,is_available,restaurant_id) VALUES (?,?,?,?,?,?,?,?)',
        [...values, tenant.restaurantId]);
      key = r.insertId;
    }
    for (const v of input.variants) await tx.query('INSERT INTO menu_variants (menu_item_id,name,price) VALUES (?,?,?)', [key, v.name, v.price]);
    for (const c of input.customizations) {
      await tx.query('INSERT INTO menu_customizations (menu_item_id,name,extra_price) VALUES (?,?,?)', [key, c.name, c.extraPrice]);
    }
    for (const i of input.ingredients) {
      await tx.query('INSERT INTO menu_item_ingredients (menu_item_id,inventory_id,quantity) VALUES (?,?,?)', [key, i.inventoryId, i.quantity]);
    }
    return Number(key);
  });
  if (existing && !!existing.is_available !== input.isAvailable) await pushAvailability(itemId);
  return { id: itemId };
}

const pushAvailability = (menuItemId) => jobs.enqueue('menu.availability', { menuItemId }, { dedupeKey: `availability:${menuItemId}` });

async function setAvailability(tenant, id, available) {
  await ownedItem(tenant, id);
  await db.query('UPDATE menu_items SET is_available=? WHERE id=?', [available ? 1 : 0, id]);
  await pushAvailability(Number(id));
}

async function deleteItem(tenant, id) {
  await ownedItem(tenant, id);
  await db.query('DELETE FROM menu_items WHERE id=?', [id]);
}

/** Job: tell every connected platform that has a mapping for this item. */
jobs.register('menu.availability', async ({ menuItemId }) => {
  const item = await db.one('SELECT is_available FROM menu_items WHERE id=?', [menuItemId]);
  if (!item) return;
  const mappings = await db.query(
    `SELECT p.*, i.mode FROM provider_menu_mappings p JOIN integrations i ON i.id=p.integration_id
      WHERE p.menu_item_id=? AND i.status='connected'`, [menuItemId]);
  let failure = null;
  for (const m of mappings) {
    try {
      const ctx = await integrations.context(m.integration_id);
      await integrations.call(ctx, 'item.availability', (a) => a.setItemAvailability(ctx, m, !!item.is_available));
      await db.query("UPDATE provider_menu_mappings SET sync_status='synced', sync_error=NULL, synced_at=UTC_TIMESTAMP() WHERE id=?", [m.id]);
    } catch (e) {
      failure = e;
      await db.query("UPDATE provider_menu_mappings SET sync_status='failed', sync_error=? WHERE id=?", [e.message.slice(0, 255), m.id]);
    }
  }
  if (failure) throw failure;
});

async function setMapping(tenant, itemId, integrationId, externalItemId) {
  await ownedItem(tenant, itemId);
  await integrations.owned(tenant, integrationId);
  try {
    await db.query(
      `INSERT INTO provider_menu_mappings (integration_id,menu_item_id,external_item_id) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE external_item_id=IF(menu_item_id=VALUES(menu_item_id), VALUES(external_item_id), external_item_id), sync_status='pending'`,
      [integrationId, itemId, externalItemId]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw conflict('That platform item ID is already used');
    throw e;
  }
  const saved = await db.one('SELECT external_item_id FROM provider_menu_mappings WHERE integration_id=? AND menu_item_id=?', [integrationId, itemId]);
  if (saved?.external_item_id !== externalItemId) throw conflict('That platform item ID is already used');
}

async function sync(tenant, integrationId) {
  const integration = await integrations.owned(tenant, integrationId);
  if (integration.status !== 'connected') throw bad('Connect the platform first');
  const items = await db.query(
    `SELECT m.id, m.name, m.description, m.price, m.is_veg, m.is_available, c.name AS category, c.branch_id, p.external_item_id
       FROM menu_items m JOIN menu_categories c ON c.id=m.category_id
       LEFT JOIN provider_menu_mappings p ON p.menu_item_id=m.id AND p.integration_id=?
      WHERE m.restaurant_id=?`, [integrationId, tenant.restaurantId]);
  if (!items.length) throw bad('Add menu items before synchronising');
  const payload = items.map((i) => ({
    itemId: i.external_item_id || String(i.id), name: i.name, description: i.description, price: i.price,
    veg: !!i.is_veg, available: !!i.is_available, category: i.category, branchId: i.branch_id,
  }));
  for (const [index, item] of items.entries()) {
    await db.query(
      `INSERT IGNORE INTO provider_menu_mappings (integration_id,menu_item_id,external_item_id) VALUES (?,?,?)`,
      [integrationId, item.id, payload[index].itemId]);
  }
  const mark = (status, error) => db.query(
    `UPDATE provider_menu_mappings SET sync_status=?, sync_error=?, synced_at=IF(?='synced', UTC_TIMESTAMP(), synced_at) WHERE integration_id=?`,
    [status, error, status, integrationId]);
  const ctx = await integrations.context(integrationId);
  try {
    await integrations.call(ctx, 'menu.sync', (a) => a.syncMenu(ctx, payload));
  } catch (e) {
    await mark(e.code === 'PARTNER_ACCESS_REQUIRED' ? 'unsupported' : 'failed', e.message.slice(0, 255));
    throw e;
  }
  await mark('synced', null);
  return { synced: items.length, simulated: integration.mode === 'demo' };
}

module.exports = { menu, createCategory, updateCategory, deleteCategory, saveItem, setAvailability, deleteItem, setMapping, sync };
