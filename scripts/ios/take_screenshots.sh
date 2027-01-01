#!/usr/bin/env bash
# Installs the simulator build on one iPhone model, walks through the app and saves screenshots.
# Needs: start_backend.sh has run, Maestro is on the PATH, build/ios has the app archive.
# Usage: take_screenshots.sh "iPhone 16 Pro" "18.5"
set -euo pipefail

device_type="${1:-iPhone 16 Pro}"
ios_version="${2:-18.5}"
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
work_dir="${ECOLOOP_WORK_DIR:-/tmp/ecoloop-work}"
archive="$repo_dir/build/ios/EcoloopCampus-simulator.zip"
out_dir="$repo_dir/build/ios/screenshots"
app_id="com.ecoloopcampus.mobile"
device_name="Ecoloop test"

rm -rf "$out_dir" "$work_dir/app"
mkdir -p "$out_dir" "$work_dir/app" "$work_dir/maestro"

echo "==> Start $device_type on iOS $ios_version"
xcrun simctl delete "$device_name" 2>/dev/null || true
runtime="com.apple.CoreSimulator.SimRuntime.iOS-${ios_version//./-}"
udid="$(xcrun simctl create "$device_name" "$device_type" "$runtime")"
xcrun simctl bootstatus "$udid" -b > /dev/null
xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 \
  --wifiBars 3 --cellularBars 4 || true

ditto -x -k "$archive" "$work_dir/app"
xcrun simctl install "$udid" "$work_dir/app/EcoloopCampus.app"
# The submit flow picks the newest photo in the library.
xcrun simctl addmedia "$udid" "$repo_dir/model_training/dataset/plastic/plastic_100.jpg"

echo "==> Walk through the app"
# Maestro's helper app needs minutes to start on a fresh simulator when the computer is slow.
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
run_flows() {
  maestro --device "$udid" test \
    --test-output-dir "$work_dir/maestro" \
    --env STUDENT_EMAIL=10123001@utehy.edu.vn \
    --env VOLUNTEER_EMAIL=nam.tranhai@utehy.edu.vn \
    --env DEMO_PASSWORD="$(cat "$work_dir/demo-password")" \
    "$repo_dir/scripts/ios/flows"
}
status=0
run_flows || status=$?
if [ "$status" -ne 0 ] && [ -z "$(find "$work_dir/maestro" -name '*.png' | head -1)" ]; then
  echo "==> Maestro stopped before the first picture, so try once more"
  status=0
  run_flows || status=$?
fi

# Keep the pictures even when a flow fails: they show where it stopped.
find "$work_dir/maestro" -type f -name '*.png' -exec cp {} "$out_dir/" \;
xcrun simctl io "$udid" screenshot "$out_dir/zz-last-screen.png" > /dev/null 2>&1 || true
xcrun simctl spawn "$udid" log show --last 30m --style compact \
  --predicate 'process == "EcoloopCampus" AND messageType >= error' > "$work_dir/logs/app-errors.log" 2>/dev/null || true
find "$HOME/Library/Logs/DiagnosticReports" -name 'EcoloopCampus*' -exec cp {} "$work_dir/logs/" \; 2>/dev/null || true
echo "==> $(find "$out_dir" -name '*.png' | wc -l | tr -d ' ') pictures in $out_dir"
xcrun simctl shutdown "$udid" || true
exit "$status"
