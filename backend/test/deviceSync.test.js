'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { ZodError } = require('zod');

process.env.DATABASE_URL ||= 'postgres://postgres:postgres@localhost:5432/upi_tracker_test';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-only';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-only';

const { createTransactionsRouter } = require('../src/routes/transactions');
const { createDeviceKeysRouter } = require('../src/routes/deviceKeys');
const { updateDeviceSyncState } = require('../src/services/deviceSync');

function createMockDb(initialKeys = []) {
  const keys = initialKeys.map((k) => ({ ...k }));
  const queries = [];

  async function query(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    queries.push({ sql: q, params });

    if (q.startsWith('UPDATE device_keys SET last_used_at = now(), sync_state = $2, sync_state_at = now()')) {
      const key = keys.find((k) => k.id === params[0] && k.revoked_at === null);
      if (!key) return { rows: [], rowCount: 0 };
      const nowIso = new Date().toISOString();
      key.last_used_at = nowIso;
      key.sync_state = params[1];
      key.sync_state_at = nowIso;
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_keys SET sync_state = $2, sync_state_at = now()')) {
      const key = keys.find((k) => k.id === params[0] && k.revoked_at === null);
      if (!key) return { rows: [], rowCount: 0 };
      key.sync_state = params[1];
      key.sync_state_at = new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_keys SET revoked_at = now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL')) {
      const key = keys.find((k) => k.id === params[0] && k.user_id === params[1] && k.revoked_at === null);
      if (!key) return { rows: [], rowCount: 0 };
      key.revoked_at = new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE device_keys SET revoked_at = NULL')) {
      const key = keys.find((k) => k.id === params[0] && k.user_id === params[1] && k.revoked_at !== null);
      if (!key) return { rows: [], rowCount: 0 };
      key.revoked_at = null;
      if (key.sync_state === 'disconnected') key.sync_state = 'waiting';
      else if (!key.sync_state) key.sync_state = key.last_used_at ? 'active' : 'waiting';
      key.sync_state_at = new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unexpected SQL in deviceSync test mock: ${q}`);
  }

  return { query, _keys: keys, _queries: queries };
}

async function withServer(router, fn) {
  const app = express();
  app.use(express.json());
  app.use('/api/transactions', router);
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: 'Validation failed', code: 'VALIDATION' });
    }
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function makeDeviceIngestAuth(keysBySecret) {
  return (req, res, next) => {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : req.headers['x-device-key'];
    if (!token) return res.status(401).json({ error: 'Missing device key', code: 'NO_KEY' });
    const record = keysBySecret[token];
    if (!record || record.revoked_at) {
      return res.status(401).json({ error: 'Device key invalid or revoked', code: 'BAD_KEY' });
    }
    req.user = { id: record.user_id };
    req.viaDeviceKey = true;
    req.deviceKeyId = record.id;
    return next();
  };
}

test('POST /device-status marks sync_state paused and disconnected without touching last_used_at', async () => {
  const initialUsedAt = '2026-12-10T10:00:00.000Z';
  const keyRecord = {
    id: 'dk-1',
    user_id: 'u-1',
    sync_state: 'active',
    sync_state_at: initialUsedAt,
    last_used_at: initialUsedAt,
    revoked_at: null,
  };
  const db = createMockDb([keyRecord]);
  const router = createTransactionsRouter({
    db,
    ingestAuth: makeDeviceIngestAuth({ upik_valid: keyRecord }),
    ensureSchema: false,
  });

  await withServer(router, async (baseUrl) => {
    const pauseRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer upik_valid' },
      body: JSON.stringify({ state: 'paused' }),
    });
    assert.equal(pauseRes.status, 200);
    assert.deepEqual(await pauseRes.json(), { ok: true, state: 'paused' });
    assert.equal(db._keys[0].sync_state, 'paused');
    assert.equal(db._keys[0].last_used_at, initialUsedAt);

    const discRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer upik_valid' },
      body: JSON.stringify({ state: 'disconnected' }),
    });
    assert.equal(discRes.status, 200);
    assert.deepEqual(await discRes.json(), { ok: true, state: 'disconnected' });
    assert.equal(db._keys[0].sync_state, 'disconnected');
    assert.equal(db._keys[0].revoked_at, null);
    assert.equal(db._keys[0].last_used_at, initialUsedAt);

    const activeRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer upik_valid' },
      body: JSON.stringify({ state: 'active' }),
    });
    assert.equal(activeRes.status, 200);
    assert.equal(db._keys[0].sync_state, 'active');
    assert.notEqual(db._keys[0].last_used_at, initialUsedAt);
  });
});

test('GET /ping respects ?state=paused and defaults to active for older clients', async () => {
  const keyRecord = {
    id: 'dk-2',
    user_id: 'u-1',
    sync_state: 'waiting',
    sync_state_at: null,
    last_used_at: null,
    revoked_at: null,
  };
  const db = createMockDb([keyRecord]);
  const router = createTransactionsRouter({
    db,
    ingestAuth: makeDeviceIngestAuth({ upik_ping: keyRecord }),
    ensureSchema: false,
  });

  await withServer(router, async (baseUrl) => {
    const pausedPing = await fetch(`${baseUrl}/api/transactions/ping?state=paused`, {
      headers: { Authorization: 'Bearer upik_ping' },
    });
    assert.equal(pausedPing.status, 200);
    assert.deepEqual(await pausedPing.json(), { ok: true, via_device_key: true, sync_state: 'paused' });
    assert.equal(db._keys[0].sync_state, 'paused');
    assert.equal(db._keys[0].last_used_at, null);

    const activePing = await fetch(`${baseUrl}/api/transactions/ping`, {
      headers: { Authorization: 'Bearer upik_ping' },
    });
    assert.equal(activePing.status, 200);
    assert.deepEqual(await activePing.json(), { ok: true, via_device_key: true, sync_state: 'active' });
    assert.equal(db._keys[0].sync_state, 'active');
    assert.ok(db._keys[0].last_used_at);
  });
});

test('POST /device-status validates state enum and rejects missing/revoked keys', async () => {
  const revokedKey = {
    id: 'dk-rev',
    user_id: 'u-1',
    sync_state: 'active',
    sync_state_at: null,
    last_used_at: null,
    revoked_at: '2026-12-01T00:00:00.000Z',
  };
  const validKey = {
    id: 'dk-ok',
    user_id: 'u-1',
    sync_state: 'waiting',
    sync_state_at: null,
    last_used_at: null,
    revoked_at: null,
  };
  const db = createMockDb([revokedKey, validKey]);
  const router = createTransactionsRouter({
    db,
    ingestAuth: makeDeviceIngestAuth({ upik_revoked: revokedKey, upik_ok: validKey }),
    ensureSchema: false,
  });

  await withServer(router, async (baseUrl) => {
    const noKeyRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: 'paused' }),
    });
    assert.equal(noKeyRes.status, 401);

    const revRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer upik_revoked' },
      body: JSON.stringify({ state: 'paused' }),
    });
    assert.equal(revRes.status, 401);

    const badBodyRes = await fetch(`${baseUrl}/api/transactions/device-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer upik_ok' },
      body: JSON.stringify({ state: 'waiting' }),
    });
    assert.equal(badBodyRes.status, 400);
  });
});

