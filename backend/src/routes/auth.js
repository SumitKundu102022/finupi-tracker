'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const pool = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/http');
const { sha256, signAccess, issueRefresh, rotateRefresh, revokeRefresh } = require('../auth/tokens');
const { requireAuth, createAuthMiddleware } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../services/mailer');
const {
  linkMobileDeviceSession,
  rotateMobileRefresh,
  createDevicePairingCode,
  claimPairingCodeAndLink,
} = require('../services/mobileDevices');
const { ensureMobileDeviceSchema } = require('../db/mobileDeviceSchema');
const { ensureRefreshTokenSchema } = require('../db/refreshTokenSchema');

const COOKIE = 'refresh_token';
const RESET_INVALID_MSG = 'Reset link is invalid or has expired. Please request a new one.';

function writeCookie(res, token, maxAgeSec) {
  const parts = [`${COOKIE}=${token}`, 'HttpOnly', 'Path=/api/auth', `SameSite=${config.cookieSameSite}`, `Max-Age=${maxAgeSec}`];
  if (config.isProd || config.cookieSameSite === 'None') parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}
function readCookie(req) {
  const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null;
}

const creds = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});
const signup = creds.extend({ name: z.string().trim().min(1).max(80) });
const forgotPasswordBody = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(254),
});
const newPasswordSchema = z.string().min(8, 'Password must be at least 8 characters').max(128);

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

