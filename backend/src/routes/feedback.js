'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const { asyncHandler } = require('../lib/http');

const router = express.Router();

const feedbackSchema = z.object({
  category: z.enum(['Bug', 'Missing Bank/UPI Format', 'Feature Request', 'General']).default('General'),
  message: z.string().trim().min(5, 'Please write at least 5 characters').max(2000),
});

router.post('/', asyncHandler(async (req, res) => {
  const { category, message } = feedbackSchema.parse(req.body);
  const { rows } = await pool.query(
    'INSERT INTO feedback (user_id, category, message) VALUES ($1, $2, $3) RETURNING id, created_at',
    [req.user.id, category, message]
  );
  res.status(201).json({ ok: true, feedback: rows[0] });
}));

module.exports = router;
