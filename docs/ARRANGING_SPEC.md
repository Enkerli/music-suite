# What I want an arranger to do (spec, 2026-12-08)

This is the January arranging spec that `docs/PLAN_2027.md` calls for, started early from Alex's notes of
2026-12-08 after weeks of listening to Consort. It sits between two documents:
- `docs/ROLES.md` covers what one part does: its roles as data.
- `docs/CONSORT_NEXT_BRIEF.md` covers the rule layer: recipes, metrics, validator and locks.

Here are the musical goals those two must serve, in Alex's terms, then how each could be built from what
exists.

What Alex hears now:
- Apart from walking and funky bass, the voices can't do much. There is little voice leading and a lot of
  homophony: voices move together, often in the same direction.
- Wanted: more counterpoint, more variety, more space.
- Tension needs a control. Most of the time it should favour consonance, with an occasional tension that
  sticks out. Sometimes the whole group should play with so much tension that it sounds cohesive: "playing
  out", but together.
- Traditional tunes from ABC sounded jarring, with misplaced tension from the start.
- Many arrangements are decent apart from a few notes. Those notes should be fixable, through the degree
  notation, without turning Consort into a mini-DAW.
- Voices need mute and unmute.
- Consort should learn from existing arrangements.

## 1. Why it sounds homophonic now

The texture comes from the block voicing. Each melody note gets a vertical voicing, and the search picks the
smoothest path through those. Most roles then take their pitches from that voicing:
- `voiced` and `held` take them as they are;
- `parallel` follows the lead;
- `degrees` cycles chord degrees from the voicing.

So when the lead moves, every part tends to move with it, and in the same direction. Only `walk` and the
counterline (`counterpoint.ts`, one line against the melody) choose pitches by their own rules. Rhythm is
more independent (`answer`, `pattern`), but pitch rarely is.

Nothing measures this yet. The brief's validator (motion classes, onset Jaccard, density) is not built, so
"too homophonic" is heard but not counted.

## 2. Independent lines: counterpoint, variety, space

### 2.1 Measure it first
A small set of numbers, computed on every version and shown next to it, gives the ears something to check
against. These are the brief's §5 metrics, plus one for this complaint.

| Metric | What it counts |
|---|---|
| **Herd** | The share of changes where every moving voice goes the same way. This is the "everyone moves together" number. |
| Contrary and oblique share | Per pair of voices, from the brief's motion classes (rearticulation is not motion). |
| Onset Jaccard | Per pair, how many onsets the two share: 1 is homorhythm, 0 is fully independent. |
| Density | Sounding voices per beat, and notes per beat per voice. |
| Space | The share of beats where a voice rests, and how long its rests last. |
| Tension | See §3. |

Each version gets a short line in words, such as "voices move together 70% of the time; the tenor and bass
share 90% of their onsets". The legibility gap in PLAN_2027 needs this too.

### 2.2 A role that writes its own line
A new pitch kind, `line`, has a role write a line rather than take one from the voicing.
- It reuses `counterpoint.ts`'s costs, against the lead and against every part already written: contrary
  and oblique motion are free, similar motion costs a little, parallel perfects cost a lot, and long runs of
  parallel thirds cost some.
- It keeps the role's rhythm and duration (any `rhythm` kind). So a line can be a slow countermelody,
  answering figures in the lead's rests, or a guide-tone line (3rds and 7ths by step).
- Its allowed pitches come from the role (chord tones on strong beats, the mode's scale elsewhere, passing
  and neighbour tones labelled as today).
