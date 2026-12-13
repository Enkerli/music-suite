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

Keep is the web version's for now: in the plugin, the C++ engine plays the
notes, and the page doesn't see them.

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
MIDI and zip writers, the library items) with `keep.test.js`; `main.jsx` feeds
it and draws the button. The MIDI and zip writers are the same as Twirl's
Keep until the suite has one shared copy.
