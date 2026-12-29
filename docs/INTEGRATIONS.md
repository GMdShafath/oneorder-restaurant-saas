# Integrations

OneOrder uses only official APIs and authorised partners. It never scrapes or automates consumer apps
and never asks for platform passwords.

| Platform | Demo | Sandbox / Live |
|---|---|---|
| Own website | yes | yes |
| Swiggy, Zomato, Magicpin | yes | **not implemented** - partner access required |

## Adding a marketplace or aggregator (e.g. UrbanPiper)

1. Obtain partner approval, API documentation and sandbox credentials.
2. In `backend/src/integrations/<Name>Adapter.js` add `'sandbox','live'` to `this.modes` and implement
   `remoteVerify`, `remoteStatus`, `remoteAvailability`, `remoteMenu` from their documentation.
3. Collect their credentials in the connect route (they are encrypted by `integrationService`).
4. Add an inbound webhook that verifies their signature and calls `orderService.ingest`.
5. A new provider also needs the `provider` ENUMs in the schema, a settings row and a frontend label.

Do not mark it live until it has passed the partner's certification.

## Your own website

Connect under **Connected Platforms > Own website** with mode *sandbox* or *live* (restaurant must be
approved) and an HTTPS callback URL. You receive a webhook URL and a signing secret (shown once).
Keep the secret on your **server**; never put it in browser code.

### Signature (both directions)

```
X-OneOrder-Timestamp: <unix seconds>
X-OneOrder-Signature: hex( HMAC_SHA256(secret, timestamp + "." + rawBody) )
```

Requests older than 5 minutes are rejected. Sign the exact bytes you send.

### Send an order (Node example)

```js
const crypto = require('crypto');
const body = JSON.stringify({
  eventId: 'evt-1001',                // unique per event; repeats are ignored
  type: 'order.created',
  data: {
    orderId: 'WEB-1001',              // your order number
    outletId: 'OUT1',                 // required if you have several branches
    customer: { name: 'Asha', phone: '9000000000' },
    notes: 'Less spicy',
    total: 560,
    items: [{ itemId: '12', name: 'Chicken Biryani', quantity: 2, unitPrice: 280 }],
  },
});
const ts = Math.floor(Date.now() / 1000);
const signature = crypto.createHmac('sha256', process.env.ONEORDER_SECRET).update(`${ts}.${body}`).digest('hex');
await fetch(WEBHOOK_URL, { method: 'POST', body, headers: {
  'Content-Type': 'application/json', 'X-OneOrder-Timestamp': String(ts), 'X-OneOrder-Signature': signature,
} });
```

`itemId` is the ID set under Menu > Platform IDs, or the OneOrder item ID. It links recipes to stock.

Optional fields: `placedAt` (ISO 8601), `commission`, `payout`.

Other events: `order.cancelled` `{ orderId }` and `order.refunded` `{ orderId, amount }` (total refunded so far).

Responses: `200 {accepted}` stored; `{queued:true}` stored and will be retried; `{duplicate:true}`
already received; `401` bad signature. Retry on network errors and 5xx with the **same** `eventId`.

### Events sent to your callback URL

`{ "event": "...", "mode": "live", "data": {...} }`

| event | data |
|---|---|
| `ping` | `{}` (connection check) |
| `order.status` | `{ orderId, status }` - accepted, rejected, preparing, ready, completed |
| `item.availability` | `{ itemId, available }` |
| `menu.sync` | `{ items: [...] }` |

Verify the signature and answer 2xx within 8 seconds. OneOrder changes an order's status only if you do.

## Other delivery apps

Owners can add any other delivery app by name (Connected Platforms, then "Connect an app"). Demo mode works at once.
Live orders arrive only if that app, or an integrator working for you, sends them to the webhook URL using the
same signed contract as your own website, described above. OneOrder cannot pull orders from an app that does not
support this. Swiggy, Zomato and Magicpin cannot be added this way; use their own cards.

Upgrading a database created before this feature: import `002_other_apps.sql` once in phpMyAdmin.
