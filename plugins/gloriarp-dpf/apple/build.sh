#!/bin/bash
# GloriArp on the Mac, in one go (apple/CMakeLists.txt does the work).
#
#   apple/build.sh                CLAP, VST3, AUv2, installed in ~/Library/Audio/Plug-Ins
#   apple/build.sh --no-install   built only (build-mac/)
#
# Needs Xcode's command-line tools and CMake 3.21 or later. The page
# (WebUI/index.html) is committed; rebuild it with node WebUI/build.mjs after
# changing page/ or packages/learner.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SUITE="$(cd "$ROOT/../.." && pwd)"
INSTALL=1
for a in "$@"; do
  case "$a" in
    --no-install) INSTALL=0 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
die() { echo "FAIL: $*" >&2; exit 1; }

[ "$(uname)" = Darwin ] || die "this builds the Mac plug-ins; on Linux, run make in plugins/gloriarp-dpf"
[ -f "$SUITE/plugins/consort-dpf/dpf/distrho/DistrhoPluginMain.cpp" ] \
  || git -C "$SUITE" submodule update --init --recursive plugins/consort-dpf/dpf

B="$ROOT/build-mac"; mkdir -p "$B"
echo "== GloriArp for macOS"
cmake -S "$ROOT/apple" -B "$B" -DCMAKE_BUILD_TYPE=Release -DGLORIARP_INSTALL=$([ $INSTALL = 1 ] && echo ON || echo OFF) \
      > "$B/configure.log" 2>&1 || die "configure failed (see $B/configure.log)"
cmake --build "$B" --config Release -j "$(sysctl -n hw.ncpu)" > "$B/build.log" 2>&1 || die "build failed (see $B/build.log)"
if [ $INSTALL = 1 ]; then
  # The AUv2 just changed: have macOS look at it again.
  killall -9 AudioComponentRegistrar 2>/dev/null || true
  echo "  installed GloriArp.clap, GloriArp.vst3, GloriArp.component in ~/Library/Audio/Plug-Ins"
else
  echo "  built in $B"
fi
