const Swiggy = require('./SwiggyAdapter');
const Zomato = require('./ZomatoAdapter');
const Magicpin = require('./MagicpinAdapter');
const CustomWebsite = require('./CustomWebsiteAdapter');
const OtherApp = require('./OtherAppAdapter');

// Add further authorised providers here.
const adapters = {
  swiggy: new Swiggy(),
  zomato: new Zomato(),
  magicpin: new Magicpin(),
  website: new CustomWebsite(),
};

// Apps added by name are stored as "app:<name>".
const APP_NAME = /^app:[A-Za-z0-9][A-Za-z0-9 &.'+-]{1,39}$/;
const isOtherApp = (provider) => APP_NAME.test(provider);
const usesWebhook = (provider) => provider === 'website' || isOtherApp(provider);
const adapterFor = (provider) => {
  if (Object.hasOwn(adapters, provider)) return adapters[provider];
  return isOtherApp(provider) ? new OtherApp(provider) : null;
};

module.exports = { adapters, adapterFor, isOtherApp, usesWebhook, PROVIDERS: Object.keys(adapters) };
