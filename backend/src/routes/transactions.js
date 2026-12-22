'use strict';
const express = require('express');
const { z } = require('zod');
const pool = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/http');
const { requireAuth, requireIngestAuth } = require('../middleware/auth');
const { ingestNotification } = require('../services/ingest');
const { STANDARD_CATEGORIES } = require('../services/parser');
const { rebuildMonthTotals } = require('../services/monthlyTotals');
const { updateDeviceSyncState } = require('../services/deviceSync');

const deviceStatusSchema = z.object({
  state: z.enum(['active', 'paused', 'disconnected']),
});

function createTransactionsRouter({
  db = pool,
  ingestAuth = requireIngestAuth,
  ensureSchema = true,
} = {}) {
  const router = express.Router();

const ingestSchema = z.object({
  app_package: z.string().max(200).default('unknown'),
  title: z.string().max(1000).default(''),
  body: z.string().max(4000).default(''),
  received_at: z.union([z.string(), z.number()]).optional(),
  external_ref: z.string().trim().max(64).optional().nullable(),
  capture_source: z.enum(['notification', 'screen', 'sms_inbox', 'share_receipt', 'csv_import']).default('notification'),
});

// Notification-only ingestion: device key (phone) or, in dev, the simulator's JWT.
router.post('/ingest-notification', ingestAuth, asyncHandler(async (req, res) => {
  const payload = ingestSchema.parse(req.body);
  if (req.deviceKeyId) {
    await updateDeviceSyncState(db, req.deviceKeyId, 'active', { touchLastUsed: true, ensureSchema });
  }
  const result = await ingestNotification(req.user.id, payload, config.timezone, { db, ensureSchema });
  res.status(result.status === 'created' ? 201 : 200).json(result);
}));

// Lightweight connectivity + device-key verification for the Android FinDos app.
router.get('/ping', ingestAuth, asyncHandler(async (req, res) => {
  const rawState = req.query?.state || req.headers['x-findos-sync-state'];
  const state = rawState === 'paused' ? 'paused' : 'active';
  if (req.deviceKeyId) {
    await updateDeviceSyncState(db, req.deviceKeyId, state, { touchLastUsed: state === 'active', ensureSchema });
  }
  res.json({
    ok: true,
    via_device_key: Boolean(req.viaDeviceKey),
    sync_state: req.deviceKeyId ? state : null,
  });
}));

// Sync lifecycle updates pushed from FinDos mobile app (active / paused / disconnected).
router.post('/device-status', ingestAuth, asyncHandler(async (req, res) => {
  const { state } = deviceStatusSchema.parse(req.body);
  if (req.deviceKeyId) {
    await updateDeviceSyncState(db, req.deviceKeyId, state, {
      touchLastUsed: state === 'active',
      ensureSchema,
    });
  }
  res.json({ ok: true, state });
}));

const listQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  category: z.string().max(40).optional(),
  type: z.enum(['CREDITED', 'DEBITED']).optional(),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(25),
});

// Read-only. There is intentionally no POST/PUT for manually creating transactions.
router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const f = listQuery.parse(req.query);
  const where = ['user_id = $1'];
  const params = [req.user.id];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (f.month) add('month_year = ?', f.month);
  if (f.from) add('txn_date >= ?::date', f.from);
  if (f.to) add('txn_date <= ?::date', f.to);
  if (f.category) add('category = ?', f.category);
  if (f.type) add('transaction_type = ?', f.type);
  if (f.q) add(`description ILIKE ? ESCAPE '\\'`, `%${f.q.replace(/[\\%_]/g, '\\$&')}%`);
  const W = where.join(' AND ');

  const total = await pool.query(`SELECT COUNT(*)::int AS n FROM transactions WHERE ${W}`, params);
  const { rows } = await pool.query(
    `SELECT id, to_char(txn_date,'YYYY-MM-DD') AS date, to_char(txn_time,'HH24:MI:SS') AS time,
            description, category, amount::float8 AS amount, transaction_type, source_app
       FROM transactions WHERE ${W}
      ORDER BY txn_at DESC, created_at DESC
      LIMIT ${f.limit} OFFSET ${(f.page - 1) * f.limit}`,
    params
  );
  res.json({ transactions: rows, page: f.page, limit: f.limit, total: total.rows[0].n });
}));

router.get('/categories', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await pool.query('SELECT DISTINCT category FROM transactions WHERE user_id=$1 ORDER BY category', [req.user.id]);
  const merged = [...new Set([...STANDARD_CATEGORIES, ...rows.map((r) => r.category)])];
  res.json({ categories: merged });
}));

const idParam = z.string().uuid();
const patchBody = z.object({
  category: z.string().trim().min(1).max(40).optional(),
  description: z.string().trim().min(1).max(120).optional(),
  transaction_type: z.enum(['CREDITED', 'DEBITED']).optional(),
}).refine((v) => v.category !== undefined || v.description !== undefined || v.transaction_type !== undefined, {
  message: 'Provide category, description, or transaction_type',
});

// Allows users to correct mis-categorized merchants, descriptions, or direction.
router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = idParam.parse(req.params.id);
  const patch = patchBody.parse(req.body);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [req.user.id]);

    const sets = [];
    const params = [id, req.user.id];
    const push = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
    if (patch.category !== undefined) push('category', patch.category);
    if (patch.description !== undefined) push('description', patch.description);
    if (patch.transaction_type !== undefined) push('transaction_type', patch.transaction_type);

    const { rows } = await client.query(
      `UPDATE transactions SET ${sets.join(', ')}
        WHERE id = $1 AND user_id = $2
        RETURNING id, month_year, to_char(txn_date,'YYYY-MM-DD') AS date, to_char(txn_time,'HH24:MI:SS') AS time,
                  description, category, amount::float8 AS amount, transaction_type, source_app`,
      params
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
    }

    if (patch.transaction_type !== undefined) {
      await rebuildMonthTotals(client, req.user.id, rows[0].month_year);
    }
    await client.query('COMMIT');
    const { month_year: _m, ...transaction } = rows[0];
    res.json({ transaction });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}));

// Allows removing false-positive entries and recalculating monthly totals atomically.
router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = idParam.parse(req.params.id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [req.user.id]);

    const { rows } = await client.query(
      'DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING month_year',
      [id, req.user.id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
    }

    await rebuildMonthTotals(client, req.user.id, rows[0].month_year);
    await client.query('COMMIT');
    res.status(204).end();
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}));

  return router;
}

const defaultRouter = createTransactionsRouter();
defaultRouter.createTransactionsRouter = createTransactionsRouter;

module.exports = defaultRouter;
