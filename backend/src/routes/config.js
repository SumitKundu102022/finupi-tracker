'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const appConfig = require('../config');
const { asyncHandler } = require('../lib/http');
const { currentMonthYear } = require('../lib/time');
const { rebuildMonthTotals } = require('../services/monthlyTotals');

const router = express.Router();

const body = z.object({
  month_year: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  starting_balance: z.coerce.number().finite().min(-1e11).max(1e11),
  weekly_margin_amount: z.coerce.number().finite().min(0).max(1e11),
});

const COLS = `month_year, starting_balance::float8 AS starting_balance, weekly_margin_amount::float8 AS weekly_margin_amount,
  net_account_balance::float8 AS net_account_balance, total_expenses::float8 AS total_expenses, total_credited::float8 AS total_credited`;

router.get('/current', asyncHandler(async (req, res) => {
  const month = currentMonthYear(appConfig.timezone);
  const { rows } = await pool.query(`SELECT ${COLS} FROM monthly_configs WHERE user_id=$1 AND month_year=$2`, [req.user.id, month]);
  res.json({ month_year: month, needs_setup: rows.length === 0, config: rows[0] || null });
}));

router.get('/history', asyncHandler(async (req, res) => {
  const { rows } = await pool.query(`SELECT ${COLS} FROM monthly_configs WHERE user_id=$1 ORDER BY month_year DESC`, [req.user.id]);
  res.json({ months: rows });
}));

/**
 * Create or update a month's configuration. Totals are always rebuilt from stored
 * transactions, so notifications that arrived before setup are included.
 */
router.post('/', asyncHandler(async (req, res) => {
  const input = body.parse(req.body);
  const month = input.month_year || currentMonthYear(appConfig.timezone);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [req.user.id]);
    const { rows } = await client.query(
      `INSERT INTO monthly_configs
         (user_id, month_year, starting_balance, weekly_margin_amount, net_account_balance)
       VALUES ($1,$2,$3,$4,$3)
       ON CONFLICT (user_id, month_year) DO UPDATE
         SET starting_balance = EXCLUDED.starting_balance,
             weekly_margin_amount = EXCLUDED.weekly_margin_amount,
             updated_at = now()
       RETURNING id`,
      [req.user.id, month, input.starting_balance, input.weekly_margin_amount]
    );
    await rebuildMonthTotals(client, req.user.id, month);
    const out = await client.query(`SELECT ${COLS} FROM monthly_configs WHERE id=$1`, [rows[0].id]);
    await client.query('COMMIT');
    res.status(201).json({ config: out.rows[0] });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

module.exports = router;
