const crypto = require('crypto');
const env = require('../config/env');

const key = () => Buffer.from(env.encryptionKey, 'hex');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
const otp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function encrypt(object) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(object), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

function decrypt(text) {
  const raw = Buffer.from(text, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
}

module.exports = { sha256, hmac, randomToken, otp, safeEqual, encrypt, decrypt };
