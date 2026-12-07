# Consort: adaptive tuning, voices tuning to one another (2026-12-07)

*Status: a prototype, off by default. Built and tested (`packages/arrange/src/tune.ts`, 13 tests); not yet heard.
Nothing here claims it sounds better: it is there to be judged by ear against equal temperament.*

Singers in a group don't sing a fixed scale: they tune to one another. A barbershop quartet locks a dominant
seventh as 4:5:6:7 so it rings; a traditional singer has a scale of their own (a sharp tonic, a neutral seventh)
with inflections that depend on the context. A choir of SynthV voices sings tempered intervals instead (296, 395,
700 c measured on one render). This step gives Consort's parts a tuning of the first kind.

It differs from [INTONATION.md](INTONATION.md)'s engine, which the preview's *Just* tunings use. That one reads
the **chord symbols**, a chord at a time, and lets the pitch level drift by commas from chord to chord. This one
listens to **what sounds**: the notes of the parts at each onset, whatever the symbol says, and it holds the
pitch level with a reference voice so the tonic doesn't wander. It reuses that engine's `readChord` to read a
sonority as harmonics of one fundamental.

## The model (`adaptiveTuning(lines, leadIndex, options)`)

At every onset, the notes sounding together are read as harmonics of one fundamental (`justOffsets`): 4:5:6 for
a major triad, 10:12:15 for a minor one, and a dominant seventh (a root with its major third and minor seventh)
as 4:5:6:7 when `sevenths` is `"harmonic"` (the default; `"free"` takes the simplest reading). The notes that
start there are moved toward that reading by least squares:

- **What is held stays.** A note already sounding keeps its pitch; the new ones tune to it.
- **A reference voice sings its own pitch**: the lead (default) or the bass (`reference`). It is re-anchored at
  every one of its notes, never inherited from the chord before, so the tonic can't drift by commas.
- **The others** are drawn very slightly toward their own melodic pitch, only enough to set the level of a chord
  that has nothing held and no reference in it.
- **Passing notes are left alone**: shorter than `minSeconds` (0.2 s) and off the beat, a note keeps its melodic
  pitch and nothing tunes to it.
- **No note moves more than `maxCents`** (40) from its melodic pitch. `pull` (0-1) scales the move.

The **melodic pitch** is equal temperament, or a learned scale (`profile`: a tonic and cents above it for each of
the 12 semitones, such as a singer's), blended in by `learned` (0-1). The vertical pull is applied on top of it.

## Output: on the bends

`perform(parts, { tuning: { reference, … } })` rides each note's cents on its pitch-bend curve, under the
vibrato and the scoops. A note starts at its melodic pitch and settles into the chord over `glideMs` (90 ms, a
smooth step), as a singer lands a note and then leans into the chord. In a section (a channel per part) each part
is a monophonic line, so the bend is per voice; in MPE it is per note. The played note carries `cents`, where it
settles. Without `tuning` nothing changes (a test pins it).

## On the page

**Tuning: Adaptive: voices tune to each other (lead holds)** and **(bass holds)**, after the *Just* ones.
Equal temperament stays the default.

- With **Played**, the page's preview and MIDI out (Web MIDI, the plugin's host) both get it, on the bends.
- With **As written**, only the page's preview hears it (as each note's cents); MIDI out stays equal-tempered.
- The chords under it (the pad) stay in equal temperament.
- The learned-scale profile is in the API only; the page has no way to choose one yet.

## Measured

On the barbershop "around the circle" from the tests (C A7 D7 G7, twice), arranged for the quartet, 80 bpm:

| interval | equal | adaptive, median (mean) | just |
|---|---|---|---|
| major third | 400 | 386.3 (387.8) | 386.3 (5:4) |
| fifth | 700 | 702.0 (702.0) | 702.0 (3:2) |
| major sixth | 900 | 884.4 (884.4) | 884.4 (5:3) |
| minor third | 300 | 315.6 (292.9: the 7:6 between fifth and seventh pulls it down) | 315.6 (6:5) |
| minor seventh | 1000 | 968.8 (975.1) | 968.8 (7:4) |

- **Tonic drift**: none over the two rounds. With the bass holding, the tonic chord's C is at 0 c every time. With
  the lead holding, it sits between −1.9 and +13.7 c, depending on whether the lead sings the chord's fifth or its
  third (the lead is in equal temperament, so the chord moves under it); the same both rounds.
- **Largest adjustment**: 35.1 c (the tenor's C as the seventh of D7, 7:4); median 2-4 c.

On a four-voice turlutte harmony (A dorian, 408 notes; outside this repository), most notes are short and fast,
so they are passing notes and keep their melodic pitch (median adjustment 0 c); the held ones move by up to 33 c,
and the tonic in the tonic chord stays within ±18 c of equal temperament with the lead holding, at 0 with the
bass. With the singer's learned scale as the melodic pitch, its minor thirds (median 269 c) are pulled toward
296 c, and some notes reach the 40 c limit: the learned scale and just intervals disagree there.

## Not yet

- Heard. The first listen is the point.
- A profile chooser on the page (a learned scale), and the reference and pull as settings rather than two menu
  entries.
- The pad tuned with the parts; tuning the plugin's chords.
- A held note that should give way (two held notes that disagree keep their pitches).
- Melodic placement (a leading tone pulled up) on top of the vertical pull.
