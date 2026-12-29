const db = require('../config/db');
const { notify } = require('./notificationService');
const jobs = require('./jobService');
const { ownedBranch, scope } = require('../models/tenantModel');
const { AppError, notFound, conflict } = require('../utils/errors');

/** Applies a signed change to a locked inventory row and records it. */
async function move(tx, item, change, reason, { orderId = null, userId = null, note = null } = {}) {
  const balance = Math.round((item.quantity + change) * 1000) / 1000;
  if (balance < 0) {
    throw new AppError(409, `Not enough ${item.name} in stock (${item.quantity} ${item.unit} left)`, 'INSUFFICIENT_STOCK');
  }
  await tx.query('UPDATE inventory SET quantity=? WHERE id=?', [balance, item.id]);
  await tx.query('INSERT INTO inventory_transactions (inventory_id,change_qty,balance_after,reason,order_id,user_id,note) VALUES (?,?,?,?,?,?,?)',
    [item.id, change, balance, reason, orderId, userId, note]);
  if (balance <= item.min_quantity && item.quantity > item.min_quantity) {
    await notify(tx, item.restaurant_id, item.branch_id, 'low_stock', `Low stock: ${item.name}`, `${balance} ${item.unit} left`);
  }
  item.quantity = balance;
}

/** Marks dishes unavailable once an ingredient can no longer cover one serving. */
async function disableUnmakeable(tx, inventoryIds) {
  if (!inventoryIds.length) return;
  const rows = await tx.query(
    `SELECT DISTINCT m.id FROM menu_items m
       JOIN menu_item_ingredients r ON r.menu_item_id=m.id JOIN inventory i ON i.id=r.inventory_id
      WHERE m.is_available=1 AND i.id IN (?) AND i.quantity < r.quantity`, [inventoryIds]);
  for (const { id } of rows) {
    await tx.query('UPDATE menu_items SET is_available=0 WHERE id=?', [id]);
    await jobs.enqueue('menu.availability', { menuItemId: id }, { dedupeKey: `availability:${id}` });
  }
}

/** Deducts recipe quantities for an order. Rows are locked in id order to avoid deadlocks. */
async function applyForOrder(tx, order, userId) {
  if (order.stock_applied) return;
  const needs = await tx.query(
    `SELECT r.inventory_id, SUM(r.quantity * oi.quantity) AS qty
       FROM order_items oi JOIN menu_item_ingredients r ON r.menu_item_id=oi.menu_item_id
      WHERE oi.order_id=? GROUP BY r.inventory_id ORDER BY r.inventory_id`, [order.id]);
  for (const need of needs) {
    const item = await tx.one('SELECT * FROM inventory WHERE id=? FOR UPDATE', [need.inventory_id]);
    await move(tx, item, -Number(need.qty), 'order', { orderId: order.id, userId });
  }
  if (needs.length) {
    await tx.query('UPDATE orders SET stock_applied=1 WHERE id=?', [order.id]);
    await disableUnmakeable(tx, needs.map((n) => n.inventory_id));
  }
}

async function reverseForOrder(tx, orderId) {
  const order = await tx.one('SELECT stock_applied FROM orders WHERE id=? FOR UPDATE', [orderId]);
  if (!order.stock_applied) return;
  const used = await tx.query(
    `SELECT inventory_id, -SUM(change_qty) AS qty FROM inventory_transactions WHERE order_id=? GROUP BY inventory_id ORDER BY inventory_id`, [orderId]);
  for (const u of used) {
    if (Number(u.qty) <= 0) continue;
    const item = await tx.one('SELECT * FROM inventory WHERE id=? FOR UPDATE', [u.inventory_id]);
    await move(tx, item, Number(u.qty), 'order_reversal', { orderId });
  }
  await tx.query('UPDATE orders SET stock_applied=0 WHERE id=?', [orderId]);
}

async function list(tenant, branchId) {
  const f = scope(tenant, 'i', branchId);
  return db.query(
    `SELECT i.*, b.name AS branch_name, (i.quantity <= i.min_quantity) AS low
       FROM inventory i JOIN restaurant_branches b ON b.id=i.branch_id WHERE ${f.sql} ORDER BY low DESC, i.name`, f.params);
}

async function create(tenant, input, userId) {
  await ownedBranch(tenant, input.branchId);
  try {
    return await db.transaction(async (tx) => {
      const r = await tx.query('INSERT INTO inventory (restaurant_id,branch_id,name,unit,quantity,min_quantity) VALUES (?,?,?,?,0,?)',
        [tenant.restaurantId, input.branchId, input.name, input.unit, input.minQuantity]);
      if (input.quantity > 0) {
        const item = await tx.one('SELECT * FROM inventory WHERE id=? FOR UPDATE', [r.insertId]);
        await move(tx, item, input.quantity, 'purchase', { userId, note: 'Opening stock' });
      }
      return { id: r.insertId };
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw conflict('That ingredient already exists in this branch');
    throw e;
  }
}

async function ownedItem(tenant, id, runner = db, lock = false) {
  const f = scope(tenant);
  const row = await runner.one(`SELECT * FROM inventory WHERE id=? AND ${f.sql}${lock ? ' FOR UPDATE' : ''}`, [id, ...f.params]);
  if (!row) throw notFound('Ingredient not found');
  return row;
}

async function update(tenant, id, input) {
  await ownedItem(tenant, id);
  await db.query('UPDATE inventory SET name=?, unit=?, min_quantity=? WHERE id=?', [input.name, input.unit, input.minQuantity, id]);
}

async function adjust(tenant, id, { change, reason, note }, userId) {
  return db.transaction(async (tx) => {
    const item = await ownedItem(tenant, id, tx, true);
    await move(tx, item, change, reason, { userId, note });
    await disableUnmakeable(tx, [item.id]);
    return { quantity: item.quantity };
  });
}

async function history(tenant, id) {
  await ownedItem(tenant, id);
  return db.query(
    `SELECT t.id,t.change_qty,t.balance_after,t.reason,t.note,t.created_at,u.name AS user_name, o.order_number
       FROM inventory_transactions t LEFT JOIN users u ON u.id=t.user_id LEFT JOIN orders o ON o.id=t.order_id
      WHERE t.inventory_id=? ORDER BY t.id DESC LIMIT 100`, [id]);
}

async function remove(tenant, id) {
  await ownedItem(tenant, id);
  await db.query('DELETE FROM inventory WHERE id=?', [id]);
}

module.exports = { applyForOrder, reverseForOrder, list, create, update, adjust, history, remove };
