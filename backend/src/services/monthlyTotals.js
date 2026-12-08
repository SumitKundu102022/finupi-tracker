'use strict';

/**
 * Recompute materialized monthly_configs totals from stored transactions.
 * Must be called inside an open DB transaction holding the user's advisory lock.
 */
async function rebuildMonthTotals(client, userId, monthYear) {
  await client.query(
    `UPDATE monthly_configs c SET
       total_expenses = COALESCE(s.exp, 0),
       total_credited = COALESCE(s.cred, 0),
       net_account_balance = c.starting_balance + COALESCE(s.cred, 0) - COALESCE(s.exp, 0),
       updated_at = now()
     FROM (
       SELECT
         SUM(amount) FILTER (WHERE transaction_type = 'DEBITED')  AS exp,
         SUM(amount) FILTER (WHERE transaction_type = 'CREDITED') AS cred
       FROM transactions
       WHERE user_id = $1 AND month_year = $2
     ) s
     WHERE c.user_id = $1 AND c.month_year = $2`,
    [userId, monthYear]
  );
}

module.exports = { rebuildMonthTotals };
