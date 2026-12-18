'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const bcrypt = require('bcryptjs');
const { ZodError } = require('zod');

process.env.DATABASE_URL ||= 'postgres://postgres:postgres@localhost:5432/upi_tracker_test';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-only';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-only';

const { createAuthRouter } = require('../src/routes/auth');
const { rotateRefresh } = require('../src/auth/tokens');

function createMockRefreshDb(initialUsers = []) {
  const users = initialUsers.map((u) => ({ ...u }));
  const refreshTokens = [];
  let seq = 1;

  async function execQuery(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT id, email, name, password_hash FROM users WHERE email=$1')) {
      const found = users
        .filter((u) => u.email === params[0])
        .map(({ id, email, name, password_hash }) => ({ id, email, name, password_hash }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT id, email, name FROM users WHERE id=$1')) {
      const found = users
        .filter((u) => u.id === params[0])
        .map(({ id, email, name }) => ({ id, email, name }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('INSERT INTO refresh_tokens')) {
      const row = {
        id: `rt-${seq++}`,
        user_id: params[0],
        token_hash: params[1],
        expires_at: params[2],
        rotated_at: null,
        revoked_at: null,
      };
      refreshTokens.push(row);
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('SELECT id, user_id, revoked_at, rotated_at, expires_at FROM refresh_tokens WHERE token_hash=$1')) {
      const found = refreshTokens.filter((rt) => rt.token_hash === params[0]);
      return { rows: found.map((rt) => ({ ...rt })), rowCount: found.length };
    }

    if (q.startsWith('UPDATE refresh_tokens SET revoked_at = now(), rotated_at = now() WHERE id=$1')) {
      const rt = refreshTokens.find((row) => row.id === params[0]);
      if (!rt) return { rows: [], rowCount: 0 };
      const now = new Date();
      rt.revoked_at = now;
      rt.rotated_at = now;
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id=$1')) {
      let count = 0;
      const now = new Date();
      for (const rt of refreshTokens) {
        if (rt.user_id === params[0] && (rt.revoked_at === null || rt.rotated_at != null)) {
          if (rt.revoked_at === null) rt.revoked_at = now;
          rt.rotated_at = null;
          count += 1;
        }
      }
      return { rows: [], rowCount: count };
    }

    if (q.startsWith('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE token_hash=$1 RETURNING user_id')) {
      const rt = refreshTokens.find((row) => row.token_hash === params[0]);
      if (!rt) return { rows: [], rowCount: 0 };
      if (rt.revoked_at === null) rt.revoked_at = new Date();
      rt.rotated_at = null;
      return { rows: [{ user_id: rt.user_id }], rowCount: 1 };
    }

    if (q.startsWith('UPDATE refresh_tokens SET rotated_at = NULL WHERE user_id=$1')) {
      let count = 0;
      for (const rt of refreshTokens) {
        if (rt.user_id === params[0] && rt.rotated_at != null) {
          rt.rotated_at = null;
          count += 1;
        }
      }
      return { rows: [], rowCount: count };
    }

    throw new Error(`Unexpected SQL in mock db: ${q}`);
  }

  return {
    users,
    refreshTokens,
    query: execQuery,
    connect: async () => ({
      query: execQuery,
      release: () => {},
    }),
  };
}

function extractRefreshCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  const m = setCookie.match(/refresh_token=([^;]*)/);
  return m ? m[1] : null;
}

async function withServer(db, fn) {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter({ db, ensureSchema: false, enableRateLimit: false }));
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Validation failed' });
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('rapid/concurrent refreshes within rotation grace window keep user logged in', async () => {
  const passwordHash = await bcrypt.hash('Password123', 10);
  const db = createMockRefreshDb([
    { id: 'user-1', email: 'sumit@example.com', name: 'Sumit', password_hash: passwordHash },
  ]);

  await withServer(db, async (baseUrl) => {
    const signInRes = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sumit@example.com', password: 'Password123' }),
    });
    assert.equal(signInRes.status, 200);
    const r1 = extractRefreshCookie(signInRes);
    assert.ok(r1);

    // Normal rotation R1 -> R2
    const ref1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r1}` },
    });
    assert.equal(ref1.status, 200);
    const r2 = extractRefreshCookie(ref1);
    assert.ok(r2);
    assert.notEqual(r2, r1);

    // Replaying R1 right after (aborted reload that missed Set-Cookie) succeeds within grace window
    const replayR1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r1}` },
    });
    assert.equal(replayR1.status, 200);
    const r3 = extractRefreshCookie(replayR1);
    assert.ok(r3);
    assert.notEqual(r3, r1);

    // Simulate 5 concurrent / aborted rapid page refreshes sending the exact same R1 cookie
    const burst = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: `refresh_token=${r1}` },
        })
      )
    );

    const newCookies = [];
    for (const res of burst) {
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const nextCookie = extractRefreshCookie(res);
      assert.ok(nextCookie);
      newCookies.push(nextCookie);
    }

    // Both R2 (if first tab applied it) and the latest cookie work cleanly
    const followUpR2 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r2}` },
    });
    assert.equal(followUpR2.status, 200);
    assert.ok(extractRefreshCookie(followUpR2));

    const followUpLatest = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${newCookies[newCookies.length - 1]}` },
    });
    assert.equal(followUpLatest.status, 200);
    assert.ok(extractRefreshCookie(followUpLatest));
  });
});

test('stale refresh token reuse past grace window revokes all active sessions', async () => {
  const passwordHash = await bcrypt.hash('Password123', 10);
  const db = createMockRefreshDb([
    { id: 'user-2', email: 'stale@example.com', name: 'Sumit', password_hash: passwordHash },
  ]);

  await withServer(db, async (baseUrl) => {
    const signInRes = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stale@example.com', password: 'Password123' }),
    });
    const r1 = extractRefreshCookie(signInRes);

    // Normal rotation R1 -> R2
    const ref1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r1}` },
    });
    assert.equal(ref1.status, 200);
    const r2 = extractRefreshCookie(ref1);

    // Age R1.rotated_at past 20s grace window
    db.refreshTokens[0].rotated_at = new Date(Date.now() - 25_000);

    // Direct call with default grace checks theft detection
    const lateReuse = await rotateRefresh(r1, db, { ensureSchema: false });
    assert.equal(lateReuse, null);

    // R2 must now also be revoked by theft protection
    const followUpR2 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r2}` },
    });
    assert.equal(followUpR2.status, 401);
    assert.match(followUpR2.headers.get('set-cookie') || '', /Max-Age=0/);
  });
});

test('explicit logout immediately invalidates even recently-rotated refresh grace tokens', async () => {
  const passwordHash = await bcrypt.hash('Password123', 10);
  const db = createMockRefreshDb([
    { id: 'user-3', email: 'logout@example.com', name: 'Sumit', password_hash: passwordHash },
  ]);

  await withServer(db, async (baseUrl) => {
    const signInRes = await fetch(`${baseUrl}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'logout@example.com', password: 'Password123' }),
    });
    const r1 = extractRefreshCookie(signInRes);

    const ref1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r1}` },
    });
    assert.equal(ref1.status, 200);
    const r2 = extractRefreshCookie(ref1);

    // Explicit logout using R2 clears R1's grace window too
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r2}` },
    });
    assert.equal(logoutRes.status, 204);

    // Replaying R1 within seconds of logout must fail with 401
    const replayR1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${r1}` },
    });
    assert.equal(replayR1.status, 401);
  });
});
