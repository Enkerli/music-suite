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
`--variation` (0–1) how much each bar may drop, borrow or nudge hits,
`--wander` (0–1) how often it leaves the order the bars were heard in, and
`--no-anticipate` keeps a pushed last-sixteenth hit on the current chord.

A take learned from one long performance has almost one successor per bar,
so at `--wander 0` it plays the performance back nearly in order; the
default (0.25) leaves that order a bar in four, and the plugin's default
(0.5) every other bar.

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
- **Live input** (`live.ts`): `LiveSession` keeps one learner per mode and
  learns a bar at a time (`learnBar`), as the plugin captures them: notes in
  quarter notes from the bar's start, plus any notes on a chord channel.
  Consecutive bars link into one phrase; a session saves (`state()`) and
  resumes. `take()` returns a loop for the host to schedule, over typed
  chords or over the chords that came in (`followedProgression`).
- **Other formats**: anything the suite already turns into notes plugs in
  through `clipFromNotes` — MusicXML (`@enkerli/musicxml`), ABC (`@enkerli/abc`),
  Synthesizer V `.svp` (the midi package's reader). PDF and audio would need a
  transcription step first and are left for later.

## The plugin (DPF)

[`plugins/gloriarp-dpf`](../../plugins/gloriarp-dpf) (the GloriArp plugin, called Learner until 2026-12-12) is this engine as a MIDI
plug-in, on Consort's DPF. The native side captures incoming MIDI bar by bar
under the host's transport and loops the current take; the page runs
`LiveSession` to learn the bars and make the takes. See its README.

## In GloriArp

`gloriarp.ts` turns a comping, bass or melody model into a GloriArp style
model (`@enkerli/accompaniment`'s StyleModel): every bar it heard becomes a
one-bar take, folded into per-slot statistics against the chord it heard
most (bars over other chords are moved onto it, function by function).
GloriArp then samples a fresh bar from those statistics on each pass, so
the feel stays and the bars recombine. MIDIcurator imports Learner files
this way, and the CLI writes the file:

```sh
$L gloriarp funkastic.json -o funkastic.style-model.json
msuite accompany --source funkastic.style-model.json --progression "Dm7 | G7 | Cmaj7 | A7" --pass 1
```

Drum models stay models: GloriArp styles are for pitched parts.

## Shaping a replay or a style take

The two sources that play through GloriArp's engine, the bars just heard
(`replay.ts`) and a style (`style.ts`), also take GloriArp's shaping
controls (`shaping.ts`). Each is off unless given, so a take without them is
the same as before.

| option | does |
|--------|------|
| `rhythm` | a UPI rhythm (`E(3,8)`, `10010010`) to play the notes on, in place of the rhythm heard. The pattern spans the phrase once (over two bars, `E(3,8)` steps in quarters). `rhythmProblem` says why one can't be read |
| `pocket` | 0–1, push and pull in time, with dynamics, apart from the variety (a style's default stays half its variety; a replay's, none) |
| `gate` | `staccato`, `tenuto`, `legato` or `mixed` (each note its own); `as-played` keeps the lengths heard |
| `slide` | 0–1, how many joined steps of a line glide into the next note; each note then carries `glide` (ms, 0 for none), which the plugin sends as MIDI portamento (CC65, CC5) before the note |

A slide needs a slur: two notes in one line, connected and a few semitones
apart, so a bass or melody line slides and a struck chord never does. Drum
replays take none of these.

## In the suite library

`library.ts` turns what Learner keeps into suite library items
(`docs/LIBRARY_SPEC.md`), each with a name and facets to find it by:

- a model: kind `style-model`, format `enkerli.learner`, the model as the
  payload (`wrapLearnerModel`; `defaultModelName` gives "Comping 2026-12-12
  08:54"; `uniqueName` adds " 2", " 3" so nothing is replaced);
- a GloriArp style: kind `style-model`, format `gloriarp-style-model`, the
  StyleModel verbatim (`wrapGloriArpStyle`);
- a take: kind `clip`, format `learner-take`, the notes, a base64 SMF, the
  chords and how it was made (`wrapLearnerTake`; `nextTakeName` gives "Funk
  vamp take 1", "… take 2").

A style or take can point back to its model (`fromModel` → `provenance.derivedFrom`).
`readModelText` reads a model item or a bare model; `learnerSaveKind` says which
of the three an item is. The plugin's role in the suite is in `docs/GLORIARP.md`.

## Privacy

A model holds the gestures of the clips it heard. It is marked `localOnly` (in the library: license `NOASSERTION`, facet `localOnly`);
keep it next to its corpus and don't ship it with the suite.
