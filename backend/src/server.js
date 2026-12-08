'use strict';
const app = require('./app');
const config = require('./config');

app.listen(config.port, () => console.log(`UPI tracker API listening on :${config.port} (tz ${config.timezone})`));
