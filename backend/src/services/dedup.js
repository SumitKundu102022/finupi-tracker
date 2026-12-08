'use strict';
const WINDOW = '2 minutes';

/**
 * Same user + type + amount within ±2 minutes is a duplicate when it comes from a
 * DIFFERENT source app (UPI app vs bank SMS), or from the same app with identical
 * notification text (the OS re-posting / forwarder retry). Two genuine same-amount
 * payments in one app with different text are kept.
 */
async function findDuplicate(db, userId, parsed, raw) {
  const { rows } = await db.query(
    `SELECT id, source_app FROM transactions
      WHERE user_id = $1
        AND transaction_type = $2
        AND amount = $3::numeric
        AND txn_at BETWEEN $4::timestamptz - $5::interval AND $4::timestamptz + $5::interval
        AND (source_app <> $6 OR (COALESCE(raw_title,'') = $7 AND COALESCE(raw_body,'') = $8))
      ORDER BY txn_at LIMIT 1`,
    [userId, parsed.transaction_type, parsed.amount, parsed.txn_at, WINDOW, parsed.source_app, raw.title, raw.body]
  );
  return rows[0] || null;
}

module.exports = { findDuplicate };
