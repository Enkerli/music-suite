# Consort: a brief for the design agent (2026-12-09)

*For a Claude Design pass on Consort's page, which runs in a browser and inside the Consort plugin
(macOS AU/VST3/CLAP, iPad AUv3). Written to be read cold. It describes the page as built on 2026-12-09,
counted in a browser. It replaces the draft of 2026-12-08: the page has grown since, and the problem is
sharper. Sections marked **Alex** are his to confirm or correct before the pass.*

Read first:
- [INTENT.md §B](INTENT.md): smidgen, playfulness, theory through practice, explainability;
- [DESIGN_BRIEF.md](DESIGN_BRIEF.md) §5: the suite's technical constraints;
- [ARRANGING_SPEC.md](ARRANGING_SPEC.md): what the arranger should do next, musically;
- [SPICES.md](SPICES.md): the newest controls, and the clearest case of the problem.

---

## 1. What we're trying to do with Consort

**One line in, an ensemble out, and a musician in charge of how.** Someone brings a tune, or chords, or
both. Consort writes versions for a section: five saxes, a barbershop quartet, a four-part choir, or
lines against the melody. The person listens, picks one, shapes it, and takes it away as MIDI, MusicXML
or a SynthV project. In a DAW, the chosen version plays with the host's transport.

2027 is Alex's year of arranging, with Consort as its hub ([PLAN_2027.md](PLAN_2027.md) §3). What we're
after, musically:

- **Arrangements that are fun to sing and play.** Lines with their own life, not block chords moving
  together with the melody. Homophony and counterpoint in one tool, and a way to choose between them.
- **A harmonic language you can choose and hear.** Plain trad chords, functional jazz, colour chords,
  cinematic colours (augmented, octatonic, chromatic mediants), modal colour. Chords that move when the
  tune wants them to, instead of one chord held for ten bars.
- **Styles as roles.** Each part does something: holds, pulses, walks, comps, sings turlutte syllables.
  Styles are data, learned from examples Alex cares about, with their sources named.
- **Played, not only written.** Swing, lilt, tuning between voices, expression: the performance stays
  separate from the score, and both can be heard.
- **Explainable.** Every control says what it moves; every version can say why it sounds the way it
  does. Theory through practice: you learn what a chromatic mediant is by hearing what it did.
- **The machine offers, a person answers.** Versions to choose from, and the choices teach a taste kept
  on the device.

Who uses it:
- Alex, an experienced choral singer (bass in barbershop) and arranger, testing styles by ear;
- later, arrangers and singers who know what they want to hear but not the engine's vocabulary.

## 2. Why a design pass now

The engine has grown faster than the page. Each new idea arrived as a control placed where it was
easiest to put. Alex, in his own words:

- 2026-12-08: "the experience remains confusing", and "we'll soon need to rethink the overall flow".
- 2026-12-09, after hearing the chord colours: the step 1 Harmony menu's "two options sound like they
  don't match the options we have", and similarly for "Harmony in the parts". "The overlap in controls
  remains an issue, so the design pass is even more pressing."
- 2026-12-09: many colours answered "Nothing to change in these chords". A trad tune came back as
  Gmaj7 for ten bars, then Am7 and D7 for the rest; "there's room for something more dynamic in the
  harmonic language". (Partly fixed since: colours for held chords, and a reason when a colour does
  nothing.)

From his earlier notes (paraphrased; **Alex** to confirm the order):
- too much homophony: voices moving together, the same way as the melody;
- too little control over tension, density, homophony and rhythmic variety, and once there is control,
  too many controls: add them first, streamline after;
- the voice-leading view shows leaps where a closer note was available, so it can't yet show whether the
  voice leading is smooth (a "taxicab" distance, or better), and an arrangement may want smoothness, leaps,
  or both;
- voices crossing is part of a style (the barbershop baritone often crosses the lead), not only an error;
- **arrangement profiles with presets**, built from an arrangement "language", then tweaked;
- **one system across the suite** for patches, presets, preferences, settings, parameters and profiles.
  Vane, for one, starts on an unsaved sound and hides its patch selector at the bottom.

## 3. The page as it is

One long page, about **4,100 px** tall, with **70 buttons, 25 sliders, 18 menus and 37 checkboxes**
(counted with a melody and versions on screen; a day earlier it was 3,400 px and 23 checkboxes). Its
sections, top to bottom:

