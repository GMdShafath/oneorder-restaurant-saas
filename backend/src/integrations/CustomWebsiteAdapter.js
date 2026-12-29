// The restaurant's own website. OneOrder defines this contract, so sandbox and
// live modes work today. See docs/INTEGRATIONS.md.
const BaseAdapter = require('./BaseAdapter');
const { postJson } = require('../utils/safeHttp');
const { hmac, safeEqual } = require('../utils/crypto');
const { AppError } = require('../utils/errors');

const TOLERANCE_SECONDS = 300;

class CustomWebsiteAdapter extends BaseAdapter {
  constructor() {
    super('website', 'Own website');
    this.modes = ['demo', 'sandbox', 'live'];
    this.partnerNote = null;
    this.target = 'Your website';
  }

  sign(secret, timestamp, body) {
    return hmac(secret, `${timestamp}.${body}`);
  }

  verifySignature(secret, headers, rawBody) {
    const timestamp = Number(headers['x-oneorder-timestamp']);
    if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > TOLERANCE_SECONDS) return false;
    return safeEqual(headers['x-oneorder-signature'] || '', this.sign(secret, timestamp, rawBody.toString('utf8')));
  }

  async send(ctx, event, data) {
    const body = JSON.stringify({ event, mode: ctx.integration.mode, data });
    const timestamp = Math.floor(Date.now() / 1000);
    let res;
    try {
      res = await postJson(ctx.credentials.callbackUrl, body, {
        'X-OneOrder-Timestamp': String(timestamp),
        'X-OneOrder-Signature': this.sign(ctx.credentials.webhookSecret, timestamp, body),
      });
    } catch (e) {
      throw new AppError(502, `${this.target} could not be reached: ${e.message}`, 'PROVIDER_UNREACHABLE');
    }
    if (!res.ok) throw new AppError(502, `${this.target} answered with HTTP ${res.status}`, 'PROVIDER_REJECTED');
    return { ok: true, httpStatus: res.status };
  }

  remoteVerify(ctx) { return this.send(ctx, 'ping', {}); }
  remoteStatus(ctx, order, status) { return this.send(ctx, 'order.status', { orderId: order.provider_order_id, status }); }
  remoteAvailability(ctx, mapping, available) {
    return this.send(ctx, 'item.availability', { itemId: mapping.external_item_id, available });
  }
  remoteMenu(ctx, items) { return this.send(ctx, 'menu.sync', { items }); }
}

module.exports = CustomWebsiteAdapter;
