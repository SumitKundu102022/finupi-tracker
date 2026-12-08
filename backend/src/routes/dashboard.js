'use strict';
const express = require('express');
const pool = require('../db');
const config = require('../config');
const { asyncHandler } = require('../lib/http');
const { currentMonthYear, todayInTz } = require('../lib/time');
const { weeklyStats } = require('../services/stats');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const month = currentMonthYear(config.timezone);
  const today = todayInTz(config.timezone);
  const { rows } = await pool.query(
    `SELECT month_year, starting_balance::float8 AS starting_balance, weekly_margin_amount::float8 AS weekly_margin_amount,
            net_account_balance::float8 AS net_account_balance, total_expenses::float8 AS total_expenses,
            total_credited::float8 AS total_credited
       FROM monthly_configs WHERE user_id=$1 AND month_year=$2`,
    [req.user.id, month]
  );
  if (!rows.length) return res.json({ month_year: month, needs_setup: true });

  const cfg = rows[0];
  const [weekly, cats, daily] = await Promise.all([
    weeklyStats(pool, req.user.id, today, cfg.weekly_margin_amount),
    pool.query(
      `SELECT category, SUM(amount)::float8 AS total FROM transactions
        WHERE user_id=$1 AND month_year=$2 AND transaction_type='DEBITED'
        GROUP BY category ORDER BY total DESC`, [req.user.id, month]),
    pool.query(
      `SELECT to_char(txn_date,'YYYY-MM-DD') AS date,
              COALESCE(SUM(amount) FILTER (WHERE transaction_type='DEBITED'),0)::float8  AS debited,
              COALESCE(SUM(amount) FILTER (WHERE transaction_type='CREDITED'),0)::float8 AS credited
         FROM transactions WHERE user_id=$1 AND month_year=$2
        GROUP BY txn_date ORDER BY txn_date`, [req.user.id, month]),
  ]);

  res.json({
    month_year: month,
    needs_setup: false,
    kpis: {
      net_account_balance: cfg.net_account_balance,
      total_expenses: cfg.total_expenses,
      total_credited: cfg.total_credited,
      weekly,
    },
    config: { starting_balance: cfg.starting_balance, weekly_margin_amount: cfg.weekly_margin_amount },
    category_breakdown: cats.rows,
    daily: daily.rows,
  });
}));

module.exports = router;
