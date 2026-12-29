# API reference

Base: `https://yourdomain.com/api/v1`. JSON. Send `Authorization: Bearer <accessToken>`.
Errors: `{ "error": { "code", "message", "details" } }`.

## Public
| Method | Path | Body |
|---|---|---|
| GET | /health, /public/plans, /public/settings | |
| POST | /public/contact | name, email, subject, message |
| POST | /auth/register | restaurantName, ownerName, email, mobile, password, address, city, state, pincode, gstNumber?, fssaiNumber?, outletCount |
| POST | /auth/verify-email | email, code |
| POST | /auth/resend-code, /auth/forgot-password | email |
| POST | /auth/reset-password | email, code, password |
| POST | /auth/login | email, password → accessToken, user, refresh cookie |
| POST | /auth/refresh, /auth/logout | header `X-Requested-With: OneOrder` + cookie |
| POST | /webhooks/website/:key, /webhooks/razorpay | signed |
| POST | /cron/run | header `X-Cron-Secret` |

## Signed in
| Method | Path | Notes |
|---|---|---|
| GET | /auth/me | |
| POST | /auth/change-password | currentPassword, newPassword |
| GET, PUT | /restaurant/profile | |
| GET | /restaurant/onboarding | |
| POST | /restaurant/uploads | multipart `image` |
| GET, POST · PUT | /restaurant/branches · /:id | |
| GET, POST · PUT, DELETE | /restaurant/staff · /:id | role: manager or kitchen |
| GET | /orders | status, provider, branchId, search, page, pageSize |
| GET | /orders/live | active orders + notifications (polled) |
| POST | /orders/notifications/read | |
| GET | /orders/:id | |
| POST | /orders/:id/{accept,reject,prepare,ready,complete} | |
| GET | /integrations | |
| POST | /integrations/:provider/connect | mode, callbackUrl?, commissionPercent |
| POST | /integrations/:id/{verify,disconnect,demo-order,outlets} | |
| DELETE | /integrations/:id/outlets/:outletId | |
| GET | /integrations/:id/logs | |
| GET | /menu | branchId |
| POST · PUT, DELETE | /menu/categories · /:id | |
| POST · PUT, DELETE | /menu/items · /:id | variants, customizations, ingredients |
| PATCH | /menu/items/:id/availability | available |
| PUT | /menu/items/:id/mappings/:integrationId | externalItemId |
| POST | /menu/sync/:integrationId | |
| GET, POST · PUT, DELETE | /inventory · /:id | |
| POST · GET | /inventory/:id/adjust · /history | change, reason, note |
| GET | /analytics/{overview,summary,export.csv,export.pdf} | from, to, branchId, includeDemo |
| GET | /billing, /billing/invoices/:id | |
| POST | /billing/{checkout,verify,downgrade,cancel,resume} | |
| GET, POST | /support/tickets, /support/tickets/:id, /:id/reply | |

## Super Admin (`/admin`)
GET overview, restaurants, users, integrations, payments, plans, monitoring, settings, tickets, tickets/:id,
logs/{webhooks,api,errors,audit}, reports/{restaurants,users,payments} ·
POST restaurants/:id/{approve,reject,suspend,reactivate}, restaurants/:id/subscription, users/:id/status,
failed-events/:id/retry, tickets/:id/{reply,status} · PUT plans/:id, settings

## Roles
| Capability | Owner | Manager | Kitchen |
|---|---|---|---|
| View orders, accept/reject/complete | yes | yes | no |
| Kitchen view, prepare/ready | yes | yes | yes |
| Item availability, view menu and stock, analytics, support | yes | yes | no |
| Edit menu/stock, staff, branches, platforms, billing, profile | yes | no | no |
