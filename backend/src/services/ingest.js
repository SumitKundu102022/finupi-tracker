'use strict';
const pool = require('../db');
const { ensureTransactionRefSchema } = require('../db/transactionRefSchema');
const { parseNotification, sanitizeText, normalizeExternalRef } = require('./parser');
const { findDuplicate } = require('./dedup');
const { weeklyStats } = require('./stats');

const VALID_CAPTURE_SOURCES = new Set(['notification', 'screen', 'sms_inbox', 'share_receipt', 'csv_import']);

/**
 * Parse -> dedupe -> insert -> update running totals, all in ONE database transaction.
 * A per-user advisory lock serialises concurrent arrivals so dedup and monthly totals
 * cannot race across notification, screen confirmation, or SMS channels.
 */
async function ingestNotification(userId, payload, tz, { db = pool, ensureSchema = true } = {}) {
  const parsed = parseNotification(payload, tz);
  if (!parsed.ok) return { status: 'ignored', reason: parsed.reason };

  if (ensureSchema) await ensureTransactionRefSchema(db);

  const externalRef = normalizeExternalRef(payload?.external_ref) || normalizeExternalRef(parsed.external_ref || parsed.ref_no);
  const captureSource = VALID_CAPTURE_SOURCES.has(payload?.capture_source) ? payload.capture_source : 'notification';
  const raw = {
    title: sanitizeText(payload.title ?? ''),
    body: sanitizeText(payload.body ?? ''),
  };

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [userId]);

    const dup = await findDuplicate(client, userId, parsed, raw, { externalRef, captureSource });
    if (dup) {
      let refEnriched = false;
      if (externalRef && !dup.external_ref) {
        await client.query(
          'UPDATE transactions SET external_ref = $1 WHERE id = $2 AND external_ref IS NULL',
          [externalRef, dup.id]
        );
        refEnriched = true;
        await client.query('COMMIT');
      } else {
        await client.query('ROLLBACK');
      }
      return {
        status: 'duplicate',
        duplicate_of: dup.id,
        ...(refEnriched ? { ref_enriched: true } : {}),
      };
    }

    const ins = await client.query(
      `INSERT INTO transactions
         (user_id, month_year, amount, transaction_type, description, category,
          txn_date, txn_time, txn_at, source_app, raw_title, raw_body, external_ref, capture_source)
       VALUES ($1,$2,$3::numeric,$4,$5,$6,$7::date,$8::time,$9::timestamptz,$10,$11,$12,$13,$14)
       RETURNING id, amount::text, transaction_type, description, category,
                 to_char(txn_date,'YYYY-MM-DD') AS date, to_char(txn_time,'HH24:MI:SS') AS time,
                 source_app, external_ref, capture_source`,
      [
        userId, parsed.month_year, parsed.amount, parsed.transaction_type, parsed.description,
        parsed.category, parsed.date, parsed.time, parsed.txn_at, parsed.source_app,
        raw.title, raw.body, externalRef, captureSource,
      ]
    );

    const upd = await client.query(
      `UPDATE monthly_configs SET
         net_account_balance = net_account_balance + CASE WHEN $3::text = 'CREDITED' THEN $4::numeric ELSE -$4::numeric END,
         total_expenses      = total_expenses      + CASE WHEN $3::text = 'DEBITED'  THEN $4::numeric ELSE 0 END,
         total_credited      = total_credited      + CASE WHEN $3::text = 'CREDITED' THEN $4::numeric ELSE 0 END,
         updated_at = now()
       WHERE user_id = $1 AND month_year = $2
       RETURNING net_account_balance::text, total_expenses::text, total_credited::text, weekly_margin_amount::text`,
      [userId, parsed.month_year, parsed.transaction_type, parsed.amount]
    );

    let balances = null;
    let weekly = null;
    if (upd.rowCount) {
      const c = upd.rows[0];
      balances = {
        net_account_balance: Number(c.net_account_balance),
        total_expenses: Number(c.total_expenses),
        total_credited: Number(c.total_credited),
      };
      weekly = await weeklyStats(client, userId, parsed.date, c.weekly_margin_amount);
    }

    await client.query('COMMIT');
    return { status: 'created', transaction: ins.rows[0], balances, weekly, config_missing: !upd.rowCount };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { ingestNotification };
