#!/usr/bin/env bash
# Capture backend leg for #447 (Slice B), run as the capture config's
# `seed` command: after the APK is installed, before the first cell,
# with CAPTURE_ARTIFACTS and CAPTURE_SERIAL set by the harness.
#
# It stands up the smallest real backend the sign-up journey needs, in
# the capture job only:
#   1. a throwaway Postgres 16.4 container (literal CI credentials,
#      same shape as .github/workflows/postgres.yml; dies with the
#      runner, holds only capture accounts),
#   2. the real ERP migrations against it (@avuny/erp-db db:migrate),
#   3. the existing erp/api e2e-server entry (loopback-only bind,
#      APP_ENV=test forced, MESSAGE_SENDER_MODE=capture, fresh
#      per-boot secrets, strict local test-database boundary),
#   4. `adb reverse tcp:4100 tcp:4100`, so the emulator reaches the
#      loopback listener at the origin baked into the APK
#      (EXPO_PUBLIC_API_ORIGIN=http://127.0.0.1:4100, written to
#      .env.local by the config's prebuild phase). The e2e-server is
#      never rebound to 0.0.0.0 and 10.0.2.2 is never used against a
#      loopback-only listener.
#
# The capture outbox (plaintext OTP codes) is the one fixed path the
# e2e-server writes and the OTP hook reads:
# products/erp/web/.e2e/outbox.jsonl, gitignored and outside the uploaded
# artifact directory. It is truncated at the start of every run. Only the
# server log and this script's own state live in e2e-capture/.state/.
# Nothing here prints a code.
# The server log stays in .state/ too; a health failure tails it into
# the job log, and the e2e-server never logs codes (capture sink
# writes them only to the outbox file).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
STATE="$HERE/.state"
# The outbox path is fixed by the e2e-server itself (it ignores an
# inherited MESSAGE_OUTBOX_FILE), so the producer and this reader share
# one gitignored file: products/erp/web/.e2e/outbox.jsonl.
OUTBOX="$ROOT/products/erp/web/.e2e/outbox.jsonl"
SERVER_LOG="$STATE/e2e-server.log"
CONTAINER="erp-capture-postgres"
DB_URL="postgres://avuny:avuny@127.0.0.1:5432/avuny_e2e"
API_ORIGIN="http://127.0.0.1:4100"

cd "$ROOT"
rm -rf "$STATE"
mkdir -p "$STATE"
mkdir -p "$(dirname "$OUTBOX")"
# A symlinked directory or file would carry plaintext OTP codes outside the
# ignored tree without any tracked change, so refuse before writing (gate F1
# at 4c670f7). The writer refuses too; this is the shell's own check because
# a failure here is cheaper to read than a thrown stack in the server log.
if [ -L "$OUTBOX" ] || [ -L "$(dirname "$OUTBOX")" ]; then
  echo "::error title=capture-backend seed failed::the outbox path or its directory is a symbolic link; refusing to write OTP codes through it"
  exit 1
fi
rm -f "$OUTBOX"

log() { printf '== capture-backend: %s\n' "$*"; }

# --- throwaway Postgres -----------------------------------------------------
# A previous local run may have left the container; CI starts clean.
# Removing it also guarantees the deterministic per-cell capture
# emails (capture-<cell>@example.test) never collide with an account
# from an earlier run.
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
log "start throwaway Postgres (postgres:16.4, avuny_e2e)"
docker run -d --name "$CONTAINER" \
  -e POSTGRES_USER=avuny \
  -e POSTGRES_PASSWORD=avuny \
  -e POSTGRES_DB=avuny_e2e \
  -p 127.0.0.1:5432:5432 \
  postgres:16.4 >/dev/null

log "wait for Postgres"
deadline=$(( $(date +%s) + 60 ))
until docker exec "$CONTAINER" pg_isready -U avuny -d avuny_e2e >/dev/null 2>&1; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "capture Postgres did not become ready within 60s" >&2
    echo "::error title=capture-backend seed failed::throwaway Postgres did not become ready within 60s"
    docker logs --tail 40 "$CONTAINER" >&2 || true
    exit 1
  fi
  sleep 2
done

# --- migrations -------------------------------------------------------------
# The schema barrel and the api closure are built by the config's
# build phase before the APK; drizzle-kit reads ./dist/schema.js.
log "apply ERP migrations to avuny_e2e"
DATABASE_URL="$DB_URL" pnpm db:migrate:ci

# --- e2e-server -------------------------------------------------------------
if [ ! -f products/erp/api/dist/e2e-server.js ]; then
  echo "products/erp/api/dist/e2e-server.js missing: the capture config build phase must build @avuny/erp-api first" >&2
  echo "::error title=capture-backend seed failed::e2e-server dist missing; build phase did not build @avuny/erp-api"
  exit 1
fi
log "start erp/api e2e-server (loopback 127.0.0.1:4100, capture sender)"
TEST_DATABASE_URL="$DB_URL" \
MESSAGE_OUTBOX_FILE="$OUTBOX" \
ALLOWED_ORIGINS="http://127.0.0.1:4100,http://localhost:4173" \
LOG_LEVEL=info \
  nohup node products/erp/api/dist/e2e-server.js >"$SERVER_LOG" 2>&1 &
