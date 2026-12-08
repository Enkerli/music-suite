# Roles as data (design, 2026-12-06)

A **role** says what one part does with the harmony and the lead: when it sounds (rhythm), how long each
note lasts (duration), and which pitches it takes (pitch). Today's roles (#104: held, pulse, root and fifth,
steady) are code in `packages/arrange/src/roles.ts`. Here each becomes **data**, a JSON object checked
against a schema. New roles (walking, funky, tamdilam, Éthiopiques horns) are then new data rather than new
code, wherever the primitives below suffice.

This is the first piece of the brief's Phase B (`docs/CONSORT_NEXT_BRIEF.md` §5): a role is that brief's
"texture" for one voice, with its own rhythm. The recipes, rules and validator come next and reuse the same
schema conventions (the musical goals they serve are in `docs/ARRANGING_SPEC.md`):
- versioned;
- unknown fields rejected, with the field's path;
- known but unimplemented features reported, never ignored.

## Shape

```jsonc
{
  "schemaVersion": 1,
  "id": "barbershop-pulse",
  "name": "Barbershop bass pulse",
  "about": "The swung dm-dm under a held lead note; root and fifth take turns.",
  "source": "Barbershop practice; Alex's own singing",   // where it comes from (named, never appropriated)
  "rhythm":   { "kind": "answer", "swing": 0.667, "push": true },
  "duration": { "kind": "gate", "fraction": 0.75 },
  "pitch":    { "kind": "degrees", "cycle": ["R", "5"], "from": "voiced", "register": "comfortable" }
}
```

### rhythm: when it sounds

