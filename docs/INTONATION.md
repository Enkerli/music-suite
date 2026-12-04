# Adaptive intonation: each chord a slice of one harmonic series (2026-12-04)

*Status: the engine is built in `@enkerli/theory` (`intonation.ts`, 19 tests), and the Arranger page's preview
plays with it. On the FM-1 (mvane yard 0.22-dev): TUNING, in CHORDS mode and the arranger, MPE out included, not
yet heard on a device. Not yet: chord-scale quantization on a page. This is the "intonation"
level of [TUNING.md](TUNING.md), whose questions the maintainer settled here.*

## The maintainer's brief

- Just intonation **within the constraints of each chord** and its implied scale; voices tuning to one another.
- It goes with **chord-scale quantization**, the jazz practice of improvising on a chord's scale.
- **Drift is fine**: moving from one chord's intonation to the next is what singers and players do. What matters is
  the intonation of the notes played in the same chord context, not the intonation between roots.
- Two examples, which the tests pin:
  - **A7 → Em7**: keep E and G (they could even be held), and tune B and D in that context.
  - **A7 → Dm7**: keep A, and adapt the D root as a fifth below that A.
- On the seventh (2026-12-04): "Base it on the overtone equivalent (divided by enough octaves). In other words, the
  ratio for the divider should be a factor of 2." And: "7/4 for the minor seventh."
- On the model: "each chord is a slice of one harmonic series, with every note a harmonic n/2^k of the
  fundamental. Yes, and the fundamental itself might shift if a note is held from before. I'm completely fine
  with drift, at least for now."

## The model

**Each chord is a slice of one harmonic series.** Its notes are harmonics of a fundamental (the root, or a pitch
below the chord), each divided down by enough octaves, so every ratio has a power of two under it: 5/4, 3/2,
7/4, 9/8, 15/8. Voices tuned this way share partials, which is what "tuning to one another" means in sound.

The fundamental need not be the chord's root. A minor triad is 10:12:15 over a fundamental a major third below
it (A minor over F: the third a just 6/5). Em7 after A7 stays a slice of A's series (its harmonics 3, 7, 9, 21: 12:14:18:21 in close position), so the E and G
that A7 sounded keep their pitch.

Three rules, each visible in the code and switchable:

1. **Inside a chord, voices tune to one another.** Of every way to read the chord as harmonics of one fundamental,
   the one whose notes make the simplest intervals with one another, pair by pair, wins. A pair's complexity is
   octave-blind: log2(a·b) for the two odd harmonics in lowest terms (a fifth 3:1, 1.6 bits; 5:3, 3.9; 7:5, 5.1).
   This measure, rather than how big each harmonic is, is what keeps wolf intervals out: read alone as harmonics of
   C, A minor would make A the 27th harmonic and A–E a 680-cent fifth.
2. **The minor seventh is the root's 7th harmonic (7/4).** Settings: `"all"` (every chord with a third and a minor
   seventh; the default, the maintainer's words), `"dominant"` (only over a major third), `"none"` (rule 1 alone).
   A chord without a third (sus, quartal stacks) is never bound by it, so its fourths stay pure 4/3: C–F–B♭ is
   9:12:16.
3. **Between chords, common tones stay.** The new chord's pitch level is chosen so the notes it shares with the
   last one stay where they were; the others are tuned around them. A held note weighs ten times a struck common
   tone (2 against 0.2 bits per cent moved), so in practice it never moves: the fundamental moves instead, as the
   maintainer put it. Drift from equal temperament is free.

Every pitch comes out as **cents away from 12-tone equal temperament**, so it can drive a pitch bend per note
(MPE), a synth's floating-point note number, or a table. The harmonics used are the odd ones below 64 that stand
within 35 cents of an equal-tempered interval; with that, every interval has one: 1, 17, 9, 19, 5, 21, 23, 3, 25,
27, 7, 15 (and some have more: the minor seventh 7, 29, 57).

## What it gives

Chords alone (the root at equal temperament):

| Chord | Reading | Cents from equal temperament |
|---|---|---|
| C | 4:5:6 over C | C 0, E −13.7, G +2.0 |
| Am | 10:12:15 over F | A 0, C +15.6, E +2.0 |
| Cmaj7 | 8:10:12:15 over C | C 0, E −13.7, G +2.0, B −11.7 |
| G7 | 4:5:6:7 over G | G 0, B −13.7, D +2.0, F −31.2 |
| Dm7 (`all`) | 12:14:18:21 over G (harmonics 3, 7, 9, 21) | D 0, F −33.1, A +2.0, C −31.2 |
| Dm7 (`dominant`, `none`) | 10:12:15:18 over B♭ | D 0, F +15.6, A +2.0, C +17.6 |
| C6 | 12:15:18:20 over F | C 0, E −13.7, G +2.0, A −15.6 |
| Bm7♭5 (`all`) | 12:14:17:21 over E | B 0, D −33.1, F +3.0, A −31.2 |
| Csus4, C–F–B♭ | pure fourths | C 0, F −2.0, G +2.0 / B♭ −3.9 |

