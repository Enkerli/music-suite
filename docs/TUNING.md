# Tuning and intonation: a deliberate approach (a proposal, 2026-12-03)

*Status: a proposal. Its chord-aware intonation is built (2026-12-04): [INTONATION.md](INTONATION.md), with the
maintainer's answers (harmony first, each chord a slice of one harmonic series, 7/4 sevenths, common tones kept,
drift free). Nothing else here is built yet beyond what "What exists" lists. It is written so the decisions can be
made once for the whole suite, rather than tool by tool.*

## Why this needs its own approach

The suite is careful about pitch classes: a scale is a set, and any set will do. It has said little about where the
pitches are. Everything assumes 12-tone equal temperament (12-TET) except Vane, which can follow a tuning from
elsewhere.

"Microtuning" is often presented as mathematics: divide the octave into 19, 31 or 53 parts, or build ratios from
primes, and play the result. That is one tradition among several, and a lively one. It treats tuning as a **fixed
map** from keys to pitches, chosen before the music starts.

Much of the world's music works differently. Pitch is placed **in the act of playing**, according to context:

- **Melodic direction and function.** In many maqam traditions, a degree is not one fixed pitch. Its placement
  depends on the maqam, the jins it sits in, whether the line rises or falls, and regional practice. A table of
  "the" intervals of Rast or Bayati is an approximation.
- **Harmony.** Singers and string players tune thirds and sixths toward simple ratios over the bass when a chord is
  held, and back toward a melodic placement when the line moves on. Barbershop is the clear case: a "locked" chord
  is tuned by ear, not taken from a table.
- **Pairs and beating.** In Balinese gamelan, paired instruments are tuned slightly apart on purpose, and the
  beating between them (ombak) is part of the sound. The interval is a target, not an error.
- **A drone as reference.** Where a drone sounds (Hindustani music, for one), the degrees are heard and placed
  against it, and their placement can be part of a raga's identity.
- **Expressive inflection.** A wind player bends into a note, a blues singer works a third between minor and major.
  This is intonation as gesture, close to what MPE and breath already carry.

For the suite, which already treats breath, pressure and slide as first-class, the second view matters as much as
the first. The proposal is to treat tuning at three levels, kept apart.

## Three levels

| Level | What it is | When it changes | Examples |
|---|---|---|---|
| **Reference** | The pitch everything else hangs from | rarely: per piece or per ensemble | A4 = 440, 415, 432; a drone's pitch |
| **System** | A map from a key (or a scale degree) to a pitch, fixed while it applies | per piece, per section | 12-TET, 5-limit just, quarter-comma meantone, Werckmeister III, 19/31-EDO, slendro, pelog, a Scala file |
| **Intonation** | Departures from the system, made in context while playing | per note, continuously | a third tuned over the bass; a leading tone pulled up; a maqam degree placed by direction; a bend into a note |

Keeping them apart has practical value:

- A **system** is data: a file can hold it, and a tool can share it. The formats exist and are good enough: Scala
  `.scl` (the degrees) with `.kbm` (the keyboard mapping), MIDI Tuning Standard, and MTS-ESP between plugins.
- **Intonation** is behaviour: a rule, a model or a performer's gesture that runs while the music plays. It needs
  context (the chord, the line, the drone), which several of the suite's tools already have.
- A pitch-class set selects classes within a system. In 12-TET that is the 12-bit mask. In a 19-note system it
  would be a 19-bit mask, and the suite's PCS conventions would need to say so explicitly rather than assume 12.

## What exists

