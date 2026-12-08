# Consort: a brief for the design agent (draft, 2026-12-08)

*For a Claude Design pass on Consort's page, which runs in a browser and inside the Consort plugin
(macOS AU/VST3/CLAP, iPad AUv3). Written to be read cold. It describes the page as built on
2026-12-08, counted in a browser. It is a draft: Alex will add to it before the pass.*

Read first:
- [INTENT.md §B](INTENT.md): smidgen, playfulness, theory through practice, explainability;
- [DESIGN_BRIEF.md](DESIGN_BRIEF.md) §5: the suite's technical constraints;
- [ARRANGING_SPEC.md](ARRANGING_SPEC.md): what the arranger should do next, musically.

---

## 1. What Consort is for

One line in, an ensemble out. Someone brings a melody, or chords, or both. Consort writes versions for
a section: five saxes, a barbershop quartet, a four-part choir, or lines against the melody. The person
listens, picks one, tweaks it, and takes it away as MIDI, MusicXML or a SynthV project. In a DAW, the
chosen version plays with the host's transport.

Each pick teaches a **taste** kept on the device, so the next versions lean toward what was chosen.
Alex calls Consort a surprise hit that scratches a decades-old itch. 2027 is his year of arranging,
with Consort as its hub ([PLAN_2027.md](PLAN_2027.md) §3).

Who uses it:
- Alex, an experienced choral singer (bass in barbershop) and arranger, testing styles by ear;
- later, arrangers and singers who know what they want to hear but not the engine's vocabulary.

## 2. Why a design pass now

Alex (2026-12-08): "the experience remains confusing", and "we'll soon need to rethink the overall
flow". Controls were added as the engine grew, each where it was easiest to put. The latest are mute and
solo, plain harmony, and four shape sliders. They work, but they pile up.

## 3. The page as it is

One long page, about 3,400 px tall, with 67 buttons, 25 sliders, 18 menus and 23 checkboxes (counted
with a melody and versions on screen). Its sections, top to bottom:

| Section | What is in it |
|---|---|
| **Setup** | Named setups (save, use, delete), versions each time, default settings |
| **1 · Chords** | Bars as text, key, mode, new progression. Open a lead sheet (MusicXML), open ABC tunes (a searchable tune list, a random pick), chords for a line (MIDI or SynthV), and Harmony (contemporary or functional), with chord versions to play and pick |
| **2 · Melody** | Write melodies (versions to pick), bring your own line, tuning (equal, just, adaptive), tempo, sound. *Played / As written*, swing presets (straight to 3:1, turlutte) and another take. Melody settings (form, rhythm, notes per bar, chromatic approaches, range). Expression settings: 15 sliders (swing, lilt, tempo drift, accents, blend, humanize, scoops, tremolo, five for vibrato) |
| **3 · Arrange** | The section (*With the melody*), busier lines, 3 more versions, degrees. Harmony in the parts (auto, plain, jazz), the part legend with mute and solo. Shape: tension, space, independence, held notes. Voicing settings: techniques allowed, four weight sliders, ring, ranges, who plays. Roles per part and their scale. The versions, each with a piano-roll grid, chord symbols, degree and non-chord-tone labels per part, its shape in numbers, and play, pick and save buttons. "Why each chord sounds the way it does": the trace |
| **4 · Take it with you** | Download everything, or each piece (MIDI, MusicXML, lead sheet, .svp), SynthV voices per part. Export or reset tastes |
| **In the plugin only** | Host playback of the chosen version, audition (follows the host, or its own clock, or waits for Play), recording a line from MIDI in, MIDI out as a section or MPE |

## 4. What confuses, as far as we can tell

These are hypotheses from building it. Alex's own list should take precedence.

1. **The order is not the musician's.** Steps 1-2-3 assume chords first, then a melody, then the section.
   But most sessions start from a tune (an ABC reel, a MusicXML lead sheet, a SynthV take). That tune
   enters in step 1, gets chords there or in step 2, and is voiced in step 3. "Chords for a line" sits
   in step 1, and "bring your own line" in step 2.
2. **How it is played lives under the melody.** Played or As written, swing, turlutte, tuning and the
   15 expression sliders are in step 2, but they change every part.
3. **Three places pick versions** (chords, melodies, arrangements). Each "This one" also teaches a
   taste, which is invisible until the export buttons at the bottom.
4. **What shapes an arrangement is scattered.** In step 3: the section, harmony in the parts, shape,
   voicing settings (with more sliders), roles per part, busier lines. Some redo the versions at once,
   others wait for "3 more versions".