test('updateDeviceSyncState rejects invalid states and skips revoked keys', async () => {
  const revoked = { id: 'dk-r', sync_state: 'active', sync_state_at: null, last_used_at: null, revoked_at: '2026-12-01T00:00:00Z' };
  const db = createMockDb([revoked]);
  const updatedInvalid = await updateDeviceSyncState(db, 'dk-r', 'bogus', { ensureSchema: false });
  assert.equal(updatedInvalid, false);
  assert.equal(db._queries.length, 0);

  const updatedRevoked = await updateDeviceSyncState(db, 'dk-r', 'paused', { ensureSchema: false });
  assert.equal(updatedRevoked, false);
  assert.equal(revoked.sync_state, 'active');
});

test('POST /api/device-keys/:id/grant restores revoked keys cleanly', async () => {
  const activeRevokedId = '11111111-1111-4111-8111-111111111111';
  const disconnectedRevokedId = '22222222-2222-4222-8222-222222222222';
  const alreadyActiveId = '33333333-3333-4333-8333-333333333333';
  const db = createMockDb([
    {
      id: activeRevokedId,
      user_id: 'u-1',
      sync_state: 'active',
      sync_state_at: '2026-12-10T10:00:00.000Z',
      last_used_at: '2026-12-10T10:00:00.000Z',
      revoked_at: null,
    },
    {
      id: disconnectedRevokedId,
      user_id: 'u-1',
      sync_state: 'disconnected',
      sync_state_at: '2026-12-10T09:00:00.000Z',
      last_used_at: '2026-12-10T08:00:00.000Z',
      revoked_at: '2026-12-10T10:00:00.000Z',
    },
    {
      id: alreadyActiveId,
      user_id: 'u-1',
      sync_state: 'active',
      sync_state_at: null,
      last_used_at: null,
      revoked_at: null,
    },
  ]);

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: 'u-1' }; next(); });
  app.use('/api/device-keys', createDeviceKeysRouter({ db, ensureSchema: false }));
  app.use((err, _req, res, _next) => {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const revRes = await fetch(`${baseUrl}/api/device-keys/${activeRevokedId}/revoke`, { method: 'POST' });
    assert.equal(revRes.status, 204);
    assert.ok(db._keys[0].revoked_at);

    const grantActiveRes = await fetch(`${baseUrl}/api/device-keys/${activeRevokedId}/grant`, { method: 'POST' });
    assert.equal(grantActiveRes.status, 204);
    assert.equal(db._keys[0].revoked_at, null);
    assert.equal(db._keys[0].sync_state, 'active');

    const grantDiscRes = await fetch(`${baseUrl}/api/device-keys/${disconnectedRevokedId}/grant`, { method: 'POST' });
    assert.equal(grantDiscRes.status, 204);
    assert.equal(db._keys[1].revoked_at, null);
    assert.equal(db._keys[1].sync_state, 'waiting');

    const grantUnrevokedRes = await fetch(`${baseUrl}/api/device-keys/${alreadyActiveId}/grant`, { method: 'POST' });
    assert.equal(grantUnrevokedRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
