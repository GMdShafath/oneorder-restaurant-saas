# Deploying OneOrder on cPanel

No SSH needed. Replace `yourdomain.com` and `USER` (your cPanel username).

## 0. Check your hosting plan first

| Requirement | Where to look |
|---|---|
| **Setup Node.js App** with **Node 20 or newer** | cPanel > Software |
| MySQL 5.7+ or MariaDB 10.3+ | cPanel > Databases |
| Cron Jobs, ideally every minute | cPanel > Advanced |
| HTTPS certificate (AutoSSL) | cPanel > Security > SSL/TLS Status |
| Outbound HTTPS (Razorpay, Cloudinary, your website) and SMTP | ask the host |
| Memory/process limits (512 MB or more recommended) | cPanel > Resource Usage |

If there is no Node.js app manager or no Node 20+, this application cannot run on that plan.
WebSockets are not required. If cron cannot run every minute, use the shortest interval allowed;
only retries, reminders and availability updates are delayed.

## 1. Create the database

1. cPanel > **MySQL Database Wizard**.
2. Create the database, e.g. `oneorder` (cPanel names it `USER_oneorder`).

## 2. Create the database user

1. In the wizard create a user with a strong generated password.
2. Grant **ALL PRIVILEGES** on this database.

## 3. Import the schema

1. cPanel > **phpMyAdmin**, select `USER_oneorder`.
2. **Import** > choose `database-schema.sql` > **Go**. It is safe to run again.

## 4. Upload the backend (outside public_html)

1. cPanel > **File Manager**, in your home folder create `oneorder-backend`.
2. Upload `release/oneorder-backend.zip` there and **Extract**. `app.js` must be directly inside `oneorder-backend`.
3. Do **not** upload a `node_modules` folder.

## 5. Configure environment variables

In `oneorder-backend`, copy `.env.example` to `.env` (enable *Show Hidden Files*) and fill it in.

Use the `.env` file rather than the variables box in Setup Node.js App: **cron jobs do not receive
those variables**.

- `NODE_ENV=production`; delete any `PORT` line.
- `DB_HOST=localhost`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.
- `JWT_SECRET`: 48+ random characters. `ENCRYPTION_KEY`: exactly 64 hex characters (0-9, a-f).
  Use a password manager to generate both, and keep a copy of `ENCRYPTION_KEY` somewhere safe.
- `CORS_ORIGINS` and `APP_URL`: `https://yourdomain.com` (add `www` variant in `CORS_ORIGINS` if used).
- SMTP: create a mailbox in cPanel > Email Accounts and use its server, port 465, address and password.
  **Without SMTP nobody can verify their account.**
- Cloudinary and Razorpay keys when you have them.

Set the file permission of `.env` to `600`.

## 6. Create the Node.js application

cPanel > **Setup Node.js App** > **Create Application**:

| Field | Value |
|---|---|
| Node.js version | 20 or newer |
| Application mode | Production |
| Application root | `oneorder-backend` |
| Application URL | `yourdomain.com/api` |
| Application startup file | `app.js` |

Click **Create**.

## 7. Install dependencies and check

1. On the application page click **Run NPM Install**.
2. Use **Run JS script** > `check-hosting`. Every line should say `PASS`. Fix any `FAIL` before going on.
3. Click **Restart**, then open `https://yourdomain.com/api/v1/health` - expect `{"ok":true}`.

## 8. Create the Super Admin

1. Add `ADMIN_EMAIL=` and `ADMIN_PASSWORD=` (12+ characters) to `.env`.
2. **Run JS script** > `create-admin`.
3. Delete the `ADMIN_PASSWORD` line.

If your host has no **Run JS script** button, add a one-off cron job using the node path from step 11
with `scripts/create-admin.js`, let it run once, then delete the job.

## 9. Upload the frontend

1. Back up any existing `public_html/.htaccess`.
2. Upload `release/oneorder-frontend.zip` to `public_html` and **Extract**. You should see
   `index.html`, `assets/`, `config.js` and `.htaccess` (hidden). Keep the `api` folder cPanel created.

**API address:** `config.js` defaults to `/api/v1`, which matches step 6. If you host the API elsewhere
(e.g. `api.yourdomain.com`), edit `config.js` to `https://api.yourdomain.com/v1`. No rebuild needed.
Use `COOKIE_SAMESITE=lax` for the same site, `none` for a different domain (some browsers block that,
so prefer the same domain).

To build yourself: `cd frontend && npm install && npm run build`, then upload the contents of `dist/`.

## 10. HTTPS

1. cPanel > **SSL/TLS Status** > run AutoSSL.
2. `.htaccess` already redirects HTTP to HTTPS. Production cookies require HTTPS.

## 11. Cron job

In Setup Node.js App, copy the path shown in "Enter to the virtual environment", for example
`source /home/USER/nodevenv/oneorder-backend/20/bin/activate`. The node binary is in the same `bin` folder.

cPanel > **Cron Jobs**, every minute (`* * * * *`):

```
/home/USER/nodevenv/oneorder-backend/20/bin/node /home/USER/oneorder-backend/cron/worker.js >> /home/USER/oneorder-cron.log 2>&1
```

Alternative if running Node from cron is blocked (set `CRON_SECRET` first):

```
curl -fsS -X POST -H "X-Cron-Secret: YOUR_CRON_SECRET" https://yourdomain.com/api/v1/cron/run > /dev/null
```

Overlapping runs are prevented by a database lock. The Admin overview warns when cron has not run.

## 12. Third-party setup

- **Razorpay:** add `RAZORPAY_KEY_ID`/`KEY_SECRET`; in Razorpay create a webhook to
  `https://yourdomain.com/api/v1/webhooks/razorpay` for `payment.captured`, `payment.failed`,
  `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`. Test with test-mode keys first.
- **Cloudinary:** add the cloud name, API key and secret.
- Restart the app after any `.env` change.

## 13. Test after deployment

- [ ] `/api/v1/health` returns ok
- [ ] Refresh `https://yourdomain.com/pricing` - no 404
- [ ] Register a restaurant and receive the email code
- [ ] Admin approves it
- [ ] Connect a demo platform, create a demo order, accept > prepare > ready > complete
- [ ] Kitchen login shows the order; alerts sound after "Turn on alerts"
- [ ] Connect your website in sandbox mode and send a signed test order
- [ ] A Razorpay test payment activates the plan
- [ ] Admin overview shows no cron warning

## Updates, logs and backups

- **Update:** upload new files (keep `.env`), Run NPM Install if `package.json` changed, **Restart**.
- **Logs:** Admin > Logs; the Node app's `stderr.log` in `oneorder-backend`; the cron log.
- **Backups:** export the database weekly or more often from phpMyAdmin (or cPanel > Backup) and
  store a copy off the server together with `.env`. Restore by importing the export into an empty database.

## Troubleshooting

| Symptom | Check |
|---|---|
| 503 / app not starting | `stderr.log`; a missing `.env` value is named there |
| Login works but refresh signs you out | HTTPS on, `COOKIE_SAMESITE`, `CORS_ORIGINS` exactly matches the site |
| "Cannot reach the server" | `config.js` value; open the health URL |
| 404 on page refresh | `.htaccess` missing from `public_html` |
