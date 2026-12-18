'use strict';
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { ZodError } = require('zod');
const config = require('./config');
const { requireAuth } = require('./middleware/auth');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.use('/api/auth/refresh', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, skip: (req) => req.path === '/refresh' }), require('./routes/auth'));
app.use('/api/transactions', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }), require('./routes/transactions'));
app.use('/api/config', requireAuth, require('./routes/config'));
app.use('/api/dashboard', requireAuth, require('./routes/dashboard'));
app.use('/api/device-keys', requireAuth, require('./routes/deviceKeys'));
app.use('/api/feedback', requireAuth, require('./routes/feedback'));
app.use('/api/dev', requireAuth, require('./routes/dev'));

app.get('/api/meta', (_req, res) => res.json({
  dev_simulator: config.enableDevSimulator || Boolean(config.superAdminPin),
  requires_pin: Boolean(config.superAdminPin),
  timezone: config.timezone,
  frontend_url: config.frontendUrl,
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', code: 'VALIDATION', details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  }
  if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