5. **The why is a log.** The trace explains every note (technique, runner-up, what decided it). It is
   collapsed at the bottom and reads like data. The new shape numbers ("9% outside the chord · 30%
   resting · 57% moving with the melody · 58% held") are a first step toward words.
6. **The plugin window is small.** It shows the same long page, so in a DAW the grid and its play
   buttons are far from the controls that change them.
7. **The settings are flat.** Expert controls (crowding in Hz, ring, ranges in MIDI numbers) sit next
   to the everyday ones (tension, the section).

## 5. What must stay

- **Versions to hear and choose from, and the taste they teach.** It's the smidgen idea: the machine
  offers, a person answers.
- **Degrees under the notes** (R, 3, ♭7, 9; PT, NT, APP labels). They are how Alex reads an arrangement,
  and the coming note edits go through them ([ARRANGING_SPEC.md](ARRANGING_SPEC.md) §4).
- **Explainability:** every control says what it moves, and every version can say why.
- **Local and offline:** no accounts, no network, files in and out.
- **The suite's look and behaviour:** `@enkerli/ui` tokens, light and dark, keyboard and touch, the
  24 px floor (44 px house target) for touch, the plugin's WebView (no `window.confirm`).
- **Played, not only written:** the performance (swing, feel, tuning, expression) stays separate from
  the score, and both can be heard.

## 6. What is coming, so the design leaves room for it

Coming soon ([ARRANGING_SPEC.md](ARRANGING_SPEC.md)):
- note edits through degrees: select a note, move it a degree, take the runner-up, hold or rest, lock
  and regenerate around it;
- tension as a level and a shape over the tune, with "playing out" together;
- a `line` role: parts writing their own lines;
- a plan per phrase of who plays where;
- feel profiles that learn from examples;
- learning from existing arrangements, with their numbers next to Consort's.

Later: a playflow (a graph of steps), recipes as files, a percussion role.

## 7. Questions for the design pass

1. **The flow.** What order and grouping fits a musician? One candidate:
   - the material (a tune, chords, or both, from any source);
   - who plays (the section, the roles, mute and solo);
   - the shape (harmony, tension, space, independence);
   - the versions (hear, compare, choose, tweak);
   - how it is played;
   - take it away.

   Or something else entirely: a workspace rather than steps?
2. **Versions.** How should three to six versions be compared? Side by side or one at a time, and
   with the differences shown as numbers, words or pictures? Where does the taste being taught show?
3. **Controls in layers.** Which few controls belong on the surface, and which go a layer down, or two
   (the expert weights, ranges in MIDI numbers)? Should the shape sliders become one gesture (a 2-D
   pad? named presets such as "trad", "soli", "chorale"?), or stay four?
4. **The why in words.** How should the trace and the shape numbers read? For example: "the tenor held
   because moving cost more than the crowding saved".
5. **Performance.** Where does "how it is played" live, and how do Played and As written compare at a
   glance?
6. **The plugin window.** What does a small, resizable window show first? The chosen version and its
   transport, probably.
7. **Editing without a DAW.** How do the coming note edits fit on the grid, by mouse, keyboard and touch?

## 8. Where things are

- The page: `apps/arranger/src/`:
  - `App.jsx` (the steps, about 1,600 lines);
  - `SettingsPanel.jsx` (melody, expression, voicing, shape and roles settings);
  - `Grid.jsx` (the piano roll, degree lanes, legend with mute and solo);
  - `app.css`.
- The engine: `packages/arrange/src/` (`arrange.ts`, `candidates.ts`, `search.ts`, `shape.ts`, `roles/`).
- The plugin: `plugins/consort-dpf/` (README: what the plugin adds, the bridge). The page is built into
  `plugins/consort-dpf/WebUI/index.html` by `WebUI/build.mjs`; never edit that file by hand.
- Docs:
  - [ARRANGE.md](ARRANGE.md) (how the engine works);
  - [ARRANGING_SPEC.md](ARRANGING_SPEC.md);
  - [ROLES.md](ROLES.md);
  - [CONSORT_EXPRESSION.md](CONSORT_EXPRESSION.md);
  - [CONSORT_ABC.md](CONSORT_ABC.md), [CONSORT_SVP.md](CONSORT_SVP.md).

## 9. For Alex to fill in before the pass

- Your own list of what confuses, in the order it bothers you.
- Two or three sessions as they really go (for example: "open a reel from Mackintosh, hear it for
  saxes, make it calmer, mute the baritone, save for SynthV"), to design against.
- What the design pass should deliver: a flow on paper, a clickable prototype, or changes to the page
  itself.
