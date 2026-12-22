'use strict';
const defaultPool = require('../db');

const schemaPromises = new WeakMap();

/**
 * Ensures external_ref and capture_source exist on transactions so multi-channel
 * ingestion (notifications, green-tick payment screens, SMS fallback) deduplicates
 * cleanly across channels and UPI transaction references.
 */
function ensureTransactionRefSchema(db = defaultPool) {
  let promise = schemaPromises.get(db);
  if (!promise) {
    promise = Promise.all([
      db.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS external_ref TEXT'),
      db.query("ALTER TABLE transactions ADD COLUMN IF NOT EXISTS capture_source TEXT NOT NULL DEFAULT 'notification'"),
    ])
      .then(() =>
        db.query(
          'CREATE INDEX IF NOT EXISTS idx_txn_user_external_ref ON transactions (user_id, external_ref) WHERE external_ref IS NOT NULL'
        )
      )
      .catch((err) => {
        schemaPromises.delete(db);
        throw err;
      });
    schemaPromises.set(db, promise);
  }
  return promise;
}

module.exports = { ensureTransactionRefSchema };
