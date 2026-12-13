# Arranging: one line in, an ensemble out

*Spec, first draft (2026-12-04). It covers the first target, a **saxophone
soli**: one melody plus its chords in, five saxophone parts out. Barbershop,
counterpoint and SATB followed (§16-18) on the same engine.
`PLAN_2026-12.md` lists this as a big bet; this page is its spec.*

**Status:** the questions in the first draft are answered (§14), and the
longer chain this belongs to, progression then melody then arrangement,
each learning from your feedback, is §15.

**Built so far:**
- Slice 1: voicing primitives in `@enkerli/theory` (`voicing.ts`, `vectors/voicing.json`).
- Slices 2 to 4 together: `@enkerli/arrange`, which has candidates for
  every technique in §6 plus a three-part "trio" for low lines, approach
  tones, the whole-phrase search with runner-ups, and autodivisi as costs.
  It comes with `msuite arrange` and a format-1 MIDI writer in
  `@enkerli/midi`.
- Slice 5: versions and learning from your choices (`preference.ts`,
  generic so the melody generator shares it). One pick nudges the taste;
  a few consistent picks reproduce what you chose.
- The melody generator (§15): `@enkerli/melody` and `msuite melody`, with
  versions, picks, learning from example tunes (local files or URLs; the
  chords are detected under the tune's top line), and `--arrange` to voice
  the result straight away.
- Slice 6: the page, `apps/arranger` (Consort, formerly the Arranger, on the showcase): chords
  (typed or generated), three melodies, three voicings, play them, pick
  one at each step, and see why each chord sounds as it does. Tastes are
  kept on the device and exported as the same files the CLI reads.
- Barbershop (§16): a second section, `--section barbershop` and a
  "Section" menu on the page. The melody goes to the lead, under the
  tenor; a "ring" measure scores closeness to one fundamental's harmonics.
- Counterpoint (§17): `counterpoint.ts`, `msuite counter`, and three
  "lines against it" choices on the page. One or two lines with their own
  rhythm, against the melody and each other.
- SATB (§18): a choir section (`--section satb`, "Choir (SATB)" on the
  page) with chorale voice leading: complete chords, inversions, leading
  tones up, sevenths down, no parallel fifths or octaves, ties for held
  voices.
- The plugin (§19): `plugins/consort-dpf`, the page as a MIDI effect. The
  chosen version plays with the host's transport, a channel per part; a
  line (and its chords) can be recorded from MIDI in; the session keeps
  everything. Built and run on Linux; not yet tried in a DAW.
- The FM-1 (§11, last): the engine in C in mvane yard (`core/arrange.c`),
  checked against this package's own results (27 phrases: candidates,
  paths, runners-up, versions, learning), and the playflow built on it
  (mvane yard 0.21-dev): a recording's line and chords split (this
  repo's `detectChordFromPcs` and dictionary, in C), arranged on the
  RECORDINGS layer (K3 SECTION, K4 VERSION), saved as notes, the taste
  learned from the pick. Checked on the desktop and in mvane yard's host
  simulator; the firmware builds and fits; not yet run on a device. See
  mvane yard's
  [docs/ARRANGE.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/ARRANGE.md).

Try it:

```
msuite arrange --chords "Cm7 | F7 | Bbmaj7" \
  --line "Eb5:1 D5:1 C5:1 Bb4:1 A4:1 C5:1 Eb5:1 E5:1 F5:4" --explain -o soli.mid
msuite arrange --section barbershop --chords "C | A7 | D7 | G7 | C" \
  --line "G4:2 E4:2 A4:2 G4:2 Gb4:3 E4:1 Gb4:2 A4:2 G4:2 F4:1 E4:1 D4:2 C4:2" --explain -o quartet.mid
msuite counter --chords "Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7" \
  --line "A4:1 F4:1 D4:1 E4:1 F4:3 G4:1 E4:2 D4:1 C4:1 B3:2 E4:2 Db4:1 E4:1 G4:2 F4:1 E4:1 D4:1 A4:1 G4:1 F4:1 E4:1 D4:1 B3:1 G3:1 C4:8" \
  --lines above,below --explain -o trio.mid
msuite melody --chords "Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7" -o line.mid --arrange choir.mid --section satb
```

