const BaseAdapter = require('./BaseAdapter');

class MagicpinAdapter extends BaseAdapter {
  constructor() { super('magicpin', 'Magicpin'); }
}

module.exports = MagicpinAdapter;
