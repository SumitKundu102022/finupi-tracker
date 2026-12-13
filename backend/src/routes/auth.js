'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const pool = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/http');
const { sha256, signAccess, issueRefresh, rotateRefresh, revokeRefresh } = require('../auth/tokens');
const { requireAuth } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../services/mailer');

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
} = {}) {
  const router = express.Router();
  let schemaPromise = null;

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
    const token = readCookie(req);
    if (!token) throw new HttpError(401, 'No refresh token', 'NO_REFRESH');
    const rotated = await rotateRefresh(token);
    if (!rotated) {
      writeCookie(res, '', 0);
      throw new HttpError(401, 'Refresh token invalid or expired', 'BAD_REFRESH');
    }
    writeCookie(res, rotated.refreshToken, config.refreshTtlDays * 86400);
    res.json({ accessToken: signAccess(rotated.user), user: rotated.user });
  }));

  router.post('/logout', asyncHandler(async (req, res) => {
    await revokeRefresh(readCookie(req));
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
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id=$1 AND revoked_at IS NULL', [upd.rows[0].id]);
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

  router.patch('/me', requireAuth, asyncHandler(async (req, res) => {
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

  return router;
}

const router = createAuthRouter();
router.createAuthRouter = createAuthRouter;
module.exports = router;