The whole chain, from a generated progression:

```
msuite generate --length 8 --bars-only | msuite melody -o line.mid --arrange soli.mid
msuite melody --chords "…" --versions 3 -o line.mid --model melody-taste.json   # then --choose K
msuite melody --learn-from tune.mid --learn-from https://…/other.mid --model melody-taste.json
```

Versions and learning:

```
msuite arrange --chords "Cm7 | F7 | Bbmaj7" --line "…" --versions 3 -o soli.mid --model taste.json
#   writes soli.v0.mid, soli.v1.mid, soli.v2.mid and soli.versions.json; listen, then:
msuite arrange --choose 2 --versions-file soli.versions.json --model taste.json
#   every later run with --model taste.json starts from what you picked
```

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

- **Rig player:** plays a line and hears a section. Later this could happen
  live, in the Workspace or on the FM-1.
- **Ear player:** brings a tune and hears it arranged several ways, keeping
  the version they'd play again.
- **Facilitator:** the trace explains each choice, so a student can see why
  drop 2 was chosen over close position, and where a diminished passing
  chord came from.
- **Tinkerer:** MIDI out to a DAW, with one track per horn and the trace
  alongside; deterministic, with test vectors and options as plain data, so
  it can be scripted and ported.

## 4. The section

Concert pitch throughout: the MIDI is concert, as a DAW expects. Written
pitch is a display concern, for a later notation output (§12).

Every saxophone has the same fingerings, so the comfortable range is one
**written** range for all of them, written low C to the C two octaves above
(C4–C6, MIDI 60–84), moved by each instrument's transposition. The sounds
will mostly be softsynths, so ranges are soft limits (costs), not rules.

