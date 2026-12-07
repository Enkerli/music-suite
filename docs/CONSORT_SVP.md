# Consort: a line from a SynthV project (.svp)

Synthesizer V Studio can turn a recording of a voice into notes. Its pitch tracking follows a
traditional singer closely, including the singer's own tuning, which it writes as each note's
`detune` in cents. SynthV's MIDI export drops that tuning, and its timing there is raw seconds at
120 bpm, with no beat. Reading the project file itself keeps the tuning, and Consort finds the beat.

**On the page:** step 2's *Bring your own line (MIDI or SynthV)* takes a `.svp`. So does step 1's
*Chords for a line*. A project with more than one track of notes asks which track to use (audio
tracks have no notes and aren't offered). The line becomes step 2's melody, the tempo is set to the
beat found, and the message reports the fit.

## Reading (`packages/midi/src/svp-read.ts`)

`readSvp(text | bytes)` returns `{ tracks: [{ name, notes }], tempo, meter, warnings }`. Each note has
`{ startSeconds, durationSeconds, pitch, detuneCents, lyric, phonemes?, onsetBlicks, durationBlicks }`.

- The file is JSON, sometimes with a trailing NUL byte, which is dropped.
- Time is in blicks, 705,600,000 to a quarter note. Blicks become seconds through the tempo map
  (`time.tempo`: `{ position, bpm }` marks, bpm counting quarters).
- A track's notes come from its own `mainGroup` (offsets from `mainRef`) and from the library
  groups it refers to (`tracks[].groups[]`: `groupID`, `blickOffset`, `pitchOffset`).
- A lyric starting with "." is a phoneme string (".iy d" → `phonemes: "iy d"`). The lyric stays as
  SynthV wrote it ("-" holds the previous vowel, "+" carries a word on).

## Onto the grid (`packages/arrange/src/beatfit.ts`)

A converted take has no beat, so `quantizeLine(notes, { grid, beatsPerBar })` finds one:

1. **Tempo.** A histogram of the intervals between onsets (each onset to its next eight) gives
   candidate beat periods: its peaks, and 2, 3 and 4 times them, half and a third of them. Each
   candidate is fitted to the first 12 seconds as a grid of beats and offbeats (period ±3%, phase,
   and the offbeat's place from 0.50 to 0.70 of the beat). A finer grid always fits a little better.
   So among the tempi whose error is within 1.25 times the best (plus 2 ms), the one nearest
   110 bpm wins (60–240 bpm searched). A straight line could fit just as well half a beat off, so
   its beat goes where the longer notes start.
2. **Tracking.** The beat is followed through the take. Onsets near each predicted beat (and, at
   half weight, near its offbeat) nudge its time and period. Then each beat is refitted: every
   onset is given its nearest place (beat, offbeat, next beat), and each beat time comes from a
   weighted line through the places within three beats of it, three times over. The swing is
   measured again over the whole take: the median offbeat.
3. **Snapping.** Each onset's place in its beat is unswung (the offbeat goes to the half beat,
   because Consort plays swing back through *Swing*). It is then snapped to eighths, sixteenths,
   or the nearer of a sixteenth and a triplet eighth. That is the *snap to* setting in Melody
   settings, which recording from MIDI in also uses. Notes never overlap, and a gap of one step or
   less closes.
4. **Bars.** The first bar line goes where long notes (weighted by length) and phrase ends land on
   the first beat (or the middle beat) of a bar.

Every note keeps **where it was sung** on the same beats (`sung: { startTick, durationTicks }`, in
fractional ticks): its written place plus its offset.

**The fit report** gives the mean tempo, its range (beat to beat, over four beats), the offbeat's
place (and as a long:short ratio), and the timing error: the root mean square distance from each
onset to its written place, swung, on the tracked beats, and the share more than 60 ms off.

On the *Turlutte des 33 voleurs* conversion (557 notes): a quarter at 208.7 bpm (194–217), the
offbeat at 0.59 of the beat, 12 ms rms snapped to eighths and none past 60 ms. The earlier
analysis (turlutte-sketches) found about 209 bpm with the offbeat at 0.58. Whether the bars fall
where the singer's do is for the ear to say. Bar placement is the weakest step.

## The singer's tuning and timing (`perform`)

The melody's notes carry `detune` (cents), `lyric`, `phonemes` and `sung`. A version's lead part
gets them back by start tick.

- **Keep the singer's tuning** (on by default; shown when the melody has a take's data). With
  *Played*, each lead note's cents ride on its bend (`PerformNote.cents`), so they reach MIDI out
  as pitch bend: per part channel for a section (range ±2 semitones), per note in MPE. The page's
  sound plays them too. With *As written*, only the page's sound has them, because MIDI out sends no
  bends then. A chord tuning (just intonation) and adaptive tuning (docs/CONSORT_TUNING.md) leave
  the singer's notes alone. A Played note's cents are in its bend, so the page's sound doesn't add
  them to its pitch again. The .svp export writes them as the note's detune.
- **Play it as sung** (off by default; *Played* only). The lead plays where it was sung
  (`PerformOptions.asSung`), and every part follows: a written tick goes where the lead's sung
  places put it, in proportion between them. This replaces swing, lilt, drift and the timing walk.
  The beat found has taken out the take's tempo drift, so a host's bars stay with it.

## Lyrics

The lyrics stay on the melody's notes and in the session. The lead sheet (MusicXML) writes word
lyrics as single syllables. It skips phoneme strings and SynthV's "-" and "+". It does not write
hyphenated syllables or melisma extenders, and an arrangement's parts carry no lyrics. The SynthV
export (`packages/midi/src/svp.ts`) could take a note's own lyric instead of "la"; that is a
separate change.

## Tests

`packages/midi/src/svp-read.test.ts` covers blicks, the tempo map, group offsets, detune, phoneme
lyrics and the NUL byte. `packages/arrange/src/beatfit.test.ts` covers a synthetic swung line at
205 bpm with ±3% tempo drift and ±10 ms jitter: the tempo, swing, written places, bars, a pickup
and sung offsets. `apps/arranger/src/svp-import.test.js` covers a whole project as a line. The
fixtures are made up in the tests. No real take is in the repository.
