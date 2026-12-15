'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/http');
const { generateDeviceKey, sha256 } = require('../auth/tokens');
const { ensureMobileDeviceSchema } = require('../db/mobileDeviceSchema');

function createDeviceKeysRouter({
  db = pool,
  ensureSchema = true,
} = {}) {
  const router = express.Router();

  router.get('/', asyncHandler(async (req, res) => {
    if (ensureSchema) {
      await ensureMobileDeviceSchema(db);
    }
    const [{ rows }, { rows: codeRows }] = await Promise.all([
      db.query(
        `SELECT id, label, key_prefix, last_used_at, sync_state, sync_state_at, revoked_at, created_at
           FROM device_keys WHERE user_id=$1 ORDER BY created_at DESC`,
        [req.user.id]
      ),
      db.query(
        `SELECT expires_at
           FROM device_pairing_codes
          WHERE user_id=$1 AND used_at IS NULL AND expires_at > now()
          ORDER BY created_at DESC LIMIT 1`,
        [req.user.id]
      ),
    ]);
    res.json({
      keys: rows,
      active_pairing_expires_at: codeRows[0]?.expires_at ?? null,
    });
  }));

  router.post('/', asyncHandler(async (req, res) => {
    if (ensureSchema) {
      await require('../db/deviceSyncSchema').ensureDeviceSyncColumns(db);
    }
    const { label } = z.object({ label: z.string().trim().min(1).max(60) }).parse(req.body);
    const key = generateDeviceKey();
    const { rows } = await db.query(
      `INSERT INTO device_keys (user_id, label, key_prefix, key_hash)
       VALUES ($1,$2,$3,$4) RETURNING id, label, key_prefix, created_at`,
      [req.user.id, label, key.slice(0, 10), sha256(key)]
    );
    // The raw key is returned exactly once.
    res.status(201).json({ key: { ...rows[0], secret: key } });
  }));

  const idParam = z.string().uuid();

  router.post('/:id/revoke', asyncHandler(async (req, res) => {
    const id = idParam.parse(req.params.id);
    const { rowCount } = await db.query(
      'UPDATE device_keys SET revoked_at = now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL',
      [id, req.user.id]
    );
    if (!rowCount) throw new HttpError(404, 'Key not found or already revoked', 'NOT_FOUND');
    await db.query(
      'UPDATE user_devices SET revoked_at = now(), token_hash = NULL WHERE device_key_id=$1 AND user_id=$2 AND revoked_at IS NULL',
      [id, req.user.id]
    ).catch(() => {});
    res.status(204).end();
  }));

  router.post('/:id/grant', asyncHandler(async (req, res) => {
    if (ensureSchema) {
      await require('../db/deviceSyncSchema').ensureDeviceSyncColumns(db);
    }
    const id = idParam.parse(req.params.id);
    const { rowCount } = await db.query(
      `UPDATE device_keys
          SET revoked_at = NULL,
              sync_state = CASE
                WHEN sync_state = 'disconnected' THEN 'waiting'
                WHEN sync_state IS NOT NULL THEN sync_state
                WHEN last_used_at IS NOT NULL THEN 'active'
                ELSE 'waiting'
              END,
              sync_state_at = now()
        WHERE id=$1 AND user_id=$2 AND revoked_at IS NOT NULL`,
      [id, req.user.id]
    );
    if (!rowCount) throw new HttpError(404, 'Revoked key not found', 'NOT_FOUND');
    res.status(204).end();
  }));

  router.delete('/:id', asyncHandler(async (req, res) => {
    const id = idParam.parse(req.params.id);
    await db.query(
      'UPDATE user_devices SET revoked_at = COALESCE(revoked_at, now()), token_hash = NULL WHERE device_key_id=$1 AND user_id=$2',
      [id, req.user.id]
    ).catch(() => {});
    const { rowCount } = await db.query(
      'DELETE FROM device_keys WHERE id=$1 AND user_id=$2 AND revoked_at IS NOT NULL',
      [id, req.user.id]
    );
    if (!rowCount) throw new HttpError(404, 'Revoked key not found', 'NOT_FOUND');
    res.status(204).end();
  }));

  return router;
}

const defaultRouter = createDeviceKeysRouter();
defaultRouter.createDeviceKeysRouter = createDeviceKeysRouter;

module.exports = defaultRouter;
