#!/usr/bin/env bash
# Runs the full Appium suite on every emulator of the matrix, one at a time.
#
# For each AVD: boot (clean, no snapshot) -> wait for Android -> run tests -> shut down.
# Results: reports/<AVD>/results-*.xml (JUnit) and reports/<AVD>.log (console).
#
# Usage:  bash scripts/run-matrix.sh [AVD ...]
# Default AVDs are the three of the evaluation matrix.
# NOTE: any running emulator is shut down first, so each run starts from a clean state.
#
# GPU_MODE (default "host"): the emulator GPU backend. The API 37 image defaults to SwiftShader
# (software rendering, "auto" mode), which made the same suite ~6.5x slower and crashed the WebView
# renderer once (BUG-019). "host" uses the Mac GPU. Override with GPU_MODE=swiftshader_indirect to
# reproduce the slow configuration.

set -uo pipefail

: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
export ANDROID_HOME
export JAVA_HOME="${JAVA_HOME:-$(/usr/libexec/java_home -v 21)}"

ADB="$ANDROID_HOME/platform-tools/adb"
EMULATOR="$ANDROID_HOME/emulator/emulator"
PORT=5554
SERIAL="emulator-$PORT"
E2E_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPORTS="$E2E_DIR/reports"

if [ "$#" -gt 0 ]; then
  AVDS=("$@")
else
  AVDS=("Pixel_3a_API_29" "Pixel_7_API_34" "Pixel_10_Pro")
fi

stop_all_emulators() {
  for serial in $("$ADB" devices | awk '/^emulator-/{print $1}'); do
    "$ADB" -s "$serial" emu kill >/dev/null 2>&1 || true
  done
  while "$ADB" devices | grep -q '^emulator-'; do sleep 2; done
}

wait_for_boot() {
  "$ADB" -s "$SERIAL" wait-for-device
  until [ "$("$ADB" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
    sleep 3
  done
  # Unlock the screen and give system services a moment to settle.
  "$ADB" -s "$SERIAL" shell input keyevent 82 >/dev/null 2>&1 || true
  sleep 10
}

mkdir -p "$REPORTS"
SUMMARY="$REPORTS/summary.txt"
# Appended (not truncated) so single-AVD reruns keep earlier lines.
echo "# $(date '+%F %T') gpu=${GPU_MODE:-host}" >> "$SUMMARY"

stop_all_emulators

for avd in "${AVDS[@]}"; do
  echo "=== $avd ==="
  rm -rf "${REPORTS:?}/$avd"

  "$EMULATOR" -avd "$avd" -port "$PORT" -gpu "${GPU_MODE:-host}" -no-snapshot -no-boot-anim -no-audio >/dev/null 2>&1 &
  wait_for_boot

  android=$("$ADB" -s "$SERIAL" shell getprop ro.build.version.release | tr -d '\r')
  sdk=$("$ADB" -s "$SERIAL" shell getprop ro.build.version.sdk | tr -d '\r')
  webview=$("$ADB" -s "$SERIAL" shell dumpsys webviewupdate 2>/dev/null \
    | awk -F'[()]' '/Current WebView package/{print $4}' | tr -d '\r')

  # Warnings and above of the whole device (ANRs, crashes, low-memory kills) for post-mortems.
  "$ADB" -s "$SERIAL" logcat -c >/dev/null 2>&1 || true
  "$ADB" -s "$SERIAL" logcat -b all -v threadtime '*:W' > "$REPORTS/$avd.logcat.txt" 2>/dev/null &
  LOGCAT_PID=$!

  start=$(date +%s)
  (cd "$E2E_DIR" && DEVICE_NAME="$avd" UDID="$SERIAL" npx wdio run ./wdio.conf.ts) \
    > "$REPORTS/$avd.log" 2>&1
  status=$?
  duration=$(( $(date +%s) - start ))
  kill "$LOGCAT_PID" >/dev/null 2>&1 || true
  wait "$LOGCAT_PID" 2>/dev/null || true
  anrs=$(grep -c 'ANR in' "$REPORTS/$avd.logcat.txt" || true)

  passed=$(grep -c '✓' "$REPORTS/$avd.log" || true)
  failed=$(grep -c '✖' "$REPORTS/$avd.log" || true)
  # Skipped (pending) tests are printed by the spec reporter as "- <title>".
  skipped=$(grep -cE '^\[[^]]+\] +- ' "$REPORTS/$avd.log" || true)
  result=$([ "$status" -eq 0 ] && echo PASS || echo FAIL)

  line="$avd | Android $android (API $sdk) | WebView $webview | $passed passed | $failed failed | $skipped skipped | ${duration}s | ANR $anrs | $result"
  echo "$line" | tee -a "$SUMMARY"

  "$ADB" -s "$SERIAL" emu kill >/dev/null 2>&1 || true
  while "$ADB" devices | grep -q "^$SERIAL"; do sleep 2; done
done

echo
echo "Summary written to $SUMMARY"
cat "$SUMMARY"
