# Expressive Consort: design note (2026-12-05)

Consort writes lines on a grid and plays them as written: eighth notes only, velocity 100 on
strong eighths and 88 elsewhere, every part as loud as the next, every onset on the tick. This
note says how they get played instead: where each piece lives, its controls, its defaults.
Nothing here claims to sound better: the page has an A/B switch (*Played* / *As written*) and
swing presets, so it can be judged by ear.

## Two layers

1. **What is written** changes only in the rhythm (`packages/melody`): cells built from figures,
   triplets among them. The arranger already voices any note it is given, on any tick, so tuplets
   are voiced like any other note.
2. **How it is played** is a separate, pure step after arranging (`packages/arrange/src/perform.ts`):
   the written parts in, played notes and controller curves out. The written notes are never
   changed, so MIDI and MusicXML downloads, the taste learning and the grid see the score;
   the preview and the plugin hear the performance. *As written* skips the step entirely and
   is exactly what Consort played before.

## Rhythm (`packages/melody/src/generate.ts`)

Option `rhythm`: `"eighths"` (the default in the engine, and what it did before; same seeds give the
same lines) or `"figures"`. A `"figures"` cell fills its bar beat by beat from a small vocabulary,
weighted by the density setting:

| figure | onsets in the beat | |
|---|---|---|
| quarter | 0 | |
| eighths | 0, ½ | |
| offbeat | ½ | an eighth rest, then the note |
| triplet | 0, ⅓, ⅔ | |
| triplet, middle left out | 0, ⅔ | |
| dotted | 0, ¾ | dotted eighth and sixteenth |
| sixteenths then eighth | 0, ¼, ½ | |
| eighth then sixteenths | 0, ½, ¾ | |
| quarter-note triplet | 0, ⅔, 1⅓ | over two beats |
| Charleston | 0, 1½ | over two beats |
| anticipation | ½ of the last beat | held over the next downbeat |

Cells keep their onsets in ticks of a 12-per-beat grid (`Cell.grid`), so the motive, its
sequences and fragments carry the figures intact. The page's Melody settings get **Rhythm:
straight eighths / figures (triplets, dotted, syncopations)**, default *figures*.

## Performance (`packages/arrange/src/perform.ts`)

`perform(parts, frames, options)` takes the parts (each `{ notes, lead?, channel }`) and returns
`{ notes, events }`: notes with fractional ticks, velocity and output channel, and controller events
(pitch bend, CC74, channel pressure) per channel, in ticks. It is deterministic for a seed.
Every piece below is its own exported function with its own tests.

