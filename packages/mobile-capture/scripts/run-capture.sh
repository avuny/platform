#!/usr/bin/env bash
# Native capture run: boot an Android emulator, install the app, drive the
# app's capture flows, and leave an artifact directory with an index.
#
# Everything app-specific comes from the capture config named by
# CAPTURE_CONFIG. This script may not name an app, a package or a screen:
# if it does, the harness is not reusable and that is the bug.
#
# Inputs (env):
#   CAPTURE_CONFIG        path to the app's capture config JSON (required)
#   CAPTURE_ARTIFACTS     artifact directory (default: ./capture-artifacts)
#   CAPTURE_CLI           path to @avuny/mobile-capture dist/cli.js (default: packages/mobile-capture/dist/cli.js)
#   CAPTURE_AVD_NAME      AVD name (default: capture34)
#   CAPTURE_API_LEVEL     Android API level (default: 34)
#   CAPTURE_SYSTEM_IMAGE  sdkmanager image (default: system-images;android-34;default;x86_64)
#   CAPTURE_BOOT_TIMEOUT  seconds to wait for boot (default: 240)
#
# Artifacts (uploaded by the workflow, always):
#   index.md              every cell with its locale, scheme and images
#   <cell>/<image>.png    screenshots, one directory per cell
#   emulator.log          emulator stdout/stderr
#   logcat.txt            device log for the whole run
#   device.txt            device and package facts, for the record
#   maestro-<cell>.log    driver output per cell
set -euo pipefail

ROOT="${GITHUB_WORKSPACE:-$(pwd)}"
CONFIG="${CAPTURE_CONFIG:?CAPTURE_CONFIG is required}"
ARTIFACTS="${CAPTURE_ARTIFACTS:-$ROOT/capture-artifacts}"
CLI="${CAPTURE_CLI:-$ROOT/packages/mobile-capture/dist/cli.js}"
AVD_NAME="${CAPTURE_AVD_NAME:-capture34}"
API_LEVEL="${CAPTURE_API_LEVEL:-34}"
SYSTEM_IMAGE="${CAPTURE_SYSTEM_IMAGE:-system-images;android-${API_LEVEL};default;x86_64}"
BOOT_TIMEOUT="${CAPTURE_BOOT_TIMEOUT:-240}"
EMULATOR_PORT="${CAPTURE_EMULATOR_PORT:-5554}"
SERIAL="emulator-${EMULATOR_PORT}"

cd "$ROOT"
mkdir -p "$ARTIFACTS"
ARTIFACTS="$(cd "$ARTIFACTS" && pwd)"

log() { printf '== %s\n' "$*"; }

# The config is validated before anything expensive happens, and again by
# the index step at the end, so a bad cell cannot masquerade as a bad run.
node "$CLI" validate --config "$CONFIG"
eval "$(node "$CLI" env --config "$CONFIG")"

log "app: $CAP_APP ($CAP_APP_DIR) package: $CAP_PACKAGE_NAME"

ANDROID_HOME="${ANDROID_HOME:-/usr/local/lib/android/sdk}"
export ANDROID_HOME
SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
[ -x "$SDKMANAGER" ] || SDKMANAGER="sdkmanager"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

# --- emulator prerequisites ------------------------------------------------
# The hosted ubuntu image ships /dev/kvm but not a kvm group the runner
# user belongs to; without read/write on it the x86_64 image runs under
# pure software emulation and the boot times out. The r/w test is the real
# gate - `emulator -accel-check` needs the emulator binary, which is
# installed a few lines later.
log "check emulator prerequisites"
{
  echo "== /dev/kvm =="
  ls -l /dev/kvm 2>&1 || echo "NO /dev/kvm"
  echo "== user =="
  id
} > "$ARTIFACTS/kvm-check.txt" 2>&1
if [ ! -e /dev/kvm ]; then
  echo "no /dev/kvm on this runner: the emulator cannot be accelerated" >&2
  exit 1
fi
sudo chmod 666 /dev/kvm
ls -l /dev/kvm >> "$ARTIFACTS/kvm-check.txt" 2>&1 || true
# Read/write permission is the gate, not a probe read: a read() on /dev/kvm is
# not a supported operation, so probing it with dd fails on a perfectly usable
# runner (run 52161375274 failed exactly that way before this was fixed).
if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
  echo "/dev/kvm is not readable/writable by $(id -un) even after chmod 666; refusing to boot an unaccelerated emulator" >&2
  exit 1
fi

log "install SDK packages"
yes | "$SDKMANAGER" --licenses > /dev/null 2>&1 || true
"$SDKMANAGER" "platform-tools" "emulator" "platforms;android-${API_LEVEL}" "$SYSTEM_IMAGE" > "$ARTIFACTS/sdkmanager.log" 2>&1
# A silent sdkmanager leaves the boot to fail minutes later with nothing to
# read; fail here instead, with its log in the artifact.
if [ ! -x "$ANDROID_HOME/emulator/emulator" ]; then
  echo "emulator binary missing after sdkmanager install: $ANDROID_HOME/emulator/emulator" >&2
  tail -40 "$ARTIFACTS/sdkmanager.log" >&2 || true
  exit 1
fi

log "create AVD ${AVD_NAME}"
echo no | avdmanager create avd --force -n "$AVD_NAME" --package "$SYSTEM_IMAGE" --device pixel_7 > "$ARTIFACTS/avd-create.log" 2>&1

