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

const { ensureMobileDeviceSchema } = require('../db/mobileDeviceSchema');

async function verifyActiveMobileDevice(db, userId, deviceSessionId, ensureSchema = true) {
  if (ensureSchema) await ensureMobileDeviceSchema(db);
  const { rows } = await db.query(
    `SELECT ud.id, ud.device_key_id, ud.revoked_at, dk.revoked_at AS key_revoked_at
       FROM user_devices ud
       LEFT JOIN device_keys dk ON dk.id = ud.device_key_id
      WHERE ud.id=$1 AND ud.user_id=$2`,
    [deviceSessionId, userId]
  );
  const row = rows[0];
  if (!row || row.revoked_at || (row.device_key_id && row.key_revoked_at)) {
    throw new HttpError(401, 'Device session revoked or expired', 'DEVICE_REVOKED');
  }
  db.query('UPDATE user_devices SET last_used_at = now() WHERE id=$1', [row.id]).catch(() => {});
  return row;
}

function createAuthMiddleware(db = pool, { ensureSchema = true } = {}) {
  /** JWT access-token auth for all user-facing routes (checks device revocation when scoped). */
  const requireAuth = asyncHandler(async (req, _res, next) => {
    const token = bearer(req);
    if (!token) throw new HttpError(401, 'Missing access token', 'NO_TOKEN');
    let p;
    try {
      p = verifyAccess(token);
    } catch (e) {
      throw new HttpError(401, e.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token', 'BAD_TOKEN');
    }
    if (p.did) {
      const dev = await verifyActiveMobileDevice(db, p.sub, p.did, ensureSchema);
      req.deviceSessionId = dev.id;
      req.deviceKeyId = dev.device_key_id || null;
    }
    req.user = { id: p.sub, email: p.email };
    return next();
  });

  /**
   * Ingestion auth: accepts revocable device key (upik_...), active mobile device-scoped JWT,
   * or web simulator JWT when Developer Mode is enabled / PIN-unlocked.
   */
  const requireIngestAuth = asyncHandler(async (req, _res, next) => {
    const token = bearer(req) || req.headers['x-device-key'];
    if (!token) throw new HttpError(401, 'Missing device key', 'NO_KEY');

    if (token.startsWith(DEVICE_KEY_PREFIX)) {
      const { rows } = await db.query(
        'SELECT id, user_id FROM device_keys WHERE key_hash=$1 AND revoked_at IS NULL',
        [sha256(token)]
      );
      if (!rows.length) throw new HttpError(401, 'Device key invalid or revoked', 'BAD_KEY');
      req.user = { id: rows[0].user_id };
      req.viaDeviceKey = true;
      req.deviceKeyId = rows[0].id;
      return next();
    }

    let payload = null;
    try { payload = verifyAccess(token); } catch { /* fall through */ }
    if (payload?.sub) {
      if (payload.did) {
        const dev = await verifyActiveMobileDevice(db, payload.sub, payload.did, ensureSchema);
        req.user = { id: payload.sub, email: payload.email };
        req.deviceSessionId = dev.id;
        req.deviceKeyId = dev.device_key_id || null;
        req.viaMobileToken = true;
        return next();
      }
      if (config.superAdminPin) {
        if (hasValidDevToken(req, payload.sub)) {
          req.user = { id: payload.sub };
          return next();
        }
        throw new HttpError(403, 'Super Admin PIN required for simulator ingestion', 'DEV_LOCKED');
      }
      if (config.enableDevSimulator) {
        req.user = { id: payload.sub };
        return next();
      }
    }
    throw new HttpError(401, 'Invalid credentials for ingestion', 'BAD_KEY');
  });

  return { requireAuth, requireIngestAuth };
}

function requireDevAccess(req, _res, next) {
  if (config.superAdminPin) {
    if (hasValidDevToken(req, req.user.id)) return next();
    return next(new HttpError(403, 'Super Admin PIN required for Developer Mode', 'DEV_LOCKED'));
  }
  if (config.enableDevSimulator) return next();
  return next(new HttpError(403, 'Developer Mode is disabled on this server', 'DEV_DISABLED'));
}

const defaultMiddleware = createAuthMiddleware();

module.exports = {
  requireAuth: defaultMiddleware.requireAuth,
  requireDevAccess,
  requireIngestAuth: defaultMiddleware.requireIngestAuth,
  createAuthMiddleware,
};
