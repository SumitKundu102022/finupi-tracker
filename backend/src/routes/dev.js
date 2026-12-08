'use strict';
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { parseNotification } = require('../services/parser');

const router = express.Router();

// Dry-run: shows how the parser reads a notification, without saving anything.
router.post('/parse', (req, res) => {
  const p = z.object({
    app_package: z.string().default('unknown'),
    title: z.string().default(''),
    body: z.string().default(''),
    received_at: z.union([z.string(), z.number()]).optional(),
  }).parse(req.body);
  res.json({ result: parseNotification(p, config.timezone) });
});

module.exports = router;
