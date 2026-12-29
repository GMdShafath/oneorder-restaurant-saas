const db = require('../config/db');
const inventory = require('./inventoryService');
const integrations = require('./integrationService');
const { notify } = require('./notificationService');
const { scope } = require('../models/tenantModel');
const { randomToken } = require('../utils/crypto');
const { bad, notFound, conflict, forbidden } = require('../utils/errors');

const ACTIONS = {
  accept: { from: ['new'], to: 'accepted' },
  reject: { from: ['new'], to: 'rejected' },
  prepare: { from: ['accepted'], to: 'preparing', kitchen: true },
  ready: { from: ['preparing'], to: 'ready', kitchen: true },
  complete: { from: ['ready'], to: 'completed' },
};
const ACTIVE = ['new', 'accepted', 'preparing', 'ready'];
const LOCK_SECONDS = 60;

const orderNumber = () => `OO${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomToken(4).toUpperCase()}`;

/**
 * Creates an order from a normalised provider payload. Idempotent: the unique
 * key on (integration, provider order id) makes repeats return the existing row.
 */
async function ingest(integration, data) {
  const outlets = await db.query('SELECT branch_id, external_outlet_id FROM provider_outlets WHERE integration_id=?', [integration.id]);
  let branchId = data.branchId || outlets.find((o) => o.external_outlet_id === data.outletId)?.branch_id;
  if (!branchId) {
    const branches = await db.query('SELECT id FROM restaurant_branches WHERE restaurant_id=? AND is_active=1', [integration.restaurant_id]);
    if (branches.length !== 1 || outlets.length) throw bad(`No branch is mapped to outlet "${data.outletId || ''}"`);
    branchId = branches[0].id;
  }
  const mock = integration.mode === 'demo' ? 1 : 0;
  try {
    return await db.transaction(async (tx) => {
      const r = await tx.query(
        `INSERT INTO orders (order_number,restaurant_id,branch_id,integration_id,provider,provider_order_id,is_mock,
                             customer_name,customer_phone,notes,total,commission,payout,placed_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [orderNumber(), integration.restaurant_id, branchId, integration.id, integration.provider, data.orderId, mock,
          data.customer?.name || null, data.customer?.phone || null, data.notes || null, data.total,
          data.commission ?? null, data.payout ?? null, data.placedAt ? new Date(data.placedAt) : new Date()]);
      for (const item of data.items) {
        // Resolve the provider's item id through the mapping, within this branch only.
        const match = item.itemId ? await tx.one(
          `SELECT m.id FROM menu_items m JOIN menu_categories c ON c.id=m.category_id
             LEFT JOIN provider_menu_mappings p ON p.menu_item_id=m.id AND p.integration_id=?
            WHERE c.branch_id=? AND m.restaurant_id=? AND (p.external_item_id=? OR m.id=?) ORDER BY p.external_item_id=? DESC LIMIT 1`,
          [integration.id, branchId, integration.restaurant_id, item.itemId, /^\d+$/.test(item.itemId) ? item.itemId : 0, item.itemId]) : null;
        await tx.query('INSERT INTO order_items (order_id,menu_item_id,name,quantity,unit_price,notes) VALUES (?,?,?,?,?,?)',
          [r.insertId, match?.id || null, item.name, item.quantity, item.unitPrice, item.notes || null]);
      }
      await tx.query('INSERT INTO order_status_history (order_id,to_status,note) VALUES (?,?,?)', [r.insertId, 'new', mock ? 'Demo order' : 'Received from provider']);
      await notify(tx, integration.restaurant_id, branchId, 'new_order',
        `New ${mock ? 'DEMO ' : ''}order from ${integration.provider}`, `${data.items.length} item(s), ₹${data.total}`);
      return { id: r.insertId, duplicate: false };
    });
  } catch (e) {
    if (e.code !== 'ER_DUP_ENTRY') throw e;
    const existing = await db.one('SELECT id FROM orders WHERE integration_id=? AND provider_order_id=?', [integration.id, data.orderId]);
    if (!existing) throw e;
    return { id: existing.id, duplicate: true };
  }
}

/** A cancellation pushed by the provider. */
async function cancelFromProvider(integration, providerOrderId) {
  await db.transaction(async (tx) => {
    const order = await tx.one('SELECT * FROM orders WHERE integration_id=? AND provider_order_id=? FOR UPDATE', [integration.id, providerOrderId]);
    if (!order) throw notFound('Order to cancel has not arrived yet'); // retried later
    if (!ACTIVE.includes(order.status)) return;
    await inventory.reverseForOrder(tx, order.id);
    await tx.query("UPDATE orders SET status='cancelled' WHERE id=?", [order.id]);
    await tx.query('INSERT INTO order_status_history (order_id,from_status,to_status,note) VALUES (?,?,?,?)',
      [order.id, order.status, 'cancelled', 'Cancelled by provider']);
    await notify(tx, order.restaurant_id, order.branch_id, 'order_cancelled', `Order ${order.order_number} cancelled`, `Cancelled on ${order.provider}`);
  });
}

/** `amount` is the total refunded so far, so redelivery cannot double count. */
async function refundFromProvider(integration, providerOrderId, amount) {
  const r = await db.query('UPDATE orders SET refund=LEAST(?, total) WHERE integration_id=? AND provider_order_id=?', [amount, integration.id, providerOrderId]);
  if (!r.affectedRows) throw notFound('Order to refund has not arrived yet');
}

/**
 * Applies a staff action. Stock is reserved first, the provider is then asked to
 * confirm, and the new status is stored only after it does.
 */
async function act(tenant, user, orderId, action) {
  const rule = ACTIONS[action];
  if (!rule) throw notFound('Unknown action');
  if (!user.permissions.includes('orders.manage') && !(rule.kitchen && user.permissions.includes('orders.kitchen'))) throw forbidden();
  const f = scope(tenant);

  const order = await db.transaction(async (tx) => {
    const o = await tx.one(`SELECT * FROM orders WHERE id=? AND ${f.sql} FOR UPDATE`, [orderId, ...f.params]);
    if (!o) throw notFound('Order not found');
    if (!rule.from.includes(o.status)) throw conflict(`This order is already ${o.status}`, 'INVALID_TRANSITION');
    if (o.action_lock_at && Date.now() - o.action_lock_at.getTime() < LOCK_SECONDS * 1000) {
      throw conflict('Another update for this order is in progress', 'BUSY');
    }
    if (action === 'accept') await inventory.applyForOrder(tx, o, user.id);
    await tx.query('UPDATE orders SET action_lock_at=UTC_TIMESTAMP() WHERE id=?', [o.id]);
    return o;
  });

  try {
    const ctx = await integrations.context(order.integration_id);
    if (ctx.integration.status === 'disconnected') throw conflict('Reconnect this platform before updating its orders', 'DISCONNECTED');
    // A demo order must never be sent to a real platform, even after switching to live.
    if (!order.is_mock && ctx.integration.mode === 'demo') throw conflict('Reconnect in live or sandbox mode to update this order', 'MODE_CHANGED');
    if (order.is_mock) ctx.integration.mode = 'demo';
    await integrations.call(ctx, `order.${rule.to}`, (a) => a.updateOrderStatus(ctx, order, rule.to));
  } catch (e) {
    await db.transaction(async (tx) => {
      if (action === 'accept') await inventory.reverseForOrder(tx, order.id);
      await tx.query('UPDATE orders SET action_lock_at=NULL WHERE id=?', [order.id]);
    });
    throw e;
  }

  await db.transaction(async (tx) => {
    const r = await tx.query('UPDATE orders SET status=?, action_lock_at=NULL WHERE id=? AND status=?', [rule.to, order.id, order.status]);
    if (!r.affectedRows) throw conflict('The order changed while updating (it may have been cancelled)', 'INVALID_TRANSITION');
    if (action === 'reject') await inventory.reverseForOrder(tx, order.id);
    await tx.query('INSERT INTO order_status_history (order_id,from_status,to_status,user_id) VALUES (?,?,?,?)', [order.id, order.status, rule.to, user.id]);
  });
  return get(tenant, user, order.id);
}

/** Kitchen staff see what to cook, not customer details or money. */
function present(user, order, items) {
  const o = { ...order, items: items.filter((i) => i.order_id === order.id) };
  delete o.action_lock_at;
  delete o.stock_applied;
  if (!user.permissions.includes('orders.view')) {
    for (const k of ['customer_name', 'customer_phone', 'total', 'commission', 'payout', 'refund']) delete o[k];
    o.items = o.items.map(({ unit_price, ...rest }) => rest);
  }
  return o;
}

async function withItems(user, orders) {
  if (!orders.length) return [];
  const items = await db.query('SELECT order_id,name,quantity,unit_price,notes FROM order_items WHERE order_id IN (?) ORDER BY id', [orders.map((o) => o.id)]);
  return orders.map((o) => present(user, o, items));
}

const SELECT = 'SELECT o.*, b.name AS branch_name FROM orders o JOIN restaurant_branches b ON b.id=o.branch_id';

function filters(tenant, q) {
  const f = scope(tenant, 'o', q.branchId);
  let { sql } = f;
  const params = [...f.params];
  if (q.status) { sql += ' AND o.status=?'; params.push(q.status); }
  if (q.provider) { sql += ' AND o.provider=?'; params.push(q.provider); }
  if (q.search) {
    sql += ' AND (o.order_number LIKE ? OR o.provider_order_id LIKE ?)';
    const like = `%${q.search.replace(/[\\%_]/g, '\\$&')}%`;
    params.push(like, like);
  }
  return { sql, params };
}

async function list(tenant, user, q) {
  const f = filters(tenant, q);
  const rows = await db.query(`${SELECT} WHERE ${f.sql} ORDER BY o.placed_at DESC, o.id DESC LIMIT ? OFFSET ?`,
    [...f.params, q.pageSize, (q.page - 1) * q.pageSize]);
  const total = await db.one(`SELECT COUNT(*) AS n FROM orders o WHERE ${f.sql}`, f.params);
  return { orders: await withItems(user, rows), total: total.n, page: q.page, pageSize: q.pageSize };
}

async function active(tenant, user, q) {
  const f = scope(tenant, 'o', q.branchId);
  const rows = await db.query(`${SELECT} WHERE ${f.sql} AND o.status IN (?) ORDER BY o.placed_at, o.id LIMIT 200`, [...f.params, ACTIVE]);
  return withItems(user, rows);
}

async function get(tenant, user, orderId) {
  const f = scope(tenant, 'o');
  const row = await db.one(`${SELECT} WHERE o.id=? AND ${f.sql}`, [orderId, ...f.params]);
  if (!row) throw notFound('Order not found');
  const [order] = await withItems(user, [row]);
  order.history = await db.query(
    `SELECT h.from_status,h.to_status,h.note,h.created_at,u.name AS user_name FROM order_status_history h
       LEFT JOIN users u ON u.id=h.user_id WHERE h.order_id=? ORDER BY h.id`, [row.id]);
  return order;
}

const SAMPLE = [['Paneer Butter Masala', 240], ['Chicken Biryani', 280], ['Butter Naan', 45], ['Veg Fried Rice', 180], ['Masala Dosa', 120]];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Simulated order for trying the workflow. Always flagged is_mock. */
async function createDemo(tenant, integrationId, branchId) {
  const integration = await integrations.owned(tenant, integrationId);
  if (integration.mode !== 'demo' || integration.status !== 'connected') throw bad('Demo orders need a connected demo-mode platform');
  const branch = branchId || (await db.one('SELECT id FROM restaurant_branches WHERE restaurant_id=? AND is_active=1 ORDER BY id', [tenant.restaurantId])).id;
  if (!(await db.one('SELECT id FROM restaurant_branches WHERE id=? AND restaurant_id=?', [branch, tenant.restaurantId]))) throw notFound('Branch not found');
  const menu = await db.query(
    `SELECT m.id, m.name, m.price FROM menu_items m JOIN menu_categories c ON c.id=m.category_id
      WHERE c.branch_id=? AND m.restaurant_id=? AND m.is_available=1 LIMIT 100`, [branch, tenant.restaurantId]);
  const items = [];
  const used = new Set();
  for (let i = 0; i < 1 + Math.floor(Math.random() * 3); i += 1) {
    const choice = menu.length ? pick(menu) : null;
    const [name, price] = choice ? [choice.name, choice.price] : pick(SAMPLE);
    if (used.has(name)) continue;
    used.add(name);
    items.push({ itemId: choice ? String(choice.id) : null, name, unitPrice: price, quantity: 1 + Math.floor(Math.random() * 2) });
  }
  return ingest(integration, {
    orderId: `DEMO-${randomToken(6)}`, branchId: branch, customer: { name: 'Demo Customer' }, notes: 'Demo order - not a real customer',
    items, total: items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
  });
}

module.exports = { ingest, cancelFromProvider, refundFromProvider, act, list, active, get, filters, createDemo, ACTIONS };
