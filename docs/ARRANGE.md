# Arranging: one line in, an ensemble out

*Spec, first draft (2026-12-04). It covers the first target, a **saxophone
soli**: one melody plus its chords in, five saxophone parts out. Barbershop
and SATB come later and reuse the same parts. `PLAN_2026-12.md` lists this
as a big bet; this page is its spec.*

**Status:** a draft for discussion. The sections marked **To decide** need
your answers, ideally after you've played with Filament or one of the
orchestrators. Nothing is built yet.

---

## 1. What it is, in one paragraph

You give it a melody (a MIDI file, or a line played in) and the chords under
it (a leadsheet string such as `| Cm7 | F7 | Bbmaj7 |`, or a chord track).
It gives back a five-part saxophone section, alto 1, alto 2, tenor 1, tenor 2
and baritone, as a MIDI file with one track per horn. With it comes a
**trace** saying, for each melody note, which technique it used, which
voicing it chose, and why it rejected the others. It runs locally, from a
command (`msuite arrange`) or from any suite app, and it gives the same
output for the same input. It can learn your preferences from arrangements
you give it, and keep them in a file you own.

## 2. Why sax soli first

- **It uses the most voicing primitives.** Close position, drop 2, drop 2
  and 4, spread, tension substitution and approach-tone techniques. Barbershop
  (mostly close position, melody in the second voice) and SATB (independent
  lines) can reuse most of these.
- **Soli writing is homophonic.** Every voice moves with the lead, so the
  first engine harmonizes one note at a time and leaves counterpoint for later.
- **It has a well-taught written tradition**: block chords, drop voicings,
  low-interval limits, approach-tone harmonization. That gives the tests
  something to check against.
- **It fits the wind rig.** The melody can come from a breath controller
  into Vane, and come back as a section.

## 3. Who it serves

Personas follow `docs/personas.md`:

- **Wind-controller performer (1):** plays a line and hears a section. Later
  this could happen live, in the Workspace or on the FM-1.
- **Theory explorer / educator (3):** the trace explains each choice, so a
  student can see why drop 2 was chosen over close position, and where a
  diminished passing chord came from.
- **Producer curating material (4):** MIDI out to a DAW, with one track per
  horn and the trace alongside.
- **Systematic maker (7):** deterministic, with test vectors and options
  as plain data, so it can be scripted and ported.

## 4. The section

Concert pitch throughout: the MIDI is concert, as a DAW expects. Written
pitch is a display concern, for a later notation output (§12).

| Part | Instrument | Sounds | Full range (concert, MIDI) | Comfortable soli range (concert) |
|---|---|---|---|---|
| 1 | Alto 1 (lead) | a major 6th below written | D♭3–A♭5 (49–80) | **To decide**; a starting guess is F3–E♭5 |
| 2 | Alto 2 | same | 49–80 | the same guess |
| 3 | Tenor 1 | a major 9th below written | A♭2–E♭5 (44–75) | **To decide**; a starting guess is B♭2–B♭4 |
| 4 | Tenor 2 | same | 44–75 | the same guess |
| 5 | Baritone | an octave and a major 6th below written | C2–A♭4 (36–68, with low A) | **To decide**; a starting guess is D♭2–E♭4 |

The section is data, not code: `{ id, name, transposition, range, comfortable }`
per part. The same engine can then voice a trombone section, four saxes, or
three horns.

## 5. Inputs and outputs

**In:**
- **Melody:** `InputNote[]` (onset, duration, note, velocity). It's read
  from an SMF with `@enkerli/midi`'s `readSmfNotes`; when the line is
  polyphonic, only the highest note at each moment is kept.
- **Chords:** a `HarmonicFrame[]`, from `parseLeadsheet` and
  `realizeLeadsheet` (theory), or from a chord track through chord detection.
- **Options:** the section, technique preferences, a seed (used only where
  choices tie), the trace level, and optionally a learned model (§9).

**Out:**
- **An `ArrangedSection`:** one `PhraseEvent[]` per part. It reuses
  accompaniment's event type, including its `voice` and `chordRelation`
  fields, together with the `HarmonicFrame[]` and `Meter`.
