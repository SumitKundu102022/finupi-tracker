'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const express = require('express');
const bcrypt = require('bcryptjs');
const { ZodError } = require('zod');

process.env.DATABASE_URL ||= 'postgres://postgres:postgres@localhost:5432/upi_tracker_test';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-only';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-only';

const { createAuthRouter } = require('../src/routes/auth');
const { sha256 } = require('../src/auth/tokens');
const { buildResetEmailHtml, sendPasswordResetEmail } = require('../src/services/mailer');

function createMockDb(initialUsers = []) {
  const users = initialUsers.map((u) => ({ ...u }));
  const refreshTokens = [
    ...initialUsers.map((u, i) => ({
      id: `rt-${i + 1}`,
      user_id: u.id,
      revoked_at: null,
    })),
  ];

  async function execQuery(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT id, email, name FROM users WHERE email=$1')) {
      const found = users.filter((u) => u.email === params[0]).map(({ id, email, name }) => ({ id, email, name }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT id, email, name, password_hash FROM users WHERE email=$1')) {
      const found = users
        .filter((u) => u.email === params[0])
        .map(({ id, email, name, password_hash }) => ({ id, email, name, password_hash }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('UPDATE users SET reset_token_hash=$1, reset_token_expires_at=$2 WHERE id=$3')) {
      const u = users.find((row) => row.id === params[2]);
      if (!u) return { rows: [], rowCount: 0 };
      u.reset_token_hash = params[0];
      u.reset_token_expires_at = params[1];
      return { rows: [], rowCount: 1 };
    }

    if (q.includes('UPDATE users SET password_hash=$1, reset_token_hash=NULL, reset_token_expires_at=NULL')) {
      const now = Date.now();
      const u = users.find(
        (row) =>
          row.reset_token_hash === params[1] &&
          row.reset_token_expires_at &&
          new Date(row.reset_token_expires_at).getTime() > now
      );
      if (!u) return { rows: [], rowCount: 0 };
      u.password_hash = params[0];
      u.reset_token_hash = null;
      u.reset_token_expires_at = null;
      return { rows: [{ id: u.id }], rowCount: 1 };
    }

    if (
      q.startsWith('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id=$1') ||
      q.startsWith('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id=$1')
    ) {
      let count = 0;
      for (const rt of refreshTokens) {
        if (rt.user_id === params[0] && (rt.revoked_at === null || rt.rotated_at != null)) {
          if (rt.revoked_at === null) rt.revoked_at = new Date();
          rt.rotated_at = null;
          count += 1;
        }
      }
      return { rows: [], rowCount: count };
    }

    if (q.startsWith('INSERT INTO refresh_tokens')) {
      refreshTokens.push({ id: `rt-${refreshTokens.length + 1}`, user_id: params[0], token_hash: params[1], revoked_at: null });
      return { rows: [], rowCount: 1 };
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

async function withAuthServer(db, sentEmails, fn) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/auth',
    createAuthRouter({
      db,
      ensureSchema: false,
      sendResetEmail: async (payload) => {
        sentEmails.push(payload);
        return { sent: true, mode: 'mock' };
      },
    })
  );
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: 'Validation failed', code: 'VALIDATION', details: err.issues.map((i) => i.message) });
    }
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function postJson(baseUrl, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('forgot-password preserves anti-enumeration for unknown emails', async () => {
  const db = createMockDb([]);
  const sent = [];
  await withAuthServer(db, sent, async (base) => {
    const r = await postJson(base, '/api/auth/forgot-password', { email: 'nobody@example.com' });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(sent.length, 0);
  });
});

test('full forgot-password -> reset-password -> single-use & signin flow', async () => {
  const oldHash = await bcrypt.hash('OldPassword123', 4);
  const db = createMockDb([
    {
      id: 'user-1',
      email: 'sumit@example.com',
      name: 'Sumit',
      password_hash: oldHash,
      reset_token_hash: null,
      reset_token_expires_at: null,
    },
  ]);
  const sent = [];

  await withAuthServer(db, sent, async (base) => {
    // 1. Request reset link
    const forgotRes = await postJson(base, '/api/auth/forgot-password', { email: '  SUMIT@Example.com ' });
    assert.equal(forgotRes.status, 200);
    assert.equal(forgotRes.json.ok, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'sumit@example.com');

    const url = new URL(sent[0].resetUrl);
    assert.equal(url.pathname, '/reset-password');
    const rawToken = url.searchParams.get('token');
    assert.ok(rawToken && rawToken.length === 64);

    // Raw token must never be stored; only SHA-256 hash is stored
    assert.notEqual(db.users[0].reset_token_hash, rawToken);
    assert.equal(db.users[0].reset_token_hash, sha256(rawToken));
    assert.ok(new Date(db.users[0].reset_token_expires_at).getTime() > Date.now() + 14 * 60 * 1000);

    // 2. Reject invalid token
    const badRes = await postJson(base, '/api/auth/reset-password', {
      token: crypto.randomBytes(32).toString('hex'),
      newPassword: 'NewStrongPassword99',
    });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.json.error, 'Reset link is invalid or has expired. Please request a new one.');

    // 3. Reject missing/short token
    const missingRes = await postJson(base, '/api/auth/reset-password', {
      token: '',
      newPassword: 'NewStrongPassword99',
    });
    assert.equal(missingRes.status, 400);
    assert.equal(missingRes.json.error, 'Reset link is invalid or has expired. Please request a new one.');

    // 4. Reject short password without consuming valid token
    const shortPwdRes = await postJson(base, '/api/auth/reset-password', {
      token: rawToken,
      newPassword: 'short',
    });
    assert.equal(shortPwdRes.status, 400);
    assert.equal(db.users[0].reset_token_hash, sha256(rawToken));

    // 5. Reset password with valid token
    const okRes = await postJson(base, '/api/auth/reset-password', {
      token: rawToken,
      newPassword: 'NewStrongPassword99',
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.ok, true);
    assert.equal(db.users[0].reset_token_hash, null);
    assert.equal(db.users[0].reset_token_expires_at, null);
    assert.ok(db.refreshTokens[0].revoked_at !== null);

    // 6. Single-use token invalidation check
    const reuseRes = await postJson(base, '/api/auth/reset-password', {
      token: rawToken,
      newPassword: 'AnotherPassword99',
    });
    assert.equal(reuseRes.status, 400);
    assert.equal(reuseRes.json.error, 'Reset link is invalid or has expired. Please request a new one.');

    // 7. Old password fails, new password succeeds
    const oldSignin = await postJson(base, '/api/auth/signin', {
      email: 'sumit@example.com',
      password: 'OldPassword123',
    });
    assert.equal(oldSignin.status, 401);

    const newSignin = await postJson(base, '/api/auth/signin', {
      email: 'sumit@example.com',
      password: 'NewStrongPassword99',
    });
    assert.equal(newSignin.status, 200);
    assert.ok(newSignin.json.accessToken);
  });
});

test('reset-password rejects expired tokens', async () => {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const db = createMockDb([
    {
      id: 'user-2',
      email: 'expired@example.com',
      name: 'Expired',
      password_hash: await bcrypt.hash('OldPassword123', 4),
      reset_token_hash: sha256(rawToken),
      reset_token_expires_at: new Date(Date.now() - 60_000),
    },
  ]);

  await withAuthServer(db, [], async (base) => {
    const res = await postJson(base, '/api/auth/reset-password', {
      token: rawToken,
      newPassword: 'NewStrongPassword99',
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'Reset link is invalid or has expired. Please request a new one.');
  });
});

test('buildResetEmailHtml escapes user name and uses FinDos theme tokens', () => {
  const html = buildResetEmailHtml({
    name: '<script>alert(1)</script>',
    resetUrl: 'https://findos.app/reset-password?token=abc',
    ttlMinutes: 30,
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('#10B981'));
  assert.ok(html.includes('https://findos.app/reset-password?token=abc'));
});

test('sendPasswordResetEmail sends via Brevo HTTP API when BREVO_API_KEY is configured', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true, status: 201, text: async () => '' };
  };

  const result = await sendPasswordResetEmail(
    { to: 'user@example.com', name: 'Sumit', resetUrl: 'https://findos.app/reset-password?token=xyz' },
    {
      mailerConfig: {
        resetTokenTtlMinutes: 30,
        brevo: {
          apiKey: 'xkeysib-test-key',
          senderEmail: 'findos.sender@gmail.com',
          senderName: 'FinDos',
        },
        smtp: {},
      },
      fetchImpl: fakeFetch,
    }
  );

  assert.deepEqual(result, { sent: true, mode: 'brevo' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['api-key'], 'xkeysib-test-key');
  assert.deepEqual(calls[0].body.sender, { name: 'FinDos', email: 'findos.sender@gmail.com' });
  assert.deepEqual(calls[0].body.to, [{ email: 'user@example.com', name: 'Sumit' }]);
  assert.ok(calls[0].body.htmlContent.includes('https://findos.app/reset-password?token=xyz'));
});

test('sendPasswordResetEmail throws clear error on Brevo failure or missing senderEmail', async () => {
  await assert.rejects(
    () =>
      sendPasswordResetEmail(
        { to: 'user@example.com', name: 'Sumit', resetUrl: 'https://findos.app/reset-password?token=xyz' },
        {
          mailerConfig: {
            resetTokenTtlMinutes: 30,
            brevo: { apiKey: 'xkeysib-test-key', senderEmail: '', senderName: 'FinDos' },
            smtp: {},
          },
        }
      ),
    /BREVO_SENDER_EMAIL is missing/
  );

  await assert.rejects(
    () =>
      sendPasswordResetEmail(
        { to: 'user@example.com', name: 'Sumit', resetUrl: 'https://findos.app/reset-password?token=xyz' },
        {
          mailerConfig: {
            resetTokenTtlMinutes: 30,
            brevo: { apiKey: 'xkeysib-bad', senderEmail: 'findos.sender@gmail.com', senderName: 'FinDos' },
            smtp: {},
          },
          fetchImpl: async () => ({ ok: false, status: 401, statusText: 'Unauthorized', text: async () => 'Key not found' }),
        }
      ),
    /Brevo API error \(401\): Key not found/
  );
});

test('forgot-password preserves 200 OK anti-enumeration even when mailer throws', async () => {
  const db = createMockDb([
    {
      id: 'user-3',
      email: 'blocked@example.com',
      name: 'Blocked',
      password_hash: await bcrypt.hash('Password123', 4),
      reset_token_hash: null,
      reset_token_expires_at: null,
    },
  ]);

  const app = express();
  app.use(express.json());
  app.use(
    '/api/auth',
    createAuthRouter({
      db,
      ensureSchema: false,
      sendResetEmail: async () => {
        throw new Error('Brevo API error (401): unrecognised IP');
      },
    })
  );

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await postJson(`http://127.0.0.1:${port}`, '/api/auth/forgot-password', {
      email: 'blocked@example.com',
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.ok(db.users[0].reset_token_hash);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
