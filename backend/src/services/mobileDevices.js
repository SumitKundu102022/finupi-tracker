'use strict';
const crypto = require('crypto');
const config = require('../config');
const { HttpError } = require('../lib/http');
const { sha256, signMobileAccess, generateDeviceKey, generateMobileRefreshToken } = require('../auth/tokens');
const { ensureMobileDeviceSchema } = require('../db/mobileDeviceSchema');

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;

function generatePairingCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += PAIRING_ALPHABET[bytes[i] & 31];
  }
  return out;
}

function normalizePairingCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Links an Android device to an existing user account and issues scoped JWT,
 * rotatable mobile refresh token, and a revocable device_keys forwarder credential.
 */
async function linkMobileDeviceSession(
  db,
  { user, deviceId, deviceName, clientType = 'android', notificationsGranted = false, ensureSchema = true }
) {
  if (ensureSchema) await ensureMobileDeviceSchema(db);
  const rawDeviceKey = generateDeviceKey();
  const keyHash = sha256(rawDeviceKey);
  const keyPrefix = rawDeviceKey.slice(0, 10);
  const initialSyncState = notificationsGranted ? 'active' : 'paused';

  const rawRefresh = generateMobileRefreshToken();
  const refreshHash = sha256(rawRefresh);
  const refreshExpires = new Date(Date.now() + config.refreshTtlDays * 86400 * 1000);
  const safeLabel = String(deviceName || 'Android Phone').trim().slice(0, 60) || 'Android Phone';

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT id, device_key_id FROM user_devices WHERE user_id=$1 AND device_id=$2',
      [user.id, deviceId]
    );

    let deviceKeyId = existing.rows[0]?.device_key_id || null;
    if (deviceKeyId) {
      const updKey = await client.query(
        `UPDATE device_keys
            SET label=$2, key_prefix=$3, key_hash=$4, sync_state=$5, sync_state_at=now(), revoked_at=NULL
          WHERE id=$1 AND user_id=$6
          RETURNING id`,
        [deviceKeyId, safeLabel, keyPrefix, keyHash, initialSyncState, user.id]
      );
      if (!updKey.rowCount) deviceKeyId = null;
    }

    if (!deviceKeyId) {
      const insKey = await client.query(
        `INSERT INTO device_keys (user_id, label, key_prefix, key_hash, sync_state, sync_state_at)
         VALUES ($1,$2,$3,$4,$5,now()) RETURNING id`,
        [user.id, safeLabel, keyPrefix, keyHash, initialSyncState]
      );
      deviceKeyId = insKey.rows[0].id;
    }

    const devUpsert = await client.query(
      `INSERT INTO user_devices
         (user_id, device_id, device_name, client_type, token_hash, token_expires_at, device_key_id, last_used_at, revoked_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now(),NULL)
       ON CONFLICT (user_id, device_id) DO UPDATE
         SET device_name      = EXCLUDED.device_name,
             client_type      = EXCLUDED.client_type,
             token_hash       = EXCLUDED.token_hash,
             token_expires_at = EXCLUDED.token_expires_at,
             device_key_id    = EXCLUDED.device_key_id,
             last_used_at     = now(),
             revoked_at       = NULL
       RETURNING id, device_id, device_name, client_type, created_at`,
      [user.id, deviceId, safeLabel, clientType, refreshHash, refreshExpires, deviceKeyId]
    );

    await client.query(
      'UPDATE device_pairing_codes SET used_at = COALESCE(used_at, now()) WHERE user_id=$1 AND used_at IS NULL',
      [user.id]
    );

    await client.query('COMMIT');
    const device = devUpsert.rows[0];
    const accessToken = signMobileAccess(user, device.id);

    return {
      accessToken,
      refreshToken: rawRefresh,
      deviceKey: rawDeviceKey,
      user: { id: user.id, email: user.email, name: user.name },
      device,
    };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Rotates a mobile refresh token; rejects expired or revoked device sessions.
 */
