'use strict';
const pool = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/http');
const { verifyAccess, verifyDevToken, sha256, DEVICE_KEY_PREFIX } = require('../auth/tokens');

const bearer = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
};

function hasValidDevToken(req, userId) {
  const raw = req.headers['x-dev-token'];
  if (!raw || typeof raw !== 'string') return false;
  try {
    const p = verifyDevToken(raw.trim());
    return p.sub === userId;
  } catch {
    return false;
  }
}

/** JWT access-token auth for all user-facing routes. */
function requireAuth(req, _res, next) {
  const token = bearer(req);
  if (!token) return next(new HttpError(401, 'Missing access token', 'NO_TOKEN'));
  try {
    const p = verifyAccess(token);
    req.user = { id: p.sub, email: p.email };
    next();
  } catch (e) {
    next(new HttpError(401, e.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token', 'BAD_TOKEN'));
  }
}

/** Ensures caller is unlocked for Developer Mode (PIN-verified token when SUPER_ADMIN_PIN is set). */
function requireDevAccess(req, _res, next) {
  if (config.superAdminPin) {
    if (hasValidDevToken(req, req.user.id)) return next();
    return next(new HttpError(403, 'Super Admin PIN required for Developer Mode', 'DEV_LOCKED'));
  }
  if (config.enableDevSimulator) return next();
  return next(new HttpError(403, 'Developer Mode is disabled on this server', 'DEV_DISABLED'));
}

/**
 * Ingestion auth: a revocable device key (upik_...) from the phone forwarder.
 * A normal JWT is accepted only when Developer Mode is enabled / PIN-unlocked.
 */
const requireIngestAuth = asyncHandler(async (req, _res, next) => {
  const token = bearer(req) || req.headers['x-device-key'];
  if (!token) throw new HttpError(401, 'Missing device key', 'NO_KEY');

  if (token.startsWith(DEVICE_KEY_PREFIX)) {
    const { rows } = await pool.query(
      'SELECT id, user_id FROM device_keys WHERE key_hash=$1 AND revoked_at IS NULL',
      [sha256(token)]
    );
    if (!rows.length) throw new HttpError(401, 'Device key invalid or revoked', 'BAD_KEY');
    pool.query('UPDATE device_keys SET last_used_at = now() WHERE id=$1', [rows[0].id]).catch(() => {});
    req.user = { id: rows[0].user_id };
    req.viaDeviceKey = true;
    return next();
  }

  let jwtUserId = null;
  try { jwtUserId = verifyAccess(token).sub; } catch { /* fall through */ }
  if (jwtUserId) {
    if (config.superAdminPin) {
      if (hasValidDevToken(req, jwtUserId)) {
        req.user = { id: jwtUserId };
        return next();
      }
      throw new HttpError(403, 'Super Admin PIN required for simulator ingestion', 'DEV_LOCKED');
    }
    if (config.enableDevSimulator) {
      req.user = { id: jwtUserId };
      return next();
    }
  }
  throw new HttpError(401, 'Invalid credentials for ingestion', 'BAD_KEY');
});

module.exports = { requireAuth, requireDevAccess, requireIngestAuth };
