'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

process.env.DATABASE_URL ||= 'postgres://postgres:postgres@localhost:5432/upi_tracker_test';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-only';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-only';

const { parseNotification } = require('../src/services/parser');
const { createTransactionsRouter } = require('../src/routes/transactions');

function createMockIngestDb() {
  const transactions = [];
  const monthlyConfigs = [
    {
      user_id: 'user-1',
      month_year: '2026-12',
      net_account_balance: 10000,
      total_expenses: 0,
      total_credited: 0,
      weekly_margin_amount: 5000,
    },
  ];
  let seq = 1;

  async function execQuery(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK' || q.startsWith('SELECT pg_advisory_xact_lock')) {
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT id, source_app, capture_source, external_ref FROM transactions WHERE user_id = $1 AND external_ref = $2')) {
      const found = transactions
        .filter((t) => t.user_id === params[0] && t.external_ref === params[1])
        .sort((a, b) => a.txn_at.getTime() - b.txn_at.getTime())
        .slice(0, 1);
      return { rows: found.map((t) => ({ ...t })), rowCount: found.length };
    }

    if (q.startsWith('SELECT id, source_app, capture_source, external_ref, COALESCE(raw_title')) {
      const [userId, txnType, amountStr, centerIso] = params;
      const amt = Number(amountStr);
      const centerMs = new Date(centerIso).getTime();
      const found = transactions
        .filter(
          (t) =>
            t.user_id === userId &&
            t.transaction_type === txnType &&
            Number(t.amount) === amt &&
            Math.abs(t.txn_at.getTime() - centerMs) <= 2 * 60 * 1000
        )
        .sort((a, b) => a.txn_at.getTime() - b.txn_at.getTime());
      return { rows: found.map((t) => ({ ...t })), rowCount: found.length };
    }

    if (q.startsWith('UPDATE transactions SET external_ref = $1 WHERE id = $2')) {
      const row = transactions.find((t) => t.id === params[1] && !t.external_ref);
      if (!row) return { rows: [], rowCount: 0 };
      row.external_ref = params[0];
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO transactions')) {
      const [
        user_id, month_year, amount, transaction_type, description, category,
        txn_date, txn_time, txn_at, source_app, raw_title, raw_body, external_ref, capture_source,
      ] = params;
      const row = {
        id: `txn-${seq++}`,
        user_id,
        month_year,
        amount: Number(amount),
        transaction_type,
        description,
        category,
        txn_date,
        txn_time,
        txn_at: new Date(txn_at),
        source_app,
        raw_title,
        raw_body,
        external_ref,
        capture_source,
      };
      transactions.push(row);
      return {
        rows: [{
          id: row.id,
          amount: row.amount.toFixed(2),
          transaction_type: row.transaction_type,
          description: row.description,
          category: row.category,
          date: row.txn_date,
          time: row.txn_time,
          source_app: row.source_app,
          external_ref: row.external_ref,
          capture_source: row.capture_source,
        }],
        rowCount: 1,
      };
    }

    if (q.startsWith('UPDATE monthly_configs SET')) {
      const [userId, monthYear, txnType, amountStr] = params;
      const cfg = monthlyConfigs.find((c) => c.user_id === userId && c.month_year === monthYear);
      if (!cfg) return { rows: [], rowCount: 0 };
      const amt = Number(amountStr);
      cfg.net_account_balance += txnType === 'CREDITED' ? amt : -amt;
      if (txnType === 'DEBITED') cfg.total_expenses += amt;
      else cfg.total_credited += amt;
      return {
        rows: [{
          net_account_balance: cfg.net_account_balance.toFixed(2),
          total_expenses: cfg.total_expenses.toFixed(2),
          total_credited: cfg.total_credited.toFixed(2),
          weekly_margin_amount: cfg.weekly_margin_amount.toFixed(2),
        }],
        rowCount: 1,
      };
    }

    if (q.includes('date_trunc(\'week\'') && q.includes('LEFT JOIN transactions t')) {
      const spent = transactions
        .filter((t) => t.user_id === params[0] && t.transaction_type === 'DEBITED')
        .reduce((sum, t) => sum + Number(t.amount), 0);
      return {
        rows: [{ week_start: '2026-12-21', week_end: '2026-12-27', spent: spent.toFixed(2) }],
        rowCount: 1,
      };
    }

    throw new Error(`Unexpected SQL in mock ingest db: ${q}`);
  }

  return {
    transactions,
    monthlyConfigs,
    query: execQuery,
    connect: async () => ({
      query: execQuery,
      release: () => {},
    }),
  };
}

