'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const { HttpError, asyncHandler } = require('../lib/http');
const { generateDeviceKey, sha256 } = require('../auth/tokens');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  await require('../db/deviceSyncSchema').ensureDeviceSyncColumns(pool);
  const { rows } = await pool.query(
    `SELECT id, label, key_prefix, last_used_at, sync_state, sync_state_at, revoked_at, created_at
       FROM device_keys WHERE user_id=$1 ORDER BY created_at DESC`, [req.user.id]);
  res.json({ keys: rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const { label } = z.object({ label: z.string().trim().min(1).max(60) }).parse(req.body);
  const key = generateDeviceKey();
  const { rows } = await pool.query(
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
  const { rowCount } = await pool.query(
    'UPDATE device_keys SET revoked_at = now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL',
    [id, req.user.id]
  );
  if (!rowCount) throw new HttpError(404, 'Key not found or already revoked', 'NOT_FOUND');
  res.status(204).end();
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { rowCount } = await pool.query(
    'DELETE FROM device_keys WHERE id=$1 AND user_id=$2 AND revoked_at IS NOT NULL',
    [id, req.user.id]
  );
  if (!rowCount) throw new HttpError(404, 'Revoked key not found', 'NOT_FOUND');
  res.status(204).end();
}));

module.exports = router;
