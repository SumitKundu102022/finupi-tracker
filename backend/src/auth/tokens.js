'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const pool = require('../db');
const { ensureRefreshTokenSchema } = require('../db/refreshTokenSchema');

const ROTATION_GRACE_MS = 20_000;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const signAccess = (user) =>
  jwt.sign({ sub: user.id, email: user.email }, config.jwtAccessSecret, { expiresIn: config.accessTtl });

const signMobileAccess = (user, userDeviceId) =>
  jwt.sign({ sub: user.id, email: user.email, did: userDeviceId }, config.jwtAccessSecret, { expiresIn: config.accessTtl });

const verifyAccess = (token) => jwt.verify(token, config.jwtAccessSecret);

const signDevToken = (userId) =>
  jwt.sign({ sub: userId, scope: 'dev' }, config.jwtAccessSecret, { expiresIn: '2h' });

function verifyDevToken(token) {
  const payload = jwt.verify(token, config.jwtAccessSecret);
  if (payload.scope !== 'dev') throw new Error('Invalid dev token scope');
  return payload;
}

async function issueRefresh(user, db = pool) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: user.id, jti }, config.jwtRefreshSecret, { expiresIn: `${config.refreshTtlDays}d` });
  const expires = new Date(Date.now() + config.refreshTtlDays * 86400 * 1000);
  await db.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,$3)',
    [user.id, sha256(token), expires]
  );
  return token;
}

/**
 * Rotate: the presented token is revoked and a new one issued inside a row-locked
 * transaction. Re-presenting an already-rotated token within ROTATION_GRACE_MS
 * (for example, rapid browser reloads cancelling the previous Set-Cookie response)
 * issues a fresh replacement; reuse outside the grace window or after explicit
 * revocation kills all active sessions for the user.
 */
async function rotateRefresh(
  token,
  db = pool,
  { ensureSchema = true, graceMs = ROTATION_GRACE_MS } = {}
) {
  let payload;
  try { payload = jwt.verify(token, config.jwtRefreshSecret); } catch { return null; }
  if (ensureSchema) await ensureRefreshTokenSchema(db);

  const hash = sha256(token);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, user_id, revoked_at, rotated_at, expires_at FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE',
      [hash]
    );
    const row = rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      return null;
    }
    if (new Date(row.expires_at) < new Date()) {
      await client.query('ROLLBACK');
      return null;
    }

    if (row.revoked_at) {
      const withinGrace =
        row.rotated_at != null &&
        Date.now() - new Date(row.rotated_at).getTime() <= graceMs;
      if (!withinGrace) {
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id=$1 AND (revoked_at IS NULL OR rotated_at IS NOT NULL)',
          [row.user_id]
        );
        await client.query('COMMIT');
        return null;
      }
    } else {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = now(), rotated_at = now() WHERE id=$1',
        [row.id]
      );
    }

    const u = await client.query('SELECT id, email, name FROM users WHERE id=$1', [payload.sub]);
    if (!u.rowCount) {
      await client.query('COMMIT');
      return null;
    }
    const refreshToken = await issueRefresh(u.rows[0], client);
    await client.query('COMMIT');
    return { user: u.rows[0], refreshToken };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

async function revokeRefresh(token, db = pool, { ensureSchema = true } = {}) {
  if (!token) return;
  if (ensureSchema) await ensureRefreshTokenSchema(db);
  const { rows } = await db.query(
    'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE token_hash=$1 RETURNING user_id',
    [sha256(token)]
  );
  if (rows[0]?.user_id) {
    await db.query(
      'UPDATE refresh_tokens SET rotated_at = NULL WHERE user_id=$1 AND rotated_at IS NOT NULL',
      [rows[0].user_id]
    );
  }
}

const DEVICE_KEY_PREFIX = 'upik_';
const generateDeviceKey = () => DEVICE_KEY_PREFIX + crypto.randomBytes(32).toString('base64url');
const MOBILE_REFRESH_PREFIX = 'mr_';
const generateMobileRefreshToken = () => MOBILE_REFRESH_PREFIX + crypto.randomBytes(36).toString('base64url');

module.exports = {
  sha256,
  signAccess,
  signMobileAccess,
  verifyAccess,
  signDevToken,
  verifyDevToken,
  issueRefresh,
  rotateRefresh,
  revokeRefresh,
  ROTATION_GRACE_MS,
  generateDeviceKey,
  DEVICE_KEY_PREFIX,
  generateMobileRefreshToken,
  MOBILE_REFRESH_PREFIX,
};
