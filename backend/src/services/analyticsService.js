const PDFDocument = require('pdfkit');
const db = require('../config/db');
const { scope } = require('../models/tenantModel');
const { toCsv } = require('../utils/csv');
const { bad } = require('../utils/errors');

const OFFSET_MINUTES = 330; // India Standard Time
const SALE = "('accepted','preparing','ready','completed')";
const LOCAL = `DATE_ADD(o.placed_at, INTERVAL ${OFFSET_MINUTES} MINUTE)`;

const today = () => new Date(Date.now() + OFFSET_MINUTES * 60000).toISOString().slice(0, 10);
const utcStart = (localDate) => new Date(Date.parse(`${localDate}T00:00:00Z`) - OFFSET_MINUTES * 60000);
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function range(tenant, q, defaultDays) {
  const to = q.to || today();
  const from = q.from || addDays(to, -(defaultDays - 1));
  if (from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 731) throw bad('Choose a date range of up to two years');
  // Demo orders are left out as soon as the restaurant has any real ones.
  let demo = q.includeDemo;
  if (demo === undefined) demo = !(await db.one('SELECT 1 AS x FROM orders WHERE restaurant_id=? AND is_mock=0 LIMIT 1', [tenant.restaurantId]));
  const f = scope(tenant, 'o', q.branchId);
  return {
    from, to, demo,
    where: `${f.sql} AND o.placed_at >= ? AND o.placed_at < ?${demo ? '' : ' AND o.is_mock=0'}`,
    params: [...f.params, utcStart(from), utcStart(addDays(to, 1))],
  };
}

