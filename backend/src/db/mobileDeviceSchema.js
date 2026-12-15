'use strict';
const defaultPool = require('../db');
const { ensureDeviceSyncColumns } = require('./deviceSyncSchema');

const schemaPromises = new WeakMap();

/**
 * Ensures device sync columns, user_devices, and device_pairing_codes tables exist
 * idempotently on existing PostgreSQL databases.
 */
function ensureMobileDeviceSchema(db = defaultPool) {
  let promise = schemaPromises.get(db);
  if (!promise) {
    promise = (async () => {
      await ensureDeviceSyncColumns(db);
      await db.query(`
        CREATE TABLE IF NOT EXISTS user_devices (
          id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          device_id          TEXT NOT NULL,
          device_name        TEXT NOT NULL,
          client_type        TEXT NOT NULL DEFAULT 'android',
          token_hash         TEXT UNIQUE,
          token_expires_at   TIMESTAMPTZ,
          device_key_id      UUID REFERENCES device_keys(id) ON DELETE SET NULL,
          pairing_code_hash  TEXT,
          pairing_expires_at TIMESTAMPTZ,
          last_used_at       TIMESTAMPTZ,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
          revoked_at         TIMESTAMPTZ,
          UNIQUE (user_id, device_id)
        )
      `);
      await db.query('CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices (user_id)');
      await db.query('CREATE INDEX IF NOT EXISTS idx_user_devices_token ON user_devices (token_hash) WHERE token_hash IS NOT NULL');
      await db.query(`
        CREATE TABLE IF NOT EXISTS device_pairing_codes (
          id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          code_hash  TEXT NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          used_at    TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await db.query('CREATE INDEX IF NOT EXISTS idx_pairing_codes_user ON device_pairing_codes (user_id, expires_at DESC)');
    })().catch((err) => {
      schemaPromises.delete(db);
      throw err;
    });
    schemaPromises.set(db, promise);
  }
  return promise;
}

module.exports = { ensureMobileDeviceSchema };