The maintainer's examples (A at equal temperament):

| | A7 (4:5:6:7 over A) | Next chord |
|---|---|---|
| A7 → Em7 | A 0, C♯ −13.7, E +2.0, G −31.2 | **E +2.0, G −31.2** kept; B +3.9, D −29.2 (harmonics 3, 7, 9, 21 of A) |
| A7 → Dm7 | same | **A 0** kept; D −2.0, a just fifth below (every setting) |

Drift around ii–V–I–vi in C, chord to chord with nothing held:

- `all`: up by the septimal comma 64/63 (27.3 cents) each pass. The cause: Cmaj7 has E and G a 6/5 apart, Am7
  (12:14:18:21) needs them a 7/6 apart, so one of them moves 36/35 (48.8 cents) when it is struck again. Held, it
  would not move; another note would give way.
- `dominant`: down by 2048/2025 (19.6 cents) each pass; there the F moves when G7 takes its 7/4.

## Where to hear it

**Arranger page, Tuning menu** (beside Tempo): equal temperament, or just with the three seventh settings. The
preview's sawtooths make beating easy to hear, so equal and just are easy to compare on the same section. With
a just tuning chosen, the chord line under the bars shows each chord's pitch level (its root's cents), and hovering
a chord shows every note's cents and harmonic. The parts and the pad are tuned together, so they agree with each
other. In the plugin, the host still gets equal-tempered MIDI for now (the menu says so).

## The API (`@enkerli/theory`)

- `readChord(rootPc, pcs, previous?, options?)` → a `Reading`: the fundamental (pitch class, cents), each pitch
  class's harmonic and offset, and rule 1's complexity. `previous` = the last chord's offsets, its root and the
  pitch classes held into this one.
- `tuneProgression(chords, options?)` → a reading per chord, each from the last.
- `tuneNotes(notes, spans, options?)` → each timed note's cents: a note takes its pitch where it starts and keeps it;
  one held through a change is part of the next chord's reading. Readings per span too.
- `offsetInContext(reading, pc)` and `scaleInContext(reading, scalePcs)`: any other note (a tension, a melody note,
  the implied scale from `chordScaleFor`) as the harmonic of the same fundamental that agrees best with the chord.
  In G7: A +3.9 (9/8), E +5.9 (27/16), C −29.2 (21/16, the avoid note, flat).
- `quantizeToPcs(pitch, pcs, tie)`: snap a played note to the chord's scale (or its chord tones and tensions).
- Options: `harmonicSeventh` (`"all"`, `"dominant"`, `"none"`), `maxDeviation` (35 cents), `commonWeight` (0.2),
  `heldWeight` (2).

## Not yet

- **On the FM-1: built, not yet heard** (mvane yard, [docs/INTONATION.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/INTONATION.md)).
  `core/intone.c` is this engine in C (single precision), checked against 2,946 steps made by this package
  (`tools/gen_intone_vectors.mjs` there): 0 differ, the worst offset 0.0002 cent. TUNING (SEQ on the SOUND page)
  sets the seventh rule; CHORDS mode and the arranger's parts (MIDI 2–6) are tuned, each note bent before it
  sounds, and MPE out carries the bends in its own range. The 48-semitone internal range gives about 0.6 cent
  steps; a 2-semitone range, 0.02. Its own choice: after 3 s with no chord, the next is read afresh. NOTES mode and
  MIDI in are not tuned yet, and nothing has been timed on the device.
- **Chord-scale quantization while playing**: the function is there; a page or the FM-1 has to use it, with the
  chord from a leadsheet, CHORDS mode or detection.
- **Gliding a held note** that has to give way (two held notes that disagree): today it keeps its pitch.
- **Melodic placement** (a leading tone pulled up) and a drone: [TUNING.md](TUNING.md)'s other rules.
- **A take keeping its tuning**, and tuning over the bass rather than the root (inversions are read by their root
  for now).

## To decide by ear

- `all` or `dominant`: whether minor seventh chords take 7/6 thirds (dark, very still) or 6/5 ones with 9/5
  sevenths.
- Whether a struck common tone moving 49 cents (I → vi7 under `all`) sounds like an ensemble adjusting or like a
  wrong note; if the latter, `commonWeight` goes up and the new chord gives way instead.
- The 35-cent limit on harmonics (it keeps 11 and 13 out).