| Section | What is in it |
|---|---|
| **Setup** | Named setups (save, use, delete), versions each time, default settings |
| **1 · Chords** | Bars as text, key, mode, New progression. Open a lead sheet (MusicXML) or ABC tunes (a searchable list, a random pick). The chords as heard. **Chord colours** (8 checkboxes, with what each changed). Chords for a line (MIDI or SynthV), **Harmony** (contemporary or functional), with chord versions to play and pick |
| **2 · Melody** | Write melodies (versions to pick), bring your own line, tuning (equal, just, adaptive), tempo, sound. Played / As written, swing presets, turlutte feel, another take. Melody settings. Expression settings (15 sliders) |
| **3 · Arrange** | The section, busier lines, more versions, degrees, voice leading. **Harmony in the parts** (auto, plain, jazz). The part legend with mute and solo. **Shape** (tension, space, independence, held notes). **Spices** (5 checkboxes). **Voicing settings** (voicings it may use, four weight sliders, ring, ranges, who plays). Roles per part and their scale. The versions: a piano roll each, chord symbols, degree and non-chord-tone labels per part, the shape in numbers, play, pick, edit and save. The trace ("why each chord sounds the way it does") |
| **4 · Take it with you** | Download everything or each piece (MIDI, MusicXML, lead sheet, .svp), SynthV voices per part. Export or reset tastes |
| **In the plugin only** | Host playback of the chosen version, audition (follows the host, its own clock, or waits for Play), recording a line from MIDI in, MIDI out as a section or MPE |

## 4. The sharpest problem: "colour" lives in seven places

Seven controls change how harmonic an arrangement sounds. They act on different layers, take effect at
different moments, and are named as if they did the same thing:

| Control | Where | What it actually acts on | When it takes effect |
|---|---|---|---|
| **Harmony** (contemporary / functional) | Step 1 | The chord vocabulary, but only for chords *suggested for a line*. New progression ignores it | When chords are suggested again |
| **Chord colours** (8) | Step 1 | The chords themselves, rewritten on top of the bars as typed: alternation, approach dominants, octatonic cycle, augmented passing chords, chromatic mediants, substitutes, constant structure, modal colour | At once; the versions are voiced again |
| **Harmony in the parts** (auto / plain / jazz) | Step 3 | The voicing vocabulary: triads only, or added 6ths, 9ths, tensions and approach chords | On the next versions |
| **Tension** (slider) | Step 3, Shape | Notes outside the chord in the parts (plain triads on offer below the middle) | At once |
| **Spices** (5) | Step 3 | Voicing structures (augmented, quartal, fifths, upper-structure triads) and motion (planing, a pedal) | At once |
| **Voicings it may use** + weights | Step 3, Voicing settings | The same voicing vocabulary, technique by technique, for experts | On the next versions |
| **Roles** and their scale | Step 3 | What each part does with its notes, in which mode | At once |

The layers underneath are real and few:
1. **the material**: the tune and its chords, from any source;
2. **the harmonic language**: which chords, and how they move;
3. **the voicing**: how the parts spell each chord;
4. **the motion and texture**: who moves, how independently, planed or held, who rests;
5. **the roles**: what each part does with its line;
6. **the performance**: how it is played (feel, tuning, expression).

The page doesn't show them as layers. A designer who sorts the controls into these (or better ones)
will have done most of the work.

## 5. Other things that confuse

Hypotheses from building it, kept from the first draft. Alex's list in §2 takes precedence.

1. **The order is not the musician's.** Steps 1-2-3 assume chords first, then a melody, then the
   section. Most sessions start from a tune (an ABC reel, a MusicXML lead sheet, a SynthV take), which
   enters in step 1 and gets its chords there or in step 2.
2. **How it is played lives under the melody**, though swing, feel, tuning and expression change every
   part.
3. **Three places pick versions** (chords, melodies, arrangements). Each pick also teaches a taste,
   which is invisible until the export buttons at the bottom.
4. **Some controls redo the versions at once; others wait** for "more versions". Nothing says which.
5. **The why is a log.** The trace explains every note but reads like data. The shape numbers ("9%
   outside the chord · 30% resting · 57% moving with the melody") and the chord colours' list of changes
   ("Gmaj7 → Cmaj7 ×4 (two-chord alternation)") are first steps toward words.
6. **The plugin window is small**, and shows the same long page.
7. **Expert and everyday controls sit together**: crowding in Hz and ranges in MIDI numbers next to the
   section and tension.

## 6. Directions worth exploring

Not decisions; starting points for the pass.

- **Layers, not steps.** The six layers of §4 as the page's structure, each with a surface (a few
  controls, in words) and a depth (the expert ones).
- **Arrangement profiles.** A profile names a language: "trad reel for saxes", "barbershop tag",
  "cinematic choir", "plain hymn". It sets the layers at once, and every setting stays visible and
  tweakable. Presets to start from, the person's own saved next to them. This is Alex's idea, and the
  existing "setups" are its seed.
- **Amounts, not switches.** Checkboxes for colours and spices give all or nothing; with several on, one
  takes over. An amount per colour (or a few named mixes) would let them blend.
- **Say what happened, and why nothing did.** Every control that changes the music should be able to say
  what it changed in this tune, as the chord colours now do.
- **Comparing versions.** Side by side or one at a time; differences as words, numbers or pictures; the
  voice-leading view as a way to see smooth lines against leaps.
- **One suite-wide model** for what is saved and where: a patch or preset (a sound or an arrangement
  profile), settings (how this session is set), preferences (how the person likes the app), parameters
  (what a host automates). Consort is the place to work it out; Vane, Flue and the other plugins follow.

## 7. What must stay

