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
#   CAPTURE_DEVICE_WAIT   seconds to wait for the device to register (default: 120)
#   CAPTURE_MAESTRO_ROOT  where Maestro writes test output (default: ~/.maestro/tests)
#   CAPTURE_REUSE_ARTIFACTS  set to 1 to run into a non-empty artifact directory
#                         (default: refuse, so a retry cannot reuse old screenshots)
#
# Artifacts (uploaded by the workflow, always):
#   index.md              every cell with its locale, scheme and images
#   <cell>/<image>.png    screenshots, one directory per cell
#   emulator.log          emulator stdout/stderr
#   logcat.txt            device log for the whole run
#   device.txt            device and package facts, for the record
#   maestro-<cell>.log    driver output per cell
#   diagnostics/<cell>/   what the device actually showed: ui.xml hierarchy,
#                         screen.png, and Maestro's own debug directory.
#                         Deliberately outside the cell directory, because a
#                         .png inside one counts as a capture.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/collect-screenshots.sh
. "$HERE/lib/collect-screenshots.sh"

ROOT="${GITHUB_WORKSPACE:-$(pwd)}"
CONFIG="${CAPTURE_CONFIG:?CAPTURE_CONFIG is required}"
ARTIFACTS="${CAPTURE_ARTIFACTS:-$ROOT/capture-artifacts}"
CLI="${CAPTURE_CLI:-$ROOT/packages/mobile-capture/dist/cli.js}"
AVD_NAME="${CAPTURE_AVD_NAME:-capture34}"
API_LEVEL="${CAPTURE_API_LEVEL:-34}"
SYSTEM_IMAGE="${CAPTURE_SYSTEM_IMAGE:-system-images;android-${API_LEVEL};default;x86_64}"
BOOT_TIMEOUT="${CAPTURE_BOOT_TIMEOUT:-240}"
DEVICE_WAIT="${CAPTURE_DEVICE_WAIT:-120}"
MAESTRO_ROOT="${CAPTURE_MAESTRO_ROOT:-$HOME/.maestro/tests}"
EMULATOR_PORT="${CAPTURE_EMULATOR_PORT:-5554}"
SERIAL="emulator-${EMULATOR_PORT}"

cd "$ROOT"
mkdir -p "$ARTIFACTS"
ARTIFACTS="$(cd "$ARTIFACTS" && pwd)"

# A retry in a reused workspace leaves the previous run's screenshots in
# place, and the index counts a screenshot by presence rather than by this
# invocation having produced it - so a failed collection could report the old
# image as this run's (gate finding on PR #179, 8176187438). Refuse a
# non-empty artifact root unless the caller explicitly says it wants to reuse
# one; a fresh directory is the only state in which the index means what it
# says.
if [ -n "$(ls -A "$ARTIFACTS")" ] && [ "${CAPTURE_REUSE_ARTIFACTS:-0}" != "1" ]; then
  printf 'refusing to run into a non-empty artifact directory: %s\n' "$ARTIFACTS" >&2
  printf 'a retry there can reuse the previous run screenshots; clear it, or set CAPTURE_REUSE_ARTIFACTS=1 to accept that\n' >&2
  exit 2
fi

log() { printf '== %s\n' "$*"; }

# The config is validated before anything expensive happens, and again by
# the index step at the end, so a bad cell cannot masquerade as a bad run.
node "$CLI" validate --config "$CONFIG"
# The locale and scheme on each cell are config labels. The flow has to
# assert that state on the device, or the index would print a claim the
# run never checked. Fail here, before the build, not in the review.
node "$CLI" verify-flows --config "$CONFIG"

# The runner-wiring test in src/runner-wiring.test.ts executes this script
# with this set, so the two validation calls above are proved by running the
# script rather than by reading it. It stops here and never reaches the build.
if [ "${CAPTURE_VALIDATE_ONLY:-0}" = "1" ]; then
  log "validate-only: stopping after config validation and flow verification"
  exit 0
fi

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
# pure software emulation and the boot times out.
#
# This gate proves the device node exists and the runner can use it. It
# does NOT prove acceleration works: that needs `emulator -accel-check`,
# which needs the emulator binary, so it runs right after the SDK install
# below and before the AVD or the boot.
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

