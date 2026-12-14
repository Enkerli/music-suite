# Melody sameness: a number to watch

Consort's melodies "sound the same". This page turns that into a number, so a
change to the generator can be checked against it. The code is `sameness` in
`@enkerli/melody` (`packages/melody/src/similarity.ts`); the report is
`node tools/melody-sameness.mjs` (after `npm run build-packages`).

## What it measures

Each line is seen three ways, each as a set of short patterns:

- **intervals**: three successive intervals in semitones (`-2,-2,2` is down a
  step, down a step, up a step), so a motif moved to another pitch still counts;
- **rhythm**: three successive gaps between onsets, on a grid of twelve per
  beat (`6` is an eighth, `4` a triplet eighth, `12` a quarter);
- **contour**: four successive moves as up, down or repeat (`u,d,u,d`).

Two lines are compared by how many patterns they share out of all the
patterns either has (0 to 1). Over a set of lines, the report gives the mean
for every pair, the pattern found in the most lines, and how evenly the lines
spread over the feature buckets the ranking uses (contour shape, where the
high point falls, density, syncopation, span, share of steps, last note,
form): 0 when every line falls in the same bucket, 1 when they spread evenly.

For scale, the same measures run over the first eight bars of Twirl's fifteen
public-domain tunes (`apps/twirl/tunes`), which come from many places. They
have no chords in the file, so only the buckets that don't depend on chords
are compared.

## Baseline, 2026-12-13

Twenty seeds on each progression (jazz ii-V-I, minor blues, four
chords, dorian vamp, fiddle tune), the best of 64 candidates per seed, as
"write a melody" does.

|                  | generated | tunes |
|------------------|----------:|------:|
| overall          | 15% | 13% |
| intervals        | 3% | 3% |
| rhythm           | 5% | 16% |
| contour          | 37% | 19% |
| top contour      | `u,d,u,d` in 81% | `d,d,u,u` in 73% |
| span bucket      | middle in 96% (spread 0.15) | middle in 60% (spread 0.84) |
| steps bucket     | some in 91% (spread 0.32) | some in 80% (spread 0.46) |
| syncopation      | some in 90% (spread 0.33) | some in 73% (spread 0.53) |
| contour bucket   | rising in 46% (spread 0.76) | arch in 33% (spread 0.93) |

Per progression, the overall figure is 13% to 17% for ranked lines and 10% to
18% for one candidate with no ranking; the three versions on one screen sit
at 12% to 18%.

## What the baseline says

The sameness isn't in the motifs or the rhythms: exact interval patterns are
as rare as in real tunes, and the generated rhythms are, if anything, less
alike than the tunes' (which share a few stock figures). It is in the
**shape**:

1. **Zig-zag motion.** Four lines in five contain up-down-up-down, and pairs
   of lines share twice as much contour as pairs of tunes do. The generator
   reverses direction 80% of the time after any move.
2. **One span.** Almost every line spans 8 to 14 semitones; the tunes range
   from narrow to wide. The start (40% of the range) and contrast (65%)
   points are fixed, and the ranking pulls toward the middle bucket.
3. **One share of steps, one amount of syncopation.** Nine lines in ten fall
   in the same bucket for each, against 73% to 80% of the tunes.

