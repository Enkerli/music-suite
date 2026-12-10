# Spices

Spices come in two layers: **chord colours** choose chords (step 1), and **voicing spices** voice them
(step 3). Motion (planing, a pedal) is part of both for now; it may move to Shape.

## Chords (step 1)

Code: `packages/arrange/src/colours.ts`. They rewrite the step 1 frames, whatever made them (typed, New
progression, suggested for a line, a lead sheet), on top of the bars as typed: the line under the bars
shows the chords as heard, and the Chord colours box lists each change. Turn a colour off and the chords
come back. Where a melody is chosen, a change is kept only if the melody's notes of a beat or longer fit
the new chord (a chord tone or a tension, never a half step above a chord tone).

| Colour | What changes | Example |
|---|---|---|
| Double tonic | a held major or minor chord trades bars with the major chord a whole step below wherever the melody sits better on it, as many Irish and Scottish tunes move between two centres ([CONSORT_IRISH.md](CONSORT_IRISH.md)); with no melody, every other bar | D D D D → D C D C; Em Em → Em D |
| Two-chord alternation | a chord held for bars alternates, every other bar, with a second chord the melody fits (in the key first): IV, vi, ii or iii under a major chord; iv, bVI, bVII or IV under a minor one; its ii or its I under a dominant | G G G G → G C G C |
| Approach dominants | the last bar of a held chord becomes the next chord's dominant (a secondary dominant), or its tritone substitute | G G Am → G E7 Am |
| Octatonic cycle | a dominant held for three bars or more moves by minor thirds, the four dominants of one octatonic scale | D7 D7 D7 D7 → D7 F7 Ab7 B7 |
| Augmented passing chords | a major chord rising a fourth, or going to its relative minor, passes through its augmented triad (second half of its span) | C F → C C+ F |
| Chromatic mediants | a minor chord a third from the major chord before it becomes major | C Am → C A |
| Tritone and minor-third substitutes | a dominant falling a fifth becomes the dominant a tritone or minor third away (the octatonic family) | G7 C → Db7 C, Bb7 C or E7 C |
| Constant structure | every chord becomes a major triad on its own root | Dm7 G7 C → D G C |
| Modal colour | in major, IV becomes II (Lydian); in minor, iv becomes IV (Dorian) | C F G → C D G |

The first three work on held chords, found in the chords as given; they apply first (approach, octatonic,
alternation), then substitutes, modal, mediants, constant structure and augmented, so an augmented passing
chord can lead into a substitute. Seeded: the same chords give the same colours. A root outside the key's
scale is spelled with a flat (Ab7 in G, not G#7). A colour that is on and changed nothing says why: none
of what it looks for, or the melody's long notes kept its changes out.

On 60 tunes from a local ABC corpus, with functional chords suggested for their melodies (counts only):
36% of bars held the chord before them; with alternation and approach dominants, none did. Alternation
changed all 60 tunes (8 chords each on average), approach dominants 52; the octatonic cycle changed one
(it needs a dominant held three bars and a melody that fits it).

Not yet: more octatonic progressions, minor triads moved by thirds, modal pedals in the chords, an amount
per colour (alternation may be too busy on long runs: to judge by ear), and the step 1 Harmony control (which only shapes chords suggested for a line)
brought together with these (the information-architecture pass).

## Voicing (step 3)

Colour voicings for a soli, over the tune's own chords. Code: `packages/arrange/src/spices.ts`; the
voicings are in `candidates.ts` (`spiceCandidates`). On the page: step 3, the Spices row, under Shape
(saxophone sections only; barbershop and SATB keep their own rules).

A spice is data:

- **techniques** it offers, beside the soli's own;
- **weights** it sets in the search, for those techniques and for how they move;
- a **target**: numbers measured, bar by bar, from reference examples of the technique (the examples
  stay local). The tests check that each spice moves its own measure well above the plain soli.

A spice colours the chords; it doesn't reharmonize. With none on, the arrangement is exactly as before.

| Spice | Voicing | Moves | Measure (target) |
|---|---|---|---|
| Augmented triads, planed | an augmented triad under the lead, close or open | as a block | augmented 0.91, planed 0.48 |
| Quartal harmony | fourths down from the lead in the chord-scale (the soli's own `quartal`) | a little planing | adjacent fourths 0.45 |
| Parallel fifths | the lead doubled a fifth and an octave below, or fifths stacked down | as a block; parallel octaves allowed | adjacent fifths 0.26 |
| Upper-structure triads | a major triad with the lead on top (as its root, third or fifth), over the root | — | top two notes a fourth apart 0.59 |
| Modal pedal | close or drop 2 over a held bass (the first chord's root) | lead and bass apart | bass held over a change 0.40, contrary 0.48 |

Each voicing takes the chord's root as its bass; where that makes a minor ninth, it takes its own lowest
note an octave down.

## Measures

`spiceMetrics(result)` gives, for an arrangement's chosen voicings: `augmented` (notes holding an
augmented triad), `adjFourths` and `adjFifths` (adjacent intervals), `top4th`, `planed` (moves where every
part above the bass moves by the same interval), `pedal` (chord changes the bass holds over) and
`outerContrary`. Run `VITEST_SPICES=1 npx vitest run packages/arrange/src/spices.test.ts` to print each
spice's measures beside its target.

On the test tune, first pass (unheard): augmented 0.78, planed 0.65; adjacent fourths 0.55; adjacent
fifths 0.31; top fourth 0.70; pedal 0.60, contrary 0.63.

## Not yet

- Spices meant to change the chords (octatonic colour, roots by tritone or third, minor triads over
  shifted basses): they need a reharmonizing step, not a voicing.
- An amount per spice: with several on, the one with the strongest weights takes over.
- Judging any of this by ear.
