#!/usr/bin/env bash
# Usage: DEVICE_KEY=upik_... ./scripts/send-sample.sh [base-url]
set -euo pipefail
BASE="${1:-http://localhost:4000}"
curl -sS -X POST "$BASE/api/transactions/ingest-notification" \
  -H "Authorization: Bearer ${DEVICE_KEY:?set DEVICE_KEY}" \
  -H 'Content-Type: application/json' \
  -d '{"app_package":"com.google.android.apps.nbu.paisa.user","title":"Paid ₹250.00 to Swiggy","body":"Payment successful via Google Pay"}'
echo
