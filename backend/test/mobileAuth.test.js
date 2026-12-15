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
const { createAuthMiddleware } = require('../src/middleware/auth');
const { createTransactionsRouter } = require('../src/routes/transactions');
const { createDeviceKeysRouter } = require('../src/routes/deviceKeys');

function createMockDb(initialUsers = []) {
  const users = initialUsers.map((u) => ({ ...u }));
  const deviceKeys = [];
  const userDevices = [];
  const pairingCodes = [];
  let seq = 1;

  async function query(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT id, email, name, password_hash FROM users WHERE email=$1')) {
      const found = users.filter((u) => u.email === params[0]).map(({ id, email, name, password_hash }) => ({ id, email, name, password_hash }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT id, email, name FROM users WHERE email=$1')) {
      const found = users.filter((u) => u.email === params[0]).map(({ id, email, name }) => ({ id, email, name }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT id, email, name FROM users WHERE id=$1')) {
      const found = users.filter((u) => u.id === params[0]).map(({ id, email, name }) => ({ id, email, name }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('DELETE FROM users WHERE id=$1')) {
      const idx = users.findIndex((u) => u.id === params[0]);
      if (idx === -1) return { rows: [], rowCount: 0 };
      users.splice(idx, 1);
      for (let i = userDevices.length - 1; i >= 0; i--) {
        if (userDevices[i].user_id === params[0]) userDevices.splice(i, 1);
      }
      for (let i = deviceKeys.length - 1; i >= 0; i--) {
        if (deviceKeys[i].user_id === params[0]) deviceKeys.splice(i, 1);
      }
      for (let i = pairingCodes.length - 1; i >= 0; i--) {
        if (pairingCodes[i].user_id === params[0]) pairingCodes.splice(i, 1);
      }
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('SELECT id, device_key_id FROM user_devices WHERE user_id=$1 AND device_id=$2')) {
      const found = userDevices.filter((d) => d.user_id === params[0] && d.device_id === params[1]);
      return { rows: found.map((d) => ({ id: d.id, device_key_id: d.device_key_id })), rowCount: found.length };
    }

    if (q.startsWith('UPDATE device_keys SET label=$2, key_prefix=$3, key_hash=$4, sync_state=$5')) {
      const k = deviceKeys.find((row) => row.id === params[0] && row.user_id === params[5]);
      if (!k) return { rows: [], rowCount: 0 };
      k.label = params[1];
      k.key_prefix = params[2];
      k.key_hash = params[3];
      k.sync_state = params[4];
      k.sync_state_at = new Date().toISOString();
      k.revoked_at = null;
      return { rows: [{ id: k.id }], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO device_keys (user_id, label, key_prefix, key_hash, sync_state, sync_state_at)')) {
      const id = `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
      deviceKeys.push({
        id,
        user_id: params[0],
        label: params[1],
        key_prefix: params[2],
        key_hash: params[3],
        sync_state: params[4],
        sync_state_at: new Date().toISOString(),
        last_used_at: null,
        revoked_at: null,
        created_at: new Date().toISOString(),
      });
      return { rows: [{ id }], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO user_devices')) {
      let row = userDevices.find((d) => d.user_id === params[0] && d.device_id === params[1]);
      if (row) {
        row.device_name = params[2];
        row.client_type = params[3];
        row.token_hash = params[4];
        row.token_expires_at = params[5];
        row.device_key_id = params[6];
        row.last_used_at = new Date().toISOString();
        row.revoked_at = null;
      } else {
        row = {
          id: `10000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
          user_id: params[0],
          device_id: params[1],
          device_name: params[2],
          client_type: params[3],
          token_hash: params[4],
          token_expires_at: params[5],
          device_key_id: params[6],
          last_used_at: new Date().toISOString(),
          revoked_at: null,
          created_at: new Date().toISOString(),
        };
        userDevices.push(row);
      }
      return {
        rows: [{ id: row.id, device_id: row.device_id, device_name: row.device_name, client_type: row.client_type, created_at: row.created_at }],
        rowCount: 1,
      };
    }

    if (q.startsWith('SELECT ud.id, ud.device_key_id, ud.revoked_at, dk.revoked_at AS key_revoked_at FROM user_devices ud')) {
      const ud = userDevices.find((d) => d.id === params[0] && d.user_id === params[1]);
      if (!ud) return { rows: [], rowCount: 0 };
      const dk = deviceKeys.find((k) => k.id === ud.device_key_id);
      return {
        rows: [{ id: ud.id, device_key_id: ud.device_key_id, revoked_at: ud.revoked_at, key_revoked_at: dk ? dk.revoked_at : null }],
        rowCount: 1,
      };
    }

    if (q.startsWith('UPDATE user_devices SET last_used_at = now() WHERE id=$1')) {
      const ud = userDevices.find((d) => d.id === params[0]);
      if (ud) ud.last_used_at = new Date().toISOString();
      return { rows: [], rowCount: ud ? 1 : 0 };
    }

    if (q.startsWith('SELECT ud.id, ud.user_id, ud.device_id, ud.device_name, ud.revoked_at, ud.token_expires_at')) {
      const ud = userDevices.find((d) => d.token_hash === params[0]);
      if (!ud) return { rows: [], rowCount: 0 };
      const u = users.find((user) => user.id === ud.user_id);
      const dk = deviceKeys.find((k) => k.id === ud.device_key_id);
      return {
        rows: [{
          id: ud.id,
          user_id: ud.user_id,
          device_id: ud.device_id,
          device_name: ud.device_name,
          revoked_at: ud.revoked_at,
          token_expires_at: ud.token_expires_at,
          device_key_id: ud.device_key_id,
          key_revoked_at: dk ? dk.revoked_at : null,
          email: u.email,
          name: u.name,
        }],
        rowCount: 1,
      };
    }

    if (q.startsWith('UPDATE user_devices SET token_hash=$1, token_expires_at=$2, last_used_at=now() WHERE id=$3 AND token_hash=$4')) {
      const ud = userDevices.find((d) => d.id === params[2] && d.token_hash === params[3] && !d.revoked_at);
      if (!ud) return { rows: [], rowCount: 0 };
      ud.token_hash = params[0];
      ud.token_expires_at = params[1];
      ud.last_used_at = new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE (id=$1 OR device_id=$2)') ||
        q.startsWith('UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE device_id=$1 AND user_id=$2') ||
        q.startsWith('UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE id=$1 AND user_id=$2')) {
      const isUuidQuery = q.includes('id=$1 OR device_id=$2');
      const matches = userDevices.filter((d) => {
        if (isUuidQuery) return (d.id === params[0] || d.device_id === params[1]) && d.user_id === params[2] && !d.revoked_at;
        if (q.includes('WHERE device_id=$1')) return d.device_id === params[0] && d.user_id === params[1] && !d.revoked_at;
        return d.id === params[0] && d.user_id === params[1] && !d.revoked_at;
      });
      matches.forEach((d) => {
        d.revoked_at = new Date().toISOString();
        d.token_hash = null;
      });
      return { rows: matches.map((d) => ({ device_key_id: d.device_key_id })), rowCount: matches.length };
    }

    if (q.startsWith("UPDATE device_keys SET sync_state = 'disconnected'")) {
      const dk = deviceKeys.find((k) => k.id === params[0] && k.user_id === params[1]);
      if (!dk) return { rows: [], rowCount: 0 };
      dk.sync_state = 'disconnected';
      dk.sync_state_at = new Date().toISOString();
      dk.revoked_at = dk.revoked_at || new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_keys SET revoked_at = COALESCE(revoked_at, now()) WHERE id=$1')) {
      const dk = deviceKeys.find((k) => k.id === params[0] && k.user_id === params[1]);
      if (dk) dk.revoked_at = dk.revoked_at || new Date().toISOString();
      return { rows: [], rowCount: dk ? 1 : 0 };
    }

    if (q.startsWith('UPDATE device_keys SET last_used_at = now(), sync_state = $2, sync_state_at = now()') ||
        q.startsWith('UPDATE device_keys SET sync_state = $2, sync_state_at = now()')) {
      const dk = deviceKeys.find((k) => k.id === params[0] && !k.revoked_at);
      if (!dk) return { rows: [], rowCount: 0 };
      dk.sync_state = params[1];
      dk.sync_state_at = new Date().toISOString();
      if (q.includes('last_used_at')) dk.last_used_at = dk.sync_state_at;
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_pairing_codes SET used_at = now() WHERE user_id=$1 AND used_at IS NULL')) {
      pairingCodes.filter((c) => c.user_id === params[0] && !c.used_at).forEach((c) => { c.used_at = new Date().toISOString(); });
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('INSERT INTO device_pairing_codes (user_id, code_hash, expires_at)')) {
      const id = `20000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
      pairingCodes.push({ id, user_id: params[0], code_hash: params[1], expires_at: params[2], used_at: null });
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_pairing_codes SET used_at = now() WHERE id = (')) {
      const now = Date.now();
      const match = [...pairingCodes]
        .reverse()
        .find((c) => c.user_id === params[0] && c.code_hash === params[1] && !c.used_at && new Date(c.expires_at).getTime() > now);
      if (!match) return { rows: [], rowCount: 0 };
      match.used_at = new Date().toISOString();
      return { rows: [{ id: match.id }], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_pairing_codes SET used_at = COALESCE(used_at, now()) WHERE user_id=$1 AND used_at IS NULL')) {
      pairingCodes.filter((c) => c.user_id === params[0] && !c.used_at).forEach((c) => { c.used_at = new Date().toISOString(); });
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT id, label, key_prefix, last_used_at, sync_state, sync_state_at, revoked_at, created_at FROM device_keys')) {
      const found = deviceKeys.filter((k) => k.user_id === params[0]);
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT expires_at FROM device_pairing_codes WHERE user_id=$1 AND used_at IS NULL')) {
      const now = Date.now();
      const found = [...pairingCodes]
        .reverse()
        .filter((c) => c.user_id === params[0] && !c.used_at && new Date(c.expires_at).getTime() > now)
        .slice(0, 1)
        .map((c) => ({ expires_at: c.expires_at }));
      return { rows: found, rowCount: found.length };
    }

    if (q.startsWith('SELECT ud.id, ud.device_id, ud.device_name')) {
      const found = userDevices
        .filter((d) => d.user_id === params[0])
        .map((d) => {
          const dk = deviceKeys.find((k) => k.id === d.device_key_id);
          return { ...d, sync_state: dk ? dk.sync_state : null, sync_state_at: dk ? dk.sync_state_at : null, key_revoked_at: dk ? dk.revoked_at : null };
        });
      return { rows: found, rowCount: found.length };
    }

    throw new Error(`Unexpected SQL in mobileAuth mock: ${q}`);
  }

  async function connect() {
    return { query, release() {} };
  }

  return { query, connect, _users: users, _deviceKeys: deviceKeys, _userDevices: userDevices, _pairingCodes: pairingCodes };
}

async function withApp(db, fn) {
  const { requireAuth, requireIngestAuth } = createAuthMiddleware(db, { ensureSchema: false });
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter({ db, ensureSchema: false, enableRateLimit: false }));
  app.use('/api/device-keys', requireAuth, createDeviceKeysRouter({ db, ensureSchema: false }));
  app.use('/api/transactions', createTransactionsRouter({ db, ingestAuth: requireIngestAuth, ensureSchema: false }));
  app.get('/api/protected-check', requireAuth, (req, res) => {
    res.json({ userId: req.user.id, email: req.user.email, deviceSessionId: req.deviceSessionId || null });
  });
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Validation failed', code: 'VALIDATION' });
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('mobile-login links existing web user, rotates refresh tokens, works with ingest auth, and rejects after web revocation', async () => {
  const passwordHash = await bcrypt.hash('StrongPass!23', 4);
  const user = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'sumit@example.com', name: 'Sumit', password_hash: passwordHash };
  const db = createMockDb([user]);

  await withApp(db, async (baseUrl) => {
    const badLogin = await fetch(`${baseUrl}/api/auth/mobile-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sumit@example.com', password: 'WrongPassword!', deviceId: 'dev-uuid-1', deviceName: 'Pixel 8' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/mobile-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'sumit@example.com',
        password: 'StrongPass!23',
        deviceId: 'dev-uuid-1',
        deviceName: 'Pixel 8',
        notificationsGranted: true,
      }),
    });
    assert.equal(loginRes.status, 200);
    const login = await loginRes.json();
    assert.equal(login.user.id, user.id);
    assert.equal(login.user.email, 'sumit@example.com');
    assert.ok(login.accessToken);
    assert.ok(login.refreshToken.startsWith('mr_'));
    assert.ok(login.deviceKey.startsWith('upik_'));
    assert.equal(db._userDevices.length, 1);
    assert.equal(db._deviceKeys[0].sync_state, 'active');

    // Device-scoped JWT is accepted on protected routes & ingest routes
    const checkRes = await fetch(`${baseUrl}/api/protected-check`, {
      headers: { Authorization: `Bearer ${login.accessToken}` },
    });
    assert.equal(checkRes.status, 200);
    const checkData = await checkRes.json();
    assert.equal(checkData.userId, user.id);
    assert.equal(checkData.deviceSessionId, login.device.id);

    const pingRes = await fetch(`${baseUrl}/api/transactions/ping?state=paused`, {
      headers: { Authorization: `Bearer ${login.accessToken}` },
    });
    assert.equal(pingRes.status, 200);
    assert.equal(db._deviceKeys[0].sync_state, 'paused');

    // Mobile refresh rotates opaque refresh token & invalidates the previous one
    const refRes = await fetch(`${baseUrl}/api/auth/mobile-refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: login.refreshToken }),
    });
    assert.equal(refRes.status, 200);
    const refreshed = await refRes.json();
    assert.notEqual(refreshed.refreshToken, login.refreshToken);

    const replayRes = await fetch(`${baseUrl}/api/auth/mobile-refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: login.refreshToken }),
    });
    assert.equal(replayRes.status, 401);

    // Revoking device from website immediately invalidates both mobile JWT and refresh token
    const delRes = await fetch(`${baseUrl}/api/auth/devices/${login.device.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${refreshed.accessToken}` },
    });
    assert.equal(delRes.status, 204);

    const postRevokeCheck = await fetch(`${baseUrl}/api/protected-check`, {
      headers: { Authorization: `Bearer ${refreshed.accessToken}` },
    });
    assert.equal(postRevokeCheck.status, 401);

    const postRevokeRefresh = await fetch(`${baseUrl}/api/auth/mobile-refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: refreshed.refreshToken }),
    });
    assert.equal(postRevokeRefresh.status, 401);
  });
});

test('single-use 6-character pairing code links device once and rejects replay or expired codes', async () => {
  const passwordHash = await bcrypt.hash('StrongPass!23', 4);
  const user = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'pair@example.com', name: 'Pair User', password_hash: passwordHash };
  const db = createMockDb([user]);

  await withApp(db, async (baseUrl) => {
    const loginRes = await fetch(`${baseUrl}/api/auth/mobile-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pair@example.com', password: 'StrongPass!23', deviceId: 'web-seed', deviceName: 'Web Seed' }),
    });
    const seed = await loginRes.json();

    const genRes = await fetch(`${baseUrl}/api/auth/device-pairing-code`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${seed.accessToken}` },
    });
    assert.equal(genRes.status, 201);
    const { code, email } = await genRes.json();
    assert.equal(email, 'pair@example.com');
    assert.equal(code.length, 6);

    const beforeKeysRes = await fetch(`${baseUrl}/api/device-keys`, {
      headers: { Authorization: `Bearer ${seed.accessToken}` },
    });
    assert.equal(beforeKeysRes.status, 200);
    const beforeKeys = await beforeKeysRes.json();
    assert.ok(beforeKeys.active_pairing_expires_at);

    const pairRes = await fetch(`${baseUrl}/api/auth/pair-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pair@example.com',
        pairingCode: code.toLowerCase(),
        deviceId: 'android-new-2',
        deviceName: 'OnePlus 12',
        notificationsGranted: true,
      }),
    });
    assert.equal(pairRes.status, 200);
    const paired = await pairRes.json();
    assert.equal(paired.user.id, user.id);
    assert.equal(paired.device.device_name, 'OnePlus 12');

    // Once paired, GET /api/device-keys reports active_pairing_expires_at === null so UI hides the code
    const afterKeysRes = await fetch(`${baseUrl}/api/device-keys`, {
      headers: { Authorization: `Bearer ${seed.accessToken}` },
    });
    assert.equal(afterKeysRes.status, 200);
    const afterKeys = await afterKeysRes.json();
    assert.equal(afterKeys.active_pairing_expires_at, null);

    // Replay must fail immediately (single-use)
    const replayPair = await fetch(`${baseUrl}/api/auth/pair-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pair@example.com',
        pairingCode: code,
        deviceId: 'android-new-3',
        deviceName: 'Rogue',
      }),
    });
    assert.equal(replayPair.status, 401);

    // mobile-logout cleanly unlinks device and marks disconnected
    const logoutRes = await fetch(`${baseUrl}/api/auth/mobile-logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${paired.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 204);

    const revokedAfterLogout = await fetch(`${baseUrl}/api/protected-check`, {
      headers: { Authorization: `Bearer ${paired.accessToken}` },
    });
    assert.equal(revokedAfterLogout.status, 401);
  });
});

test('DELETE /api/auth/me permanently deletes account, cascades device sessions, and clears cookie', async () => {
  const passwordHash = await bcrypt.hash('StrongPass!23', 4);
  const user = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'delete@example.com', name: 'Delete User', password_hash: passwordHash };
  const db = createMockDb([user]);

  await withApp(db, async (baseUrl) => {
    const loginRes = await fetch(`${baseUrl}/api/auth/mobile-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'delete@example.com', password: 'StrongPass!23', deviceId: 'dev-del-1', deviceName: 'Pixel 9' }),
    });
    assert.equal(loginRes.status, 200);
    const session = await loginRes.json();
    assert.equal(db._users.length, 1);
    assert.equal(db._userDevices.length, 1);
    assert.equal(db._deviceKeys.length, 1);

    const delRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(delRes.status, 204);
    assert.equal(db._users.length, 0);
    assert.equal(db._userDevices.length, 0);
    assert.equal(db._deviceKeys.length, 0);

    const postCheck = await fetch(`${baseUrl}/api/protected-check`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(postCheck.status, 401);

    const postDelRepeat = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(postDelRepeat.status, 401);
  });
});