| kind | meaning | parameters |
|---|---|---|
| `voiced` | as the voicing gives it, with every melody note (today's default) | |
| `changes` | only where its pitch or the chord changes | |
| `beats` | every beat (or every `every` beats) | `every`, `swing` |
| `answer` | the downbeat and each change; it fills the beats where the lead holds | `swing`, `push` |
| `pattern` | a UPI pattern (`@enkerli/upi`'s `parseUPI`), cycling | `upi`, `cycleBeats`, `phase`, `reset: bar \| section \| none` |
| `lead` | the lead's own onsets (homorhythm) | |

### duration: how long each note lasts

`gate` (a fraction of the time to the next onset), `steps` (a fixed length), `untilNext`, `untilChord`
(held to the chord change), `hold` (one note for each run of a pitch). A rest is not a hold.

### pitch: which pitches it takes

| kind | meaning | parameters |
|---|---|---|
| `voiced` | the pitch the voicing chose (today's pulse) | |
| `degrees` | chord degrees taking turns at each onset, nearest to the last note in the part's register | `cycle: ["R","5"]`, `from: voiced \| root` |
| `walk` | chord tones on strong beats, and an approach into the next chord's root on the last beat before it changes | `approach: chromatic \| scale \| dominant`, `tones: ["R","3","5"]` |
| `parallel` | a fixed interval from the lead, in the key's scale or chromatic | `interval: -3` (a third below), `scale: diatonic \| chromatic` |
| `pcs` | any pitch of a pitch-class set (Suite LSB mask: Ionian 2741, Lydian 2773), nearest to the last note | `mask`, `relative: true` (to the chord root) |

`register`: `comfortable` (default) or `range`, taken from the part.

## Today's roles as data

| role | rhythm | duration | pitch |
|---|---|---|---|
| held | `changes` | `hold` | `voiced` |
| pulse | `answer` | `gate 0.75` | `voiced` |
| root and fifth | `answer` | `gate 0.75` | `degrees [R, 5]` |
| steady | `beats` | `gate 0.75` | `voiced` |

These four must give the same notes as today's code (golden tests), before anything else changes.

## First new roles (each judged by ear)

- **Walking bass:** `beats` + `untilNext` + `walk (chromatic)`. Compare with GloriArp's bass adapter.
- **Funky bass:** `pattern` (UPI `10010110` over two beats) + `gate 0.5` + `degrees [R, R, ♭7, 8]`.
- **Comping on two degrees:** `pattern` (offbeats) + `gate 0.4` + `degrees [3, 7]`, the guide tones.
- **Tamdilam:** `lead` + `untilNext` + `parallel (-3, diatonic)`: parallel thirds under the lead, little motion.
  Swung vocables and podorythmie are performance, not pitch: later.
- **Éthiopiques horn line:** `lead` + `untilNext` + `parallel (-12)` with `pcs` set to the tizita mode as the
  allowed set, unison or octave horns.

## Built (2026-12-06, `consort/roles-as-data`)

- All ten roles (twelve since the turlutte roles) are data in `packages/arrange/src/roles/library.ts`. The golden tests (`golden.test.ts`, 32 cases) hold
  held, pulse, root and fifth, and steady to the notes of the old code. Those tests cover 4/4 and 3/4, barbershop and
  SATB, and default and straight swing.
- UPI patterns are written as UPI reads them: `10010110`, `E(3,8)`. Strings like `x..x.xx.` are rejected with the
  field's path.
- A "7" over a triad reads as a jazz player would: major seventh over a major triad, minor over a minor one.
- The walk keeps to the part's comfortable register: each tone is the octave nearest the last note, pulled toward the
  middle of the register.
- `parallel` with `scale: diatonic` counts `interval` as a degree number (-3 a third below), in the page's key (or
  the mode chosen for the roles; see below).
  Éthiopiques uses a chromatic octave for now: the tizita set as an allowed set is not built yet.
- Not yet built: `pattern` with `reset: section`, and `degrees` `from: root`. A role can be imported through
  `readRole` and `applyRoles(..., { extra })`, but the page has no button for it yet.

## Turlutte roles and mode scales (2026-12-06, `consort/mode-roles`)

Two roles from Québécois and Acadian turlutte, both data:

- **Tamdilam thirds above** (`tamdilam-above`): `lead` + `untilNext` + `parallel (3, diatonic)`. It is the upper
  voice of parallel thirds, as in Les Charbonniers de l'Enfer's *La comète*, which is mostly in parallel major thirds.
  With `tamdilam` on another part, the lead sits between a third above and a third below.
- **Unison** (`unison`): `lead` + `untilNext` + `parallel (0, chromatic)`. It sings the lead's notes. Each note is folded
  into the part's register, so a bass sings them an octave or two below. Examples are the unison over chords in the
  Sirens' *Turlutte acadienne montréalaise*, and *La comète*'s breaks: harmony and bass stop, the voices sing in unison,
  and feet fill the rests.

Diatonic roles (`parallel` with `scale: diatonic`, the walk's `scale` approach) move in a scale given by `key.mode`. It
is `major`, `minor`, or a church mode on the tonic: `ionian`, `dorian`, `phrygian`, `lydian`, `mixolydian`,
`aeolian` or `locrian` (`ROLE_MODES`, `modeScale`).
- A modal tune's chords are often read in major or minor, but its harmony voices should keep to its mode.
- *Turlutte des 33 voleurs* is A mixolydian. A third above its E is G, where A major would give G#.
- The page has a **Scale** menu in the Roles row: "the key's" (the chords' major or minor), or a mode on the key's
  tonic. It is saved with the settings as `roleScale`.

Still to come from the same study (the turlutte sketches, judged by ear first):
- the break as a section device (roles per section, which needs `reset: section`);
- a swing amount per style: turlutte lilts at about 0.57 of the beat, not 2/3;
- turlutte syllables as lyric events;
- a mouthreel role for an independent voice.

## Where it lives

- `packages/arrange/src/roles/`:
  - `schema.ts`: types and validation, with errors that give the field's path;
  - `realize.ts`: rhythm, then duration, then pitch;
  - `library.ts`: the shipped roles (plain objects, so a file can hold one just as well).
- The page lists the library's roles per part, as today. A role can also be imported or exported as a file
  (the start of recipes as artifacts).
- The validator of Phase B will measure a role's output (onset Jaccard with the lead, leaps, density). Those
  are the same numbers the sliders (voice movement, rhythmic independence, texture density) will steer.

### Feels on roles

A role may name a feel (`"feel": "turlutte"`, from `FEELS` in `packages/arrange/src/perform.ts`).
The page applies the feel when the role is picked: swing, lilt, tempo drift and timing, all of which can still be changed afterwards.
The three turlutte roles (`tamdilam`, `tamdilam-above`, `unison`) bring the turlutte feel: the singers' lilt and swing. See docs/CONSORT_EXPRESSION.md, "Feels".
