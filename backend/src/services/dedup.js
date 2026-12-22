'use strict';
const WINDOW = '2 minutes';

/**
 * Deduplicates incoming transactions across notifications, payment confirmation screens,
 * and SMS fallback:
 * 1) Exact match on (user_id, external_ref) regardless of source or arrival delay.
 * 2) Within ±2 minutes for same user + type + amount, deduplicates across different
 *    source apps (e.g. GPay vs Bank SMS), different capture channels within the same app
 *    (e.g. screen confirmation vs push notification), or identical raw text retries —
 *    while keeping two payments that explicitly carry DIFFERENT external_ref values.
 */
async function findDuplicate(
  db,
  userId,
  parsed,
  raw,
  { externalRef = null, captureSource = 'notification' } = {}
) {
  if (externalRef) {
    const byRef = await db.query(
      `SELECT id, source_app, capture_source, external_ref
         FROM transactions
        WHERE user_id = $1 AND external_ref = $2
        ORDER BY txn_at ASC
        LIMIT 1`,
      [userId, externalRef]
    );
    if (byRef.rows[0]) {
      return { ...byRef.rows[0], matched_by: 'external_ref' };
    }
  }

  const { rows } = await db.query(
    `SELECT id, source_app, capture_source, external_ref,
            COALESCE(raw_title,'') AS raw_title, COALESCE(raw_body,'') AS raw_body
       FROM transactions
      WHERE user_id = $1
        AND transaction_type = $2
        AND amount = $3::numeric
        AND txn_at BETWEEN $4::timestamptz - $5::interval AND $4::timestamptz + $5::interval
      ORDER BY txn_at ASC`,
    [userId, parsed.transaction_type, parsed.amount, parsed.txn_at, WINDOW]
  );

  for (const row of rows) {
    if (row.external_ref && externalRef && row.external_ref !== externalRef) {
      continue;
    }
    const rowCapture = row.capture_source || 'notification';
    const crossApp = row.source_app !== parsed.source_app;
    const crossChannel = rowCapture !== captureSource;
    const sameText = row.raw_title === raw.title && row.raw_body === raw.body;
    if (crossApp || crossChannel || sameText) {
      return { ...row, matched_by: 'window' };
    }
  }

  return null;
}

module.exports = { findDuplicate };
