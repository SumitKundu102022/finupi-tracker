'use strict';
const { ensureDeviceSyncColumns } = require('../db/deviceSyncSchema');

const VALID_SYNC_STATES = new Set(['waiting', 'active', 'paused', 'disconnected']);

/**
 * Updates the sync lifecycle state for an active (unrevoked) device key.
 */
async function updateDeviceSyncState(
  db,
  deviceKeyId,
  state,
  { touchLastUsed = state === 'active', ensureSchema = true } = {}
) {
  if (!deviceKeyId || !VALID_SYNC_STATES.has(state)) return false;
  if (ensureSchema) await ensureDeviceSyncColumns(db);
  const query = touchLastUsed
    ? 'UPDATE device_keys SET last_used_at = now(), sync_state = $2, sync_state_at = now() WHERE id=$1 AND revoked_at IS NULL'
    : 'UPDATE device_keys SET sync_state = $2, sync_state_at = now() WHERE id=$1 AND revoked_at IS NULL';
  const result = await db.query(query, [deviceKeyId, state]);
  return (result?.rowCount ?? 0) > 0;
}

module.exports = { VALID_SYNC_STATES, updateDeviceSyncState };
