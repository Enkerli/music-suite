# Chords for a Melody

`@enkerli/harmonize` suggests chords for a melody. It is the other direction of the arranger's chain: there, chords
come first and a melody is written over them (`@enkerli/melody`); here, a melody comes first and chords are found
under it. The chords it picks can go straight to the arranger.

It is a tool for trying things, not an authority. A lead sheet's own chords are one good answer among several, and
the engine is built to show you several, say why it chose each chord, and learn which ones you like.

**Status:** engine, `msuite chords`, and the Consort page. Checked by numbers against 60 lead sheets (below).
**Not yet heard** by anyone but its tests.

## Two styles

- **Contemporary** (the default). Colour chords on every root (maj7♯11, 7sus4, m11, 7♯11) alongside the corpus's
  chords. The chord scale of a major seventh chord is Lydian, so a melody's natural fourth over it is heard as an
  avoid note and its ♯11 as a tension. Roots may move by step or third, or keep one chord quality while the root
  moves (planing, constant structure), about as freely as by fifth. Moves the corpus has no numbers for are
  allowed at a small cost.
- **Functional.** The corpus's own chords (triads and sevenths), its common moves, and a stronger pull to start
  and end on the tonic. Tensions only count when they're in the key.

## How it chooses

The melody is cut into **slots**: half bars in an even meter by default (`--rhythm bar|half|beat`). A chord can
change at the start of any slot.

**The vocabulary** is the corpus's chords in the key, as Roman numerals realized as chord symbols: ProgGenie's
transition counts, projected onto triads, sevenths or both (`--palette`). The contemporary style adds the colour
chords above. Each chord knows how common it is, and how common each move between two chords is.

**Each melody note** gets a role against each chord. Only the chord's core is used for this: root, third (or sus),
fifth, and seventh (or sixth). So a melody isn't swallowed by an eleventh chord that happens to contain every note.

| Role | What it means | Cost per beat: functional (contemporary) |
| --- | --- | --- |
| chord tone | in the core | 0 |
| seventh | the chord's 6, ♭7 or 7 | 0.6 |
| tension | an extension in the chord, or a tension of its chord scale | 1.1 (0.3) |
| in the key | a note of the key, outside the chord and its scale | 2.8 |
| half step above a chord tone | the classic avoid note (the fourth over a major third) | 2.7 |
| outside | in neither the key nor the chord | 1.05 |

These numbers were set by the search described below, not by hand. It found outside notes cheaper than notes of the
key outside the chord. A likely reason, not checked: most outside notes are passing or approach notes that no
chord in the vocabulary contains, so a higher cost only adds chord changes without finding the sheet's chord.

Each note's cost is weighed by its length and its place: full on a strong beat or when held into the slot, half
otherwise.

**Each move** between chords has features too:
- how uncommon the move is in the corpus, in bits, or "uncharted" when either chord isn't in it;
- the root's motion (fifth, step, third, tritone, same root);
- planing;
- a change at a bar line or inside a bar, or a chord held over a bar line;
- a chord held into a third bar;
- not starting or not ending on the tonic;
- how colourful a chord is (a triad, a seventh, more), counted per bar it sounds.

Every feature has a **weight**, and the cheapest path through the whole melody wins (a Viterbi search: every slot,
every chord, every move, at once). So a chord is chosen for the phrase, not for its notes alone.

## Why each chord: the trace

