'use strict';
const defaultPool = require('../db');

const schemaPromises = new WeakMap();

/**
 * Ensures device sync state columns exist on older PostgreSQL databases
 * provisioned before sync_state tracking was added.
 */
function ensureDeviceSyncColumns(db = defaultPool) {
  let promise = schemaPromises.get(db);
  if (!promise) {
    promise = Promise.all([
      db.query("ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS sync_state TEXT NOT NULL DEFAULT 'waiting'"),
      db.query('ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS sync_state_at TIMESTAMPTZ'),
    ]).catch((err) => {
      schemaPromises.delete(db);
      throw err;
    });
    schemaPromises.set(db, promise);
  }
  return promise;
}

module.exports = { ensureDeviceSyncColumns };
