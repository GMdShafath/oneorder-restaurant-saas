# OneOrder

**One restaurant, multiple delivery channels, one dashboard.**

OneOrder is a restaurant order management SaaS for Indian restaurants. Orders from the restaurant's own website
and delivery platforms arrive in a single queue for the counter and the kitchen. It is built to run on ordinary
**cPanel shared hosting**: no Redis, Docker, PM2 or root access.

`React` · `Vite` · `Tailwind CSS` · `Node.js` · `Express` · `MySQL / MariaDB` · `Razorpay`

![Home page](docs/screenshots/home.png)

> **Project status:** complete and tested locally. It has not yet been verified on a real cPanel account, on MariaDB,
> or with real SMTP, Cloudinary or Razorpay keys. Swiggy, Zomato and Magicpin run in **demo mode only**
> (see [Integrations](#integrations)).

## Screenshots

All screenshots use demo data.

| Overview | Orders |
|---|---|
| ![Overview](docs/screenshots/overview.png) | ![Orders](docs/screenshots/orders.png) |
| **Kitchen display** | **Menu** |
| ![Kitchen display](docs/screenshots/kitchen.png) | ![Menu](docs/screenshots/menu.png) |
| **Connected platforms** | **Analytics** |
| ![Connected platforms](docs/screenshots/platforms.png) | ![Analytics](docs/screenshots/analytics.png) |
| **Super Admin** | **Sign in** |
| ![Super Admin](docs/screenshots/admin.png) | ![Sign in](docs/screenshots/sign-in.png) |

## Features

- **Orders:** one queue for every channel; accept, reject, prepare, ready and complete; history and printable receipts.
- **Kitchen display:** large tickets, preparation timers, late-order highlighting, full-screen mode.
- **Notifications:** in-app, sound and browser alerts, updated by automatic polling.
- **Menu:** categories, variants, add-ons, photos, veg and non-veg markers, per-branch availability.
- **Inventory:** recipes deduct stock on acceptance, low-stock warnings, stock history, oversell protection.
- **Analytics:** sales, commission, refunds and payouts shown separately; CSV and PDF export.
- **Branches and staff:** each branch has its own menu, stock, staff and platform outlet IDs.
- **Billing:** trials and monthly or annual plans through Razorpay, verified on the server, with invoices.
- **Admin:** approvals, users, plans, payments, API monitoring, logs, support tickets and audit trail.

## Who uses it

| Role | Can do |
|---|---|
| **Super Admin** | Approve or suspend restaurants, manage plans and payments, monitor errors, answer support |
| **Restaurant Owner** | Everything for their own restaurant: branches, menu, stock, staff, platforms, billing |
| **Manager** | Handle orders, availability and reports for their branch |
| **Kitchen Staff** | See kitchen tickets and update preparation status |

## How an order flows

1. An order arrives from the restaurant website over a signed webhook (or is created as a demo order).
2. It appears on the Orders screen with an alert.
3. Staff accept it; stock is reserved from the recipe.
4. The kitchen marks it preparing, then ready.
5. It is completed, and the figures appear in Analytics.

## Integrations

| Channel | Status |
|---|---|
| Restaurant's own website | Full live flow over a signed webhook API |
| Other delivery apps (added by name) | Demo mode, or live if the app or an integrator can send orders to the webhook |
| Swiggy, Zomato, Magicpin | **Demo mode only**. Live use needs partner approval and their API documentation |

OneOrder uses only official or authorised access. It does not scrape platforms or ask for platform passwords.
Demo orders are always labelled **DEMO**. See [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

Swiggy, Zomato and Magicpin are trademarks of their owners; this project is not affiliated with them.

## Architecture

```
Browser ── public_html (static React)
   │ HTTPS, JSON
   ▼
Express on Passenger (oneorder-backend/, outside public_html)
   routes → controllers → services → MySQL
   integrations/ (one adapter per platform)
   ▲ signed webhooks (your website, Razorpay)
cPanel Cron (every minute) → cron/worker.js → MySQL job queue
```

- **Tenant isolation:** the restaurant comes from the signed-in user, never from request input.
- **Security:** bcrypt password hashing, short-lived JWT with rotating httpOnly refresh cookie, role checks,
  input validation, rate limiting, encrypted integration credentials, audit logs.
- **Reliability:** duplicate webhooks are ignored, failed jobs retry with backoff, and a status is saved only
  after the platform confirms it.
- **Shared-hosting choices:** `mysql2` instead of Prisma, `bcryptjs` (no native build), polling instead of WebSockets.

## Run it locally

Needs Node 20+ and MySQL or MariaDB.

1. Import `database/database-schema.sql` into an empty database.
2. Set up the API:
   ```bash
   cd backend
   cp .env.example .env    # set NODE_ENV=development, PORT=5055, database values and secrets
   npm install
   npm run create-admin
   npm start
   ```
3. Set up the website, in a second terminal:
   ```bash
   cd frontend
   npm install
   npm run dev             # open http://localhost:5173
   ```

Without SMTP in development, email verification codes are printed in the API console.
Register a restaurant, then approve it from the admin account. No demo accounts ship with the project.

## Tests

```bash
cd backend
npm test    # needs TEST_DB_* pointing at a disposable database whose name ends in _test
```

## Project layout

| Folder | Contents |
|---|---|
| `frontend/` | React source |
| `backend/` | Express API, cron worker, tests |
| `database/` | `database-schema.sql` and upgrade scripts |
| `docs/` | Guides and screenshots |
| `tools/package.py` | Builds upload-ready zips into `release/` (run `npm run build` in `frontend/` first) |

## Documentation

[cPanel deployment guide](docs/DEPLOYMENT.md) · [API](docs/API.md) · [Integrations](docs/INTEGRATIONS.md) ·
[Testing](docs/TESTING.md) · [Development checklist](docs/CHECKLIST.md)

## Not included yet

SMS or OTP verification, automatic recurring debit, GST tax invoices, Sentry monitoring, privacy and terms pages.