- Parts are written one at a time (the brief's sequential baseline). The brief's joint search comes later,
  if the sequential lines are not good enough.

### 2.3 Group rules, not only pair rules
- **Herd limit:** at most a given share of changes with every moving voice going one way. A voice that
  holds or goes against the others costs nothing.
- **Staggered motion:** prefer that the voices change at different moments (the inverse of onset Jaccard
  between inner parts).

### 2.4 Space: who plays where
"More space" is mostly about who plays where, not about notes.
- **A texture plan per phrase:** which voices sound in each phrase or section. Examples: the lead alone for
  four bars, then lead and bass, then everyone; or the turlutte break, with unison and no harmony. This
  needs roles per section (`reset: section` in ROLES.md, not built).
- **Rests within a role:** a `rest` share, or patterns with rests (UPI already writes rests). Rests fall at
  phrase ends first, so a voice breathes rather than drops out mid-phrase.
- **Entries:** voices may come in one after another at a phrase start (the brief's staggered entries).

### 2.5 The sliders
The brief's three sliders (voice movement, rhythmic independence, texture density) gain a fourth, **space**.
Each moves the weights of the rules above and shows which ones. So the herd number and the space number move
when the slider moves, and the trace says why.

## 3. Tension, as a level and a shape

### 3.1 What tension means here
Each note, against what sounds with it, gets a tension from its label (`labels.ts` already gives degree and
non-chord-tone labels):
- a chord tone is 0;
- a chord-scale tension (9, 11, 13) is low;
- a non-chord tone is higher, and higher still on a strong beat and the longer it lasts;
- a clash between two voices a semitone or a minor ninth apart is high, and higher in a low register.

A beat's tension is the sum over its voices. A phrase's tension is a curve of those beats.

### 3.2 Two controls
- **Level:** from "consonant" (triads, chord tones on strong beats, tensions only as passing notes), through
  "jazz" (today's sax soli: extensions and drop 2), to "out".
- **Shape:** by default, release at cadences and phrase ends, and room for tension in the middle of a phrase.
  At low levels, at most an occasional spike: one voice, a weak beat, resolved by step. That is the tension
  that "sticks out", heard against consonance.

### 3.3 Playing out together
High tension sounds cohesive when the voices agree on it. So the "out" end does not mean more random
non-chord tones. It means:
- the group shares one outside set for a span: side-slipping a semitone, planing a voicing through a
  non-key set, or an unnamed pitch-class set held by every part. The brief's PCS domains already allow this
  ("role-specific PCS, planing");
- the lead may stay inside while the group goes out, or the other way round;
- the group comes back in together, at a cadence.

The measure for this is **agreement**: how much of a span's tension comes from one shared set rather than
from clashes between voices. Playing out is high tension with high agreement; misplaced tension is high
tension with low agreement.

### 3.4 The ABC tunes: first diagnosis
The likely reasons the trad tunes sounded wrong from the start, all to be checked on a public-domain tune
from John Chambers' books (not the private scores, not The Session):
- **The defaults are jazz.** The section starts as five saxes, whose voicings add tensions (five-note drop
  2 with a 9th or 13th). Chord suggestions start in the "contemporary" style. A reel in G under drop-2
  thirteenths is misplaced tension by design.
- **The mode.** Many trad tunes are modal (A mixolydian, E dorian). Their chords, when read in major or
  minor, bring the wrong 3rds and 7ths. Roles already follow `roleScale`, but the block voicing and the
  chord suggestions do not.
- **The pickup.** The pickup is read, but check that the first chord lands on the first full bar and not
  under the pickup.

Proposed fix: a **trad profile**, chosen automatically when the tune comes from ABC (or picked by hand).
It uses:
- triads and open fifths;
- tension level "consonant";
- the tune's own mode for chords and voicings;
- functional or modal chord suggestions;
- the turlutte feel offered rather than imposed.

## 4. Tweaking a version after it is made

Not a DAW: no drawing notes, no piano-roll editing. Instead, a few operations on one note, all through the
degree labels already under each grid:
- **Select** a note: click it in the grid, or its degree label, or reach it with the keyboard.
- **Change** it: a chord degree up or down (3 → 5), a scale step up or down, or type a degree ("b7", "9").
  The note stays in the part's range, nearest to where it was.
- **Take the runner-up:** the trace already knows the second-best choice for that moment. Offer it, with
  its reason.
- **Hold or rest:** tie the note to the one before, or make it a rest (space, §2.4).
- **Lock and regenerate around it:** the note is locked, and the notes around it may be redone so the voice
  leading still works (the brief's locks and partial regeneration, kept to a bar on each side).

Edits are kept as a list on the version, not baked into it. So they:
- survive a change of feel or tuning;
- can be undone one by one;
- are saved with the session;
- show in the trace ("edited: tenor, bar 3, 5 → 6").

To find the few notes that don't fit, the validator **flags** the highest-tension notes with low agreement
(§3.3), so the grid shows where to look.

## 5. Mute and unmute

Each part gets a mute button, and a solo button too, the brief's §7. It applies to:
- the audition;
- MIDI out from the plugin and the page;
- an option on export (leave muted parts out, or keep them).

Mutes are saved with the settings, and change no notes. This is the smallest item here and could come first.

## 6. Learning from existing arrangements

PLAN_2027 already lists "learn a recipe from a MusicXML arrangement". With the metrics above it becomes
concrete:
- **Measure** an arrangement with the same numbers as Consort's versions:
  - herd, motion and Jaccard per pair;
  - density and space;
  - the tension curve and its agreement;
  - per part, the degree distribution (the bass is on the root 60% of the time, on the 3rd 15%) and its
    rhythm as UPI.
- **Compare:** a table of the source's numbers next to Consort's version of the same tune, so a gap is
  visible ("the source's inner voices rest 30% of the time; ours 2%").
- **Learn a role:** a part's degree n-grams become a role's pitch cycle or weights, and its common rhythms
  become UPI patterns. A part becomes data, as ROLES.md intends.
- **Learn a recipe:** the numbers become a recipe's soft targets (the brief's `prefer` rules).

The data policy (PLAN_2027 §3.1.1) holds throughout:
- Alex's .mxl scores stay local, and only the numbers leave the machine.
- Public-domain sources, like Chambers' books with their basses, can ship as fixtures.
- The Session is never read.

## 7. Order, each step judged by ear

1. **Mute and solo** (small, §5).
2. **The ABC diagnosis and a trad profile** (§3.4). It answers a complaint heard now, on public-domain
   tunes.
3. **The metrics, shown with each version** (§2.1, §3.1). Everything after this depends on them, and they
   help legibility.
4. **Tension level and shape** (§3.2), then playing out together (§3.3).
5. **The `line` role and the herd rule** (§2.2, §2.3), then space and the texture plan (§2.4), then the
   sliders (§2.5).
6. **Note edits through degrees** (§4).
7. **Learning from arrangements** (§6), first on one Chambers book with basses, then on Alex's own scores,
   locally.

## 8. Questions for Alex

- **Tension:** should tension be one slider (level) with a fixed shape, or a level and a shape (for
  example, "build up through the tune")?
- **Playing out:** which recordings or arrangements do this best, as the first reference?
- **Edits:** are degree changes, the runner-up and hold/rest enough, or is moving a note in time needed too?
- **Learning:** which arrangement should come first? Ideally one where the voices are independent in the way
  Consort's are not.