| Where | What |
|---|---|
| **Vane** (plugin) | `TuningClient`: follows an MTS-ESP master, or its own internal tunings, or bypasses to 12-EDO; snaps holes to the nearest pitch (for wind controllers); per-channel pitch for MPE |
| **Vane** (web) | The same internal tunings in the standalone (`apps/vane/synth-main.js`) |
| **mvane yard** (FM-1) | Clipper's engine, vendored, has a TUNING system (`app/clipper/src/voice.c`): 12-note tables (JUST, PYTHAG, MEANTONE, WERCK3, KIRNB3, RAST and BAYATI with their neutral degrees), n-degree systems (SLENDRO, PELOG, 19/24/31-EDO, a USER scale from a `.scl` file), a ROOT and an A4 between 400 and 480 Hz. mvane yard's panel does not reach it yet. YARD and WINDCORE are 12-TET. |
| **The suite's packages** | Nothing on tuning. `@enkerli/theory` is pitch classes, chords and voice leading, all in 12 |
| **The glossary** | Names for the common 12-note temperaments, in English and French |

So the suite has the plumbing for **systems** in two places and no shared model. It has nothing yet for
**intonation**.

## Proposal

### 1. A shared model for systems (small)

- One type in `@enkerli/theory`: a tuning system as degrees in cents over a period, with a keyboard mapping (which
  key is the 1/1, how many keys a period spans). Scala's `.scl` and `.kbm` read into it and write out of it,
  checked by vectors like the rest of the package.
- A `tuning` message on the control plane beside `scale`, so the Workspace's tools agree on the system in use.
- For devices: the same model, flattened into a per-key cents table (what Clipper's `tun_tab` already is).

### 2. Intonation as context (the deliberate part)

Start with the context the tools already have, one rule at a time, each one switchable and audible on its own:

- **Chord-aware just intonation.** mvane yard's CHORDS mode and ProgGenie know the chord: its root, its quality,
  its bass. The voices of a held chord can be tuned to simple ratios over the bass (or the root), and drift back to
  the system when the chord changes. Choices to make: tune over the root or the bass; how fast to move; what to do
  about comma drift in a progression (stay anchored to the system's pitch for the bass, so the music does not wander
  flat or sharp over time). The firmware's roadmap already sketches this (M9, chord spectra in just intonation).
- **Melodic placement.** A degree placed by direction: up when it leads up, down when it falls. In 12-TET this
  is the classical leading tone. For maqam, it would need per-maqam data, written with people who play it, not
  derived from a table.
- **Performer-driven intonation.** Breath, pressure and slide already move pitch in Vane and in WindCore (its
  embouchure bends the pitch as the player blows harder). Exposing that as intonation, and recording it in takes,
  costs little.
- **A drone.** A tool can sound a reference and offer degrees placed against it, rather than against equal
  temperament.

MPE carries the result to other instruments: each note on its own channel with its own pitch bend, so a chord tuned
in context can drive any MPE synth, not only the suite's.

### 3. On the FM-1, first

In order of effort:

1. **Expose Clipper's TUNING** on a layer: the system, ROOT, A4. It is built and tested in Clipper. The work is the
   panel, the settings record, and sending a `.scl` from the page. Clipper's sounds only, at first.
2. **The same table for YARD and WINDCORE.** Their pitch paths take a note number in floating point, so a per-key
   cents offset is a small change. WindCore will need checking by ear: its tube's own corrections are per note
   (`WC_CENTS`), and a tuning moves the note away from them.
3. **Chord-aware JI in CHORDS mode**, as above. The firmware has the chord, the voices and per-voice pitch, and its
   MPE output can carry the offsets.

### What to leave out, for now

- Non-12 pitch-class sets on the device's panel: the keyboard has twelve keys an octave, and a 19-note system needs
  a mapping decision before a mask makes sense.
- Automatic adaptive tuning of everything (as in some commercial systems). It is useful to study, but the
  suite's habit is to make each rule visible and playable.

## Questions for the maintainer

- Which practices should come first? The proposal leans on harmony (JI chords) because the tools have the
  context, but a maqam-informed melodic placement, or a drone, may matter more to the suite's purpose.
- Who would we write the per-tradition data with? A table written without players is the approximation this
  proposal sets out to avoid.
- Should a take keep its tuning, as it now keeps its changes of sound?
