const db = require('../config/db');
const mail = require('./mailService');
const { notFound } = require('../utils/errors');

async function create({ restaurantId = null, userId = null, name = null, email = null, subject, message }) {
  return db.transaction(async (tx) => {
    const r = await tx.query('INSERT INTO support_tickets (restaurant_id,user_id,contact_name,contact_email,subject) VALUES (?,?,?,?,?)',
      [restaurantId, userId, name, email, subject]);
    await tx.query('INSERT INTO support_messages (ticket_id,user_id,body) VALUES (?,?,?)', [r.insertId, userId, message]);
    return { id: r.insertId };
  });
}

/** restaurantId === null means the platform admin, who sees everything. */
async function list(restaurantId) {
  return db.query(
    `SELECT t.*, r.name AS restaurant_name FROM support_tickets t LEFT JOIN restaurants r ON r.id=t.restaurant_id
      ${restaurantId ? 'WHERE t.restaurant_id=?' : ''} ORDER BY t.updated_at DESC LIMIT 200`, restaurantId ? [restaurantId] : []);
}

async function get(restaurantId, id) {
  const ticket = await db.one('SELECT * FROM support_tickets WHERE id=?', [id]);
  if (!ticket || (restaurantId && ticket.restaurant_id !== restaurantId)) throw notFound('Ticket not found');
  ticket.messages = await db.query(
    `SELECT m.id, m.body, m.created_at, u.name AS author, (u.role_id=1) AS from_support
       FROM support_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.ticket_id=? ORDER BY m.id`, [id]);
  return ticket;
}

async function reply(restaurantId, id, userId, message) {
  const ticket = await get(restaurantId, id);
  await db.query('INSERT INTO support_messages (ticket_id,user_id,body) VALUES (?,?,?)', [id, userId, message]);
  await db.query('UPDATE support_tickets SET status=?, updated_at=UTC_TIMESTAMP() WHERE id=?', [restaurantId ? 'open' : 'answered', id]);
  if (!restaurantId) {
    const to = ticket.contact_email || (await db.one('SELECT email FROM users WHERE id=?', [ticket.user_id]))?.email;
    if (to) await mail.send(to, `Re: ${ticket.subject}`, message);
  }
}

const setStatus = (id, status) => db.query('UPDATE support_tickets SET status=? WHERE id=?', [status, id]);

module.exports = { create, list, get, reply, setStatus };
