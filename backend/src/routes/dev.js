'use strict';
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const config = require('../config');
const { HttpError } = require('../lib/http');
const { signDevToken } = require('../auth/tokens');
const { requireDevAccess } = require('../middleware/auth');
const { parseNotification } = require('../services/parser');

const router = express.Router();

const pinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many PIN attempts. Try again later.', code: 'RATE_LIMITED' },
});

const sha256Buf = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Verify Super Admin PIN and mint a short-lived dev unlock token.
router.post('/verify-pin', pinLimiter, (req, res) => {
  const { pin } = z.object({ pin: z.string().trim().min(1, 'PIN is required').max(64) }).parse(req.body);
  if (!config.superAdminPin) {
    throw new HttpError(403, 'Set SUPER_ADMIN_PIN in server environment variables to enable Super Admin Developer Mode', 'PIN_NOT_CONFIGURED');
  }
  const ok = crypto.timingSafeEqual(sha256Buf(pin), sha256Buf(config.superAdminPin));
  if (!ok) {
    throw new HttpError(401, 'Invalid Super Admin PIN', 'BAD_PIN');
  }
  res.json({ ok: true, devToken: signDevToken(req.user.id) });
});

// Dry-run: shows how the parser reads a notification, without saving anything.
router.post('/parse', requireDevAccess, (req, res) => {
  const p = z.object({
    app_package: z.string().default('unknown'),
    title: z.string().default(''),
    body: z.string().default(''),
    received_at: z.union([z.string(), z.number()]).optional(),
  }).parse(req.body);
  res.json({ result: parseNotification(p, config.timezone) });
});

module.exports = router;
