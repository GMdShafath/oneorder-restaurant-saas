const nodemailer = require('nodemailer');
const env = require('../config/env');

let transport;
const outbox = []; // test mode only

async function send(to, subject, text) {
  if (env.isTest) return void outbox.push({ to, subject, text });
  if (!env.smtp.host) {
    // Without SMTP, development prints the mail; production must not leak codes into logs.
    console.log(env.isProd ? `[mail] SMTP not configured; "${subject}" was not sent` : `[mail] to=${to} subject=${subject}\n${text}`);
    return;
  }
  transport ||= nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: { user: env.smtp.user, pass: env.smtp.password },
    connectionTimeout: 10000,
  });
  await transport.sendMail({ from: env.smtp.from, to, subject, text });
}

/** Mail failures must never break the request that triggered them. */
const trySend = (...args) => send(...args).catch((e) => console.error('[mail]', e.message));

module.exports = { send: trySend, outbox };