- **An SMF** (type 1, one track per part, track names set) written with
  `createSMF`.
- **A trace** in accompaniment's shape (`TraceHeader` with engine, version,
  seed, source and options, then one entry per melody note), at the levels
  `none`, `summary`, `events` and `full`.

## 6. Techniques

Each melody note gets a **technique**, which produces one or more candidate
voicings. A search then picks among the candidates (§7).

### 6.1 Voicings for chord tones and tensions (the lead note fits the chord or its scale)

| Technique | What it does | Where it tends to fit |
|---|---|---|
| **4-way close + lead doubled** | Four chord notes within an octave under the lead; the baritone doubles the lead an octave below | Lead in a high-middle register, short notes, fast passages |
| **Drop 2** | Close voicing with the second voice from the top dropped an octave; the baritone doubles the lead an octave below, or takes the root | Lead in the middle register; the most common soli sound |
| **Drop 2 and 4** | The second and fourth voices dropped an octave | Wider; lower or longer notes |
| **Drop 3** | The third voice dropped | An alternative to drop 2 |
| **Five-part with a tension** | Five different notes: one note is replaced by a tension (9 for the root, 13 for the 5th, 11 for the 3rd on minor chords), with the baritone on the root or 5th | Long notes, ends of phrases, rich chords |
| **Spread** | Root or 5th in the baritone, the guide tones (3rd and 7th) in the middle, tensions on top | Long final notes; a low lead with room above the baritone |
| **Unison / octaves** | Every horn on the lead, in one or two octaves | Lines too low or too fast to voice; a deliberate contrast |

**The chord's notes** come from theory's `chordScaleFor`: chord tones,
usable tensions and avoid notes. Which tensions are allowed is an option,
with a default by chord family:
- **Major:** 9, ♯11, 13.
- **Minor:** 9, 11.
- **Dominant:** 9, ♭9, ♯9, ♯11, ♭13, 13, as `chordScaleFor` allows for that
  chord's scale.

### 6.2 Notes outside the chord (approach-tone techniques)

The melody note's relation to the chord is already worked out by
accompaniment's `extractPhrase` and `chordDegreeOf`. It assigns categories
such as `chord-tone`, `extension`, `scale-tone`, `chromatic-approach`,
`passing-tone`, `neighbor-tone`, `anticipation` and `suspension`. The
arranger reuses these.

| Technique | What it does |
|---|---|
| **Diatonic (scale-chord)** | Voices the passing note with the chord scale's own notes in the same voicing shape |
| **Chromatic parallel** | Moves the whole target voicing a half step, approaching the next chord from above or below |
| **Dominant approach** | Voices the passing note as part of the target chord's V7 (or its ♭9 form) |
| **Diminished approach** | Voices the passing note as a diminished seventh chord. Over a 6th chord this is the "6th–diminished" scale approach |
| **Planing** | Moves the previous voicing's shape in parallel with the lead |
| **Leave it in unison** | For fast ornaments, where voicing would make the line muddy |

An **anticipation** (a melody note arriving early before a chord change) is
voiced with the *next* chord. A **suspension** keeps the previous voicing
until the melody resolves.

### 6.3 Rules that every voicing has to meet

These are hard constraints. A candidate that breaks one is repaired or
dropped, and the trace says which.

1. **Ranges:** each part inside its full range, and penalized outside its
   comfortable range.
2. **Low-interval limits:** no interval between two adjacent voices below
   its limit. For example, a minor third shouldn't sit below about C3, and a
   major third below about B♭2. The table is data, from a commonly taught
   set of limits; **To decide** which source we follow.
3. **No minor 9th between voices**, except the ♭9 of a dominant chord
   against its root.
4. **The lead is always on top**, and every other part stays below the one
   above it, except where crossing is enabled as an option.
5. **No doubled avoid notes.** No voice holds an avoid note against a
   sustained chord tone a half step below it.

## 7. Choosing among candidates

