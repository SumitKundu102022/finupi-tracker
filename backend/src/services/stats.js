'use strict';
const WARNING_THRESHOLD = 0.8;

function weeklyState(spent, margin) {
  const s = Number(spent), m = Number(margin);
  if (m <= 0) return s > 0 ? 'exceeded' : 'ok';
  const ratio = s / m;
  if (ratio >= 1) return 'exceeded';
  if (ratio >= WARNING_THRESHOLD) return 'warning';
  return 'ok';
}

/** Spend for the Monday–Sunday week containing refDate (YYYY-MM-DD) versus the weekly margin. */
async function weeklyStats(db, userId, refDate, weeklyMargin) {
  const { rows } = await db.query(
    `SELECT
       to_char(date_trunc('week', $2::date), 'YYYY-MM-DD')                         AS week_start,
       to_char(date_trunc('week', $2::date) + interval '6 days', 'YYYY-MM-DD')     AS week_end,
       COALESCE(SUM(t.amount), 0)::text                           AS spent
     FROM (SELECT 1) x
     LEFT JOIN transactions t
       ON t.user_id = $1 AND t.transaction_type = 'DEBITED'
      AND t.txn_date >= date_trunc('week', $2::date)::date
      AND t.txn_date <= (date_trunc('week', $2::date) + interval '6 days')::date`,
    [userId, refDate]
  );
  const r = rows[0];
  const spent = Number(r.spent);
  const margin = Number(weeklyMargin);
  return {
    week_start: r.week_start,
    week_end: r.week_end,
    weekly_margin_amount: margin,
    spent,
    remaining: Number((margin - spent).toFixed(2)),
    percent_used: margin > 0 ? Number(((spent / margin) * 100).toFixed(1)) : spent > 0 ? 100 : 0,
    state: weeklyState(spent, margin),
  };
}

module.exports = { weeklyStats, weeklyState, WARNING_THRESHOLD };