echo $! >"$STATE/e2e-server.pid"

log "wait for GET /health"
deadline=$(( $(date +%s) + 60 ))
until curl -fsS "$API_ORIGIN/health" >/dev/null 2>&1; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "e2e-server did not answer /health within 60s" >&2
    echo "::error title=capture-backend seed failed::e2e-server did not answer /health within 60s"
    tail -40 "$SERVER_LOG" >&2 || true
    exit 1
  fi
  if ! kill -0 "$(cat "$STATE/e2e-server.pid")" 2>/dev/null; then
    echo "e2e-server exited before answering /health" >&2
    echo "::error title=capture-backend seed failed::e2e-server exited before answering /health"
    tail -40 "$SERVER_LOG" >&2 || true
    exit 1
  fi
  sleep 2
done
log "e2e-server healthy"

# --- delivery self-probe ----------------------------------------------------
# Health alone does not prove the capture sender writes the outbox:
# runs at heads 8263177/db836cc reached the code step in all four
# cells yet the outbox census was empty at the hook. Probe the real
# send-otp route once from the host before any cell runs, so a
# delivery/outbox break fails the seed naming itself (with the server
# log tail) instead of four cells timing out at the hook. The probe
# code is never printed; the outbox is truncated afterwards so the
# hook census only ever sees cell rows. The probe challenge row in
# the throwaway database is harmless.
log "probe send-otp delivery into the capture outbox"
probe_status="$(curl -sS -o "$STATE/probe-response.json" -w '%{http_code}' \
  -X POST "$API_ORIGIN/auth/send-otp" \
  -H 'content-type: application/json' \
  -H 'x-client-platform: mobile' \
  --data '{"identifier":"capture-probe@example.test"}' || echo 000)"
if [ "$probe_status" != "202" ]; then
  echo "send-otp probe answered HTTP $probe_status, expected 202" >&2
  echo "::error title=capture-backend seed failed::send-otp probe HTTP $probe_status (expected 202); see server log tail"
  tail -40 "$SERVER_LOG" >&2 || true
  exit 1
fi
deadline=$(( $(date +%s) + 30 ))
until grep -q 'capture-probe@example.test' "$OUTBOX" 2>/dev/null; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "send-otp probe returned 202 but no capture outbox row within 30s" >&2
    echo "::error title=capture-backend seed failed::probe 202 but outbox stayed empty 30s; delivery/outbox leg broken, see server log tail"
    tail -40 "$SERVER_LOG" >&2 || true
    exit 1
  fi
  sleep 1
done
: >"$OUTBOX"
rm -f "$STATE/probe-response.json"
log "delivery probe ok: 202 and outbox row written (outbox truncated for cells)"

# --- emulator reachability --------------------------------------------------
# CAPTURE_SERIAL is set by the harness seed phase. Without it there is
# no device to reverse to, and the cells would fail later with a
# network error that names nothing; fail here instead.
if [ -z "${CAPTURE_SERIAL:-}" ]; then
  echo "CAPTURE_SERIAL is not set: this script must run as the capture seed, after the emulator boots" >&2
  echo "::error title=capture-backend seed failed::CAPTURE_SERIAL not set"
  exit 1
fi
log "adb reverse tcp:4100 tcp:4100 on $CAPTURE_SERIAL"
adb -s "$CAPTURE_SERIAL" reverse tcp:4100 tcp:4100
adb -s "$CAPTURE_SERIAL" reverse --list | grep -q "tcp:4100" || {
  echo "adb reverse tcp:4100 did not register on $CAPTURE_SERIAL" >&2
  echo "::error title=capture-backend seed failed::adb reverse tcp:4100 did not register"
  exit 1
}
# Second delivery probe after reverse registration, minutes after the
# first: at head c0e90d9 the seed probe passed yet every cell's hook
# saw an empty outbox, so prove delivery still works at cell time,
# not only at seed time. Same contract: 202 + outbox row, code never
# printed, outbox truncated for cells.
log "probe send-otp delivery again before cells"
probe_status="$(curl -sS -o "$STATE/probe-response.json" -w '%{http_code}' \
  -X POST "$API_ORIGIN/auth/send-otp" \
  -H 'content-type: application/json' \
  -H 'x-client-platform: mobile' \
  --data '{"identifier":"capture-probe-2@example.test"}' || echo 000)"
if [ "$probe_status" != "202" ]; then
  echo "::error title=capture-backend seed failed::second send-otp probe HTTP $probe_status (expected 202)"
  tail -40 "$SERVER_LOG" >&2 || true
  exit 1
fi
deadline=$(( $(date +%s) + 30 ))
until grep -q 'capture-probe-2@example.test' "$OUTBOX" 2>/dev/null; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error title=capture-backend seed failed::second probe 202 but outbox stayed empty 30s; delivery decayed after seed"
    tail -40 "$SERVER_LOG" >&2 || true
    exit 1
  fi
  sleep 1
done
: >"$OUTBOX"
rm -f "$STATE/probe-response.json"
log "second delivery probe ok (outbox truncated for cells)"
log "backend leg ready: Postgres migrated, e2e-server healthy, reverse registered"
