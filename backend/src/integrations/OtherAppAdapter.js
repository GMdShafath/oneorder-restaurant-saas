// A delivery app the restaurant adds by name. It (or its integrator) connects
// through the same signed webhook contract as the restaurant's own website.
const CustomWebsiteAdapter = require('./CustomWebsiteAdapter');

class OtherAppAdapter extends CustomWebsiteAdapter {
  constructor(provider) {
    super();
    this.provider = provider;
    this.label = provider.slice(4);
    this.target = this.label;
  }
}

module.exports = OtherAppAdapter;
