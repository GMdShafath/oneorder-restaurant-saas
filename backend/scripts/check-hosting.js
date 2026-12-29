// Run on the real hosting account to verify compatibility ("Run JS script" > check-hosting).
const os = require('os');
const dns = require('dns/promises');
const env = require('../src/config/env');

const results = [];
const check = async (name, fn) => {
  try {
    results.push(['PASS', name, await fn()]);
  } catch (e) {
    results.push(['FAIL', name, e.message]);
  }
};

(async () => {
  await check('Node.js version (20+)', () => {
    if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(`${process.versions.node} is too old`);
    return process.versions.node;
  });
  await check('npm packages installed', () => {
    Object.keys(require('../package.json').dependencies).forEach((d) => require.resolve(d));
    return 'all found';
  });
  await check('Environment variables', () => { env.validate(); return 'complete'; });
  await check('Database connection', async () => {
    const db = require('../src/config/db');
    const row = await db.one('SELECT VERSION() AS v');
    const schema = await db.one('SELECT MAX(version) AS v FROM schema_migrations').catch(() => null);
    await db.close();
    if (!schema) throw new Error(`${row.v} reachable, but database-schema.sql is not imported`);
    return `${row.v}, schema v${schema.v}`;
  });
  await check('Outbound HTTPS', async () => {
    const res = await fetch('https://api.razorpay.com/v1/', { signal: AbortSignal.timeout(10000) });
    return `reached Razorpay (HTTP ${res.status})`;
  });
  await check('DNS resolution', async () => (await dns.lookup('api.cloudinary.com')).address);
  await check('Resources (as reported by the server)', () => `${os.cpus().length} CPU, ${Math.round(os.totalmem() / 1e9)} GB total RAM; check your plan limits in cPanel > Resource Usage`);

  for (const [status, name, detail] of results) console.log(`${status}  ${name}: ${detail}`);
  console.log('\nCheck by hand: Cron Jobs present in cPanel; incoming webhooks reach https://<your-api>/v1/health from outside.');
  console.log('WebSockets are not required: live updates use polling.');
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})();
