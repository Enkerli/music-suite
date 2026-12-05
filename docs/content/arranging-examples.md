# Arrangements from lead sheets: four examples

The arranger ([ARRANGE.md](https://github.com/Enkerli/music-suite/blob/main/docs/ARRANGE.md)) takes a line and its chords and writes a section around it. Until now, the
line and the chords had to be typed, and what came out was MIDI. Now both ends are MusicXML, the format notation
programs share:

- **in**, a lead sheet: a melody with chord symbols, the way fake books and hymnals print them;
- **out**, a score: one staff per part, each written the way its player reads it.

Four public-domain lead sheets from [OpenEWLD](https://github.com/00sapo/OpenEWLD) (a cleaned-up part of the old
Wikifonia archive) went through `msuite arrange`. The files are in
[`examples/arrangements/`](https://github.com/Enkerli/music-suite/tree/main/examples/arrangements). The MusicXML opens
in MuseScore, Dorico, Finale or Sibelius. The MIDI plays the same notes, one track per part, and the trace says why
each chord was voiced as it was.

These are a first look. The numbers below check rules; they don't say whether the result sounds good. That needs
listening.

## The four

| Tune | Section | Files | What to look at |
|---|---|---|---|
| **Sweet Georgia Brown** (Bernie, Pinkard, Casey, 1925), 32 bars | five saxophones | [MusicXML](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/sweet-georgia-brown.sax-soli.musicxml) · [MIDI](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/sweet-georgia-brown.sax-soli.mid) · [trace](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/sweet-georgia-brown.sax-soli.trace.json) | The parts are transposed: altos and baritone in D, tenors in G, for a tune in F. The chord symbols are in the alto's key. The voicings: drop 2 on 52 notes, close on 36, drop 2 and 4 on 6, a five-note voicing on 1, approach chords on 3. The baritone plays the root throughout, except under one approach chord, where it plays that chord's root |
| **Let Me Call You Sweetheart** (Friedman, 1910), 32 bars in 3/4 | barbershop quartet | [MusicXML](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/let-me-call-you-sweetheart.barbershop.musicxml) · [MIDI](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/let-me-call-you-sweetheart.barbershop.mid) · [trace](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/let-me-call-you-sweetheart.barbershop.trace.json) | Barbershop's usual clefs: tenor and lead in the treble clef an octave down, baritone and bass in the bass clef. The tenor sits above the lead, the baritone moves around it, and the dominant sevenths are complete |
| **O Sacred Head, Now Wounded** (Hassler, 1601), 17 bars with a pickup | choir (SATB) | [MusicXML](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/o-sacred-head.satb.musicxml) · [MIDI](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/o-sacred-head.satb.mid) · [trace](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/o-sacred-head.satb.trace.json) | The tune Bach set many times, so the result can be compared with his settings (below). It has 45 chord symbols in 17 bars, nearly one per beat |
| **Shenandoah** (traditional), 21 bars with a pickup | choir (SATB) | [MusicXML](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/shenandoah.satb.musicxml) · [MIDI](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/shenandoah.satb.mid) · [trace](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/shenandoah.satb.trace.json) | Slow chords under long notes: the inner voices hold for bars at a time |

The first bars of each (drawn by [Verovio](https://www.verovio.org) from the MusicXML):

![Sweet Georgia Brown for five saxophones, bars 1 to 8: two altos and the baritone in D, two tenors in G](assets/arrangements/sweet-georgia-brown.sax-soli.png)

![Let Me Call You Sweetheart for barbershop quartet, bars 1 to 8](assets/arrangements/let-me-call-you-sweetheart.barbershop.png)

![O Sacred Head, Now Wounded for SATB choir, the pickup and bars 1 to 6](assets/arrangements/o-sacred-head.satb.png)

![Shenandoah for SATB choir, the pickup and bars 1 to 6](assets/arrangements/shenandoah.satb.png)

## Next to Bach

Bach harmonized the melody of *O Sacred Head* (*Herzlich tut mich verlangen*, *O Haupt voll Blut und Wunden*) at
least eleven times. The comparison asks how the arranger's choir moves next to his. It doesn't ask whether the two
are the same notes: they are in different keys, and his versions of the melody differ a little from the hymnal's.

There are two runs of the arranger:

- **from the lead sheet**: the hymn's own chord symbols;
- **from Bach's chords**: Bach's soprano, with the chord his four voices sound on each beat. Both have the same
  melody and harmony, so the only difference is how the arranger voices them.

| Measure | Arranger, lead sheet | Bach (11 settings) | Arranger, Bach's chords (11) |
|---|---|---|---|
| alto notes per beat | 0.44 | 1.09 | 0.44 |
| tenor notes per beat | 0.55 | 1.12 | 0.53 |
| alto repeated notes | 0% | 28% | 0% |
| alto steps (of its moves) | 85% | 60% | 76% |
| bass leaps of a fourth or more | 40% | 30% | 47% |
| parallel fifths, parallel octaves | 0, 0 | 0, 0 | 0, 0 |
| outer voices in contrary motion | 64% | 36% | 59% |
| outer voices in similar motion | 11% | 30% | 15% |
| voices more than an octave apart (S–A, A–T) | 0% | 0% | 0% |
| crossings | 0% | 5% | 0% |
| bass is Bach's (on the beat) | | | 57% |
| all four voices sound Bach's notes (on the beat) | | | 82% |

What the table says:

1. **The rules hold.** Neither the arranger nor Bach writes parallel fifths or octaves, and neither spaces the upper
   voices more than an octave apart.
2. **The rhythm is the biggest difference.** Bach's inner voices sing about one note per beat. About a quarter of
   their notes repeat the note before, one for each syllable, and they add passing eighths. The arranger's inner
   voices sing fewer than half a note per beat. They hold a shared note instead of singing it again, and they have
   no passing notes. For instruments, holding is often right. For a choir singing words, it isn't: singers need a
   note for each syllable. A note-per-syllable mode for choirs (the inner voices moving with the melody) is the
   clearest next step.
3. **Given Bach's chords, it often finds Bach's notes but less often Bach's bass.** All four voices sound Bach's
   pitch classes on 82% of the beats. The bass is Bach's on 57%. The arranger is given chords without a bass note,
   so it chooses root position or an inversion by its own rules. Bach chooses inversions to make the bass a line.
   Passing on the bass from slash chords (C/E) is a next step too.
4. **Its outer voices move against each other more than Bach's do** (contrary motion 59–64% against 36%), and its
   bass leaps more. Bach lets the bass and the melody move together more freely, and he keeps the bass stepping.

How it was measured: the four lines are cut wherever any voice moves. Each measure is counted over those slices.
The chords are named on each beat by the theory package's chord finder. Everything is in
[`compare-chorales.mjs`](https://github.com/Enkerli/music-suite/blob/main/examples/arrangements/compare-chorales.mjs).
Bach's settings come from [music21](https://github.com/cuthbertLab/music21)'s corpus and are not in this
repository: BWV 135.6, 153.5, 161.6, 244.15, 244.17, 244.44, 244.54, 244.62, 248.5, 270 and 271. One tune and eleven
settings is a small sample. The script also prints a row for each setting.

## How the scores are written

The writer is `@enkerli/musicxml` ([`packages/musicxml`](https://github.com/Enkerli/music-suite/tree/main/packages/musicxml)).

- **Transposing parts.** A saxophone part is written in its own key and at its written pitch, and it carries its
  transposition. A notation program can then show it at concert pitch too.
- **Clefs.** Voices are written at the pitch they sound. A tenor's staff uses the treble clef with an 8 below it.
- **Rhythm that shows the beat.** A note that starts off the beat is tied over the next one. In 4/4, a note doesn't
  hide the middle of the bar unless it starts the bar. Notes are tied over barlines, and eighths are beamed by the
  beat.
- **Spelling.** A note is spelled by the chord under it: the seventh of C7 is B♭, a ♯9 is D♯, the fifth of B° is F.
  Then it is moved with the instrument, so a written part agrees with its key signature.
- **Chord symbols** go over the melody's part, transposed for a transposing part.

All four scores pass the MusicXML 4.1 schema (checked with `xmllint`).

The reader takes the melody (one voice of the first part, with tied notes joined) and the chord symbols at their
exact positions. It plays out repeats and first and second endings. It handles both `.mxl` and plain `.musicxml`.
It has read all 502 OpenEWLD lead sheets. All of their 26,134 chord symbols (counting repeats) parse to the notes
they name.

## Making your own

```sh
msuite arrange --leadsheet song.mxl --section satb --musicxml song.satb.musicxml -o song.satb.mid
msuite arrange --leadsheet song.mxl --section sax-soli --musicxml song.soli.musicxml --bpm 180 --explain
sh examples/arrangements/make.sh   # the four examples, made again
```

`--section` is `sax-soli`, `barbershop` or `satb`. The other options of `msuite arrange` work as before
(`--versions`, `--model`, `--trace`, `--explain`, `--min-hz`). `--musicxml` also works with `--chords` and `--line`;
the score then has full bars of 4/4 in C.

## What it doesn't do yet

- **Words.** The lyrics in a lead sheet are not carried into the choir parts.
- **Repeats are written out**, not shown as repeat signs. Da capo and dal segno are not followed (the reader warns).
- **Endings written as text**, rather than as MusicXML endings, are not followed. *Ain't Misbehavin'* in OpenEWLD
  is one: its first and second endings are words over the bars.
- **Two chord symbols at one spot** (a stray copy in the source): the first is kept, with a warning. *Shenandoah*
  has one.
- **Triplets** and other notes off the 32nd-note grid are moved to it (the writer warns).
- **One staff per part.** There is no two-staff barbershop layout, and no piano reduction.
- **Few five-note voicings for the saxes.** The baritone now always takes the root (it used to take the third
  in bar 4 of *Sweet Georgia Brown*). The five-note voicing that keeps the root there is chosen on 1 note of the
  tune, against 10 before: the search mostly prefers drop 2 over it. Whether the tune wants more of them is a
  question for listening.
