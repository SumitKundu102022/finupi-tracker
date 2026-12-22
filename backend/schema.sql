-- UPI Financial Tracker: PostgreSQL schema
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  TEXT NOT NULL UNIQUE,
  name                   TEXT NOT NULL,
  password_hash          TEXT NOT NULL,
  reset_token_hash       TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_reset_token_hash ON users (reset_token_hash) WHERE reset_token_hash IS NOT NULL;

-- Refresh tokens are stored hashed so they can be revoked / rotated.
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  rotated_at  TIMESTAMPTZ,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ;

-- One row per user per calendar month. Running totals live here so the
-- dashboard is a single-row read and every ingest updates them atomically.
CREATE TABLE IF NOT EXISTS monthly_configs (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month_year             CHAR(7) NOT NULL CHECK (month_year ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  starting_balance       NUMERIC(14,2) NOT NULL,
  weekly_margin_amount   NUMERIC(14,2) NOT NULL CHECK (weekly_margin_amount >= 0),
  net_account_balance    NUMERIC(14,2) NOT NULL,
  total_expenses         NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_credited         NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, month_year)
);

CREATE TABLE IF NOT EXISTS transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month_year       CHAR(7) NOT NULL,
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('CREDITED','DEBITED')),
  description      TEXT NOT NULL,
  category         TEXT NOT NULL DEFAULT 'Other',
  txn_date         DATE NOT NULL,
  txn_time         TIME NOT NULL,
  txn_at           TIMESTAMPTZ NOT NULL,
  source_app       TEXT NOT NULL,
  external_ref     TEXT,
  capture_source   TEXT NOT NULL DEFAULT 'notification',
  raw_title        TEXT,
  raw_body         TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS external_ref TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS capture_source TEXT NOT NULL DEFAULT 'notification';

CREATE INDEX IF NOT EXISTS idx_txn_user_date  ON transactions (user_id, txn_at DESC);
CREATE INDEX IF NOT EXISTS idx_txn_user_dedup ON transactions (user_id, transaction_type, amount, txn_at);
CREATE INDEX IF NOT EXISTS idx_txn_user_month ON transactions (user_id, month_year);
CREATE INDEX IF NOT EXISTS idx_txn_user_external_ref ON transactions (user_id, external_ref) WHERE external_ref IS NOT NULL;

-- Revocable device webhook keys. Only a SHA-256 hash is stored; the raw key
-- is shown once at creation time.
CREATE TABLE IF NOT EXISTS device_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  key_prefix   TEXT NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,
  last_used_at  TIMESTAMPTZ,
  sync_state    TEXT NOT NULL DEFAULT 'waiting',
  sync_state_at TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS sync_state TEXT NOT NULL DEFAULT 'waiting';
ALTER TABLE device_keys ADD COLUMN IF NOT EXISTS sync_state_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_device_keys_user ON device_keys (user_id);

-- Mobile devices linked to existing web accounts (via direct mobile sign-in or one-time pairing code).
CREATE TABLE IF NOT EXISTS user_devices (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id          TEXT NOT NULL,
  device_name        TEXT NOT NULL,
  client_type        TEXT NOT NULL DEFAULT 'android',
  token_hash         TEXT UNIQUE,
  token_expires_at   TIMESTAMPTZ,
  device_key_id      UUID REFERENCES device_keys(id) ON DELETE SET NULL,
  pairing_code_hash  TEXT,
  pairing_expires_at TIMESTAMPTZ,
  last_used_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at         TIMESTAMPTZ,
  UNIQUE (user_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices (user_id);
CREATE INDEX IF NOT EXISTS idx_user_devices_token ON user_devices (token_hash) WHERE token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS device_pairing_codes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pairing_codes_user ON device_pairing_codes (user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS feedback (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category   TEXT NOT NULL DEFAULT 'General',
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback (user_id);