So the first changes to try are the ones the research doc ("Melodies, lines
and a taste profile for the suite") lists under variety: vary the reversal
habit, the starting register and the target span per line, and stop the
ranking from always preferring the middle bucket. Rerun this report after
each change; the contour and span rows should move toward the tunes'.

## Habits per line, 2026-12-13

Each line now draws habits of its own (`lineHabits` in `generate.ts`, from a
stream separate from the rest of the line): how often it keeps going in the
same direction after a step, how often it fills a real leap, how much it moves
by step, and a register window (narrow, middle or the whole range) with its
own starting point and contrast point. `variety` (0 to 1, default 1) scales
how far the habits stray from the old recipe; at 0 the generator writes
exactly the lines it wrote before (a test holds it to that).

Along with that:

- only a leap of a fourth or more asks to be filled; a third keeps going like
  a step, so arpeggios and scale runs carry on;
- a line that meets the edge of its window turns and stays turned, instead of
  bouncing off the edge note by note;
- the default penalties on the span, share of steps and syncopation buckets
  are lighter, since a heavy default pulled every line to the middle. A taste
  that cares learns its own weights.

The report also counts zig-zag turns (four moves that turn at every note, as
a share of all runs of four moves), the share of lines with at least one, and
how many moves a run in one direction lasts.

|                  | before | after | tunes |
|------------------|-------:|------:|------:|
| zig-zag turns    | 21% | 14% | 10% |
| lines with one   | 89% | 83% | 60% |
| mean run         | 1.58 | 1.80 | 2.27 |
| contour overlap  | 37% | 36% | 19% |
| span bucket      | middle 96% (0.15) | middle 77% (0.60) | middle 60% (0.84) |
| steps bucket     | some 91% (0.32) | some 78% (0.48) | some 80% (0.46) |
| syncopation      | some 90% (0.33) | some 83% (0.50) | some 73% (0.53) |
| contour bucket   | rising 46% (0.76) | flat 41% (0.85) | arch 33% (0.93) |

Range and turning moved toward the tunes; overall contour overlap barely
moved, because every line still repeats one short cell, so its few contour
patterns come back throughout. Lines in a narrow window often read as flat,
which is now the most common contour bucket. Next candidates: more than one
cell per line, and cells that grow from the line's own habits rather than
from one shared recipe.

## A second idea, 2026-12-13

Each line's idea used to fill a unit's first bar and then echo its own start
in the second. Now a line also draws a second idea (a figure of its own, from
a stream separate from the rest of the line) and a way to use it in each
unit's second bar (`Development` in `generate.ts`):

- **echo**: the old way, restating the start of the idea (20% of lines);
- **answer**: the second figure, rhythm and contour (30%);
- **invert**: the start of the idea, upside down (20%);
- **retime**: the idea's contour on the second figure's rhythm (30%).

A sentence's fragments become the first half of each idea, one after the
other. Contrast sections keep their own echo, so the second idea belongs to
the main one. At variety 0 every line echoes, as before.

What the numbers show: very little moved (contour overlap 36% to 35%,
zig-zag 14%, mean run 1.83), and the span spread slipped back a little (0.60
to 0.49, middle in 84%). Measured inside each line, generated lines
already repeated themselves *less* than the tunes do (rhythm patterns 51% vs
75%, contour 33% vs 41%, interval patterns 11% vs 31%), so a single idea
repeated was not what made lines alike across seeds. One gap that does show:
the tunes repeat a note straight away about one move in five (19%), the
generated lines one in twenty (5%), because the recipe never draws a zero
step and the ranking penalises repeats. Repeated notes change the contour
alphabet itself (up, down, same), so they are the next thing to try for the
contour overlap.

## Repeated notes, 2026-12-13

Each line now also has a habit for repeating a note straight away (from none
to two moves in five; the old recipe never drew one), and the ranking's
penalty for a repeated note is light (0.05 a repeat, from 0.25), since tunes
repeat about one move in five.

|                  | before | after | tunes |
|------------------|-------:|------:|------:|
| overall          | 14% | 8% | 13% |
| contour overlap  | 35% | 17% | 19% |
| top contour      | in 78% of lines | in 55% | in 73% |
| repeated notes   | 5% | 16% | 19% |
| zig-zag turns    | 14% | 13% | 10% |
| lines with one   | 79% | 67% | 60% |
| mean run         | 1.83 | 1.83 | 2.27 |
| span bucket      | middle 84% (0.49) | middle 90% (0.34) | middle 60% (0.84) |

This is the change that moved the contour overlap: with up, down and the
same note to choose from, lines stop sharing the same handful of shapes, and
pairs of generated lines are now about as far apart as pairs of tunes.
Lines vary less in span than before, because repeated notes travel less. A
try at letting candidates share a few sets of habits, so the ranking would
pick the best line of each character rather than the character, made little
difference and was left out.

## Caveats

Fifteen tunes is a small reference, in mixed meters, and their first eight
bars are not the same length as an eight-bar generated line. Exact n-gram
overlap misses near-misses (a motif with one interval changed counts as new).
The numbers are for comparing the generator with itself over time, not for
grading a melody.
