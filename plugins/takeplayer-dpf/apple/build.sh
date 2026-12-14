#!/bin/bash
# TakePlayer on Apple platforms, in one go (apple/CMakeLists.txt does the work).
#
#   apple/build.sh                macOS: CLAP, VST3, AUv2, installed in ~/Library/Audio/Plug-Ins,
#                                 and TakePlayer.app, built in build-mac/
#   apple/build.sh --no-install   macOS, built only (build-mac/)
#   apple/build.sh --ios          iPadOS: the app with its AUv3, signed, installed on the iPad
#
# For --ios: IOS_TEAM (or TAKEPLAYER_IOS_TEAM), the Apple team that signs it, and
# IPAD, the iPad's name or UDID (xcrun devicectl list devices); without IPAD,
# or with --no-install, the app is built only (build-ios/Release-iphoneos).
# Needs Xcode and CMake 3.21 or later. The page (WebUI/index.html) is
# committed; rebuild it with node WebUI/build.mjs after changing page/ or
# docs/excerpts' player or library code. GloriArp's apple/build.sh, renamed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SUITE="$(cd "$ROOT/../.." && pwd)"
INSTALL=1; IOS=0
for a in "$@"; do
  case "$a" in
    --no-install) INSTALL=0 ;;
    --ios) IOS=1 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
die() { echo "FAIL: $*" >&2; exit 1; }

[ "$(uname)" = Darwin ] || die "this builds for the Mac and the iPad; on Linux, run make in plugins/takeplayer-dpf"
[ -f "$SUITE/plugins/consort-dpf/dpf/distrho/DistrhoPluginMain.cpp" ] \
  || git -C "$SUITE" submodule update --init --recursive plugins/consort-dpf/dpf
[ -f "$SUITE/plugins/enkerli-dpf/apple/EnkerliDpf.cmake" ] \
  || git -C "$SUITE" submodule update --init plugins/enkerli-dpf

if [ $IOS = 0 ]; then
  B="$ROOT/build-mac"; mkdir -p "$B"
  echo "== TakePlayer for macOS"
  cmake -S "$ROOT/apple" -B "$B" -DCMAKE_BUILD_TYPE=Release -DTAKEPLAYER_INSTALL=$([ $INSTALL = 1 ] && echo ON || echo OFF) \
        > "$B/configure.log" 2>&1 || die "configure failed (see $B/configure.log)"
  cmake --build "$B" --config Release -j "$(sysctl -n hw.ncpu)" > "$B/build.log" 2>&1 || die "build failed (see $B/build.log)"
  if [ $INSTALL = 1 ]; then
    # The AUv2 just changed: have macOS look at it again.
    killall -9 AudioComponentRegistrar 2>/dev/null || true
    echo "  installed TakePlayer.clap, TakePlayer.vst3, TakePlayer.component in ~/Library/Audio/Plug-Ins"
  else
    echo "  built in $B"
  fi
  APP="$(find "$B" -maxdepth 3 -name TakePlayer.app -not -path '*/CMakeFiles/*' | head -1)"
  [ -n "$APP" ] && echo "  built $APP (copy it to /Applications to keep it)"
  exit 0
fi

TEAM="${IOS_TEAM:-${TAKEPLAYER_IOS_TEAM:-}}"
[ -n "$TEAM" ] || die "--ios needs IOS_TEAM (the Apple team that signs the app)"
B="$ROOT/build-ios"; mkdir -p "$B"
echo "== TakePlayer for iPadOS (team $TEAM)"
cmake -S "$ROOT/apple" -B "$B" -G Xcode -DCMAKE_SYSTEM_NAME=iOS -DTAKEPLAYER_IOS_TEAM="$TEAM" \
      > "$B/configure.log" 2>&1 || die "configure failed (see $B/configure.log)"
xcodebuild -project "$B/TakePlayer.xcodeproj" -target takeplayer_ios_host -configuration Release -sdk iphoneos \
           -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" > "$B/build.log" 2>&1 || die "xcodebuild failed (see $B/build.log)"
APP="$B/Release-iphoneos/TakePlayer.app"
[ -d "$APP/PlugIns/TakePlayer.appex" ] || die "no TakePlayer.app with its AUv3 in $B/Release-iphoneos"
if [ $INSTALL = 1 ] && [ -n "${IPAD:-}" ]; then
  echo "  installing TakePlayer.app on $IPAD"
  xcrun devicectl device install app --device "$IPAD" "$APP" 2>&1 | grep -E "App installed|rejecting|ERROR" || true
  xcrun devicectl device info apps --device "$IPAD" --bundle-id com.enkerli.takeplayer 2>/dev/null | grep -q com.enkerli.takeplayer \
    || die "TakePlayer.app is not on $IPAD (an install signed by another team is the usual cause)"
else
  echo "  built: $APP"
fi
