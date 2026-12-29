// Application startup file for cPanel "Setup Node.js App" (Phusion Passenger).
const env = require('./src/config/env');
const createApp = require('./src/server');

env.validate();
createApp().listen(env.port, () => console.log(`OneOrder API started (${env.nodeEnv})`));