# --- build -----------------------------------------------------------------
log "build (config phase: build)"
while IFS= read -r command; do
  [ -n "$command" ] || continue
  echo "+ $command"
  bash -c "$command"
done < <(node "$CLI" commands --config "$CONFIG" --phase build)

log "prebuild (config phase: prebuild)"
while IFS= read -r command; do
  [ -n "$command" ] || continue
  echo "+ $command"
  bash -c "$command"
done < <(node "$CLI" commands --config "$CONFIG" --phase prebuild)

if [ ! -d "$CAP_APP_DIR/android" ]; then
  echo "no $CAP_APP_DIR/android after prebuild: the app's prebuild commands did not generate a native project" >&2
  exit 1
fi

log "assemble release APK"
( cd "$CAP_APP_DIR/android" && ./gradlew --no-daemon assembleRelease )

# The release block in the RN gradle template signs with the debug config, so
# the expected name is app-release.apk; a project that overrides that emits
# app-release-unsigned.apk. Take whichever gradle actually produced rather
# than failing a 30-minute run on a file name.
if [ ! -f "$CAP_APK_PATH" ]; then
  found="$(ls -1 "$(dirname "$CAP_APK_PATH")"/app-release*.apk 2>/dev/null | head -1 || true)"
  if [ -n "$found" ]; then
    log "APK at $CAP_APK_PATH missing; using $found"
    CAP_APK_PATH="$found"
  fi
fi

if [ ! -f "$CAP_APK_PATH" ]; then
  echo "APK not found at $CAP_APK_PATH after gradle" >&2
  ls -l "$(dirname "$CAP_APK_PATH")" 2>&1 || true
  exit 1
fi

# --- device ----------------------------------------------------------------
log "boot emulator"
"$ANDROID_HOME/emulator/emulator" -avd "$AVD_NAME" -port "$EMULATOR_PORT" \
  -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect \
  > "$ARTIFACTS/emulator.log" 2>&1 &
EMULATOR_PID=$!
cleanup() { adb -s "$SERIAL" emu kill 2>/dev/null || true; kill "$EMULATOR_PID" 2>/dev/null || true; }
trap cleanup EXIT

adb wait-for-device
deadline=$(( $(date +%s) + BOOT_TIMEOUT ))
until [ "$(adb -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "emulator did not finish booting within ${BOOT_TIMEOUT}s — see $ARTIFACTS/emulator.log" >&2
    exit 1
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    echo "emulator process exited during boot — see $ARTIFACTS/emulator.log" >&2
    exit 1
  fi
  sleep 3
done
log "emulator booted"

adb -s "$SERIAL" shell input keyevent 82 || true
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb -s "$SERIAL" shell settings put global "$scale" 0.0 || true
done

log "install $CAP_APK_PATH"
adb -s "$SERIAL" install -r "$CAP_APK_PATH"

{
  echo "head: ${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo unknown)}"
  echo "app: $CAP_APP ($CAP_APP_DIR)"
  echo "package: $CAP_PACKAGE_NAME"
  echo "apk: $CAP_APK_PATH"
  echo "system image: $SYSTEM_IMAGE"
  echo "api level: $API_LEVEL"
  adb -s "$SERIAL" shell getprop ro.build.version.release || true
  adb -s "$SERIAL" shell dumpsys package "$CAP_PACKAGE_NAME" | grep -E 'versionName|firstInstallTime' || true
} > "$ARTIFACTS/device.txt" 2>&1

adb -s "$SERIAL" logcat -c || true
adb -s "$SERIAL" logcat > "$ARTIFACTS/logcat.txt" 2>&1 &
LOGCAT_PID=$!

if [ -n "$(node "$CLI" commands --config "$CONFIG" --phase seed)" ]; then
  log "seed (config phase: seed)"
  while IFS= read -r command; do
    [ -n "$command" ] || continue
    echo "+ $command"
    CAPTURE_ARTIFACTS="$ARTIFACTS" CAPTURE_SERIAL="$SERIAL" bash -c "$command"
  done < <(node "$CLI" commands --config "$CONFIG" --phase seed)
else
  log "no seed command configured — the app must reach every cell without seeded state"
fi

# --- cells -----------------------------------------------------------------
# Each cell runs its flow from its own directory, so the driver's
# screenshots land beside the cell they belong to and the index can name
# them without guessing.
while IFS=$'\t' read -r cell locale scheme flow; do
  [ -n "$cell" ] || continue
  log "cell $cell ($locale, $scheme): $flow"
  mkdir -p "$ARTIFACTS/$cell"
  if [ ! -f "$CAP_APP_DIR/$flow" ]; then
    echo "flow not found: $CAP_APP_DIR/$flow" >&2
    exit 1
  fi
  (
    cd "$ARTIFACTS/$cell"
    MAESTRO_CLI_NO_ANALYTICS=1 maestro test \
      -e CELL_NAME="$cell" -e CELL_LOCALE="$locale" -e CELL_SCHEME="$scheme" \
      --device "$SERIAL" \
      "$ROOT/$CAP_APP_DIR/$flow"
  ) 2>&1 | tee "$ARTIFACTS/maestro-$cell.log"
done < <(node "$CLI" cells --config "$CONFIG")

kill "$LOGCAT_PID" 2>/dev/null || true

log "write artifact index"
node "$CLI" index --config "$CONFIG" --dir "$ARTIFACTS"
