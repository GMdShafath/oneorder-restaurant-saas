const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });

const get = (name, fallback = '') => process.env[name] || fallback;

const env = {
  nodeEnv: get('NODE_ENV', 'development'),
  isProd: get('NODE_ENV') === 'production',
  isTest: get('NODE_ENV') === 'test',
  port: get('PORT', '3000'), // Passenger/cPanel assigns PORT; the fallback is for local development only
  db: {
    host: get('DB_HOST', '127.0.0.1'),
    port: Number(get('DB_PORT', '3306')),
    user: get('DB_USER'),
    password: get('DB_PASSWORD'),
    database: get('DB_NAME'),
    connectionLimit: Number(get('DB_CONNECTION_LIMIT', '5')),
  },
  jwtSecret: get('JWT_SECRET'),
  encryptionKey: get('ENCRYPTION_KEY'),
  cronSecret: get('CRON_SECRET'),
  corsOrigins: get('CORS_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')),
  appUrl: get('APP_URL', 'http://localhost:5173').replace(/\/$/, ''),
  cookieSameSite: get('COOKIE_SAMESITE', 'lax'),
  smtp: {
    host: get('SMTP_HOST'),
    port: Number(get('SMTP_PORT', '465')),
    user: get('SMTP_USER'),
    password: get('SMTP_PASSWORD'),
    from: get('SMTP_FROM', 'OneOrder <no-reply@example.com>'),
  },
  cloudinary: {
    cloudName: get('CLOUDINARY_CLOUD_NAME'),
    apiKey: get('CLOUDINARY_API_KEY'),
    apiSecret: get('CLOUDINARY_API_SECRET'),
  },
  razorpay: {
    keyId: get('RAZORPAY_KEY_ID'),
    keySecret: get('RAZORPAY_KEY_SECRET'),
    webhookSecret: get('RAZORPAY_WEBHOOK_SECRET'),
    // Only the test suite may point Razorpay at a local stub.
    apiBase: get('NODE_ENV') === 'test' && process.env.RAZORPAY_API_BASE ? process.env.RAZORPAY_API_BASE : 'https://api.razorpay.com/v1',
  },
  // Lets website callback URLs point at localhost. Ignored in production.
  allowPrivateCallbacks: get('ALLOW_PRIVATE_CALLBACKS') === 'true' && get('NODE_ENV') !== 'production',
};

env.validate = () => {
  const missing = [];
  if (!env.db.user) missing.push('DB_USER');
  if (!env.db.database) missing.push('DB_NAME');
  if (env.jwtSecret.length < 32) missing.push('JWT_SECRET (32+ characters)');
  if (!/^[0-9a-f]{64}$/i.test(env.encryptionKey)) missing.push('ENCRYPTION_KEY (64 hex characters)');
  if (missing.length) throw new Error(`Missing or invalid environment variables: ${missing.join(', ')}`);
};

module.exports = env;
