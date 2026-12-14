# Suite backlog

*Started 2026-12-14. Ideas Alex wants on the list, in Alex's own words, before
anyone has planned them. Each item says which suite pieces it touches and what
already exists that it can build on. Where an item ends up living (one piece,
or shared across the suite through the library and `@enkerli/theory`) is not
decided yet.*

**How to keep it.** Add an idea here with the date and Alex's wording as its
name. Give it a row in [STATUS.md](STATUS.md) §4 too, so the ledger stays the
one place for status. When an idea gets a plan or a brief, link it from the
item and change its row in STATUS.md; don't repeat the status here.

"Musicker" means anyone taking part in music, as everywhere in the suite.

---

## Added 2026-12-14

### 1. Grid pads: layout, PC number, colour coding, microtuning

Pads on a grid (a controller, or a page) set up as a whole: where each pad
sits, which program change number it sends, what colour it shows, and how
it's tuned.

- **Related pieces:** PitchFold's chord pads (`ChordPadBank` in the PitchFold
  repo; web port `apps/pitchfold/engine/pads.js`); PCS Pads
  (`examples/pcs-pads`, the stand-in for any eight-pad device, see
  [SETUPS.md](SETUPS.md)); Exquisite Fingerings (`apps/exquisite-fingerings`,
  the Exquis hex grid and its highlighting); the Take Player's Exquis layout
  view (branch `take-player/play-kept-takes`).
- **Earlier work:** [HARDWARE_REPURPOSING.md](HARDWARE_REPURPOSING.md) §5.1 and
  §12 (pads that pick a pitch-class set, the BrainBud program change test,
  NRPN as a compact form); `packages/theory/src/pcsSelect.ts`;
  [CONTROL_PLANE.md](CONTROL_PLANE.md) for any CC or NRPN numbers.
  Microtuning: [TUNING.md](TUNING.md) and [INTONATION.md](INTONATION.md);
  voicings already accept fractional notes (`packages/theory/src/voicing.ts`).
- **Open question:** a grid layout is a natural library item (a
  `controller-profile` or `control-map`, see `KINDS` in
  `packages/library/src/index.ts`), which would also tie it to Manifold's
  controller profiles.

### 2. Didactic on drop-2 and other voicings

A teaching piece on drop-2 and other voicings: hear them, see them, play them.

- **Related pieces:** ProgGenie (voicing shapes `drop2`, `drop3`, rootless in
  `packages/proggen/src/generate.js`); Consort (voicing choices in
  [ARRANGE.md](ARRANGE.md) and [ARRANGING_SPEC.md](ARRANGING_SPEC.md));
  Chord Dictionary; Exquisite Fingerings (shapes on the Exquis grid).
- **Earlier work:** `drop()` and the other primitives in
  `packages/theory/src/voicing.ts`; voice leading in `voiceLeading.ts`;
  examples in [ARRANGING_EXAMPLES.md](ARRANGING_EXAMPLES.md) and
  [SPICES.md](SPICES.md). Alex's older claude.ai project on Plugdata patching
  may hold earlier voicing work (look there; nothing copied yet).
- **Fits:** the "Theory" modules in [PLAN_2027.md](PLAN_2027.md) (small lenses
  on one idea each, for MTILT workshops).

### 3. Chord library in shared library (equivalent chords/inversions, etc.)

Chords as items in the shared suite library, with what links them: equivalent
chords, inversions, and similar relations.

- **Related pieces:** Chord Dictionary (`apps/chord-dictionary`, which already
  finds equivalents and named inversions: `findEquivalents` in `App.jsx`, and
  Forte numbers in `forte.js`); PickPCS; `@enkerli/theory` (`chords.ts`,
  `chordSymbol.ts`, `chordDetect.ts`, `pcs.ts`).
- **Earlier work:** the library's content model ([LIBRARY_SPEC.md](LIBRARY_SPEC.md),
  `KINDS` in `packages/library/src/index.ts`) has no chord or scale kind yet.
  Alex's older claude.ai project "Chord/Scale Dictionary Artefact" may hold
  earlier work (look there; nothing copied yet).

### 4. Scale library, with modes

Scales as library items, each with its modes.

- **Related pieces:** PickPCS (scale families and their chordal subsets);
  PitchFold (works from a scale and pads); GloriArp, Consort and ProgGenie as
  readers; the FM-1 (mvane yard) as a device that receives scales.
- **Earlier work:** `packages/theory/src/pcsSelect.ts` (relative and parallel
  modes, transposition, neo-Riemannian moves); `chordScale.ts` (chord-scale
  choice); the protocol's `scale` message (any 12-bit mask), described in
  [HARDWARE_REPURPOSING.md](HARDWARE_REPURPOSING.md) §12.2. Pairs with item 3:
  same envelope, same library, likely one design.

### 5. Prepping setlists and chordpads and scale lists for modulation/transposition

Getting ready for a performance: lists of setlist entries, chord pads and
scales, prepared so a musicker can modulate or transpose as they go.

- **Related pieces:** PitchFold's pads; PCS Pads; GloriArp and Consort as the
  pieces that follow the chosen chord or scale; foot control
  ([SETUPS.md](SETUPS.md) row 6, cued chords and PCS from the FCB1010).
- **Earlier work:** `Setlist` and `setlistStep` in
  `packages/theory/src/pcsSelect.ts` (a setlist as an ordered list of cued
  states); cueing on the beat, bar or loop in
  [HARDWARE_REPURPOSING.md](HARDWARE_REPURPOSING.md) §12.2;
  `packages/theory/src/modulation.ts` and `keyAreas.ts`.
- **Depends on:** items 1, 3 and 4 for what a list holds.

### 6. Prepared chord progs

Chord progressions prepared ahead, ready to call up and play.

- **Related pieces:** ProgGenie (generates and saves progressions); MIDIcurator
  (annotates them); Consort (arranges them); Twirl (bar notation, abc tunes);
  mvane yard (ProgGenie on the device, [PLAN_2026-12.md](PLAN_2026-12.md)
  row 4).
- **Earlier work:** the shared Leadsheet / Progression type
  (`packages/theory/src/leadsheet.ts`, SMF round-trip in `@enkerli/midi`);
  the library's `progression` kind; "MIDIcurator writes the shared folder,
  then ProgGenie saves progressions there" is under way (STATUS.md §3).
  Alex's older claude.ai project "Jazz Chord Progressions" may hold earlier
  work (look there; nothing copied yet).
- **Overlap:** the ProgGenie saving work above.

### 7. Leadsheets as takes

A leadsheet stored and played as a take, so it sits beside played takes in the
library and the Take Player.

- **Related pieces:** the Take Player (`plugins/takeplayer-dpf`); every piece
  that keeps takes (GloriArp, Vane, Twirl, Serpe); Consort and Twirl as
  leadsheet readers (MusicXML, abc).
- **Earlier work:** the take format, LIBRARY_SPEC §8 `mtilt-take` (on branch
  `take-player/play-kept-takes`, not on main yet); the Leadsheet type in
  `packages/theory/src/leadsheet.ts`; `packages/musicxml` and `packages/abc`;
  the chord lane in the Take Player.
- **Overlap:** the takes workstream in
  [handoff/STATE_OF_PLAY.md](handoff/STATE_OF_PLAY.md) and group takes
  ([handoff/GROUP_TAKES.md](handoff/GROUP_TAKES.md)). Best started after the
  takes branch merges.