The engine produces several candidates for each melody note:
- a set of techniques;
- the voicings each technique allows;
- for drop voicings, a choice of baritone note.

It then runs a **dynamic-programming search** over the whole phrase, a
Viterbi-style pass. It picks the path with the lowest total cost.

**Cost per voicing:**
- distance from comfortable ranges;
- how close the voicing comes to the low-interval limits;
- tension use against the preference settings;
- muddiness: too many notes below about C3.

**Cost per transition:**
- inner-voice motion, measured as each voice's absolute movement;
- leaps in the inner voices above an octave;
- switching techniques too often (soli stays consistent within a phrase);
- parallel octaves between non-doubled parts.

Because the search sees the whole phrase, inner voices move smoothly even
though each note is harmonized separately. All weights are options, and the
learned model (§9) can set them. The trace records, for each note, the
chosen voicing, the runner-up, and the term of the cost that decided between
them.

The search has to be fast. A phrase of 32 notes with about 40 candidates per
note means about 50,000 transitions to score, which is trivial in TypeScript and also
manageable in C on the FM-1.

## 8. Autodivisi

Autodivisi means the number of independent parts changes as the music
changes. In a soli it decides, for each note or each group of notes:

- **When the lead drops too low** for a five-part voicing within the
  low-interval limits, the section narrows. First to four parts with the
  baritone doubling, then to three, then to unison or octaves. The trace
  says which constraint forced it.
- **When notes get long, or a phrase ends**, the section opens up to
  five-part with a tension, or a spread voicing.
- **When notes get short and fast**, the section closes up to four-way
  close, or unison for ornaments.
- **When a part has no comfortable note**, it rests, the remaining parts
  revoice, and the trace says so.

These are costs in the same search (§7), with thresholds as options. They are
not a separate pass. That way the search can't narrow to unison on one note
and open back up on the next.

**To decide:** should parts drop out and come back mid-phrase, or only
change at phrase boundaries (a rest of a set length, a bar line, or a
marker)? Both are possible. Filament's behaviour is a useful reference here.

## 9. Learning from your arrangements

This follows the same pattern as GloriArp's `StyleModel`. GloriArp's
`createStyleModel` and `addTake` learn comping from takes; this learns
voicing preferences from **example soli**: a five-track MIDI file plus chords.

From each example, the model records:
- **Technique** chosen, by lead register, note length, metric position and
  melody-note category.
- **Tensions** used, by chord family.
- **Baritone** choice (root, 5th or lead doubled).
- **How often the technique changes** within a phrase.

These become the cost weights in §7. The model is a versioned JSON file
(`ARRANGE_MODEL_V`), validated, and built up one example at a time like
`addTake`. You keep it; nothing is sent anywhere.

Learning starts *after* the deterministic engine works. A model can only
change the costs, never the hard rules in §6.3.

## 10. Where the code goes

