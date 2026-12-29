// Run by cPanel Cron every minute. Short-lived and safe to overlap.
const env = require('../src/config/env');
const db = require('../src/config/db');
require('../src/server'); // loads every service, which registers the job handlers
const jobs = require('../src/services/jobService');
const maintenance = require('../src/jobs/maintenance');

(async () => {
  env.validate();
  const out = await jobs.runDue({ budgetMs: 45000, maintenance });
  if (out.processed) console.log(`Processed ${out.processed} job(s)`);
  await db.close();
})().catch((e) => {
  console.error('Cron failed:', e.message);
  process.exit(1);
});
