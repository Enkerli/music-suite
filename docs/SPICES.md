# Spices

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
