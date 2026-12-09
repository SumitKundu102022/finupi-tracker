'use strict';
require('dotenv').config();

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}

function parseSameSite(v) {
  const s = String(v || 'lax').toLowerCase();
  if (s === 'none') return 'None';
  if (s === 'strict') return 'Strict';
  return 'Lax';
}

module.exports = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  databaseSsl: String(process.env.DATABASE_SSL).toLowerCase() === 'true',
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  accessTtl: process.env.ACCESS_TTL || '15m',
  refreshTtlDays: Number(process.env.REFRESH_TTL_DAYS || 30),
  timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  cookieSameSite: parseSameSite(process.env.COOKIE_SAME_SITE),
  enableDevSimulator: String(process.env.ENABLE_DEV_SIMULATOR).toLowerCase() === 'true',
  superAdminPin: String(process.env.SUPER_ADMIN_PIN || '').trim(),
  isProd: process.env.NODE_ENV === 'production',
};
