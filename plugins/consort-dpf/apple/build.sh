#!/bin/bash
# Consort on Apple platforms, in one go (apple/CMakeLists.txt does the work).
#
#   apple/build.sh                macOS: CLAP, VST3, AUv2, installed in ~/Library/Audio/Plug-Ins,
#                                 and Consort.app, built in build-mac/
#   apple/build.sh --no-install   macOS, built only (build-mac/)
#   apple/build.sh --ios          iPadOS: the app with its AUv3, signed, installed on the iPad
#
# For --ios: IOS_TEAM (or CONSORT_IOS_TEAM), the Apple team that signs it, and
# IPAD, the iPad's name or UDID (xcrun devicectl list devices); without IPAD,
# or with --no-install, the app is built only (build-ios/Release-iphoneos).
# enkerli-juce's tools/suite-build runs this for `consort`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL=1; IOS=0
for a in "$@"; do
  case "$a" in
    --no-install) INSTALL=0 ;;
    --ios) IOS=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
die() { echo "FAIL: $*" >&2; exit 1; }

[ -f "$ROOT/dpf/distrho/DistrhoPluginMain.cpp" ] || git -C "$ROOT/../.." submodule update --init --recursive plugins/consort-dpf/dpf
[ -f "$ROOT/../enkerli-dpf/apple/EnkerliDpf.cmake" ] || git -C "$ROOT/../.." submodule update --init plugins/enkerli-dpf

if [ $IOS = 0 ]; then
  B="$ROOT/build-mac"; mkdir -p "$B"
  echo "== Consort for macOS"
  cmake -S "$ROOT/apple" -B "$B" -DCMAKE_BUILD_TYPE=Release -DCONSORT_INSTALL=$([ $INSTALL = 1 ] && echo ON || echo OFF) \
        > "$B/configure.log" 2>&1 || die "configure failed (see $B/configure.log)"
  cmake --build "$B" --config Release -j "$(sysctl -n hw.ncpu)" > "$B/build.log" 2>&1 || die "build failed (see $B/build.log)"
  # The AUv2 just changed: have macOS look at it again.
  if [ $INSTALL = 1 ]; then
    killall -9 AudioComponentRegistrar 2>/dev/null || true
    echo "  installed Consort.clap, Consort.vst3, Consort.component"
  fi
  APP="$(find "$B" -maxdepth 3 -name Consort.app -not -path '*/CMakeFiles/*' | head -1)"
  [ -n "$APP" ] && echo "  built $APP (copy it to /Applications to keep it)"
  exit 0
fi

TEAM="${IOS_TEAM:-${CONSORT_IOS_TEAM:-}}"
[ -n "$TEAM" ] || die "--ios needs IOS_TEAM (the Apple team that signs the app)"
B="$ROOT/build-ios"; mkdir -p "$B"
echo "== Consort for iPadOS (team $TEAM)"
cmake -S "$ROOT/apple" -B "$B" -G Xcode -DCMAKE_SYSTEM_NAME=iOS -DCONSORT_IOS_TEAM="$TEAM" \
      > "$B/configure.log" 2>&1 || die "configure failed (see $B/configure.log)"
xcodebuild -project "$B/Consort.xcodeproj" -target consort_ios_host -configuration Release -sdk iphoneos \
           -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" > "$B/build.log" 2>&1 || die "xcodebuild failed (see $B/build.log)"
APP="$B/Release-iphoneos/Consort.app"
[ -d "$APP/PlugIns/Consort.appex" ] || die "no Consort.app with its AUv3 in $B/Release-iphoneos"
if [ $INSTALL = 1 ] && [ -n "${IPAD:-}" ]; then
  echo "  installing Consort.app on $IPAD"
  xcrun devicectl device install app --device "$IPAD" "$APP" 2>&1 | grep -E "App installed|rejecting|ERROR" || true
  xcrun devicectl device info apps --device "$IPAD" --bundle-id com.enkerli.arranger 2>/dev/null | grep -q com.enkerli.arranger \
    || die "Consort.app is not on $IPAD (an install signed by another team is the usual cause)"
else
  echo "  built: $APP"
fi