async function withIngestServer(db, fn) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/transactions',
    createTransactionsRouter({
      db,
      ensureSchema: false,
      ingestAuth: (req, _res, next) => {
        req.user = { id: 'user-1' };
        next();
      },
    })
  );

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('parseNotification extracts normalized external_ref from explicit field or UPI transaction text', () => {
  const r1 = parseNotification({
    app_package: 'com.google.android.apps.nbu.paisa.user',
    title: 'UPI Debit',
    body: 'Rs.250.00 paid to Swiggy on date 2026-12-23 UPI transaction ID 634522033402',
    received_at: Date.parse('2026-12-23T06:00:00Z'),
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.external_ref, '634522033402');

  const r2 = parseNotification({
    app_package: 'com.phonepe.app',
    title: 'UPI Debit',
    body: 'Rs.150.00 paid to Rahul Sharma',
    external_ref: 'utr-998877665544',
    received_at: Date.parse('2026-12-23T06:00:00Z'),
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.external_ref, 'UTR-998877665544');
});

test('same-app screen confirmation and delayed push notification deduplicate cleanly', async () => {
  const db = createMockIngestDb();
  const baseTs = Date.parse('2026-12-23T06:30:00Z');

  await withIngestServer(db, async (baseUrl) => {
    const screenRes = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'com.google.android.apps.nbu.paisa.user',
        title: 'UPI Debit',
        body: 'Rs.250.00 paid to Swiggy on date 2026-12-23 Refno 634522033402',
        received_at: baseTs,
        capture_source: 'screen',
        external_ref: '634522033402',
      }),
    });
    assert.equal(screenRes.status, 201);
    const created = await screenRes.json();
    assert.equal(created.status, 'created');
    assert.equal(created.transaction.capture_source, 'screen');
    assert.equal(created.transaction.external_ref, '634522033402');

    // Delayed push notification from the SAME app (GPay) without UTR in body must still dedup
    const notifRes = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'com.google.android.apps.nbu.paisa.user',
        title: 'Swiggy',
        body: 'Paid ₹250.00 to Swiggy',
        received_at: baseTs + 15_000,
        capture_source: 'notification',
      }),
    });
    assert.equal(notifRes.status, 200);
    const dup = await notifRes.json();
    assert.equal(dup.status, 'duplicate');
    assert.equal(dup.duplicate_of, created.transaction.id);
    assert.equal(db.transactions.length, 1);
    assert.equal(db.monthlyConfigs[0].total_expenses, 250);
  });
});

test('delayed bank SMS enriches external_ref and blocks late replay past 2-minute window', async () => {
  const db = createMockIngestDb();
  const baseTs = Date.parse('2026-12-23T07:00:00Z');

  await withIngestServer(db, async (baseUrl) => {
    const screenRes = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'money.super.payments',
        title: 'UPI Debit',
        body: 'Rs.99.00 paid to Chai Point on date 2026-12-23',
        received_at: baseTs,
        capture_source: 'screen',
      }),
    });
    assert.equal(screenRes.status, 201);
    assert.equal(db.transactions[0].external_ref, null);

    // Bank SMS arrives 30s later WITH UTR -> deduplicates AND enriches external_ref
    const smsRes = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'com.google.android.apps.messaging',
        title: 'SBI',
        body: 'Dear UPI user A/C X6340 debited by 99.00 on date 23Dec26 trf to CHAI POINT Refno 671338182580',
        received_at: baseTs + 30_000,
        capture_source: 'notification',
      }),
    });
    assert.equal(smsRes.status, 200);
    const smsJson = await smsRes.json();
    assert.equal(smsJson.status, 'duplicate');
    assert.equal(smsJson.ref_enriched, true);
    assert.equal(db.transactions[0].external_ref, '671338182580');

    // Replay 15 minutes later (outside ±2m window) still matches by exact external_ref
    const lateRes = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'com.google.android.apps.messaging',
        title: 'SBI',
        body: 'Rs.99.00 debited to Chai Point Refno 671338182580',
        received_at: baseTs + 15 * 60_000,
        capture_source: 'sms_inbox',
      }),
    });
    assert.equal(lateRes.status, 200);
    const lateJson = await lateRes.json();
    assert.equal(lateJson.status, 'duplicate');
    assert.equal(db.transactions.length, 1);
  });
});

test('two genuine same-amount payments within 2 minutes with different UTRs are both kept', async () => {
  const db = createMockIngestDb();
  const baseTs = Date.parse('2026-12-23T08:00:00Z');

  await withIngestServer(db, async (baseUrl) => {
    const p1 = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'net.one97.paytm',
        title: 'UPI Debit',
        body: 'Rs.20.00 paid to Tea Stall on date 2026-12-23 Refno 600000000001',
        received_at: baseTs,
        capture_source: 'screen',
        external_ref: '600000000001',
      }),
    });
    assert.equal(p1.status, 201);

    const p2 = await fetch(`${baseUrl}/api/transactions/ingest-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_package: 'net.one97.paytm',
        title: 'UPI Debit',
        body: 'Rs.20.00 paid to Tea Stall on date 2026-12-23 Refno 600000000002',
        received_at: baseTs + 45_000,
        capture_source: 'screen',
        external_ref: '600000000002',
      }),
    });
    assert.equal(p2.status, 201);
    assert.equal(db.transactions.length, 2);
    assert.equal(db.monthlyConfigs[0].total_expenses, 40);
  });
});
