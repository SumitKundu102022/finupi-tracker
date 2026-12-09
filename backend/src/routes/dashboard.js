'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const config = require('../config');
const { asyncHandler } = require('../lib/http');
const { currentMonthYear, todayInTz } = require('../lib/time');
const { weeklyStats } = require('../services/stats');

const router = express.Router();
const monthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
});

function lastDayOfMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

router.get('/', asyncHandler(async (req, res) => {
  const { month: requestedMonth } = monthQuerySchema.parse(req.query);
  const currentMonth = currentMonthYear(config.timezone);
  const month = requestedMonth || currentMonth;
  const refDate = month === currentMonth ? todayInTz(config.timezone) : lastDayOfMonth(month);

  const [cfgRes, monthsRes] = await Promise.all([
    pool.query(
      `SELECT month_year, starting_balance::float8 AS starting_balance, weekly_margin_amount::float8 AS weekly_margin_amount,
              net_account_balance::float8 AS net_account_balance, total_expenses::float8 AS total_expenses,
              total_credited::float8 AS total_credited
         FROM monthly_configs WHERE user_id=$1 AND month_year=$2`,
      [req.user.id, month]
    ),
    pool.query(
      `SELECT month_year FROM monthly_configs WHERE user_id=$1
       UNION
       SELECT DISTINCT month_year FROM transactions WHERE user_id=$1`,
      [req.user.id]
    ),
  ]);

  const monthSet = new Set(monthsRes.rows.map((r) => r.month_year));
  monthSet.add(currentMonth);
  monthSet.add(month);
  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  if (!cfgRes.rows.length) {
    return res.json({
      month_year: month,
      available_months: availableMonths,
      needs_setup: true,
    });
  }

  const cfg = cfgRes.rows[0];
  const [weekly, cats, daily, uncat] = await Promise.all([
    weeklyStats(pool, req.user.id, refDate, cfg.weekly_margin_amount),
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
    pool.query(
      `SELECT COUNT(*)::int AS n FROM transactions
        WHERE user_id=$1 AND month_year=$2 AND category='Other'`, [req.user.id, month]),
  ]);

  res.json({
    month_year: month,
    available_months: availableMonths,
    needs_setup: false,
    uncategorized_count: uncat.rows[0].n,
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
