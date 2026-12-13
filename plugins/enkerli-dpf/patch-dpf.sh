#!/bin/sh
# enkerli-dpf: apply our DPF fixes (patches/) to a DPF checkout, once.
#
#   plugins/enkerli-dpf/patch-dpf.sh <dpf-dir>
#
# Each patch is applied unless it is already in (checked by applying it in
# reverse), so this is safe to run before every build. The patches are for
# DPF's develop branch at the pin our plugins use, until they are upstream:
#   0001  outside macOS, a host handing over the .clap file's path (Bitwig)
#         still finds the bundle (and its resources/) around it
#   0002  the web view's child process exits cleanly on SIGTERM, without
#         calling into Qt or GTK from a signal handler
#   0003  the web view takes keyboard focus when its page is clicked (X11)
#   0004  the CLAP idle keeps running while a host hides the window, so a
#         page's clock or sequencer goes on and its messages are collected
# The comments inside each patch say more. Used by the Makefiles of
# Consort and GloriArp (music-suite) and Twirl (twirl-dpf).
set -eu
[ $# -eq 1 ] || { echo "usage: $0 <dpf-dir>" >&2; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
DPF="$(cd "$1" && pwd)"
for p in "$HERE"/patches/*.patch; do
  if git -C "$DPF" apply --reverse --check "$p" 2>/dev/null; then :; else
    echo "applying $(basename "$p")"
    git -C "$DPF" apply "$p"
  fi
done
