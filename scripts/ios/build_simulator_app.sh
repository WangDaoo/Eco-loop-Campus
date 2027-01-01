#!/usr/bin/env bash
# Builds the Eco-loop Campus app for the iPhone simulator (macOS with Xcode and CocoaPods).
# Result: build/ios/EcoloopCampus-simulator.zip, unsigned, so it cannot run on a real iPhone.
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
mobile_dir="$repo_dir/ecoloop-campus-mobile/ecoloop-campus-mobile"
out_dir="$repo_dir/build/ios"
derived_dir="$out_dir/derived"
# Expo names the Xcode project after "name" in app.json, without spaces.
project_name="EcoloopCampus"
mkdir -p "$out_dir"

# These values are written into the JavaScript bundle. On a simulator "localhost" is the Mac itself.
# iOS allows plain http for local names, but not for every IP address, so use the name.
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://localhost:8000}"
export EXPO_PUBLIC_AI_MODE="${EXPO_PUBLIC_AI_MODE:-remote}"
export EXPO_NO_TELEMETRY=1
export LANG=en_US.UTF-8

cd "$mobile_dir"
echo "==> Install JavaScript packages"
npm ci --no-audit --no-fund

echo "==> Generate the Xcode project"
CI=1 npx expo prebuild --platform ios --no-install
# Xcode's own build steps do not always see the shell's PATH.
echo "export NODE_BINARY=$(command -v node)" > ios/.xcode.env.local

echo "==> Install the native libraries"
(cd ios && pod install) 2>&1 | tee "$out_dir/pod-install.log"

echo "==> Build"
xcodebuild \
  -workspace "ios/$project_name.xcworkspace" \
  -scheme "$project_name" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$derived_dir" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=NO COMPILER_INDEX_STORE_ENABLE=NO \
  build > "$out_dir/xcodebuild.log" 2>&1 &
build_pid=$!
while kill -0 "$build_pid" 2>/dev/null; do
  sleep 30
  echo "    $(date +%H:%M:%S) $(grep -c '^CompileC\|^SwiftCompile\|^CompileSwift ' "$out_dir/xcodebuild.log" || true) files compiled"
done
if ! wait "$build_pid"; then
  echo "==> The build failed. Errors:"
  grep -n -B2 -A6 'error: \|\*\* BUILD FAILED' "$out_dir/xcodebuild.log" | head -150
  exit 1
fi

app="$derived_dir/Build/Products/Release-iphonesimulator/$project_name.app"
test -f "$app/main.jsbundle" || { echo "The app has no JavaScript bundle: $app"; exit 1; }
rm -f "$out_dir/$project_name-simulator.zip"
ditto -c -k --keepParent "$app" "$out_dir/$project_name-simulator.zip"
echo "==> Done: $(du -h "$out_dir/$project_name-simulator.zip" | cut -f1) $out_dir/$project_name-simulator.zip"
