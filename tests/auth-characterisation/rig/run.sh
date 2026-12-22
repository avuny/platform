#!/bin/bash
# S0 auth characterisation rig: local Postgres + Neon HTTP shim + two books
# server instances (normal + failed-send) + full suite. No Docker, no books
# code changes (env/config only). See ../README.md for the step-by-step.
#
# Usage:  rig/run.sh            # full run, stops servers/shim/PG after
#         KEEP_RIG=1 rig/run.sh # leave everything running for inspection
# Env overrides: BOOKS_DIR, RIG_DIR, PG_PORT, SHIM_PORT, BOOKS_PORT,
#                FAILED_SEND_PORT, PSQL, PG_BIN
set -euo pipefail

SUITE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BOOKS_DIR="${BOOKS_DIR:-$HOME/workspace/books-test}"
RIG_DIR="${RIG_DIR:-/tmp/auth-char-rig}"
PG_PORT="${PG_PORT:-55432}"
SHIM_PORT="${SHIM_PORT:-4444}"
BOOKS_PORT="${BOOKS_PORT:-4100}"
FAILED_SEND_PORT="${FAILED_SEND_PORT:-4101}"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PSQL="${PSQL:-$PG_BIN/psql}"
mkdir -p "$RIG_DIR"

# Postgres refuses to run as root; on this VM the postgres user owns it.
as_pg() {
  if [ "$(id -u)" = "0" ]; then su postgres -c "$1"; else bash -c "$1"; fi
}

PIDS=()
cleanup() {
  if [ "${KEEP_RIG:-0}" = "1" ]; then
    echo "KEEP_RIG=1: rig left running (PG :$PG_PORT, shim :$SHIM_PORT, books :$BOOKS_PORT, failed-send :$FAILED_SEND_PORT; state in $RIG_DIR)"
    return
  fi
  # tsx spawns the real server as a child: kill the whole tree.
  kill_tree() {
    local child
    for child in $(pgrep -P "$1" 2>/dev/null || true); do kill_tree "$child"; done
    kill -TERM "$1" 2>/dev/null || true
  }
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill_tree "$pid"; done
  as_pg "$PG_BIN/pg_ctl -D $RIG_DIR/pgdata stop -m fast" >/dev/null 2>&1 || true
  echo "rig stopped (state kept in $RIG_DIR; delete pgdata for a from-scratch DB)"
}
trap cleanup EXIT

# 1. Postgres (dedicated data dir + port; trust auth, test data only)
if [ ! -d "$RIG_DIR/pgdata" ]; then
  chown postgres:postgres "$RIG_DIR" 2>/dev/null || true
  as_pg "$PG_BIN/initdb -D $RIG_DIR/pgdata -U postgres --auth=trust" >/dev/null
fi
if ! "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$PG_PORT" -q; then
  as_pg "$PG_BIN/pg_ctl -D $RIG_DIR/pgdata -o '-p $PG_PORT -k $RIG_DIR -c listen_addresses=127.0.0.1' -l $RIG_DIR/pg.log start" >/dev/null
fi
"$PSQL" -h 127.0.0.1 -p "$PG_PORT" -U postgres -Atc \
  "SELECT 1 FROM pg_database WHERE datname='avuny_test'" | grep -q 1 || \
  "$PSQL" -h 127.0.0.1 -p "$PG_PORT" -U postgres -c "CREATE DATABASE avuny_test" >/dev/null
echo "postgres ready on 127.0.0.1:$PG_PORT (avuny_test)"

# 2. Neon HTTP shim (books DB client is Neon-HTTP-only; host db.localtest.me)
BOOKS_DIR="$BOOKS_DIR" PG_CONNECTION_STRING="postgres://postgres@127.0.0.1:$PG_PORT/avuny_test" \
  NEON_SHIM_PORT="$SHIM_PORT" \
  setsid node "$SUITE_DIR/rig/neon-shim.mjs" >"$RIG_DIR/shim.log" 2>&1 < /dev/null &
PIDS+=($!)

# Books processes: test env via loadTestEnv (.env.test.example secrets),
# capture OTP outbox, production OTP cooldown (test default is 1s).
export TEST_DATABASE_URL="postgres://postgres:postgres@db.localtest.me:$PG_PORT/avuny_test"
export LOCAL_NEON_PROXY_PORT="$SHIM_PORT"
export NO_PROXY="${NO_PROXY:-},db.localtest.me" no_proxy="${no_proxy:-},db.localtest.me"
export NODE_OPTIONS="--require $SUITE_DIR/rig/patch-dns.cjs"
export OTP_RESEND_COOLDOWN=60s

# 3. Fresh schema + migrations + reference seed via books test-support cli
(cd "$BOOKS_DIR/apps/server" && timeout 600 ./node_modules/.bin/tsx src/api/test-support/cli.ts reset)

# 4. Books servers: normal capture outbox + failed-send (unwritable outbox:
#    a path under a regular file, so capture append fails fast with EEXIST/
#    ENOTDIR; never /proc, mkdir-recursive hangs there)
touch "$RIG_DIR/blocker"
rm -f "$RIG_DIR/outbox.jsonl"
start_books() { # port outbox log — pid via file: command substitution would
  # hang, the backgrounded server inherits the substitution pipe
  (cd "$BOOKS_DIR/apps/server" && PORT="$1" MESSAGE_OUTBOX_FILE="$2" \
    setsid ./node_modules/.bin/tsx src/api/test-support/e2e-server.ts >"$3" 2>&1 < /dev/null & echo $! > "$RIG_DIR/server-$1.pid")
  PIDS+=($(cat "$RIG_DIR/server-$1.pid"))
}
start_books "$BOOKS_PORT" "$RIG_DIR/outbox.jsonl" "$RIG_DIR/server.log"
start_books "$FAILED_SEND_PORT" "$RIG_DIR/blocker/outbox.jsonl" "$RIG_DIR/server-failed-send.log"
for port in "$BOOKS_PORT" "$FAILED_SEND_PORT"; do
  for _ in $(seq 1 40); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/health" || true)" = "200" ] && break
    sleep 3
  done
  echo "books health :$port $(curl -s "http://127.0.0.1:$port/api/health")"
done

# 5. Suite: unit/snapshot, then the 28 HTTP cases, then report
cd "$SUITE_DIR"
node --test unit.test.mjs
AUTH_CHAR_TARGET=books \
AUTH_CHAR_BASE_URL="http://127.0.0.1:$BOOKS_PORT/api" \
AUTH_CHAR_OUTBOX_FILE="$RIG_DIR/outbox.jsonl" \
AUTH_CHAR_DATABASE_URL="postgres://postgres@127.0.0.1:$PG_PORT/avuny_test" \
AUTH_CHAR_PSQL="$PSQL" \
AUTH_CHAR_FAILED_SEND_BASE_URL="http://127.0.0.1:$FAILED_SEND_PORT/api" \
  node --test http.test.mjs
AUTH_CHAR_TARGET=books AUTH_CHAR_BASE_URL="http://127.0.0.1:$BOOKS_PORT/api" node report.mjs
