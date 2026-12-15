'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const pool = require('../db');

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

/** Rotate: the presented token is revoked and a new one issued. Reuse of a revoked token kills all sessions. */
async function rotateRefresh(token) {
  let payload;
  try { payload = jwt.verify(token, config.jwtRefreshSecret); } catch { return null; }
  const hash = sha256(token);
  const { rows } = await pool.query('SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash=$1', [hash]);
  const row = rows[0];
  if (!row) return null;
  if (row.revoked_at) {
    await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id=$1 AND revoked_at IS NULL', [row.user_id]);
    return null;
  }
  if (new Date(row.expires_at) < new Date()) return null;
  await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id=$1', [row.id]);
  const u = await pool.query('SELECT id, email, name FROM users WHERE id=$1', [payload.sub]);
  if (!u.rowCount) return null;
  return { user: u.rows[0], refreshToken: await issueRefresh(u.rows[0]) };
}

async function revokeRefresh(token) {
  if (!token) return;
  await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash=$1 AND revoked_at IS NULL', [sha256(token)]);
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
  generateDeviceKey,
  DEVICE_KEY_PREFIX,
  generateMobileRefreshToken,
  MOBILE_REFRESH_PREFIX,
};