# Permission on /dev/kvm is not acceleration. This is the check that fails
# fast on a runner where the node is usable but KVM does not accelerate,
# instead of spending the boot timeout to learn the same thing.
log "acceleration check"
if ! "$ANDROID_HOME/emulator/emulator" -accel-check > "$ARTIFACTS/accel-check.txt" 2>&1; then
  echo "emulator -accel-check failed: this runner cannot accelerate the emulator" >&2
  cat "$ARTIFACTS/accel-check.txt" >&2 || true
  exit 1
fi

# Pin the AVD home. Newer cmdline-tools create the AVD under
# $HOME/.config/.android when ANDROID_AVD_HOME is unset, while the
# emulator looks in $ANDROID_AVD_HOME, $ANDROID_SDK_HOME/avd and
# $HOME/.android/avd. That mismatch cost a full 15-minute run (run
# 52164823569: "Unknown AVD name [capture34]" after the APK had built),
# because creation succeeds somewhere the emulator never searches.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"

log "create AVD ${AVD_NAME}"
echo no | avdmanager create avd --force -n "$AVD_NAME" --package "$SYSTEM_IMAGE" --device pixel_7 > "$ARTIFACTS/avd-create.log" 2>&1 || true
if [ ! -f "$ANDROID_AVD_HOME/$AVD_NAME.ini" ]; then
  echo "AVD $AVD_NAME was not created in $ANDROID_AVD_HOME - see $ARTIFACTS/avd-create.log" >&2
  cat "$ARTIFACTS/avd-create.log" >&2 || true
  exit 1
fi
# Hardware settings the boot depends on: a 2-core 4 GB device boots in a
# couple of minutes on a hosted runner; the defaults can take longer than
# the boot timeout.
{
  printf 'hw.cpu.ncore=2\n'
  printf 'hw.ramSize=4096M\n'
  printf 'hw.heapSize=512M\n'
  printf 'disk.dataPartition.size=8192M\n'
} >> "$ANDROID_AVD_HOME/$AVD_NAME.avd/config.ini"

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
( cd "$CAP_APP_DIR/android" && ./gradlew --no-daemon "$CAP_GRADLE_TASK" )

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
  -no-window -no-audio -no-boot-anim -no-snapshot -no-snapshot-save -gpu swiftshader_indirect \
  > "$ARTIFACTS/emulator.log" 2>&1 &
EMULATOR_PID=$!
cleanup() { adb -s "$SERIAL" emu kill 2>/dev/null || true; kill "$EMULATOR_PID" 2>/dev/null || true; }
trap cleanup EXIT

# Bounded: a device that never registers (crashed emulator, bad AVD, image
# mismatch) must cost a couple of minutes, not the whole job timeout. The
# process check runs here too, so a dead emulator is reported as dead
# rather than as a device that never appeared.
log "wait for device $SERIAL"
deadline=$(( $(date +%s) + DEVICE_WAIT ))
until adb -s "$SERIAL" get-state 2>/dev/null | grep -q device; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "device $SERIAL did not register within ${DEVICE_WAIT}s - see $ARTIFACTS/emulator.log" >&2
    tail -40 "$ARTIFACTS/emulator.log" >&2 || true
    exit 1
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    echo "emulator process exited before registering a device - see $ARTIFACTS/emulator.log" >&2
    exit 1
  fi
  sleep 3
done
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
  echo "head: ${CAPTURE_HEAD_SHA:-${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo unknown)}}"
  echo "app: $CAP_APP ($CAP_APP_DIR)"
  echo "package: $CAP_PACKAGE_NAME"
  echo "apk: $CAP_APK_PATH"
  echo "gradle task: $CAP_GRADLE_TASK"
  echo "artifact: $CAP_ARTIFACT_NAME"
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
    # A seed failure stops the run before any cell or index exists, so
    # the job log is the only record; surface it as a check annotation
    # too, which stays readable where the raw log is not.
    if ! CAPTURE_ARTIFACTS="$ARTIFACTS" CAPTURE_SERIAL="$SERIAL" bash -c "$command"; then
      echo "::error title=mobile-capture seed failed::seed command failed before any cell ran: $command"
      exit 1
    fi
  done < <(node "$CLI" commands --config "$CONFIG" --phase seed)
else
  log "no seed command configured — the app must reach every cell without seeded state"
fi

