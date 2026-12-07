#!/bin/sh
# The examples, made again: each lead sheet through `msuite arrange`, as MusicXML and MIDI.
# Run from the repository root after `npm install` (which builds the packages):
#   sh examples/arrangements/make.sh
set -e
cd "$(dirname "$0")"
MSUITE="node ../../packages/cli/dist/cli.js"
CREDIT="Tune and lead sheet: public domain, from OpenEWLD (the Wikifonia archive). Arrangement: msuite arrange, CC0."
run() { # leadsheet section stem bpm
  $MSUITE arrange --leadsheet "leadsheets/$1.mxl" --section "$2" --bpm "$4" \
    --musicxml "$3.musicxml" -o "$3.mid" --trace "$3.trace.json" --credit "$CREDIT"
}
run sweet-georgia-brown        sax-soli   sweet-georgia-brown.sax-soli          180
run let-me-call-you-sweetheart barbershop let-me-call-you-sweetheart.barbershop 96
run o-sacred-head              satb       o-sacred-head.satb                    66
run shenandoah                 satb       shenandoah.satb                       72
