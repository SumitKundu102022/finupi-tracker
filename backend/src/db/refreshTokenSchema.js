'use strict';
const defaultPool = require('../db');

const schemaPromises = new WeakMap();

/**
 * Ensures rotated_at exists on refresh_tokens so overlapping or aborted
 * browser reloads can honor a short rotation grace window without revoking
 * the user's session.
 */
function ensureRefreshTokenSchema(db = defaultPool) {
  let promise = schemaPromises.get(db);
  if (!promise) {
    promise = db
      .query('ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ')
      .catch((err) => {
        schemaPromises.delete(db);
        throw err;
      });
    schemaPromises.set(db, promise);
  }
  return promise;
}

module.exports = { ensureRefreshTokenSchema };
