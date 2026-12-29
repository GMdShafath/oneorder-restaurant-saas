const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const env = require('./config/env');
const errorHandler = require('./middleware/errorHandler');
const webhooks = require('./services/webhookService');
const billing = require('./services/billingService');
const jobs = require('./services/jobService');
const maintenance = require('./jobs/maintenance');
const { safeEqual } = require('./utils/crypto');
const { notFound, unauthorized } = require('./utils/errors');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // cPanel terminates TLS in front of Passenger
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  }));
  app.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  const api = express.Router();
  const limit = (max) => rateLimit({ windowMs: 60000, limit: max, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest });

  // Webhooks need the raw bytes for signature checks, so they come before the JSON parser.
  const raw = express.raw({ type: '*/*', limit: '256kb' });
  api.post('/webhooks/website/:key', limit(600), raw, async (req, res) => {
    res.json(await webhooks.receiveWebsite(req.params.key, req.headers, req.body));
  });
  api.post('/webhooks/razorpay', limit(300), raw, async (req, res) => res.json(await billing.webhook(req.headers, req.body)));

  api.use(limit(600), express.json({ limit: '256kb' }), cookieParser());

  // Alternative to the CLI cron job for hosts where calling Node from cron is awkward.
  api.post('/cron/run', async (req, res) => {
    if (env.cronSecret.length < 24 || !safeEqual(req.headers['x-cron-secret'] || '', env.cronSecret)) throw unauthorized();
    res.json(await jobs.runDue({ budgetMs: 25000, maintenance }));
  });

  api.use('/auth', require('./routes/authRoutes'));
  api.use(require('./routes/publicRoutes'));
  api.use('/restaurant', require('./routes/restaurantRoutes'));
  api.use('/orders', require('./routes/orderRoutes'));
  api.use('/integrations', require('./routes/integrationRoutes'));
  api.use('/analytics', require('./routes/analyticsRoutes'));
  api.use('/billing', require('./routes/billingRoutes'));
  api.use('/admin', require('./routes/adminRoutes'));
  api.use(require('./routes/menuRoutes'));
  api.use(() => { throw notFound('Unknown endpoint'); });

  // Passenger may or may not strip the application's base URL ("/api"), so serve both.
  app.use(['/api/v1', '/v1'], api);
  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } }));
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