async function rotateMobileRefresh(db, rawToken, { ensureSchema = true } = {}) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  if (ensureSchema) await ensureMobileDeviceSchema(db);
  const hash = sha256(rawToken.trim());

  const { rows } = await db.query(
    `SELECT ud.id, ud.user_id, ud.device_id, ud.device_name, ud.revoked_at, ud.token_expires_at,
            ud.device_key_id, dk.revoked_at AS key_revoked_at,
            u.email, u.name
       FROM user_devices ud
       JOIN users u ON u.id = ud.user_id
       LEFT JOIN device_keys dk ON dk.id = ud.device_key_id
      WHERE ud.token_hash=$1`,
    [hash]
  );
  const row = rows[0];
  if (!row) return null;
  if (row.revoked_at || (row.device_key_id && row.key_revoked_at)) return null;
  if (!row.token_expires_at || new Date(row.token_expires_at) <= new Date()) return null;

  const nextRefresh = generateMobileRefreshToken();
  const nextHash = sha256(nextRefresh);
  const nextExpires = new Date(Date.now() + config.refreshTtlDays * 86400 * 1000);

  const upd = await db.query(
    `UPDATE user_devices
        SET token_hash=$1, token_expires_at=$2, last_used_at=now()
      WHERE id=$3 AND token_hash=$4 AND revoked_at IS NULL`,
    [nextHash, nextExpires, row.id, hash]
  );
  if (!upd.rowCount) return null;

  const user = { id: row.user_id, email: row.email, name: row.name };
  return {
    accessToken: signMobileAccess(user, row.id),
    refreshToken: nextRefresh,
    user,
    device: { id: row.id, device_id: row.device_id, device_name: row.device_name },
  };
}

/**
 * Generates a short-lived (5-min), single-use 6-character pairing code for the web user.
 */
async function createDevicePairingCode(db, userId, { ensureSchema = true } = {}) {
  if (ensureSchema) await ensureMobileDeviceSchema(db);
  const code = generatePairingCode(6);
  const codeHash = sha256(code);
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);

  await db.query(
    'UPDATE device_pairing_codes SET used_at = now() WHERE user_id=$1 AND used_at IS NULL',
    [userId]
  );
  await db.query(
    'INSERT INTO device_pairing_codes (user_id, code_hash, expires_at) VALUES ($1,$2,$3)',
    [userId, codeHash, expiresAt]
  );
  return { code, expires_at: expiresAt.toISOString() };
}

/**
 * Claims a single-use pairing code for an existing web user and links the Android device.
 */
async function claimPairingCodeAndLink(
  db,
  { email, pairingCode, deviceId, deviceName, notificationsGranted = false, ensureSchema = true }
) {
  if (ensureSchema) await ensureMobileDeviceSchema(db);
  const normalized = normalizePairingCode(pairingCode);
  if (normalized.length !== 6) {
    throw new HttpError(401, 'Invalid or expired pairing code', 'BAD_PAIRING_CODE');
  }

  const uRes = await db.query('SELECT id, email, name FROM users WHERE email=$1', [email]);
  const user = uRes.rows[0];
  if (!user) {
    throw new HttpError(401, 'Invalid or expired pairing code', 'BAD_PAIRING_CODE');
  }

  const claim = await db.query(
    `UPDATE device_pairing_codes
        SET used_at = now()
      WHERE id = (
        SELECT id FROM device_pairing_codes
         WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC LIMIT 1
      )
      RETURNING id`,
    [user.id, sha256(normalized)]
  );
  if (!claim.rowCount) {
    throw new HttpError(401, 'Invalid or expired pairing code', 'BAD_PAIRING_CODE');
  }

  return linkMobileDeviceSession(db, {
    user,
    deviceId,
    deviceName,
    notificationsGranted,
    ensureSchema: false,
  });
}

module.exports = {
  generatePairingCode,
  normalizePairingCode,
  linkMobileDeviceSession,
  rotateMobileRefresh,
  createDevicePairingCode,
  claimPairingCodeAndLink,
};
