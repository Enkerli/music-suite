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

## Caveats

Fifteen tunes is a small reference, in mixed meters, and their first eight
bars are not the same length as an eight-bar generated line. Exact n-gram
overlap misses near-misses (a motif with one interval changed counts as new).
The numbers are for comparing the generator with itself over time, not for
grading a melody.