| Part | Instrument | Sounds | Full range (concert, MIDI) | Comfortable (concert, MIDI) |
|---|---|---|---|---|
| 1 | Alto 1 (lead) | a major 6th below written | D♭3–A♭5 (49–80) | E♭3–E♭5 (51–75) |
| 2 | Alto 2 | same | 49–80 | 51–75 |
| 3 | Tenor 1 | a major 9th below written | A♭2–E♭5 (44–75) | B♭2–B♭4 (46–70) |
| 4 | Tenor 2 | same | 44–75 | 46–70 |
| 5 | Baritone | an octave and a major 6th below written | C2–A♭4 (36–68, with low A) | E♭2–E♭4 (39–63) |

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
- **A lead sheet in MusicXML** gives both: `@enkerli/musicxml` reads the melody and
  the chord symbols at their positions, and `framesFromChordTimes` turns the symbols
  into frames (`msuite arrange --leadsheet song.mxl`, or Consort's "Open a lead sheet").
- **Options:** the section, technique preferences, a seed (used only where
  choices tie), the trace level, and optionally a learned model (§9).

**Out:**
- **An `ArrangedSection`:** one `PhraseEvent[]` per part. It reuses
  accompaniment's event type, including its `voice` and `chordRelation`
  fields, together with the `HarmonicFrame[]` and `Meter`.
- **An SMF** (type 1, one track per part, track names set) written with
  `createSMF`.
- **A score in MusicXML** (`--musicxml`, or Consort's MusicXML buttons): one staff per part, saxes transposed,
  voices in their clefs, chord symbols over the lead. Examples and a comparison with
  Bach's chorales: [ARRANGING_EXAMPLES.md](ARRANGING_EXAMPLES.md).
- **A trace** in accompaniment's shape (`TraceHeader` with engine, version,
  seed, source and options, then one entry per melody note), at the levels
  `none`, `summary`, `events` and `full`.

## 6. Techniques

Each melody note gets a **technique**, which produces one or more candidate
voicings. A search then picks among the candidates (§7).

### 6.1 Voicings for chord tones and tensions (the lead note fits the chord or its scale)

| Technique | What it does | Where it tends to fit |
|---|---|---|
| **4-way close** | Four chord notes within an octave, the lead on top; the baritone on the root below them | Lead in a high-middle register, short notes, fast passages |
| **Drop 2** | Close voicing with the second voice from the top dropped an octave; the baritone on the root | Lead in the middle register; the most common soli sound |
| **Drop 2 and 4** | The second and fourth voices dropped an octave | Wider; lower or longer notes |
| **Drop 3** | The third voice dropped | An alternative to drop 2 |
| **Five-part with a tension** | Five different notes: the root in the baritone, and over it, in drop 2, the other chord notes and a tension of the chord scale (with the root in the lead, the tension takes the 5th's place) | Long notes, ends of phrases, rich chords |
| **Spread** | The root in the baritone, a guide tone (3rd or 7th) above it, the other notes on top | Long final notes; a low lead with room above the baritone |
| **Quartal** | Fourths stacked down from the lead within the chord scale (perfect, or a diatonic augmented fourth), the baritone on the root | Modal passages, open sounds; a contrast with tertian blocks |
| **Unison / octaves** | Every horn on the lead, in one or two octaves | Lines too low or too fast to voice; a deliberate contrast |

**The baritone takes the root** (§14): the root of the chord the saxes
sound. For an approach chord (§6.2) that is the passing chord's root: the
dominant's root, or for chromatic planing the next root moved by the same
half step; a diatonic approach keeps the current chord's root under the
moved voices. Only unison, a deliberate contrast, takes it elsewhere. Across
60 OpenEWLD tunes arranged for the saxes, the baritone left the lead sheet's
root on 429 notes before this rule and on 92 after, all of them approach
chords on their own roots (unison not counted).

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
| **Diatonic (scale-chord)** | Moves the next chord's voicing a step along the chord scale, with the current chord's root in the baritone |
| **Chromatic parallel** | Moves the whole target voicing a half step, approaching the next chord from above or below; the baritone moves too, so it sounds the passing chord's root |
| **Dominant approach** | Voices the passing note as part of the target chord's V7 (or its ♭9 form), the baritone on the V's root |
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
2. **Spectral crowding instead of a low-interval table:** two notes closer
   than about 30 Hz crowd each other (theory's `crowding`). Low down, that
   rules out thirds (C3 and E♭3 are 25 Hz apart); high up, even a minor
   second or a microtonal step is fine. One number replaces the table, lands
   close to the usual limits, and works in any tuning. It's a cost that grows
   as the gap shrinks, with an optional hard floor.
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
- spectral crowding (rule 2, as a cost).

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

Parts **may drop out and come back mid-phrase** (§14); a cost on each
change keeps it from flickering.

## 9. Learning from your choices

You don't have example arrangements to feed it, and analysing them can spoil
the enjoyment (§14). So the main way it learns is from **what you prefer
when you listen**: it offers two or three versions of the same phrase, you
pick one (or rate them), and the model moves its cost weights toward the
features of what you picked. Over time it finds out what satisfies you,
which neither of us knows in advance. Example soli (a five-track MIDI file
plus chords) can still be added, on GloriArp's `addTake` pattern, but they
are optional.

The features it weighs:
- **Technique** chosen, by lead register, note length, metric position and
  melody-note category.
- **Tensions** used, by chord family.
- **Baritone** choice (root, 5th or lead doubled).
- **How often the technique changes** within a phrase.

These are the cost weights in §7. A choice between versions is a pairwise
preference, and the update is a small step of a logistic (Bradley–Terry)
model over the features: plain arithmetic, no network, fast enough for the
FM-1. The model is a versioned JSON file (`ARRANGE_MODEL_V`), validated, and
built up one choice at a time. You keep it; nothing is sent anywhere.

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
- `packages/theory/vectors/voicing.json`: four-part members, tension
  substitution, close, drop, bass, spread and quartal voicings, minor
  ninths and spectral crowding.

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
5. **Learning** (§9) from your choices between versions.
6. **A page** in `apps/` (or a Workspace panel): play a line, hear the
   section, read the trace.

After that, in this order (decided 2026-12-04):
1. **Barbershop:** the lead in the second voice, tenor above, bass on
   roots and fifths, baritone filling in. Dominant sevenths are the core
   sound, and voicings are chosen for ringing overtones (spacing that
   reinforces the harmonic series, and later matched vowels when voices
   are synthesized).
2. **Counterpoint:** independent lines against the melody. This is real
   voice leading, where theory's `minimalVoiceLeading` comes in.
3. **SATB.**
4. **A plugin** (the page is already the suite's plugin UI pattern: JUCE
   reads `apps/`), before the FM-1.
5. **The FM-1:** a C port of the core, and a "playflow" firmware on the
   Hub. The port is done (mvane yard's `core/arrange.c`, without
   counterpoint); the playflow is built (0.21-dev), not yet run on a
   device.

**Notes past the last chord (fixed 2026-12-04).** `chordFor` used to hear
a note past the last frame against the first frame, and then, since its
`before` was negative, as an anticipation of the second frame whenever it
was a member of that chord. The barbershop test line ("around the
circle", 24 beats over 20) ended over C and A7 instead of its last C. A
note now takes the frame in force at its onset (the last one starting at
or before it: past the end, the last frame), and only a note that starts
before a change can anticipate it. The C port and its vectors followed.

**Representation, not notation.** The output is MIDI, and the views are
grids: pitch by time now, and later tabs and pad-grid fingerings (the
suite's Exquisite Fingerings) for teaching a line without a staff.

## 12. Out of scope for now

- Counterpoint inside a section (a sax line moving against the soli):
  §17 writes lines against the melody, not yet against a voiced section.
- Reharmonization: the chords you give are the chords it uses. (Chords for a melody that has none are
  suggested by `@enkerli/harmonize`: [HARMONIZE.md](HARMONIZE.md).)
- Staff notation and transposed parts: not a goal. Lines are shown on
  grids, and later as tabs or pad-grid fingerings.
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

## 14. Decisions (2026-12-04)

1. **Ranges:** one written range for every saxophone, low C to the C two
   octaves above, as soft limits (§4). The output is for softsynths, not
   for parts handed to players.
2. **Baritone:** the root (2026-12-05: in every voicing but unison; see §6.1). Not a fan of doubling.
3. **Low intervals:** by the spectrum, not a table: narrow intervals are
   avoided low down, and almost anything goes high up, microtuning included
   (§6.3, rule 2).
4. **Autodivisi:** parts may drop out mid-phrase.
5. **Tensions:** no favourites, so the chord-scale's tensions are the
   default. Quartal harmony (stacked fourths, so 11ths) is a favourite
   sound: a technique of its own (§6.1).
6. **Input:** a leadsheet plus a melody MIDI file is enough.
7. **Examples:** none to give, on purpose: part of the point is finding out
   what satisfies. So learning comes from choices between versions (§9).
   Listening references, as context rather than data: Thad Jones's
   "American Express" (Thad Jones / Mel Lewis, *Live at the Village
   Vanguard*); the Buddy Rich band's "Ya Gotta Try", "Time Out", "Time
   Check"; contemporary approaches like Adam Neely's, where the surprise
   often comes from reharmonization with "spicy" chords as much as from the
   voicing. Reharmonization is out of scope here (§12) but is a natural
   later option: a "surprise" setting.

## 15. The longer chain: progression, melody, arrangement

Writing melodies is the hard part for you, and it's the missing link: the
suite already generates progressions (ProgGenie, `@enkerli/proggen`), and
this spec arranges a melody. In between sits a **melody generator** that
writes a line over a progression and gets better from your feedback. Then
the chain is: generate a progression, a melody that fits it, and a full
arrangement, with each step offering versions and learning from your picks.

**What makes a melody compelling** is mostly not the choice of notes but
its shape and its development. So the generator works in two layers:

1. **A motive and its development.** A short idea (two to five notes with a
   rhythm, from Serpe's UPI patterns or played in) is developed across the
   phrase: repeated, sequenced to fit the next chord, inverted, displaced,
   fragmented, extended. Phrases follow common shapes (2 + 2 + 4 bars,
   question and answer), and the last phrase lands.
2. **Notes over the chords.** Chord tones on strong beats, scale and
   approach tones between them, using the categories `accompaniment`
   already has (passing, neighbour, chromatic approach, anticipation,
   suspension). A leap is usually followed by a step back (gap fill); one
   high point per phrase; a range that suits the lead instrument.

**What it learns from you**, with the same mechanism as §9 (choose between
versions, a logistic update over features, a local JSON model):
- how much repetition versus novelty;
- leap size and how often;
- chord tones versus tensions and approaches on strong beats;
- syncopation and note density;
- contour (arches, waves, climbs);
- how much surprise (a note outside the chord-scale, a displaced motive).

**Span marks (2026-12-13).** A pick is about a whole line, but a meh line
can hold two good bars and a liked one a bar to cut. On the picked melody,
Consort lets you name bars and say **Keep this bit** or **Not this bit**.
The taste learns from that stretch against the rest of the same line
(`learnSpan`: same chords and register, so what differs is what the stretch
does), using only local features as rates: no form, cadence or high point.
The mark is kept as a choice record with a `span` field
(`fromSpanMark` in `@enkerli/learner`). How alike the generated lines are
is measured in [MELODY_SAMENESS.md](MELODY_SAMENESS.md).

**Where it lives:** `@enkerli/melody`, headless, beside `arrange`, with
`msuite melody` writing MIDI. Its output is exactly the input the arranger
takes, so `msuite melody | msuite arrange` (or one command) gives the whole
chain.

**Order:** the arranger's slices 2 to 4 first, since they make a played or
generated line sound full straight away; then the melody generator, built
with the arranger's feedback loop; then one page that runs the chain and
asks for your picks.

## 16. Barbershop

Built 2026-12-04, the first step after the page (§11). Same engine, a
second section, a voicing generator of its own.

**The section** (`BARBERSHOP` in `section.ts`, sounding pitch, top to
bottom): tenor, lead, baritone, bass. The lead carries the melody
(`lead: true`), so the engine no longer assumes the melody is the top part:
range costs, motion and leaps skip whichever part is the lead. The
baritone may cross the lead (`crossing: true`); the other parts stay in
order, and the baritone stays above the bass. A line that doesn't fit the
lead's full range moves by octaves toward the middle of its comfortable
range (`octaveFit`; the trace records `leadShift`). A sax line that already
fits stays put.

**Voicings** (`barbershopVoicings`), for each melody note:
- the bass on the root or the fifth, below the lead;
- the tenor on a chord member above the lead, within an octave;
- the baritone on whatever completes the chord, above or below the lead;
- every candidate covers the chord. A seventh chord needs all four
  members, so a lead on the root of a seventh chord puts the fifth in the
  bass: there is no room to double. A triad doubles the root (doubling the
  fifth costs `double5`), and the third is never doubled;
- a lead on a tension replaces the fifth (an 11th replaces the third), so
  the bass keeps the root.

Lead notes outside the chord get two treatments:
- **passing** (`bb-passing`): the other three hold the chord while the
  lead moves through;
- **dominant** (`bb-dominant`): the lead as a member of the next chord's
  dominant seventh, the secondary dominants barbershop leans on.

Unison is kept for notes where no chord fits.

**Ring.** `ringCost` measures how far the notes sit, by pitch class, from
the odd harmonics (1 to 15) of a common fundamental, trying each sounding
pitch class as that fundamental. In equal temperament a major triad scores
about 0.3, the barbershop seventh (4:5:6:7) about 0.9, and a minor triad 1
or more, which matches the style's preference for major and dominant
sounds. Spacing is left to crowding (the 30 Hz rule) and to `gap`, a cost
for voices further apart than the style usually puts them: more than an
octave between upper voices, or more than a twelfth above the bass.

**Learning** works as for the saxes. The barbershop techniques have their
own weights, and versions lean only toward techniques the line can use.
The page keeps one voicing taste for both sections.

**Not yet:**
- Vowels and synthesized voices (matched vowels reinforce the same
  harmonics; a formant synth would let the ring be heard, not only
  scored).
- Just-intonation playback: the ring measure already knows which harmonic
  each note is near, so a pitch-bend offset per voice (via MPE) is the next
  step for hearing it.
- Tags, swipes and post-cadence embellishments, the style's set pieces.
- Key choice for the quartet: the octave shift fits the line, but
  transposing to a better key is left to you.

## 17. Counterpoint

Built 2026-12-04, after barbershop (§11). The block techniques move every
part with the lead; counterpoint writes **independent lines**, each with
its own rhythm and contour, against the melody and against each other.
Code: `packages/arrange/src/counterpoint.ts`; CLI: `msuite counter`; page:
the "Write lines against it" choices in step 3.

**How a line is written.** The line is a series of slots (a beat each, or
half a beat with `--grid 0.5`, "busier" on the page). At each slot it can
start a note, hold the one it has (up to a bar), or rest. A beam search
keeps the best partial lines, one per musical state (last pitch, how long
it's been held, the direction of the last leap, whether a dissonance is
waiting to resolve). Every choice adds named features times weights, as
in §7, so the learner of §9 adjusts them from your picks. Several lines
are written one after the other; each later line treats the melody and
the earlier lines as fixed.

**What it weighs** (`defaultCounterWeights`; features are costs, a
negative weight is a reward):

| Concern | Features |
|---|---|
| Harmony | `strongNCT` (a non-chord tone starting on a downbeat or chord change; chord-scale tensions count as fitting), `unresolved` (a non-chord tone not approached and left by step; a suspension not resolving down by step), `suspension` (a held note that no longer fits after a chord change), `chromatic`, `clash` (a minor second, major seventh or minor ninth against a fixed line) |
| Against the other lines | `similar`, `parallel` (fifths, octaves, unisons), `hidden` (similar motion into a fifth or octave), `parallelRun` (a third parallel third or sixth in a row), `unison`, `octave`, `close`, `far`, `cross` |
| The line itself | `leap`, `bigLeap`, `tritone`, `leapRecovery` (a leap of more than a major third not followed by a step back), `repeat`, `trill`, `cycle` (the last four moves repeating the four before), `revisit` (circling among the same few pitches), `climax` (the high point coming back), `range` |
| Rhythm | `together` (starting with a fixed line off the strong beats), `idle` (a beat where no line starts a note), `longHold`, `rest`. Together, `together` and `idle` make the line move while the melody holds and hold while it moves. After the melody's last note starts, holding is free: the line can settle |
| Imitation | `echo`: three intervals in a row that are one of the melody's figures (with a leap in it), or its inversion. A small reward, spaced so echoes don't overlap |
| Ending | `ending` (the last note not the root or third of the last chord), `endStep` |

**Versions** lean toward more motion, smoother lines, more contrary
motion, echoes, suspensions, chromaticism, or a sparser line. In a test,
a listener who always picks the busiest version moves the default line
from 18 notes to 23 in six picks.

**The trace** gives, for each note a line starts, its role over the chord
(chord tone, tension, passing, neighbour, chromatic, suspension), its
interval against the melody, and its motion (contrary, similar,
parallel, oblique, or "moves while the melody holds").

**Ranges.** By default a line below sits from three semitones under the
melody's middle down a twelfth and a bit; a line above, from three over it
up about a tenth. `--range E2:B3,F4:A5` sets them per line.

**Not yet:**
- Species exercises (cantus firmus, first to fifth species) as a teaching
  mode: the rules are here, the strict settings and the step-by-step
  feedback are not.
- Lines against a voiced section (a countermelody for the saxes while the
  soli plays the melody), and lines handed to named instruments.
- Canon and strict imitation at a fixed delay; `echo` is the loose version.
- A grid or tab view of each line for learning it on an instrument (§11).

## 18. SATB

Built 2026-12-04, after counterpoint (§11). A choir section, `SATB` in
`section.ts`: soprano (the melody), alto, tenor, bass, sounding pitch,
with the usual chorale ranges. It uses the arranger's search (§7) with a
voicing generator and a voice-leading measure of its own; the soli and
barbershop are untouched (`sectionStyle` picks the style from the parts).

**Voicings** (`satbCandidates`), under each soprano note:
- alto, tenor and bass on chord members, each in range, no crossing;
- at most an octave between soprano and alto and between alto and tenor,
  at most a twelfth between tenor and bass;
- complete chords: root and third always, the seventh when there is one;
  the fifth may go (`omit5`); the third doubled costs (`double3`); the
  seventh and the leading tone are never doubled;
- the inversion is the technique: `satb-root`, `satb-inv1`, `satb-inv2`
  (second inversion, the most expensive), `satb-inv3` (the seventh in the
  bass);
- a soprano note outside the chord (a passing note, or a tension) is
  `satb-passing`: the others voice the chord under it, and a minor ninth
  against it is a cost (`clash`) rather than a rejection;
- the root on top of a major seventh chord takes the sixth instead of the
  seventh, as in the soli; the alto a half step under the soprano costs
  (`topSecond`).

**Voice leading** (`satbTransition`), between consecutive chords:
- `par58`: parallel fifths or octaves between any two voices, the bass
  included (the soli leaves the bass out; a chorale doesn't);
- `hidden58`: soprano and bass moving the same way into a fifth or
  octave with the soprano leaping;
- `leadingTone`: a leading tone that doesn't rise to the next root (half
  the cost in an inner voice, where tradition lets it fall to the fifth).
  A leading tone is the third of a dominant seventh, or of a major triad
  whose next chord is a fourth up, so applied dominants count too;
- `seventhRes`: a chordal seventh that doesn't fall by step (holding it
  as a common tone is fine);
- `overlap`, `innerLeap`, `awkward` (tritone and augmented-second leaps),
  `motion` for the inner voices, `bassMotion`, `outerSimilar`;
- `moveOnPassing`: lower voices moving under a soprano passing note.
  They move with the chord tones instead.

**Output.** A voice that stays on a pitch is tied, not struck again (the
soprano keeps the melody's own notes), so the inner voices read as
sustained lines.

**Not yet:**
- Key awareness beyond the local chord pair: cadential six-four, passing
  six-four, and the "raised sixth" in melodic minor are judged chord by
  chord, without a key.
- Non-chord tones in the lower voices (passing tones in the alto, a bass
  walking between inversions). The lower voices change only when the
  soprano does.
- Spelled notes: augmented seconds are detected around a minor-key
  leading tone only.
- Text and vowels for synthesized voices (shared with §16).

## 19. The plugin

`plugins/consort-dpf` puts the page in a DAW as a MIDI effect, Consort (formerly the Arranger; code `Arrg`):
a WebView with the page built into one file, as in the suite's other plugins, on DPF and clap-wrapper
rather than JUCE (a JUCE build had this identity until 2026-12-07). It came before the FM-1 port
because a DAW gives the arrangement real instruments: each part goes out
on its own MIDI channel.

What it does that the page can't:

- **Plays with the host.** The chosen version loops with the transport.
  Auditions go through the host too, locked to its beats (bar-aligned)
  while it plays, even when it starts after them; with the host stopped they
  run on the plugin's own clock, or wait for its Play if you ask.
- **Records from MIDI in.** Play a line over the looping chords, or play
  the line and its chords together and the chords become step 1. This is
  the start of the wind-controller path in §3: play a line, hear a
  section.
- **Keeps the session.** The chords, the chosen line and arrangement, the
  tastes and the clip are saved with the song, and the clip plays with the
  editor closed.

The music stays in the page: the plugin's C++ schedules notes, captures
notes and saves state, nothing more. So the CLI, the page and the plugin
always arrange the same way. Details, the bridge events and how to build
are in [plugins/consort-dpf/README.md](../plugins/consort-dpf/README.md).

**Not yet:**
- Tried in every DAW, or validated with pluginval. It is built and
  installed on macOS (auval passes); the JUCE build it replaced was on the iPad since 2026-12-05.
- A count-in for recording with the host stopped, and recording more than
  one pass over the chords.
- Following the host's time signature (the page assumes 4/4 bars).
- Its own repo.

