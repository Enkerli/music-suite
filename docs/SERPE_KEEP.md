# Keep in Serpe (2026-12-13, draft)

Serpe keeps what it just played, with no record button, as every suite piece
does in the retroactive takes plan. The take is an `mtilt-take` (LIBRARY_SPEC
§8, on the `take-player/*` branches), so the Take Player opens it like any
other.

## Using it

**Keep** sits beside Play and Stop, with a choice of how far back it reaches:
since the last pattern change (the default), the last 4, 8 or 16 bars, since
Play, or everything Serpe remembers (two minutes). A page can't write in
`~/Music/MTILT` or the suite library folder, so Keep hands over one zip, as
Twirl's Keep does:

- `Takes/Serpe/<date> Take n/` goes in `~/Music/MTILT`;
- `Library/items/*.json` goes in the suite library folder's `items/`.

In the plugin (AU, VST3), Keep writes the take itself, with no zip: the take
goes in `~/Music/MTILT/Takes/Serpe/` and its items in the suite library
folder, and the toast's **Show** opens the take's folder in the Finder.

## In the plugin

The C++ engine plays the notes, so the engine remembers them: each note-on it
plays (mono and every poly lane) goes into a lock-free memory on the audio
thread, with the time it sounded, its lane, note, channel, velocity, accent
and length (`Source/Takes/HitMemory.h` in rhythm_pattern_explorer). The memory
is a log nothing in the engine reads, so it stays clear of the plugin's
derived-indices rules.

When Keep is pressed the page asks for the last two minutes (`keepAsk`), lines
the engine's clock up with its own (`engine/keep-host.js`), adds the patterns
it put on stage and the taps it was given, and builds the take with the same
`keepTake` as the web version. It sends the files back (`keepWrite`, base64),
and `Source/Takes/TakeWriter.h` writes them: only the names `keepTake` makes,
in a take folder that must be new, with library items that never replace a
file. The item's `payload.folder` is written in full there (the web version's
`~/Music/...` is only a page's best guess). `keepWritten` answers with the
folder, and `keepReveal` shows it.

"Since Play" follows the plugin's transport, the host's or Serpe's own.

## What a Serpe take holds

| Lane | Kind | Where |
|---|---|---|
| one per lane that played (`Pattern` in mono Serpe, the lane's label in poly) | `notes` | a track of `take.mid`, on the notes and channels Serpe sent |
| Your taps: every tap given to Tap it in (pad, keys, MIDI notes) | `notes` | a track of `take.mid`, channel 15, side stick (37) or the MIDI note tapped |
| Patterns: each pattern as it went on stage | `markers` | `take.mid` markers, `Pattern: <UPI>` (the prefix keeps `E(3,8)` from reading as an E chord) |
| Patterns as played | `seed` | `state/patterns.json` |

Every notes lane says `role: "drums"`, since Serpe's notes pick General MIDI
drums whatever channel they go out on: the Take Player shows them in boxes
(TUBS) and sounds them as drums.

A pattern goes on stage however it got there: typed, generated, tapped in,
a scene, a progressive step. Tempo changes are kept in `take.mid` too.

`state/patterns.json` (`format: "serpe-take-patterns"`, `formatVersion: 1`)
lists each pattern with `at` and `seconds` (when it went on stage and for how
long, from the take's start), `upi`, `label`, `tempo`, `group`, `swing`, and
what Serpe reads in it: `family`, `readings`, `feet`, `layers` (the same
reading as Serpe's pattern library, `library-facets.js`). Serpe's own pattern
list keeps only the UPI; this keeps what a take needs to be played and learnt
from.

## In the suite library

- The take: `kind: "clip"`, `format: "mtilt-take"`, `app: "serpe"`. Facets as
  §8 lists them, plus `patterns` (how many), `families`, `readings` and `taps`.
  `payload.patterns` lists the ids of its pattern items.
- One item per distinct pattern: `kind: "pattern"`, `format: "upi"`, payload
  `{ upi, label, tempo, group, swing }`, facets `family`, `readings`, `feet`,
  `layers`, `tempo`, `seconds` (how long it played in the take), `fromTake`,
  and `provenance.derivedFrom: [{ id: <take>, role: "played-in-take" }]`.

So the library can learn from the patterns themselves as well as from the
takes they were played in.

## Code

`apps/serpe/engine/keep.js` (pure: the memory, how far back, the take, the
MIDI and zip writers, the library items) with `keep.test.js`;
`engine/keep-host.js` (the plugin's hits on the page's clock, the files in
base64) with `keep-host.test.js`; `juce-bridge.js` for the four bridge events;
`main.jsx` feeds it and draws the button. In rhythm_pattern_explorer:
`Source/Takes/HitMemory.h`, `Source/Takes/TakeWriter.h`, their test app
`Source/Tests/KeepTests.cpp` (run after every build), and the hooks in
`PluginProcessor.cpp` and `SerpeEditor.cpp`. The MIDI and zip writers are the same as Twirl's
Keep until the suite has one shared copy.
