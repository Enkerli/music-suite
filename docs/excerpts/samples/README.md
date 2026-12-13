# A sample take

One take in the `mtilt-take` format (docs/LIBRARY_SPEC.md §8), as Twirl would
keep it: two rings of notes, 4 bars at 120 BPM, nothing else. It has no
breath, no expression and no audio, so the Take Player shows no lane for
them.

- `Library/items/twirl-two-rings.json` is the item the library would hold.
- `Takes/Twirl/2026-12-13 18-30-00 Two rings/` is the take's own folder:
  `take.json` (the manifest) and `take.mid` (a track per ring).

To play it in the Take Player (lab.html, "Your takes in the suite library"):
open `Library` as the library folder, choose "Twirl, Two rings", then open
`Takes` when the player asks for the takes folder.

## Cushion's sound, added by hand

The take's folder also holds what Cushion adds when it answers a keep call
(LIBRARY_SPEC §8.1): `lanes/cushion.json`, `cushion-dry.wav` and
`cushion-wet.wav`. These are made up, not recorded: the take's notes as
plain sines (the dry sound) and the same through a simple reverb, with a
2.5 s tail (the wet sound). `tools/player-kit/make-cushion-sample.py` made
them. In the player, each sound gets a lane with a Hear choice, so you can
switch between the sketch synth, Cushion's wet sound and the dry sound it
heard.

## A Serpe take

`Takes/Serpe/2026-12-13 23-00-00 Take 1/` and the three `serpe-sample-*.json`
items are what Serpe's Keep hands over (docs/SERPE_KEEP.md, on the
`serpe/keep-takes` branch), made by its own `keep.js` from a made-up
session: two bars of E(3,8) on the snare, then a bar of kick and hat
(`kick=E(3,8) / hat=E(5,8)`) on the drum channel, with three taps on the
pad. Only Serpe's reading of each pattern (its family and readings) is
written in by hand. `serpe-sample-01.json` is the take; the other two are
its patterns, each in the library on its own, pointing at the take.

In the player, the notes sound as drums and show in boxes (TUBS), each
pattern is marked when it went on stage, and the taps have their own row.