function createAuthRouter({
  db = pool,
  sendResetEmail = sendPasswordResetEmail,
  ensureSchema = true,
  enableRateLimit = true,
} = {}) {
  const router = express.Router();
  let schemaPromise = null;
  const authGuard = ensureSchema ? requireAuth : createAuthMiddleware(db, { ensureSchema: false }).requireAuth;
  const mobileAuthLimiter = enableRateLimit
    ? rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 25,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many authentication attempts. Please try again later.', code: 'RATE_LIMITED' },
    })
    : (_req, _res, next) => next();

  const mobileLoginBody = creds.extend({
    deviceId: z.string().trim().min(4).max(128),
    deviceName: z.string().trim().min(1).max(60).default('Android Phone'),
    notificationsGranted: z.boolean().optional().default(false),
  });

  const pairDeviceBody = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    pairingCode: z.string().trim().min(6).max(16),
    deviceId: z.string().trim().min(4).max(128),
    deviceName: z.string().trim().min(1).max(60).default('Android Phone'),
    notificationsGranted: z.boolean().optional().default(false),
  });

  function ensureResetColumns() {
    if (!ensureSchema) return Promise.resolve();
    if (!schemaPromise) {
      schemaPromise = Promise.all([
        db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT'),
        db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ'),
      ])
        .then(() => db.query('CREATE INDEX IF NOT EXISTS idx_users_reset_token_hash ON users (reset_token_hash) WHERE reset_token_hash IS NOT NULL'))
        .catch((err) => {
          schemaPromise = null;
          throw err;
        });
    }
    return schemaPromise;
  }

  async function respondWithSession(res, user, status = 200) {
    const refresh = await issueRefresh(user, db);
    res.set('Cache-Control', 'no-store');
    writeCookie(res, refresh, config.refreshTtlDays * 86400);
    res.status(status).json({ accessToken: signAccess(user), user: { id: user.id, email: user.email, name: user.name } });
  }

  router.post('/signup', asyncHandler(async (req, res) => {
    const { email, password, name } = signup.parse(req.body);
    const hash = await bcrypt.hash(password, 12);
    try {
      const { rows } = await db.query(
        'INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id, email, name',
        [email, name, hash]
      );
      await respondWithSession(res, rows[0], 201);
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
      throw e;
    }
  }));

  router.post('/signin', asyncHandler(async (req, res) => {
    const { email, password } = creds.parse(req.body);
    const { rows } = await db.query('SELECT id, email, name, password_hash FROM users WHERE email=$1', [email]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH); // constant-ish time
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password', 'BAD_CREDENTIALS');
    await respondWithSession(res, user);
  }));

  router.post('/refresh', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const token = readCookie(req);
    if (!token) throw new HttpError(401, 'No refresh token', 'NO_REFRESH');
    const rotated = await rotateRefresh(token, db, { ensureSchema });
    if (!rotated) {
      writeCookie(res, '', 0);
      throw new HttpError(401, 'Refresh token invalid or expired', 'BAD_REFRESH');
    }
    writeCookie(res, rotated.refreshToken, config.refreshTtlDays * 86400);
    res.json({ accessToken: signAccess(rotated.user), user: rotated.user });
  }));

  router.post('/logout', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    await revokeRefresh(readCookie(req), db, { ensureSchema });
    writeCookie(res, '', 0);
    res.status(204).end();
  }));

  router.post('/forgot-password', asyncHandler(async (req, res) => {
    await ensureResetColumns();
    const { email } = forgotPasswordBody.parse(req.body);
    const { rows } = await db.query('SELECT id, email, name FROM users WHERE email=$1', [email]);
    const user = rows[0];

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256(rawToken);
      const ttlMs = Math.max(15, Math.min(30, config.resetTokenTtlMinutes || 30)) * 60 * 1000;
      const expiresAt = new Date(Date.now() + ttlMs);

      await db.query(
        'UPDATE users SET reset_token_hash=$1, reset_token_expires_at=$2 WHERE id=$3',
        [tokenHash, expiresAt, user.id]
      );

      const resetUrl = `${config.frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
      try {
        await sendResetEmail({ to: user.email, name: user.name, resetUrl });
      } catch (mailErr) {
        console.error('[FinDos Mailer] Failed to send password reset email:', mailErr);
        if (!config.isProd) {
          console.log(`[FinDos Mailer] Fallback reset link for ${user.email}: ${resetUrl}`);
        }
      }
    }

    // Anti-enumeration: always respond with identical 200 OK whether user exists or not.
    res.json({ ok: true, message: 'If an account exists for that email, a password reset link has been sent.' });
  }));

  router.post('/reset-password', asyncHandler(async (req, res) => {
    await ensureResetColumns();
    if (ensureSchema) await ensureRefreshTokenSchema(db);
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
      throw new HttpError(400, RESET_INVALID_MSG, 'INVALID_RESET_TOKEN');
    }

    const newPassword = newPasswordSchema.parse(req.body?.newPassword);
    const tokenHash = sha256(rawToken);
    const nextHash = await bcrypt.hash(newPassword, 12);

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE users
         SET password_hash=$1, reset_token_hash=NULL, reset_token_expires_at=NULL
         WHERE reset_token_hash=$2 AND reset_token_expires_at > now()
         RETURNING id`,
        [nextHash, tokenHash]
      );
      if (!upd.rowCount) {
        await client.query('ROLLBACK');
        throw new HttpError(400, RESET_INVALID_MSG, 'INVALID_RESET_TOKEN');
      }
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id=$1 AND (revoked_at IS NULL OR rotated_at IS NOT NULL)',
        [upd.rows[0].id]
      );
      await client.query('COMMIT');
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    } finally {
      client.release();
    }

    res.json({ ok: true, message: 'Password has been reset successfully. You can now sign in.' });
  }));

  const updateProfileBody = z.object({
    name: z.string().trim().min(1, 'Name is required').max(80).optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128).optional(),
  }).refine((v) => v.name !== undefined || v.email !== undefined || v.newPassword !== undefined, {
    message: 'No account changes provided',
  }).refine((v) => !v.newPassword || Boolean(v.currentPassword), {
    message: 'Current password is required to set a new password',
    path: ['currentPassword'],
  });

  router.patch('/me', authGuard, asyncHandler(async (req, res) => {
    const input = updateProfileBody.parse(req.body);
    const { rows } = await db.query(
      'SELECT id, email, name, password_hash FROM users WHERE id=$1',
      [req.user.id]
    );
    const current = rows[0];
    if (!current) throw new HttpError(404, 'User not found', 'NOT_FOUND');

    let nextHash = current.password_hash;
    if (input.newPassword) {
      const ok = await bcrypt.compare(input.currentPassword, current.password_hash);
      if (!ok) throw new HttpError(401, 'Current password is incorrect', 'BAD_PASSWORD');
      nextHash = await bcrypt.hash(input.newPassword, 12);
    }

    const nextName = input.name ?? current.name;
    const nextEmail = input.email ?? current.email;

    try {
      const upd = await db.query(
        'UPDATE users SET name=$1, email=$2, password_hash=$3 WHERE id=$4 RETURNING id, email, name',
        [nextName, nextEmail, nextHash, req.user.id]
      );
      const updatedUser = upd.rows[0];
      res.json({ accessToken: signAccess(updatedUser), user: updatedUser });
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
      throw e;
    }
  }));

  router.get('/me', authGuard, asyncHandler(async (req, res) => {
    const { rows } = await db.query('SELECT id, email, name FROM users WHERE id=$1', [req.user.id]);
    if (!rows.length) throw new HttpError(404, 'User not found', 'NOT_FOUND');
    res.json({ user: rows[0], device_session_id: req.deviceSessionId || null });
  }));

  router.delete('/me', authGuard, asyncHandler(async (req, res) => {
    const { rowCount } = await db.query('DELETE FROM users WHERE id=$1', [req.user.id]);
    if (!rowCount) throw new HttpError(404, 'User not found', 'NOT_FOUND');
    writeCookie(res, '', 0);
    res.status(204).end();
  }));

  router.post('/mobile-login', mobileAuthLimiter, asyncHandler(async (req, res) => {
    const { email, password, deviceId, deviceName, notificationsGranted } = mobileLoginBody.parse(req.body);
    const { rows } = await db.query('SELECT id, email, name, password_hash FROM users WHERE email=$1', [email]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password', 'BAD_CREDENTIALS');

    const session = await linkMobileDeviceSession(db, {
      user,
      deviceId,
      deviceName,
      notificationsGranted,
      ensureSchema,
    });
    res.json(session);
  }));

  router.post('/mobile-refresh', mobileAuthLimiter, asyncHandler(async (req, res) => {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (!refreshToken) throw new HttpError(401, 'Missing refresh token', 'NO_REFRESH');
    const rotated = await rotateMobileRefresh(db, refreshToken, { ensureSchema });
    if (!rotated) throw new HttpError(401, 'Refresh token invalid or revoked', 'BAD_REFRESH');
    res.json(rotated);
  }));

  router.post('/mobile-logout', authGuard, asyncHandler(async (req, res) => {
    if (ensureSchema) await ensureMobileDeviceSchema(db);
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : null;
    const whereSql = req.deviceSessionId
      ? 'UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE id=$1 AND user_id=$2 RETURNING device_key_id'
      : deviceId
      ? 'UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE device_id=$1 AND user_id=$2 RETURNING device_key_id'
      : null;
    if (whereSql) {
      const target = req.deviceSessionId || deviceId;
      const { rows } = await db.query(whereSql, [target, req.user.id]);
      const linkedKeyId = rows[0]?.device_key_id || req.deviceKeyId;
      if (linkedKeyId) {
        await db.query(
          "UPDATE device_keys SET sync_state = 'disconnected', sync_state_at = now(), revoked_at = COALESCE(revoked_at, now()) WHERE id=$1 AND user_id=$2",
          [linkedKeyId, req.user.id]
        );
      }
    }
    res.status(204).end();
  }));

  router.post('/device-pairing-code', authGuard, asyncHandler(async (req, res) => {
    const result = await createDevicePairingCode(db, req.user.id, { ensureSchema });
    res.status(201).json({ ...result, email: req.user.email });
  }));

  router.post('/pair-device', mobileAuthLimiter, asyncHandler(async (req, res) => {
    const payload = pairDeviceBody.parse(req.body);
    const session = await claimPairingCodeAndLink(db, { ...payload, ensureSchema });
    res.json(session);
  }));

  router.get('/devices', authGuard, asyncHandler(async (req, res) => {
    if (ensureSchema) await ensureMobileDeviceSchema(db);
    const { rows } = await db.query(
      `SELECT ud.id, ud.device_id, ud.device_name, ud.client_type, ud.device_key_id,
              ud.last_used_at, ud.created_at, ud.revoked_at,
              dk.sync_state, dk.sync_state_at, dk.revoked_at AS key_revoked_at
         FROM user_devices ud
         LEFT JOIN device_keys dk ON dk.id = ud.device_key_id
        WHERE ud.user_id=$1
        ORDER BY ud.created_at DESC`,
      [req.user.id]
    );
    res.json({ devices: rows });
  }));

  router.delete('/devices/:deviceId', authGuard, asyncHandler(async (req, res) => {
    if (ensureSchema) await ensureMobileDeviceSchema(db);
    const target = z.string().trim().min(1).max(128).parse(req.params.deviceId);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
    const { rows } = await db.query(
      isUuid
        ? 'UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE (id=$1 OR device_id=$2) AND user_id=$3 AND revoked_at IS NULL RETURNING device_key_id'
        : 'UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE device_id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING device_key_id',
      isUuid ? [target, target, req.user.id] : [target, req.user.id]
    );
    if (!rows.length) throw new HttpError(404, 'Device not found or already revoked', 'NOT_FOUND');
    if (rows[0].device_key_id) {
      await db.query(
        'UPDATE device_keys SET revoked_at = COALESCE(revoked_at, now()) WHERE id=$1 AND user_id=$2',
        [rows[0].device_key_id, req.user.id]
      );
    }
    res.status(204).end();
  }));

  return router;
}

const router = createAuthRouter();
router.createAuthRouter = createAuthRouter;
module.exports = router;
