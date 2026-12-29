# Testing

## Automated (backend)

Create an empty **disposable** database whose name ends in `_test` (all its tables are dropped), then:

```
cd backend
TEST_DB_USER=... TEST_DB_PASSWORD=... TEST_DB_NAME=oneorder_test npm test
```

(PowerShell: set `$env:TEST_DB_USER` etc. first. `TEST_DB_PORT` defaults to 3306.)

Covers registration, login, lockout, token rotation and reuse, password recovery, roles, tenant
isolation, branches and plan limits, menu, inventory and overselling, order workflow, webhook signatures,
duplicates, provider downtime, cron retries, failed jobs, menu sync, analytics and exports, Razorpay
verification and webhooks (stubbed gateway), expiry, support, admin, suspension and SSRF protection.

## Checked by hand in a browser (production build)

Owner, kitchen and admin sign-in; overview; accepting an order; order details; kitchen board; platforms;
menu editing; analytics charts; approval; pricing page; phone-width layout.

## Not tested

A real cPanel server, MariaDB, real SMTP, Cloudinary and Razorpay, browser notification and sound on
physical devices, receipt printing on a thermal printer, load, and any marketplace integration.