| piece | what it does | control on the page | default |
|---|---|---|---|
| **Swing** | eighth pairs become long-short at a ratio: the offbeat eighth moves to r/(1+r) of the beat. Notes on the binary grid move (sixteenths proportionally); tuplets stay where they are. Ends move with the next onset. | slider 1–3 plus presets: straight, 1.5, 2:1, 2.5, 3 | 1 (straight) |
| **Lilt** | the swing moves from beat to beat, every part together (a correlated walk of the offbeat around its swing point), as singers' lilt does | 0–100% (100% ≈ ±6% of the beat) | 0 |
| **Tempo drift** | the tempo breathes, a percent or so from bar to bar, every part together; the offset is pulled back each bar, so it stays within ±80 ms of the set tempo (and of a host's grid) | 0–100% (100% = the turlutte singers' drift) | 0 |
| **Strong-beat accents** | velocity follows metric weight: bar downbeat > beat 3 > beats 2 and 4 > offbeat eighths > the rest | 0–100% | 50% |
| **Jazz accents** | on the lead line: its top notes (a peak above both neighbours), syncopations (an offbeat note held across the next beat), the first note after a rest; offbeat notes lower than both neighbours in a run of short notes are ghosted. Every part follows the lead's accent at that onset, as a section phrases together. | 0–100% | 40% |
| **Blend** | the lead forward, the inner voices beneath it, the bottom voice in between (it carries the harmony's floor) | 0–100% | 50% |
| **Humanize: timing** | Serpe's microtiming model (`@enkerli/upi` microtiming.js): a correlated, mean-reverting walk per onset, anchored by metric weight (downbeats pinned hardest, offbeats float), never cumulative. On top: the phrase leans (pushes a little at its start, lays back at its end), and each player other than the lead is off the others by a few milliseconds. | 0–100% (100% ≈ ±25 ms) | 35% |
| **Humanize: dynamics** | an arc per phrase (up to its high point, down after it) and a slow walk of the same kind | 0–100% | 40% |
| **Vibrato** | pitch bend: a shaped curve, not an LFO. Starts after a delay, grows to full depth, its rate starts slower and drifts up, with a slow wander; only on notes long enough for it. Inner parts get less of it, each at its own rate so they don't lock. | depth (cents), rate (Hz), delay, growth | 15 cents, 5.3 Hz, 0.28 s, 0.45 s |
| **Tremolo** | channel pressure following the same onset and growth as the vibrato, in phase with it (a sax's jaw vibrato moves both) | 0–100% | 25% |
| **Scoops** | accented notes and notes reached by an upward leap start a little flat and bend up into the pitch | 0–100% (100% = 60 cents over 80 ms) | 30% |
| **Pressure** | per-note envelope (breath): attack from the velocity, long notes dip and swell a little | follows the above | |
| **Slide (CC74)** | brightness that follows the pressure and the accent | follows the above | |

Defaults are a place to start; Alex sets them by ear.

## Feels

A feel is settings that go together, learned from players or singers (`FEELS` in `perform.ts`).
The page shows them as buttons beside the swing presets, and a role can name one (`RoleSpec.feel`):
picking the role applies it.

| feel | swing | lilt | drift | timing | learned from |
|---|---|---|---|---|---|
| **turlutte** | 1.38 (the offbeat at 0.58) | 100% | 100% | 60% | the lead singer of a *Turlutte des 33 voleurs* recording: offbeat at 0.58 of the beat (IQR 0.085), tempo moving about 3 bpm from bar to bar at about 209, onsets within about 23 ms |

The turlutte roles (`tamdilam`, `tamdilam-above`, `unison`) bring the turlutte feel.
On the singer's own line, the feel plays the offbeat at 0.575 (IQR 0.095) and moves the tempo 2.5–3.5 bpm from bar to bar.

## Output: section or MPE

Both, chosen on the page (**MIDI out: a channel per part (section) / a channel per note (MPE)**)
and carried in the clip:

- **Section** (default): a channel per part, as now (five for the saxes, chords on 16). Bend,
  CC74 and pressure are per channel, so per part: each part is a monophonic line, so per channel is per voice.
- **MPE**: the lower zone, member channels 2–15 handed out per note (round robin, the least
  recently used channel first), the chords on 16, outside the zone. Each note's bend,
  CC74 and pressure are on its own channel.

Bend range: 2 semitones in section mode, 48 in MPE (the MPE default), settable. The clip carries
the **setup** messages for it (MPE configuration message, then the pitch-bend-range RPN on every channel
used; MPE off again when going back to section mode), which the plugin sends once when the setup changes.

Where it goes:

- **Plugin and its Standalone**: through the processor. The JUCE Standalone sends the processor's
  MIDI to the output picked in Options > Audio/MIDI Settings, so an outside MPE synth can be played
  from the Standalone as from a host.
- **Page in a browser**: Web MIDI (Chromium browsers). **Sound: this page / MIDI out: <output>** by
  the tempo; the notes, controllers and setup are sent at once with timestamps
  (`apps/arranger/src/midiout.js`). Stopping clears what is queued, sends all-notes-off and centres the bend.

## Plugin (`plugins/consort-dpf`)

The clip from the page keeps `{ startBeat, lengthBeats, pitch, velocity, channel }` for notes
(fractional beats now carry the microtiming), and gains:

- `events: [[beat, status, data1, data2], …]`: bend, CC74 and pressure, raw MIDI bytes, already
  thinned (only changes, about every 12 ms at most).
- `setup: [[status, data1, data2], …]`: sent once when it differs from the last one sent.

The processor plays the events in step with the notes: `enkerli::MidiClipScheduler` (unchanged,
in enkerli-juce) plays the notes into a scratch buffer; its clip position for the block places the events,
which go out first, so a note's starting bend and pressure arrive before its note-on. A clip with no `events` plays as before.

## Synthesizer V projects (.svp)

MIDI and MusicXML lose two things a singer needs: the timing as played and the tuning. A
Synthesizer V Studio project keeps both, so each arrangement has a **SynthV** button, and step 4
**Save for SynthV (.svp)** for the chosen one; **Download all** puts one in the zip per version.

- **What it holds**: a track per part, named after it. With **Played** on, each note's onset and length
  come from `perform` (swing, accents in time, the microtiming walks), in fractions of a tick; with
  **As written**, the score's. The tempo and the metre are the page's; a pickup moves the notes so the
  first full bar starts on a bar line. Each note is sung on "la" until Consort writes syllables.
- **Tuning**: with a just tuning chosen in step 2, each note's cents from equal temperament go into
  SynthV's `detune` (the nearest key, then the rest in cents). SynthV follows it note by note.
  Vibrato, scoops and dynamics are not written: SynthV sings its own.
- **Voices**: **SynthV voices** in step 4 names the voice database for every part, and for any part
  its own (Choir Voices #1 unless changed; the list offers a few, any name can be typed). If the voice
  isn't installed, SynthV sings with another one when the project opens; choose the one you want there.
  The names are kept with the settings and setups.
- **Where**: the writer is `writeSvp` in `packages/midi/src/svp.ts`, a pure function (tests in
  `svp.test.ts`: the JSON's shape, the blick arithmetic, the detune); `apps/arranger/src/synthv.js`
  gathers a version's parts. The file is JSON as SynthV Studio 2 writes it (version 204): `time`
  (meter, tempo), a `library` of note groups and `tracks`, each track naming its voice in
  `mainRef.database` and holding its notes in one library group. Time is in blicks, 705,600,000 to a
  quarter note.

## A/B

- **Played / As written**, one switch above the versions; flipping it while something plays
  restarts the preview (page) or swaps the clip in time (plugin).
- Swing presets as buttons next to the slider.
- The settings are kept with setups and the session, like the others.

## Not in this step

MIDI file downloads stay as written (no controllers in them yet). MusicXML writes triplets
(3:2 brackets, snapping to the nearer of the 32nd and the triplet-sixteenth grids) but no other
tuplets; quarter-note triplets come out as tied triplet eighths. The melody grid (12 per beat)
has no quintuplets. Recording can snap to triplets, and counterlines can move in triplet eighths. Tuning cents ride on the
bends with adaptive tuning ([CONSORT_TUNING.md](CONSORT_TUNING.md), `perform`'s `tuning` option); presets made for Consort (Frankensax first) come later.