| Piece | Package | Why there |
|---|---|---|
| Voicing primitives: close, drop-N, spread, tension substitution, low-interval check, interval-between-voices checks | `@enkerli/theory` (`voicing.ts`) | Pure pitch functions, useful beyond arranging (ProgGenie, PickPCS, the FM-1's chord mode). Pinned by vectors so the Lua and C ports match |
| Section definitions, techniques, candidate generation, search, autodivisi, trace | `@enkerli/arrange` (new) | The arranger itself: headless, with no DOM, WebMIDI or storage, as `accompaniment` is |
| Learning (§9) | `@enkerli/arrange` (`model.ts`) | Same shape as `accompaniment`'s model |
| `msuite arrange` | `@enkerli/cli` | Melody and chords in, SMF and trace out |
| A page to play with it | `apps/` (later) | After the engine works |

**New vectors:**
- `packages/theory/vectors/voicing.json`: for each input chord and lead
  note, the voicing every technique should produce.
- `packages/theory/vectors/low-interval-limits.json`: the limits table and
  checks against it.

## 11. Slices

Each slice ends with tests passing and something you can run.

1. **Voicing primitives in theory**, with vectors: close, drop 2, drop 2 and
   4, drop 3, spread, tension substitution, low-interval and minor-9th checks.
2. **A first harmonizer.** It voices chord tones and tensions only (§6.1),
   one technique at a time, with hard rules and ranges. `msuite arrange`
   reads MIDI and a leadsheet and writes a five-track SMF. Melody notes
   outside the chord are left in unison and marked in the trace.
3. **Approach tones** (§6.2), using accompaniment's categories.
4. **The search** (§7) and **autodivisi** (§8), replacing "one technique at
   a time". Traces at full detail.
5. **Learning** (§9) from example soli.
6. **A page** in `apps/` (or a Workspace panel): play a line, hear the
   section, read the trace.

After that, open in any order: barbershop (lead in the second voice;
dominant sevenths as the core sound) and SATB (independent lines, so real
voice leading, where theory's `minimalVoiceLeading` comes in). Then a C port
of the core for the FM-1, and MusicXML output for written parts.

## 12. Out of scope for now

- Counterpoint and independent lines (SATB comes later).
- Reharmonization: the chords you give are the chords it uses.
- Notation and transposed written parts (MusicXML is a later slice).
- Sound: it writes MIDI, and the sounds are up to you (Vane, a sampler,
  the FM-1).
- Real-time use; it works on whole phrases first.

## 13. Test phrases

These three are placeholders I wrote. Replace them with your own once you've
played. They're in concert pitch, 4/4, at 120 BPM.

**A. Block chords over ii–V–I** (chord tones, a tension, a chromatic
approach, a long final note):

```
| Cm7            | F7             | Bbmaj7        |
| Eb5 D5 C5 Bb4  | A4 C5 Eb5 E5   | F5 (whole)    |
```

It checks:
- **D5 over Cm7** is the 9th: does the engine voice it as a tension, rather
  than treat it as a passing note?
- **E5** approaches F5 chromatically: is it voiced as a chromatic or a
  dominant approach?
- **The last bar** is a long note at a phrase end: does the section open up
  to five parts with a tension, or a spread voicing?

**B. A low lead** (autodivisi):

```
| Gm7            | C7             | Fmaj7         |
| D4 C4 Bb3 A3   | G3 (half) Bb3 (half) | A3 (whole) |
```

As the lead goes down to G3, a four-way close voicing under it would break
the low-interval limits. It checks whether the section narrows (and to how
many parts), says why in the trace, and opens up again where it can.

**C. Eighth notes, an approach and a diminished passing chord:**

```
| Bb6                               | Eb7                 |
| Bb4 C5 D5 Db5 D5 F5 G5 Gb5 (8ths) | G5 (half) Eb5 (half)|
```

It checks:
- **Db5 and Gb5** are chromatic approach notes: are they voiced as
  diminished chords (the 6th–diminished approach) when that option is on?
- **C5** is a scale note over B♭6 (the 9th): does the engine voice it
  diatonically, or as a tension?
- **Gb5** approaches the next bar's G5 across the change to E♭7: is it
  voiced with the chord it sounds over, or as an approach to the next one?
- **At eighth-note speed**, does consistency of technique hold up?

## 14. To decide (your answers shape slice 1 and 2)

1. **Comfortable ranges** (§4): do the starting guesses suit the sound
   you want, or is your section a lighter or a heavier one?
2. **Baritone default:** should it double the lead an octave below (a
   brighter, more unified sound) or take the root (a fuller bass)? Or should
   that depend on the lead's register?
3. **Low-interval limits** (§6.3): which source should the table follow?
4. **Autodivisi** (§8): may parts drop out mid-phrase, or only at phrase
   boundaries?
5. **Tensions:** do you have default tensions you like per chord family, for
   instance always the 9th on minor chords, or ♭9 or 13 on dominant chords?
6. **Input:** for the first slices, is a leadsheet string plus a melody MIDI
   file enough, or should chord detection from a chord track come first?
7. **Reference material:** which arrangements (yours, or ones you admire)
   should become the first examples for learning (§9)? Only their MIDI and
   chords are needed, and they stay local.