# --- cells -----------------------------------------------------------------
# Each cell runs its flow from its own directory, so the driver's
# screenshots land beside the cell they belong to and the index can name
# them without guessing.
#
# A failing cell does NOT abort the loop. Every cell is attempted, every
# cell leaves its diagnostics, the index is written, and the run fails at
# the end naming the cells that failed - one run should answer all four
# questions, not stop at the first. (The previous version exited on the
# first Maestro failure, before its own diagnostics ran, so a failed cell
# shipped an empty artifact.)
# The cell list is read into an array first, and every command inside the
# loop gets </dev/null. A `while read` loop fed by process substitution loses
# the rest of its list the moment anything inside it reads stdin, which is
# exactly what happened: en-light ran, passed, and the loop ended, so three
# cells were never attempted (run 52172970152).
mapfile -t CELL_LINES < <(node "$CLI" cells --config "$CONFIG")

FAILED_CELLS=()
for cell_line in "${CELL_LINES[@]}"; do
  IFS=$'\t' read -r cell locale scheme flow <<< "$cell_line"
  [ -n "$cell" ] || continue
  log "cell $cell ($locale, $scheme): $flow"
  mkdir -p "$ARTIFACTS/$cell"
  if [ ! -f "$CAP_APP_DIR/$flow" ]; then
    echo "flow not found: $CAP_APP_DIR/$flow" >&2
    FAILED_CELLS+=("$cell")
    continue
  fi
  # A cell is one flow, or several phases in order against the same
  # installed app (config `phases`). Between phases an optional host hook
  # runs; its KEY=value stdout becomes Maestro env for the next phase.
  # Hook stdout is never echoed: it may carry a secret (a one-time code),
  # and the job log is uploaded. A failing hook, or hook output that is
  # not KEY=value, fails the cell - a journey that cannot hand over its
  # mid-flow state must not degrade to capturing its first step only.
  # The phase list is read into an array first, for the same stdin reason
  # as the cell list above.
  mapfile -t PHASE_LINES < <(node "$CLI" phases --config "$CONFIG" --cell "$cell")
  cell_status=0
  cell_failed_phase=""
  : > "$ARTIFACTS/maestro-$cell.log"
  cell_previous_maestro="$(latest_test_dir "$MAESTRO_ROOT")"
  previous_maestro="$cell_previous_maestro"
  for phase_line in "${PHASE_LINES[@]}"; do
    IFS=$'\t' read -r hook phase_flow <<< "$phase_line"
    # `-` is the CLI's no-hook sentinel: an empty first field would
    # collapse under IFS whitespace and silently skip the phase
    # (phaseLine in src/config.ts carries the full story).
    [ "$hook" = "-" ] && hook=""
    if [ -z "$phase_flow" ]; then
      # Never skip a phase silently: a skipped first phase leaves the
      # hook waiting on state no flow produced, and the red run names
      # the hook instead of the real break (#447, heads to 0db0a3e).
      echo "::error title=mobile-capture phase line malformed::cell $cell phase line has no flow: $phase_line"
      cell_status=1
      cell_failed_phase="(malformed phase line)"
      break
    fi
    if [ ! -f "$CAP_APP_DIR/$phase_flow" ]; then
      echo "flow not found: $CAP_APP_DIR/$phase_flow" >&2
      cell_status=1
      cell_failed_phase="$phase_flow (flow not found)"
      break
    fi
    hook_env=()
    if [ -n "$hook" ]; then
      log "cell $cell phase $phase_flow: hook"
      hook_out=""
      hook_err="$ARTIFACTS/.hook-$cell.err"
      if ! hook_out="$(CELL_NAME="$cell" CELL_LOCALE="$locale" CELL_SCHEME="$scheme" \
          CAPTURE_ARTIFACTS="$ARTIFACTS" CAPTURE_SERIAL="$SERIAL" \
          bash -c "$hook" </dev/null 2>"$hook_err")"; then
        cat "$hook_err" >> "$ARTIFACTS/maestro-$cell.log"
        # Hook stderr is diagnostic and must be secret-free (stdout is
        # the secret channel, never echoed); surface its last line as
        # an annotation so a red check names the hook's own reason
        # where the artifact log may not be readable.
        hook_reason="$(tail -n 1 "$hook_err" | tr -d '\r' | cut -c1-300)"
        echo "::error title=mobile-capture hook failed::cell $cell phase $phase_flow: ${hook_reason:-no stderr}"
        echo "hook failed for cell $cell phase $phase_flow (stderr in maestro-$cell.log)" >&2
        cell_status=1
        cell_failed_phase="$phase_flow (hook)"
        break
      fi
      cat "$hook_err" >> "$ARTIFACTS/maestro-$cell.log" 2>/dev/null || true
      # Hook env is bounded: it may not override the CELL_* labels the
      # runner itself sets (hook env is passed after them, so an override
      # would relabel the cell), repeat a key, or carry an empty value -
      # each would let a hook quietly change what the capture proves.
      declare -A hook_keys=()
      while IFS= read -r env_line; do
        [ -n "$env_line" ] || continue
        if [[ "$env_line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.+)$ ]]; then
          env_key="${BASH_REMATCH[1]}"
          if [[ "$env_key" == CELL_* ]]; then
            echo "hook for cell $cell printed $env_key, which the runner owns; refusing" >&2
            cell_status=1
            break
          elif [ -n "${hook_keys[$env_key]+set}" ]; then
            echo "hook for cell $cell printed $env_key twice; refusing to guess" >&2
            cell_status=1
            break
          fi
          hook_keys["$env_key"]=1
          hook_env+=(-e "$env_line")
        else
          echo "hook for cell $cell printed a line that is not KEY=value; refusing to guess" >&2
          cell_status=1
          break
        fi
      done <<< "$hook_out"
      unset hook_keys
      if [ "$cell_status" -ne 0 ]; then
        cell_failed_phase="$phase_flow (hook env refused)"
        break
      fi
    fi
    # Snapshot before the flow: only a directory created by THIS invocation
    # may contribute screenshots to this cell.
    previous_maestro="$(latest_test_dir "$MAESTRO_ROOT")"
    log "cell $cell phase: $phase_flow"
    if ! (
      cd "$ARTIFACTS/$cell"
      MAESTRO_CLI_NO_ANALYTICS=1 maestro test \
        -e CELL_NAME="$cell" -e CELL_LOCALE="$locale" -e CELL_SCHEME="$scheme" \
        ${hook_env[@]+"${hook_env[@]}"} \
        --device "$SERIAL" \
        "$ROOT/$CAP_APP_DIR/$phase_flow" </dev/null
    ) 2>&1 | tee -a "$ARTIFACTS/maestro-$cell.log"; then
      cell_status=1
      cell_failed_phase="$phase_flow"
      # Later phases continue state this phase was meant to reach; running
      # them after a failure would photograph the wrong screen under this
      # cell's label. Stop the cell, keep its diagnostics.
      copy_cell_screenshots "$MAESTRO_ROOT" "$previous_maestro" "$ARTIFACTS/$cell" || true
      break
    fi
    # Maestro writes `takeScreenshot` output into its own test directory
    # (~/.maestro/tests/<timestamp>/<flow>/takeScreenshot/), not into the
    # working directory, so a passing flow left the cell directory empty and
    # the index reported "no screenshots produced" for a cell that captured
    # fine (run 52172970152). Collect them into the cell after every phase,
    # then keep the rest of Maestro's output as diagnostics.
    copy_cell_screenshots "$MAESTRO_ROOT" "$previous_maestro" "$ARTIFACTS/$cell" || true
  done
  latest="$(latest_test_dir "$MAESTRO_ROOT")"

  # Whatever the cell's outcome, record what the device actually showed.
  # Diagnostics go under diagnostics/, never into the cell's own directory:
  # a .png in the cell directory counts as a capture, and a diagnostic image
  # there would make a failed cell look captured and the empty-cell guard
  # unfailable (run 52170278165 shipped exactly that mistake).
  DIAG="$ARTIFACTS/diagnostics/$cell"
  mkdir -p "$DIAG"
  adb -s "$SERIAL" shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 </dev/null || true
  adb -s "$SERIAL" pull /sdcard/ui.xml "$DIAG/ui.xml" > /dev/null 2>&1 </dev/null || true
  adb -s "$SERIAL" exec-out screencap -p > "$DIAG/screen.png" 2>/dev/null </dev/null || true
  if [ -n "$latest" ] && [ "$latest" != "$cell_previous_maestro" ]; then
    cp -R "$latest". "$DIAG/maestro/" 2>/dev/null || true
  fi

  # The sign-in ceiling is 60s and nothing recorded how long the app really
  # takes to come up, so a cold-start regression that doubled it would still
  # pass green. Measure the launch the cell actually performs - data cleared,
  # as its own launchApp does - and measure it twice: `am start -W` stops at
  # the first frame, which for this app is an empty root, and the cell waits
  # for the sign-in text. Both numbers go in device.txt, labelled, because a
  # single TotalTime would sit there looking like a guard while a hydration
  # regression moved nothing.
  # No string comparison here: the command writes an unmeasured cell to the
  # shared file the index reads. A comparison against the command's whole
  # output could never match, so the warning this exists for could never fire.
  if ! node "$CLI" cold-start --config "$CONFIG" --cell "$cell" \
      --device-file "$ARTIFACTS/device.txt" \
      --unmeasured-file "$ARTIFACTS/unmeasured-cells.txt" --adb adb \
      >> "$ARTIFACTS/cold-start.log" 2>&1; then
    # The command writes the cell to the unmeasured file itself before it
    # throws; this is the second net for a failure it could not write for,
    # such as node itself not starting. Either way the index must warn.
    echo "cold-start $cell measurement failed: see cold-start.log" >> "$ARTIFACTS/device.txt"
    grep -qx "$cell" "$ARTIFACTS/unmeasured-cells.txt" 2>/dev/null ||
      echo "$cell" >> "$ARTIFACTS/unmeasured-cells.txt"
  fi
  # The measurement starts the app outside the flow and stops it again; give
  # the device a moment so the next cell's clearState launch is the only one
  # in flight (run 52271637250: two cells failed on a blank screen after a
  # measurement that left the app running).
  sleep 2

  if [ "$cell_status" -ne 0 ]; then
    FAILED_CELLS+=("$cell")
    # The artifact holds the detail, but a red run whose only summary
    # is inside a downloadable artifact forces every reader to fetch
    # it to learn which cell and phase failed - and the author seat
    # cannot fetch it at all (the App helper refuses the artifact
    # redirect, #447). The annotation therefore also carries the
    # masked tail of the cell's Maestro log, so the check itself
    # names the step that failed. Digit runs of 4+ are masked (a
    # one-time code must never reach an annotation), % is escaped
    # for the workflow-command format, and each line is bounded.
    cell_log_tail="$(
      grep -v '^[[:space:]]*$' "$ARTIFACTS/maestro-$cell.log" 2>/dev/null \
        | tail -n 10 \
        | sed -E 's/[0-9]{4,}/******/g; s/%/%25/g' \
        | cut -c1-140 \
        | paste -sd'/' - \
        | sed 's|/| / |g' \
        | cut -c1-1000
    )"
    # The screen the device was left on, from the diagnostics
    # hierarchy dumped at failure time: text/content-desc values
    # only, digit runs masked as above. This distinguishes "typed
    # nowhere" (code step, no error) from "server refused" (error
    # text on screen) without fetching the artifact (#447).
    cell_screen="$(
      grep -oE '(text|content-desc)="[^"]+"' "$DIAG/ui.xml" 2>/dev/null \
        | sed -E 's/^(text|content-desc)="//; s/"$//' \
        | grep -v '^[[:space:]]*$' \
        | awk '!seen[$0]++' \
        | head -n 25 \
        | sed -E 's/[0-9]{4,}/******/g; s/%/%25/g' \
        | cut -c1-80 \
        | paste -sd'|' - \
        | cut -c1-700
    )"
    echo "::error title=mobile-capture cell failed::cell $cell failed at phase ${cell_failed_phase:-unknown}; screen: ${cell_screen:-unread}; log tail: ${cell_log_tail:-empty}; see diagnostics/$cell and maestro-$cell.log in the artifact"
  fi
done

kill "$LOGCAT_PID" 2>/dev/null || true

log "write artifact index"
index_status=0
# Hand the failed cells to the index: the run is red either way, but the
# artifact must not describe a failed cell's images as captures.
failed_list=""
if [ "${#FAILED_CELLS[@]}" -gt 0 ]; then
  failed_list="$(IFS=,; echo "${FAILED_CELLS[*]}")"
fi
node "$CLI" index --config "$CONFIG" --dir "$ARTIFACTS" --failed "$failed_list" || index_status=1

if [ "${#FAILED_CELLS[@]}" -gt 0 ]; then
  echo "cells that failed: ${FAILED_CELLS[*]} - see diagnostics/<cell>/ for what the device showed" >&2
  exit 1
fi
exit "$index_status"