Every chord comes with:
- the melody's notes over it, each with its role and degree ("D5 tension (9)");
- how often the corpus makes the move into it ("after IIm7, the corpus goes to V7 71% of the time");
- the **runner-up**: the best other chord for the same span, everything else unchanged, its margin, and the
  difference that weighed most between the two ("Gm7 came second (by 0.39); the difference that weighed most: a
  chord held over the bar line").

`msuite chords --explain` prints it; the Consort page shows it under **Why these chords**.

## Versions and taste

`--versions 3` (or the page, always) gives three progressions. Version 0 is what the current weights choose. The
others shift every weight a little at random (never changing a cost into a reward), keep only paths that differ
from the earlier ones in at least a quarter of their slots, and say how they lean: "busier", "more colour",
"further from the corpus", and so on.

Picking one teaches a **taste**: a small file of weight changes (kind `harmonize`), the same format as the other
tastes. A lead sheet whose chords you love can teach it too (`--learn-from`). Its progression is preferred over
the engine's own versions for the same melody, and only the feature totals are kept.

## Playflows

**On the Consort page.**
1. Step 1, **Chords for a line (MIDI)**: the file's top line is used. Choose the **Harmony** style.
2. Three versions appear. **Play** each with the line; open **Why these chords**.
3. **These chords**: they become step 1's bars and key, the line becomes the chosen melody, and three voicings
   follow in step 3.
4. Or start from a melody written or brought in step 2: **Suggest other chords for it**.

**From the command line.**

```sh
msuite chords --line "E5:1 D5:1 C5:2 D5:1 E5:1 G5:2" --explain          # bars, then why each chord
msuite chords --leadsheet song.mxl --style functional                    # beside the sheet's own chords
msuite chords --melody line.mid --versions 3 -o chords.mid               # chords.v0.mid … v2.mid to hear
msuite chords --choose 1 --versions-file chords.versions.json --model chord-taste.json   # also adds the pick to chord-taste.choices.json
msuite chords --melody line.mid --arrange soli.mid --section sax-soli    # chords, then a section
arr=$(msuite chords --melody line.mid) && msuite arrange --chords "$arr" --melody line.mid -o soli.mid
```

Piped, it prints only the bars. From a lead sheet:
- its key is used (else the key is estimated from the melody, or given with `--key Eb`, `--key Cm`);
- a pickup moves the bars to where the sheet has them;
- the sheet's chords are shown beside, with the share of beats on the same root.

`-o` writes two tracks: the melody, and the chords as plain held voicings to hear them (the root from E2 up, the
rest from G3 up).

## How the defaults were set

**The data.** OpenEWLD lead sheets: the melody and its chord symbols. The first 32 bars of each, the melody alone
as input, the sheet's chord roots as the thing compared. Weights were searched on 100 tunes and checked on 60
others (every eighth file). These numbers say how often the engine lands on the sheet's root. They don't say
whether its chords sound good; a different chord is often a fine one.

**Baselines on the 60 held-out tunes**, in the sheet's key:

| | Same root as the sheet |
| --- | --- |
| The tonic throughout | 37% of beats |
| One diatonic triad per bar: the one whose notes the melody sounds longest (ties to I, V, IV first) | 46% |
| **Functional, first version** | **43%** (0.77 chords a bar) |
| **Contemporary, first version** | **36%** (0.73 chords a bar; colour chords on 20% of bars) |

The sheets change chords 1.1 times a bar. The melody sounds the chord's root on only 24% of beats, which is part of
why roots are hard to guess from a melody.

The simple triad rule does as well as the functional style on this measure. The engine's case rests on the rest:
sevenths and colour, the moves, versions, a trace, and a taste that learns.

**How the search went.**
1. Learning the weights from pairwise picks (Bradley–Terry) was tried first. It ran away: several features move
   together (a change of chord also changes its colour and its move), and the extreme versions dominated.
2. A structured perceptron shrank all the weights toward zero: only their ratios matter to the search, and
   nothing held the scale.
3. A plain **coordinate search** on root agreement worked, one weight at a time, on the training tunes.
4. Two fixes to the model mattered most:
   - functional tensions limited to the key;
   - the seventh as a role of its own.

   Before them, a major seventh chord absorbed every diatonic note under its Lydian scale. Together they raised
   root agreement from 39% to 46% (before the hold cost, below).
5. The contemporary style was then moved by hand toward colour from the functional weights (cheaper tensions,
   moves and planing; triads cost a little, colour is sought).
6. **The hold cost came last.** Trying it on *Shenandoah* gave one Fmaj7♯11 held for nine bars: once a
   chord fits a diatonic stretch, holding it is cheaper than any move. On the 60 tunes, the longest hold averaged
   4.8 bars (functional) and 6.1 (contemporary), against 2.7 in the sheets. The search now knows how long the
   current chord has been held, and a chord held into a third bar costs more for each further bar line. At 0.3
   (functional), and 0.4 with colour at −0.2 (contemporary), the longest hold is 2.6 and 2.5 bars, and a hold of
   three bars or more comes about once a tune, as in the sheets. It cost 2 points of root agreement (45% to 43%).

**The key.** Krumhansl–Kessler profiles over the melody's durations, with the last note weighed four more times.
Against the key of the sheets' chords, that matches 74% of tunes. Without the last-note weight it matches 55%;
heavier weights add little (75% at ten times).

## Not yet

- Heard. Nobody has listened to the suggestions except by reading them.
- Slash chords and inversions; a bass line of its own.
- Chord changes faster than the slot grid (two chords in a half bar).
- Secondary dominants and tritone substitutions as moves of their own (they appear only where the corpus has them).
- MusicXML lead sheets on the Consort page (the command line reads them).
- On the FM-1.
