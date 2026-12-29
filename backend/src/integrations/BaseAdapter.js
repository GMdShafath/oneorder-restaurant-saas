const { AppError } = require('../utils/errors');

/**
 * Contract every delivery platform adapter implements. `ctx` is
 * { integration: <row>, credentials: <decrypted object|null> }.
 * Demo mode is simulated locally and never leaves this server. A marketplace
 * adapter gains sandbox/live support by overriding the `remote*` methods with
 * calls taken from the partner documentation the platform issues to you.
 */
class BaseAdapter {
  constructor(provider, label) {
    this.provider = provider;
    this.label = label;
    this.modes = ['demo'];
    this.partnerNote = `${label} does not offer open API access. Apply for partner access (or use an authorised partner `
      + 'such as UrbanPiper); live mode can be built once you hold their API documentation and credentials.';
  }

  unavailable() {
    return new AppError(501, this.partnerNote, 'PARTNER_ACCESS_REQUIRED');
  }

  async verifyConnection(ctx) {
    return ctx.integration.mode === 'demo' ? { ok: true } : this.remoteVerify(ctx);
  }

  async updateOrderStatus(ctx, order, status) {
    return ctx.integration.mode === 'demo' ? { ok: true } : this.remoteStatus(ctx, order, status);
  }

  async setItemAvailability(ctx, mapping, available) {
    return ctx.integration.mode === 'demo' ? { ok: true } : this.remoteAvailability(ctx, mapping, available);
  }

  async syncMenu(ctx, items) {
    return ctx.integration.mode === 'demo' ? { ok: true } : this.remoteMenu(ctx, items);
  }

  async remoteVerify() { throw this.unavailable(); }
  async remoteStatus() { throw this.unavailable(); }
  async remoteAvailability() { throw this.unavailable(); }
  async remoteMenu() { throw this.unavailable(); }
}

module.exports = BaseAdapter;
