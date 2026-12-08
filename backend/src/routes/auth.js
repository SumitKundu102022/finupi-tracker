'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const pool = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/http');
const { signAccess, issueRefresh, rotateRefresh, revokeRefresh } = require('../auth/tokens');

const router = express.Router();
const COOKIE = 'refresh_token';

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

async function respondWithSession(res, user, status = 200) {
  const refresh = await issueRefresh(user);
  writeCookie(res, refresh, config.refreshTtlDays * 86400);
  res.status(status).json({ accessToken: signAccess(user), user: { id: user.id, email: user.email, name: user.name } });
}

router.post('/signup', asyncHandler(async (req, res) => {
  const { email, password, name } = signup.parse(req.body);
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await pool.query(
      'INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id, email, name',
      [email, name, hash]
    );
    await respondWithSession(res, rows[0], 201);
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
    throw e;
  }
}));

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);
router.post('/signin', asyncHandler(async (req, res) => {
  const { email, password } = creds.parse(req.body);
  const { rows } = await pool.query('SELECT id, email, name, password_hash FROM users WHERE email=$1', [email]);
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

module.exports = router;
