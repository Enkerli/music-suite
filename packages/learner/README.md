# @enkerli/learner

An offline learner for MIDI patterns. Feed it bars of comping, bass, melody or
drums, and it remembers **how they move** (rhythm, push, velocity, length,
strum) separately from **what they play** (each note as a role in its chord).
Then it plays those gestures back over any chord progression.

MVP: nine Funkastic clips over E♭7 in, comping over a ii–V–I out.

```sh
npm run build-packages
L="node packages/learner/dist/cli.js"          # or: npx msuite-learner

$L learn funka --mode comping --chord Eb7 -o funkastic.json
$L inspect funkastic.json
$L generate funkastic.json --progression "Dm7 | G7 | Cmaj7 | A7" --seed 1 -o take.mid --trace
```

`--seed` picks a take, `--pass` moves to the next take of the same seed,
`--morph` (0–1) says how far a pass may stray from the previous one,
`--variation` (0–1) how much each bar may drop, borrow or nudge hits, and
`--no-anticipate` keeps a pushed last-sixteenth hit on the current chord.

## How it thinks

Each bar becomes a **cell**: a list of hits on grid steps (sixteenths in 4/4,
eighth-note triplets are detected as grid 3, 6/8 as grid 6). A hit keeps its
microtiming (how early or late it was played), its velocity, its length, its
strum spread, and its tones.

A tone is stored as a **function of the chord it was heard over**, not as a
pitch: `1 3 5 7` chord tones, `9 11 13` tensions (with ♭/♯), `→3(-2)` an
approach that leans into the 3rd from a whole step below, or `raw` for drums.
That is what lets an E♭7 riff become a Dm7 riff without guessing.

Generation chains cells (a weighted Markov walk over what followed what in the
source), varies them a little, and realizes each tone over the new chord:

| mode      | realization |
|-----------|-------------|
| `comping` | stacked hits are voiced as close to the source's hand position as voice leading allows; single notes (roots, thumps, ghost notes) move with the root, so a low root stays low |
| `bass`    | a line follows the source contour inside the model's register, folding back when it would leave it |
| `melody`  | same as bass, with the line anchored higher; tensions are natural (an 11 stays an 11) |
| `drums`   | replayed by instrument on channel 10; no progression needed |

Over a dominant, an altered 9 or 13 survives (a ♯9 stays a ♯9); over a major or
dominant chord, a stacked 11 becomes ♯11, while a passing 11 in a line stays
natural.

## Where the chords come from

Ingest looks for harmony in this order:

1. `--chord Eb7` (one chord for every file) or `--manifest chords.json`
   (`{ "default": "B♭7", "files": { "4.mid": "E♭9" } }`)
2. a `PROG` text event (what the suite's own exports write)
3. marker events (0x06) named like chords
4. per-bar chord detection from the notes themselves (raw input)

Drums skip all of this.

## Inputs, now and later

- **Files and folders** (`learn a.mid b.mid corpus/`): a corpus is just a folder,
  plus an optional manifest.
- **Live input**: `clipFromNotes(notes, source, { ticksPerBeat, meter, chords }, { mode })` and
  `new Learner(...).observe(clip)` learn one bar at a time, so a DAW track
  feeding the plugin can teach it while it plays. The same model can then be
  saved, reloaded and observed again.
- **Other formats**: anything the suite already turns into notes plugs in
  through `clipFromNotes` — MusicXML (`@enkerli/musicxml`), ABC (`@enkerli/abc`),
  Synthesizer V `.svp` (the midi package's reader). PDF and audio would need a
  transcription step first and are left for later.

## The plugin path (DPF)

The engine is plain TypeScript with no file or network access, so it runs
inside the plugin's web view the same way Consort's engine does. The native
DPF shell does two things: collect incoming MIDI per bar (the planned
MidiInputCollector) and hand it to `observe()`, and schedule the notes that
`generate()` returns against the host's transport (MidiClipScheduler). Chords
come from the host clip, a chord track, or detection, through the same
priority list as above.

## Privacy

A model holds the gestures of the clips it heard. It is marked `localOnly`;
keep it next to its corpus and don't ship it with the suite.