async function summary(tenant, q, defaultDays = 30) {
  const r = await range(tenant, q, defaultDays);
  const run = (sql) => db.query(sql.replace('$W', r.where), r.params);
  const [statuses, platforms, daily, items, hours, branches, money] = await Promise.all([
    run('SELECT o.status, COUNT(*) AS count FROM orders o WHERE $W GROUP BY o.status'),
    run(`SELECT o.provider, COUNT(*) AS orders, SUM(IF(o.status IN ${SALE}, o.total, 0)) AS sales FROM orders o WHERE $W GROUP BY o.provider`),
    run(`SELECT DATE_FORMAT(${LOCAL}, '%Y-%m-%d') AS date, COUNT(*) AS orders, SUM(IF(o.status IN ${SALE}, o.total, 0)) AS sales
           FROM orders o WHERE $W GROUP BY date ORDER BY date`),
    run(`SELECT oi.name, SUM(oi.quantity) AS quantity, SUM(oi.quantity*oi.unit_price) AS sales FROM orders o
           JOIN order_items oi ON oi.order_id=o.id WHERE $W AND o.status IN ${SALE} GROUP BY oi.name ORDER BY quantity DESC LIMIT 10`),
    run(`SELECT HOUR(${LOCAL}) AS hour, COUNT(*) AS orders FROM orders o WHERE $W GROUP BY hour ORDER BY hour`),
    run(`SELECT b.name, COUNT(*) AS orders, SUM(IF(o.status IN ${SALE}, o.total, 0)) AS sales FROM orders o
           JOIN restaurant_branches b ON b.id=o.branch_id WHERE $W GROUP BY b.id, b.name ORDER BY sales DESC`),
    run(`SELECT COUNT(*) AS orders, COALESCE(SUM(o.total),0) AS gross,
                COALESCE(SUM(COALESCE(o.commission, o.total*i.commission_percent/100)),0) AS commission,
                SUM(o.commission IS NULL) AS estimated_commission_orders,
                COALESCE(SUM(o.payout),0) AS reported_payout, COUNT(o.payout) AS payout_orders
           FROM orders o JOIN integrations i ON i.id=o.integration_id WHERE $W AND o.status IN ${SALE}`),
  ]);
  const [refunds] = await run('SELECT COALESCE(SUM(o.refund),0) AS total FROM orders o WHERE $W');
  const m = money[0];
  const gross = Number(m.gross);
  const count = (s) => Number(statuses.find((x) => x.status === s)?.count || 0);
  const statusCounts = Object.fromEntries(['new', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled'].map((s) => [s, count(s)]));
  return {
    from: r.from, to: r.to, demoIncluded: r.demo,
    totalOrders: Object.values(statusCounts).reduce((a, b) => a + b, 0),
    statusCounts,
    money: {
      grossOrderValue: gross,
      platformCommission: Number(Number(m.commission).toFixed(2)),
      commissionIsEstimate: Number(m.estimated_commission_orders) > 0,
      refunds: Number(refunds.total),
      estimatedRevenue: Number((gross - Number(m.commission) - Number(refunds.total)).toFixed(2)),
      reportedPayout: Number(m.payout_orders) ? Number(m.reported_payout) : null,
      payoutOrders: Number(m.payout_orders),
      averageOrderValue: Number(m.orders) ? Number((gross / Number(m.orders)).toFixed(2)) : 0,
    },
    platforms: platforms.map((p) => ({ provider: p.provider, orders: Number(p.orders), sales: Number(p.sales) })),
    daily: daily.map((d) => ({ date: d.date, orders: Number(d.orders), sales: Number(d.sales) })),
    topItems: items.map((i) => ({ name: i.name, quantity: Number(i.quantity), sales: Number(i.sales) })),
    hours: hours.map((h) => ({ hour: h.hour, orders: Number(h.orders) })),
    branches: branches.map((b) => ({ name: b.name, orders: Number(b.orders), sales: Number(b.sales) })),
  };
}

async function csv(tenant, q) {
  const r = await range(tenant, q, 30);
  const rows = await db.query(
    `SELECT o.order_number, o.provider, o.provider_order_id, b.name AS branch, o.status, o.is_mock, ${LOCAL} AS placed, o.total, o.commission, o.payout, o.refund
       FROM orders o JOIN restaurant_branches b ON b.id=o.branch_id WHERE ${r.where} ORDER BY o.placed_at LIMIT 50000`, r.params);
  return toCsv(
    ['Order', 'Platform', 'Platform order ID', 'Branch', 'Status', 'Demo', 'Placed (IST)', 'Gross', 'Commission', 'Payout', 'Refund'],
    rows.map((o) => [o.order_number, o.provider, o.provider_order_id, o.branch, o.status, o.is_mock ? 'yes' : 'no',
      new Date(o.placed).toISOString().slice(0, 19).replace('T', ' '), o.total, o.commission, o.payout, o.refund]));
}

/** The built-in PDF fonts have no rupee glyph, so amounts are written as "Rs". */
async function pdf(tenant, q, restaurantName, res) {
  const s = await summary(tenant, q);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="oneorder-report-${s.from}-to-${s.to}.pdf"`);
  doc.pipe(res);
  const line = (label, value) => doc.fontSize(10).text(`${label}: ${value}`);
  const rs = (n) => `Rs ${Number(n).toFixed(2)}`;
  const heading = (t) => doc.moveDown().fontSize(13).text(t).moveDown(0.3);
  doc.fontSize(18).text(`${restaurantName} - sales report`);
  line('Period', `${s.from} to ${s.to}${s.demoIncluded ? ' (includes demo orders)' : ''}`);
  heading('Summary');
  line('Orders', s.totalOrders);
  line('Gross order value', rs(s.money.grossOrderValue));
  line(`Platform commission${s.money.commissionIsEstimate ? ' (partly estimated)' : ''}`, rs(s.money.platformCommission));
  line('Refunds', rs(s.money.refunds));
  line('Estimated revenue', rs(s.money.estimatedRevenue));
  line('Payout reported by platforms', s.money.reportedPayout === null ? 'not reported' : rs(s.money.reportedPayout));
  line('Average order value', rs(s.money.averageOrderValue));
  line('Cancelled / rejected', `${s.statusCounts.cancelled} / ${s.statusCounts.rejected}`);
  heading('By platform');
  s.platforms.forEach((p) => line(p.provider, `${p.orders} orders, ${rs(p.sales)}`));
  heading('By branch');
  s.branches.forEach((b) => line(b.name, `${b.orders} orders, ${rs(b.sales)}`));
  heading('Most ordered items');
  s.topItems.forEach((i) => line(i.name, `${i.quantity} sold, ${rs(i.sales)}`));
  heading('Daily');
  s.daily.forEach((d) => line(d.date, `${d.orders} orders, ${rs(d.sales)}`));
  doc.end();
}

module.exports = { summary, csv, pdf, today };