- **Versions to hear and choose from, and the taste they teach.** The machine offers, a person answers.
- **Degrees under the notes** (R, 3, ♭7, 9; PT, NT, APP labels): how Alex reads an arrangement, and how
  note edits work ([ARRANGING_SPEC.md](ARRANGING_SPEC.md) §4).
- **Explainability:** every control says what it moves; every version can say why.
- **The bars as typed stay the bars**: colours apply on top and come off again.
- **Local and offline:** no accounts, no network, files in and out.
- **The suite's look and behaviour:** `@enkerli/ui` tokens, light and dark, keyboard and touch, the 24 px
  floor (44 px house target) for touch, the plugin's WebView (no `window.confirm`).
- **Played, not only written:** the performance separate from the score, both audible.

## 8. What is coming, so the design leaves room for it

From [ARRANGING_SPEC.md](ARRANGING_SPEC.md) and Alex's notes:
- note edits through degrees: select a note, move it a degree, take the runner-up, hold or rest, lock
  and regenerate around it (edits by chord are in);
- tension as a level and a shape over the tune, with "playing out" together;
- a `line` role: parts writing their own lines; a plan per phrase of who plays where;
- smooth voice leading as a measure and a control, and voice crossing per style;
- more chord colours (octatonic progressions, minor triads by thirds, modal pedals) and amounts;
- feel profiles that learn from more examples; learning a profile from an existing arrangement;
- Consort on the FM-1: a tiny piano roll, writing a melody for a progression or harmonizing one, on a
  small hardware screen.

Later: a playflow (a graph of steps), recipes as files, a percussion role.

## 9. Constraints

- **Where it runs:** a desktop browser; the plugin's WebView on macOS (resizable, often small) and on
  iPad (AUv3, touch, in AUM or Loopy); later, a cut-down version on a small hardware screen.
- **One codebase:** the page is built into the plugin (`plugins/consort-dpf/WebUI/index.html`); the
  same React app serves both.
- **Sound in the page is a sketch**; in a DAW, the parts go out as MIDI (a section, or MPE) to real
  instruments, such as Frankensax.

## 10. Questions for the design pass

1. **Layers.** Do the six layers of §4 hold? What should each layer's surface be, and what goes a layer
   down?
2. **Profiles.** How does a profile look, get chosen, get tweaked, and get saved? How does it relate to
   the existing setups and tastes?
3. **The flow.** Tune first or chords first, or both as equals? Steps, or a workspace where the layers are
   always at hand?
4. **Versions.** How are three to six versions compared, and where does the taste being taught show?
5. **The why in words.** How should "what changed", "why nothing changed" and the trace read?
6. **The plugin window.** What does a small, resizable window show first?
7. **Editing.** How do note edits fit on the grid, by mouse, keyboard and touch?
8. **Suite-wide.** What would one model of patches, presets, settings, preferences and parameters look
   like, tried on Consort first?

## 11. What we'd like back (**Alex** to choose)

- a map of the controls into layers, with surface and depth for each;
- a flow on paper for two or three real sessions (§12);
- a clickable prototype of the new structure, or changes to the page itself.

## 12. Sessions to design against (**Alex** to confirm or replace)

1. **A reel from an ABC book.** Open a tune from a Chambers book; chords are suggested; make them move
   (alternation, approach dominants); hear it for five saxes; make it calmer and less homophonic; mute
   the baritone; save for SynthV.
2. **A progression, coloured.** Type or generate chords; try chord colours (augmented, mediants,
   octatonic) and voicing spices; write melodies over them; pick one; hear it as a choir and as
   barbershop; compare the versions.
3. **In the DAW.** Consort in Bitwig or Logic; record a line from a MIDI controller; voice it for a
   section; send it as MPE to Frankensax; play with the host's transport; save the project and reopen it.

## 13. Where things are

- The page: `apps/arranger/src/`:
  - `App.jsx` (the steps);
  - `SettingsPanel.jsx` (melody, expression, voicing, shape, spices, chord colours, roles);
  - `Grid.jsx` (the piano roll, degree lanes, the legend with mute and solo);
  - `settings.js` (every setting, its default and its limits);
  - `app.css`.
- The engine: `packages/arrange/src/` (`arrange.ts`, `candidates.ts`, `search.ts`, `shape.ts`,
  `spices.ts`, `colours.ts`, `roles/`); chords for a line in `packages/harmonize/`.
- The plugin: `plugins/consort-dpf/` (README: what the plugin adds, the bridge). The page is built into
  `plugins/consort-dpf/WebUI/index.html` by `WebUI/build.mjs`; never edit that file by hand.
- Docs: [ARRANGE.md](ARRANGE.md), [ARRANGING_SPEC.md](ARRANGING_SPEC.md), [SPICES.md](SPICES.md),
  [ROLES.md](ROLES.md), [CONSORT_EXPRESSION.md](CONSORT_EXPRESSION.md), [CONSORT_ABC.md](CONSORT_ABC.md),
  [CONSORT_SVP.md](CONSORT_SVP.md).
