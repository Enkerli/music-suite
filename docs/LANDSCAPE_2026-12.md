# The whole project, December 2026

*Written 2026-12-13 from the 40 repositories attached to the MTILT project, read on that day. It is a
map of everything: the suite pieces, the foundations under them, the sidequests, the experiments that
finished as experiments, and the dreams written down along the way. It ends with what the project can do
next, split between work that suits code and work that only the maintainer can do, and with an update on
moving plugins from JUCE to DPF. It builds on [PLAN_2027.md](PLAN_2027.md) (the front map),
[SUITE_MAP.md](SUITE_MAP.md) (how the chord and part pieces fit), [SMALL_LOCAL_MODEL.md](SMALL_LOCAL_MODEL.md)
(the model) and [DPF_MIGRATION.md](DPF_MIGRATION.md) (the framework study), and does not repeat them.*

---

## In short

- **The project is one body of work in five threads, not 40 products.** Arranging (Consort and the pieces
  that feed it), gesture, breath and learning (Twirl, DrawnQurve, fingerings, Flue and the Breath Router), sound (Vane, Cushion, Frankensax),
  the device (mvane yard on the FM-1), and the learning project itself (MTILT). Underneath sit the
  TypeScript packages, the shared library, and two plugin foundations.
- **13 of the 40 repositories are active or steady; 27 are quiet.** 5 are active, 8 steady, 14 paused,
  3 superseded, 2 are datasets and 8 are records of finished experiments. The quiet ones are mostly not
  abandoned. They are a finished experiment (a Sonic Pi drum, a p5.js grid), a
  predecessor whose work moved into the monorepo (MIDIcurator, PickPCS, Exquisite fingerings), or a
  parallel line that was built in two days and then waited (the nine Swift AUv3 plugins of September).
- **Many ideas in the roadmaps were built, often somewhere other than where they were written down.**
  MIDIcurator's roadmap still shows its plugin phase as open; the plugin exists. A "chord paint tool" sat
  in MIDIcurator's wishlist in February and came back as the "chord painter" on December 12 without anyone
  connecting the two. The ledger in §5 marks each idea as built, checked, played, open, faded or dropped.
- **The bottleneck is listening and deciding, not building.** PLAN_2027 said so on December 7, and the
  survey confirms it: Cushion, adaptive tuning, Expressive Consort and the factory presets are built and
  not yet heard. Every recommendation in §8 is sorted by that fact.
- **For MTILT, the shared library is the centre of gravity.** The model plan already says the model is "a
  family of small learners sharing one teaching loop", and that the choice record and the library are what
  it learns from. The most useful code work now is making every piece *write* to the library and the
  choice record, and making the engines run without their windows open (headless). The most useful
  maintainer work is playing into that loop, so there is something to learn from.
- **JUCE to DPF:** three plugins are already on DPF (Twirl, Consort, GloriArp), each with its own copy of
  the same glue. The shared `enkerli-dpf` that the study recommended as stage 0 is now overdue rather than
  premature. After it, the thin web-view plugins can follow; Vane and Serpe should stay on JUCE for now.

---

## 1. How this was made, and its limits

- **What was read:** every repository's README, roadmap, plan, handoff and wishlist files, their commit
  history on GitHub (commit counts and dates from the GitHub API, since the local clones are shallow), open
  pull requests and branch counts, and spot checks of the code where a roadmap made a claim that could be
  checked by searching for it.
- **What "built" means here:** code for it exists on the main branch. "Checked" means an automated test
  covers it. "Played" or "heard" means a document records Alex using it. Most items are built and checked;
  far fewer are played. Nothing here says anything *sounds* right: only Alex judges that.
- **What was not reachable:** the private planning repo (*Jazz Progs and Gen*, local only by design),
  which holds `SUITE_AUDIT_AND_PLAN.md` and its §6 backlog. Its wishlist is therefore covered only where
  the public docs quote it. Alex's Mac was offline during the survey.
- **What was sampled rather than exhausted:** the largest roadmaps (MelGen's is 100 KB, mvane yard's 65 KB)
  were read section by section, not line by line. Where an item's status could not be confirmed, the
  ledger says so rather than guessing.
- **Silverwood research** is private because it uses calibration tables that were easy to obtain but not
  published as such. It is mentioned here at the level of what it is for, not what it contains.

---

## 2. The shape of the project

### Five threads

```
           GESTURE, BREATH & LEARNING                      ARRANGING
   Twirl ── DrawnQurve ── Exquisite fingerings     ProgGenie ─┐
        \        |            /                    Serpe ─────┤
         breath curves · Flue · Breath Router      GloriArp ──┼──▶ Consort ──▶ MusicXML · .svp · ABC · MIDI
                     |                             MIDIcurator┘       │
                     ▼                                                ▼
         SOUND:  Vane · Frankensax · Cushion  ◀── sections play ── adaptive tuning · feels · roles
                     |
                     ▼
         DEVICE: mvane yard on the FM-1 (chords from any set, UPI rhythms, WindCore, arranger, tuning)

   UNDERNEATH: 23 TypeScript packages · the shared library · enkerli-juce · DPF · enkerli-swift
   KNOWLEDGE:  pitch-ontology · GLOSSARY · Knowledge transfer · Manifold · MTILTprep
   MTILT:      the learning project, and the small local model that carries its name
```

The diagram is PLAN_2027's, with the knowledge layer and MTILT drawn in. MTILT names two things that
belong together: *MusicTech: Inclusive Learning & Teaching*, the long-term project whose stance is set out
in MTILTprep, and the small local model that should learn from everything the suite does.

### Five ways of building

| Toolchain | Where | What it is good at | Pieces on it |
|---|---|---|---|
| **Web and TypeScript** | `music-suite` | The engines themselves, every page, the CLI, tests in milliseconds | 23 packages, 14 web apps, `msuite` with 20 commands |
| **JUCE plugins** | separate repos on `enkerli-juce` | AUv3 on the iPad, Windows, years of host fixes | Vane (with Cushion), Serpe, DrawnQurve, PitchFold, Progression Studio, MIDIcurator, Suite Workspace, RND Companion, Flue |
| **DPF plugins** | `twirl-dpf`, `music-suite/plugins` | Linux and LV2, small builds, an ISC licence, CLAP first | Twirl, Consort, GloriArp |
| **Swift AUv3** | `enkerli-swift` and ten plugin repos | SwiftUI, Pencil pressure, Apple's on-device models | MelGen and nine "skateboard" twins of the JUCE plugins |
| **C firmware** | `mvane-yard` | A device in the hands | the FM-1 firmware |

The engines are written once (TypeScript in the packages, or framework-free C and C++ in each plugin's
core) and wrapped by whichever shell fits a platform. That rule, "cores free of any framework, one thin
shell per framework", from [JUCE_INDEPENDENCE.md](JUCE_INDEPENDENCE.md), is what keeps five toolchains
affordable.

---

## 3. Every repository

Status words: **Active** (commits in the past two weeks and a current focus), **Steady** (works, touched
this autumn, not a focus), **Paused** (a real product waiting on a decision), **Superseded** (its work
continues elsewhere), **Record** (a finished experiment, worth keeping as it is), **Data** (a dataset or a
knowledge base). Dates are creation and last activity on GitHub; commits are on the default branch.

### 3.1 The hub

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [music-suite](https://github.com/Enkerli/music-suite) | The monorepo: 23 packages, 14 web apps on Pages, Consort and GloriArp on DPF, the docs site, `msuite`. 100 branches, three open pull requests (#142 to #144, all from today). | 2026-06-10 → 12-13 · 1,013 | Active |

### 3.2 Plugins on JUCE (all on JUCE 9.0.7 since 12-09, all in CI since 12-12)

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [Vane](https://github.com/Enkerli/Vane) | The breath-first wind synth, with Vane FX, Cushion (reverb), WindCore and MiniSax (reed models), the Take Player, and the hook for Frankensax's private model pack. 38 branches. | 2026-05-23 → 12-12 · 369 | Active, in maintenance mode by choice (PLAN_2027 §5) |
| [rhythm_pattern_explorer](https://github.com/Enkerli/rhythm_pattern_explorer) (Serpe) | The rhythm engine and plugin: UPI notation, Euclid, Barlow, polymeter, progressive transforms. 24 branches. | 2025-06-21 → 12-09 · 420 | Steady |
| [DrawnQurve](https://github.com/Enkerli/DrawnQurve) | Draw a curve, loop it as MIDI; four lanes, polyphonic note lanes. One open PR (#2). | 2026-03-16 → 12-12 · 116 | Steady |
| [PitchFold](https://github.com/Enkerli/PitchFold) | Folds incoming notes into a pitch-class set. | 2026-05-20 → 12-12 · 42 | Steady |
| [progression-studio-plugin](https://github.com/Enkerli/progression-studio-plugin) | ProgGenie as a plugin: a thin shell over `apps/progression-studio`. | 2026-06-11 → 12-12 · 72 | Steady |
| [midicurator-plugin](https://github.com/Enkerli/midicurator-plugin) | MIDIcurator as a plugin; reads the suite library folder. | 2026-06-12 → 12-12 · 30 | Steady |
| [workspace-plugin](https://github.com/Enkerli/workspace-plugin) | The Workspace's bus inside a DAW. | 2026-07-19 → 12-12 · 17 | Steady |
| [rnd-companion](https://github.com/Enkerli/rnd-companion) | Seeds for the Cymaforma RND Synth over SysEx, and the protocol documented from captures. | 2026-08-11 → 12-12 · 46 | Steady |
| [Flue](https://github.com/Enkerli/Flue) | The Breath Router as a MIDI effect: breath smoothing, flub hold-back, bite reshaping. | 2026-11-28 → 12-12 · 7 | Steady; the study's first DPF candidate |

### 3.3 Plugins on DPF

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [twirl-dpf](https://github.com/Enkerli/twirl-dpf) | Twirl as LV2, CLAP, VST3, AUv2 and an iPad AUv3, through clap-wrapper. The route the others followed. | 2026-10-26 → 12-13 · 50 | Active |
| `music-suite/plugins/consort-dpf` | Consort, since 12-07 the only Consort (`aumi Arrg`). | in the monorepo | Active |
| `music-suite/plugins/gloriarp-dpf` | GloriArp (Learner until 12-12): learns a part and plays takes over chords; Tap to play. | in the monorepo | Active; its Mac build has not yet been run on a Mac |

### 3.4 Firmware and private research

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [mvane-yard](https://github.com/Enkerli/mvane-yard) | A firmware for the M-VAVE FM-1: chords from any of the 4,096 pitch-class sets, YARD and WindCore sounds, Clipper's engines, an always-on recorder, UPI rhythms, tuning, a Cushion "lite". Submitted to the Firmware Hub at 0.11; docs at 0.21. | 2026-11-21 → 12-12 · 164 | Active |
| silverwood-research *(private)* | The research behind Frankensax, Vane's woodwind family model. Frankensax reached "consort-ready" on 12-06. | 2026-11-01 → 12-06 · 111 | Paused after a sprint |

### 3.5 Foundations

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [enkerli-juce](https://github.com/Enkerli/enkerli-juce) | The JUCE foundation: plugin archetypes, the web-view bridge, the clip scheduler, the validation ladder, `suite-build`, `mac-install`, and since 12-13 a suite installer (`Enkerli Suite.pkg`). A universal (arm64 and x86_64) build was tried and reverted the same day. | 2026-06-11 → 12-13 · 82 | Active |
| [enkerli-swift](https://github.com/Enkerli/enkerli-swift) | The Swift foundation: theory, the pattern format, a SwiftUI kit, the AU shell and its C++ kernel; `GAPS.md` keeps a build, decide, won't register. | 2026-09-05 → 09-06 · 27 | Parked (2026-12-13) |
| [iPad-AUv3-MIDI-Template](https://github.com/Enkerli/iPad-AUv3-MIDI-Template) | A JUCE iPad AUv3 MIDI template, from before enkerli-juce. | 2025-07-29 · 1 | Record (superseded by enkerli-juce) |

### 3.6 The Swift AUv3 line (built 2026-09-05 and 06, parked 2026-12-13)

| Repo | Its JUCE or web counterpart | Commits | Note |
|---|---|---|---|
| [MelGen](https://github.com/Enkerli/MelGen) | none: its own product | 109 | Melodies over chords with Apple's on-device Foundation Models; the most developed of the line, with `TRAINING.md` and `COREML.md`, the suite's first written reasoning about on-device learning |
| [ProgGenie](https://github.com/Enkerli/ProgGenie) | Progression Studio | 5 | Curates individual chord *changes* as multipliers. Note the name: this repo is the Swift one; the suite's ProgGenie plugin is `progression-studio-plugin` |
| [SwiftSerpe](https://github.com/Enkerli/SwiftSerpe) | Serpe | 4 | UPI held to the monorepo's vectors, with gaps named as `.notPorted` |
| [SwiftPitchFold](https://github.com/Enkerli/SwiftPitchFold) | PitchFold | 5 | The first transformer on the Swift kernel |
| [SwiftDrawnQurve](https://github.com/Enkerli/SwiftDrawnQurve) | DrawnQurve | 4 | Pencil pressure, which a web view cannot read |
| [SwiftMIDIcurator](https://github.com/Enkerli/SwiftMIDIcurator) | MIDIcurator | 2 | The disposition model: seven dispositions, passes, nothing deleted |
| [SwiftRndCompanion](https://github.com/Enkerli/SwiftRndCompanion) | RND Companion | 2 | Never run against the hardware, as its README says first |
| [SwiftRndSysExProbe](https://github.com/Enkerli/SwiftRndSysExProbe) | the JUCE probe | 3 | "OUT: not proven" as an honest verdict |
| [SwiftVane](https://github.com/Enkerli/SwiftVane) | Vane | 2 | Played on a device on 09-06: "limited but working" |
| [SwiftWorkspace](https://github.com/Enkerli/SwiftWorkspace) | Suite Workspace | 1 | The bus, not the modules |

**Parked on 2026-12-13.** Alex set the whole Swift line aside (these ten and `enkerli-swift`): nothing
is being built on it, and the suite's iPad route is the DPF one (Twirl, Consort, GloriArp). Each repo's
README says what it tried and where it stopped. They are complete as what `GAPS.md` calls skateboards: each does one thing end to
end, under its own codes and bundle id so it can sit beside the JUCE build and be compared. The suite's
own docs barely mention them (one line in PLAN_2027), which is the main thing to fix about them (§8).

### 3.7 Predecessors whose work moved into the monorepo

| Repo | Now lives in | Dates · commits | Status |
|---|---|---|---|
| [MIDIcurator](https://github.com/Enkerli/MIDIcurator) | `apps/MIDIcurator` | 2026-02-03 → 03-01 · 95 | Superseded; still the public demo URL in its README |
| [PickPCS](https://github.com/Enkerli/PickPCS) | `apps/PickPCS` | 2026-04-19 → 06-10 · 9 | Superseded |
| [exquisite-fingerings](https://github.com/Enkerli/exquisite-fingerings) | `apps/exquisite-fingerings` | 2025-10-21 → 2026-06-10 · 48 | Superseded |

### 3.8 Data and knowledge

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [manifold](https://github.com/Enkerli/manifold) | What expressive controllers actually send, as YAML, with a probe. 29 profiles: 24 stubs, 5 drafts. | 2026-05-30 → 11-28 · 9 | Data, a slow burn |
| [vane-wavetable-library](https://github.com/Enkerli/vane-wavetable-library) | CC0 wavetables curated as morph trajectories, with provenance. | 2026-05-31 · 3 | Data, done for now |
| [pitch-ontology](https://github.com/Enkerli/pitch-ontology) | A situated ontology of pitch *and* rhythm, no tradition as the default: 193 concept records, v0.2 scaffold. | 2026-09-07 → 09-08 · 16 | Paused (a dataset in waiting) |
| [JazzPatterns](https://github.com/Enkerli/JazzPatterns) | The Dig That Lick pattern list turned into MIDI with breath (CC2), for practice. ODbL. | 2023-12 · 3 | Record |
| [Progressions-from-JazzStandards](https://github.com/Enkerli/Progressions-from-JazzStandards) | Chord charts of about 1,370 standards as compact JSON, taken from iReal Pro playlists. | commits 2022 to 2023 · 14 | Record (see §8.2 on its licence) |

### 3.9 MTILT, and where it began

| Repo | What it is | Dates · commits | Status |
|---|---|---|---|
| [MTILTprep](https://github.com/Enkerli/MTILTprep) | The stance and its references: workshop scenarios, a "representation cabinet" of nine channels, aims, a competency review, a reading of 52 repositories, 53 sources with syntheses. | 2026-09-13 → 09-14 · 17 | Paused, waiting for playtests |
| [MIDIsplainer](https://github.com/Enkerli/MIDIsplainer) | The first public MTILT statement, and Pure Data patches (`pcs2prime`, `pcscircle`) that began the suite's pitch-class-set work. The first chord dictionary lived here. One open PR (#4, "Chord dictionary"). | 2024-05-13 → 2025-01 · 10 | Record |

### 3.10 Early experiments

| Repo | What it is | When | Status |
|---|---|---|---|
| [tama-synth](https://github.com/Enkerli/tama-synth) | A talking-drum synth for Sonic Pi, by physical modelling. | 2016-11 · 6 | Record: the earliest physical model and the earliest livecoding in the account |
| [musicking-experiments](https://github.com/Enkerli/musicking-experiments) | *Musicking Grid Scales* in p5.js, and a Bitwig poly-control grid. | 2020 and 2023 · 2 | Record |
| [MIDIsplaining](https://github.com/Enkerli/MIDIsplaining) | A Swift AUv3 that shows note information "in a meaningful way". | 2023-12 · 4 | Record: the first AUv3, and the idea behind the Chord Namer |
| circular-rhythm-composer *(private)* | A circular Euclidean sequencer made in Lovable. | 2025-06-16 and 17 · 11 | Record: four days before Serpe's repo was created |

---

## 4. Why the quiet ones are quiet, and what each taught

| Repo | Why it went quiet | What it taught, or still offers |
|---|---|---|
| **The Swift line** | Built in two days to test whether `enkerli-swift` could carry a second, then a ninth plugin. It could. Then the DPF route (Twirl, 12-05) answered the iPad question in a way that keeps one web panel on every platform, and attention went there. | Pencil pressure (only Swift reads it), Foundation Models and Core ML, and the habits now quoted across the suite: dispositions and passes, "a control that lies is a bug", keeping reversed decisions next to their correction. |
| **MelGen** | Paused at a clear gate: Foundation Models cannot be trained on device, and a trained model (S7) must beat the transparent chain before it is worth shipping. | The learning ladder MTILT now follows: transparent statistics first, a model only where they can't reach (harmony conditioning), compared on the same seeds. |
| **enkerli-swift** | Its plugins paused. | A compiled layering (core → theory → carrier → shell) that MelGen proved by cutting 19 upward references. |
| **MIDIcurator, PickPCS, Exquisite fingerings** | Their work moved into the monorepo's `apps/`. | Their READMEs don't say so, and MIDIcurator's still points to its own demo. |
| **pitch-ontology, MTILTprep** | Written in one burst each in September, as groundwork. Both wait for a use: MTILT material, playtests, naming things in Consort. | The vocabulary a model needs if it is to explain itself without defaulting to one tradition. |
| **manifold** | Fills in as devices are measured; nothing forces it. | The probe measures a controller in minutes. 24 of 29 profiles are stubs. |
| **silverwood-research** | A sprint (Nov 1 to Dec 6) that reached its goal: Frankensax ready for Consort. The next step, a core of its own so Frankensax can ship publicly, is larger. | Frankensax, and the release question it raises (§9.2). |
| **JazzPatterns, Progressions-from-JazzStandards** | Data, finished. | The habit of naming a corpus's licence and provenance, which the suite kept. |
| **tama-synth, musicking-experiments, MIDIsplaining, circular-rhythm-composer, the iPad template** | Experiments that did their job. | Each is the first appearance of something now central (§4.1). |

### 4.1 Lineages: how ideas travelled

Most of the suite's ideas appeared first in a small, quiet repository. Read in order, the repos tell how
the project grew.

| Idea | First seen | Then | Now |
|---|---|---|---|
| **Pitch-class sets** | `pcs2prime.pd` in MIDIsplainer (2024) | PickPCS, PitchFold, `pcsSelect` in `@enkerli/theory` | mvane yard: chords from all 4,096 sets; PCS Pads; Orba plans |
| **Chord dictionary** | MIDIsplainer (Pd) | MIDIcurator's 104 qualities | `chord-dictionary` with 172, generated into MelGen's Swift and used by every piece |
| **Rhythm as notation** | circular-rhythm-composer (June 2025) | Serpe and UPI | `@enkerli/upi`, SwiftSerpe, mvane yard's RHYTHM page, Strudel parked as a sibling |
| **Physical models** | tama-synth (2016, Sonic Pi) | MiniSax, then WindCore | Frankensax; WindCore in C on the FM-1 |
| **Breath as the amplitude** | JazzPatterns' CC2 (2023) | Vane's breath-first VCA | Flue, the Breath Router, `core/wind.c` on the FM-1, "Breath by example" in the model plan |
| **Corpus progressions** | Progressions-from-JazzStandards | the private corpus, `proggen` | ProgGenie in three forms (web, JUCE, Swift); ProgGenie on the FM-1 planned (M3) |
| **Curation in passes** | MIDIcurator's tags and ratings | the Swift disposition model | the choice record in `packages/learner/src/choice.ts` |
| **Drawing music** | DrawnQurve (March 2026) | Twirl | the chord painter (12-12), and MIDIcurator's "chord paint tool" before it (Tier 4.1) |
| **Showing notes meaningfully** | MIDIsplaining (2023) | the Chord Namer module | Consort's trace, "words before numbers" |

---

## 5. Roadmaps and wishlists: what happened to each idea

Status words: **Built** (on main), **Checked** (tests cover it), **Played** (Alex used it, per a doc),
**Heard** (Alex listened to it, per a doc), **Open** (still wanted), **Faded** (no work and no decision),
**Dropped** (decided against), **Parked** (deliberately set aside with a reason).

### 5.1 The suite's own plans

| Idea | Written in | Status |
|---|---|---|
| Serpe parity closeout (engine-authoritative plugin) | HANDOFF (July) | Built: the plugin sends UPI straight to the C++ engine. The parity ledger still has a handful of partial or lost rows |
| A content model for the library | HANDOFF, [LIBRARY_SPEC.md](LIBRARY_SPEC.md) | Built since July: `@enkerli/library`, MIDIcurator's envelope store, GloriArp's saves, Vane's takes announced to the library, the MIDIcurator plugin reading the folder. Writing is uneven (§8.1) |
| ProgGenie → MIDIcurator inbox through an App Group | HANDOFF | Open, gated on the Apple account. No JUCE plugin has an App Group; Twirl has one |
| PWA packaging, Safari WebMIDI | HANDOFF | Parked 07-01 and not revived |
| A VoiceOver pass on real pages | HANDOFF §7 | Open: not done anywhere |
| French localization | HANDOFF §7 | Started: Twirl (`fr.json`, a term base) and MIDIcurator (`fr-CA`) |
| A `jam` verb for the CLI | INTENT H1 | Open: still no such command, though everything it needs exists |
| Morphing between accompaniment patterns | INTENT H2 | Faded |
| MIDIcurator variants × GloriArp | INTENT H3 | Partly answered: styles now travel through the library (SUITE_MAP §6) |
| Serpe concentric circles | INTENT H4 | Built (`polyView: 'circle'`); never tried with anyone |
| Exquisite fingerings as a plugin | INTENT H5 | Faded: nobody said what it is for in a DAW |
| A Linux validation ladder | INTENT H6 | Open |
| The blog series | INTENT H8, PLAN_2026-12 §5 | Started (the Frankensax post); the Player Kit exists for it |
| Vane panel pass 1: show only what acts, names apart | PLAN_2026-12 | Built 11-29 |
| Vane panel pass 2: three depths, host parameter list, Input surface | PLAN_2026-12 | Parked (PLAN_2027 §5): waits for a design direction |
| Vane factory presets | PLAN_2026-12 | Built 12-06 |
| Vane Player Kit on Pages | PLAN_2026-12 | Built 12-05 (#94), three excerpts |
| Orba 1 as an eight-pad PCS selector | PLAN_2026-12 | Faded: `pcsSelect` and its vectors are built; the device mapping is not |
| ROLI and Artiphon repurposing | HARDWARE_REPURPOSING | Parked 11-26 |
| Breath curves (`.bwcurves`) shared by Flue, the Router, Vane and DrawnQurve | PLAN_2026-12, PLAN_2027 §4 | Open |
| Manifold as the source of truth for Vane's rig catalog and Flue presets | PLAN_2026-12 §5 | Open: 24 of 29 profiles are stubs |
| A plugin census across platforms | PLAN_2026-12 | Faded |
| Livecoding (Strudel or Sonic Pi), written by a small model | PLAN_2026-12 | Parked (PLAN_2027 §7.7) |
| Twirl as a plugin everywhere, the iPad first | PLAN_2026-12 | Built 12-05; Windows not tried |
| CI for every plugin | PLAN_2026-12, PLAN_2027 §7.3 | Built 12-12 (Flue, Workspace, Twirl joined) |
| A headless Vane LV2 for MODEP on a Pi 5 | PLAN_2026-12 | Parked until the DPF decision |
| A UX redesign across the suite | PLAN_2026-12 | Open, as landmarks from playtests |
| Consort reads and writes MusicXML; .svp both ways | PLAN_2026-12 | Built (#92); not heard in SynthV by a reported session |
| Expressive Consort | PLAN_2026-12 | Built (#93); not yet judged by ear |
| Cushion presets | PLAN_2026-12 | Built; Cushion as a whole not yet heard |
| Merge MIDIcurator into Consort? | PLAN_2026-12 | Decided: borrow through packages, keep both |
| GloriArp as its own device | PLAN_2026-12 | Decided 12-12: Learner becomes GloriArp; built |
| Frankensax for Consort | PLAN_2026-12 | Built (Vane #25, merged 12-06) |
| iPad AUv3 icons (red X in AUM and Loopy Pro) | PLAN_2026-12 | Parked; TestFlight suggested and not tried |
| ABC import | PLAN_2027 §3.1 | Built 12-07; Twirl plays ABC tunes since 12-13 |
| A recipe learned from a MusicXML arrangement | PLAN_2027 §3.1 | Open |
| Jazz lines from the Weimar Jazz Database | PLAN_2027 §3.1 | Open |
| Pitch tracking (pYIN, CREPE, basic-pitch compared) | PLAN_2027 §3.1 | Open |
| SATB stem splitting | PLAN_2027 §3.1 | Open, research |
| Drums as a section of roles | PLAN_2027 §3.3 | Open |
| Consort to the FM-1 (turlutte feel, roles, taste exchange) | PLAN_2027 §3.4 | The arranger and tuning are on the device (0.21); the feel and roles are open |
| Twirl playtest kit | PLAN_2027 §4 | Built (`apps/twirl/PLAYTESTING.md`); playtests not yet held |
| DrawnQurve curated gestures | PLAN_2027 §4 | Open |
| "How Consort thinks", and sliders over recipes | PLAN_2027 §3 | Open |
| A per-plugin JUCE or DPF table | PLAN_2027 §7.4 | Drafted in §9 below |
| One way across the suite for presets, themes and panel habits | PLAN_2027 §7.5 | Open |
| A Quebec folk collection checked for licences | PLAN_2027 §3.1.1 | Open |

### 5.2 Per-piece roadmaps

**DrawnQurve** ([ROADMAP.md](https://github.com/Enkerli/DrawnQurve/blob/main/ROADMAP.md), about 70 items).
Built: the four pending fixes; desktop formats (VST3, AU, LV2, CLAP, 07-08); one-shot loops; phase offset
per lane; per-lane scale; legato; four lanes with up to four qurves each (07-13); a panic. Open: undo,
curve editing tools, saving single curves and a curve library (the gap HANDOFF named: qurves exist only
inside plugin state), MIDI or CSV export, morphing between curves, Pencil tilt, OSC, MIDI 2.0. Faded: the
four sibling plugins (XY, Audio, FX, Morph). The roadmap has no status column, so these marks come from
the code, not from the file.

**Vane** ([ROADMAP.md](https://github.com/Enkerli/Vane/blob/main/ROADMAP.md)). Built: most of phases 1 to
4 and 7 (editable curves per route, glide curves, presets and rigs, the modulation matrix, the wavetable
engine, MTS-ESP), "Breathless mode" as opt-in synthetic breath, voice following through Vane FX, Cushion.
Partly: polyphonic intelligence (rotating chords). Faded: FM and additive engines (phase 6). Open from the
November field notes: vowels and plosives *into* WindCore, time-based modulation for the wind destinations,
a click detector in the render checks, the WindCore panel's 27 controls.

**mvane yard** ([docs/ROADMAP.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/ROADMAP.md)).
Built: milestones M0 to M2g (recorder, Coral Flower-like chord mode, chord memory, Clipper's engines
trimmed, expression on every sound, YARD, levels), M6's take transfer and web page, M10 (a wind controller
straight into the FM-1, through `core/wind.c`), WINDCORE sounds, RHYTHM with 18 UPI patterns, tuning and
CUSHN in 0.21. Open: M3 (ProgGenie on the device), M4 (parameter locks), M7 (the same firmware as a VIBE FM
plugin: the first conversion failed on a libc clash that is fixable), M9 (a chord's spectrum shaped as one
gesture), and the roadmap's sorted list of 20.

**MelGen** ([ROADMAP.md](https://github.com/Enkerli/MelGen/blob/main/ROADMAP.md)). Built: all of wave 1
(chunked generation, rests, gates, variety scoring, buffering), the piano roll, templates, curation,
re-harmonization, comping with taxicab voice leading, learning from incoming MIDI and style extraction.
Open: MIDI export and drag-out (X1, X2: "nothing leaves the plug-in today except live MIDI"), styles as
files (S4), a corpus baseline with floors (S6), a trained model behind Core ML only if it beats the chain
(S7). Played on a device twice (08-23, 08-24).

**MIDIcurator** ([ROADMAP.md](../apps/MIDIcurator/ROADMAP.md), [PLAN.md](../apps/MIDIcurator/PLAN.md)).
The roadmap file stopped in February with phases A and B marked done. Since then its later phases happened
elsewhere: the JUCE plugin (phase F) exists, curation and taxonomy (G) became the library envelope and
facets, Markov progressions (C3) are `proggen`. Its Tier 4 wishlist ("smidgen territory") holds the chord
paint tool, a chord roller, a functional harmony layer, concordance analysis and iPad touch. The first came
back on 12-12 as the chord painter; the others are open.

**Serpe** ([FEATURE_PARITY.md](https://github.com/Enkerli/rhythm_pattern_explorer/blob/main/Documentation/FEATURE_PARITY.md)).
The ledger is authoritative and mostly present and correct; the structural fix is done. Source unification
(one source tree for desktop and iPad) is done; a CMake build to replace the `.jucer` files is open.

**Twirl** ([ROADMAP.md](../apps/twirl/ROADMAP.md)). Seventeen themes, many built in October and November.
PLAN_2027 freezes its features until people who "don't know music" have played it.

**The Swift line** ([GAPS.md](https://github.com/Enkerli/enkerli-swift/blob/main/GAPS.md)). Every gap is
sorted into build, decide or won't. None has moved since September.

**Frankensax** (private roadmap, in outline). The base model is built and ready for Consort. A Key Delay
control was dropped (it didn't sound better, and the Diosynth has its own). A core of its own, which public
release needs, is open; so are the "dream" tracks: a jazz flute, double reeds, a cross-family "impossible
woodwind".

---

## 6. Stated dreams

These are the aims written in Alex's words or recorded as Alex's wishes. None is a plan; each is a
direction that keeps coming back.

- **Smidgen: semi-generative musicking.** "The machine goes partway and stops." A proposal a person
  answers, and musicking as a verb (INTENT B1). Twirl is where it shows most plainly.
- **MTILT: inclusive learning through music technology.** Phenomena before concepts, playfulness, peer
  learning, ungrading, "experience then explain"; bypassing staff notation and the keyboard as the default
  shapes of music (MTILTprep).
- **A backup band from noodling.** Play freely on the Diosynth and have GloriArp answer with chords in your
  style, learned from what you keep (SMALL_LOCAL_MODEL, "GloriArp answers").
- **Improvising as conversation, with a model that keeps learning** as context and mood change, rather
  than learning one taste (Alex's notes, 12-12).
- **One line in, an ensemble out.** Sax soli, barbershop, SATB, Big Band sections, with styles learned from
  recordings Alex cares about: the turlutte, reels and rigodons, Éthiopiques horns (BIG_BETS, PLAN_2027).
- **A chord painter.** Paint a line over chords with a Pencil; paint progressions as tension and release
  (12-12, and MIDIcurator's wishlist before it).
- **An inner-voice saxophone, and impossible woodwinds.** Frankensax tuned toward the sound in Alex's head;
  a jazz flute; double reeds; a cross-family instrument no one could build.
- **Voice into the model.** A sung vowel shaping the mouth the reed plays against; plosives that articulate
  notes (Vane field notes, 11-13).
- **A stage rig on a Pi.** Vane, Cushion and perhaps Consort headless under MODEP.
- **The FM-1 as a whole instrument**, and mvane yard as an indie plugin of its own.
- **Shared harmonic state across devices** (HARDWARE_REPURPOSING §12): one chord or set, followed by every
  controller and app on the rig.
- **Theory through practice for people who "don't know music"**, with Twirl as the door.
- **Livecoding beside the suite**, with a small model writing Strudel or Sonic Pi.

One absence is worth naming as a dream not yet stated: MTILTprep's reading of 52 repositories found **no
multi-user feature anywhere** (no shared sessions, no networked play). For a project about peer learning
and "being a good hang", that is the largest gap between the stance and the software.

---

## 7. Cross-cutting findings

1. **The roadmaps drift, but the code is ahead of them, not behind.** DrawnQurve's roadmap has no status
   column; MIDIcurator's froze in February; [INVENTORY.md](INVENTORY.md) listed the Twirl plugin as
   "planned, not built" until this document corrected it; [SUITE_MAP.md](SUITE_MAP.md) gives ProgGenie's plugin code as `Prst` and Serpe's
   as `RPEd` while the Swift twins use `PgGn` and `Srpe`. *(Checked the same day against the
   plugins' build files: `Prst` and `RPEd` are right for the JUCE plugins, and the twins differ on
   purpose. SUITE_MAP's stale code was GloriArp's, still `Lrnr`; it is fixed, and
   [STATUS.md](STATUS.md) now lists every code.)* `tools/doc-audit.mjs` catches broken links and
   counts, not stale status. A ledger like §5, kept in one place, would.
2. **Two native lines, one of them invisible.** The Swift line is documented thoroughly *in its own repos*
   and almost nowhere in the suite's. Someone reading PLAN_2027 would not know nine AUv3 twins exist.
3. **The same glue three times.** Twirl, Consort and GloriArp each carry their own `*Glue.cpp`,
   `*SceneDelegate.m`, `embed.cmake` and the same four DPF patches. A fix in one does not reach the others.
4. **The library is read more than it is written.** GloriArp writes; Vane announces takes; MIDIcurator
   reads but does not write the shared folder; ProgGenie exports to MIDIcurator, not to the folder; Consort
   reads neither styles nor takes yet. On the iPad, each app and its AUv3 have separate folders.
5. **Listening debt.** Cushion, adaptive tuning, Consort's played mode, the .svp import and the factory
   presets are built and unheard (PLAN_2027 §7.1). The 12-12 chooser sessions on the Dio Smoothie take
   were the first listening of the model plan.
6. **Hands, hosts and signing are the slow part.** Every slow item in PLAN_2027 §1 touches a host, a
   device, a store or a signing team. The iPad icon and App Group items are stuck on the Apple account.
7. **Branch sprawl.** music-suite has 100 branches, Vane 38, Serpe 24, twirl-dpf 12. Many are merged
   feature branches. They are harmless, but they hide the few that hold unmerged work.
8. **One irreplaceable asset is on one machine.** The private corpus and the planning document of record
   live only on Alex's Mac, with backups dated 07-01 in HANDOFF §5.

---

## 8. What the project can do next

The orientation: **build MTILT, the small local model, on the shared library.** The model plan
([SMALL_LOCAL_MODEL.md](SMALL_LOCAL_MODEL.md)) has already settled its shape: not one model but a family
of small learners (harmony, lines, feel, voicing, harmonic rhythm, space, breath, tuning, sound), one
choice record that every piece writes, and the library as the feed. Most of what follows is what that
shape needs from the rest of the project.

### 8.1 What the model needs from the suite

| Need | Why | State today |
|---|---|---|
| **Every piece writes the choice record** | It is the model's only training signal: what was offered, what was kept, in what context | Drafted in `choice.ts` with adapters for ProgGenie, Consort, Tap to play, sliders and library saves. Since 12-13 GloriArp writes taps and its four sliders, and Consort every pick, to the shared folder; ProgGenie's Tap to play and its likes and cuts, and `msuite chords --choose`, write it too, kept in ProgGenie's own web library (LIBRARY_SPEC §7) |
| **Every piece writes the library** | The model learns from takes, styles, progressions and choice logs together | GloriArp and Vane write; Consort writes its picks; MIDIcurator (learned styles) and ProgGenie (saved progressions) write from their plugins (12-13; §7.4, LIBRARY_SPEC §7) |
| **One library on each device** | A model can't learn from a folder it can't see | macOS, Linux and Windows share one folder; on the iPad each app and its AUv3 are separate |
| **Engines that run headless** | Learning should continue with the window closed, on a Pi, in a CLI | Consort's engine runs in QuickJS inside its plugin; GloriArp's learning still runs in its page |
| **The same engine everywhere** | A model trained against the TypeScript engine must meet the same engine in the plugin and on the FM-1 | True for TS and QuickJS; the C ports on the FM-1 and the Swift theory are held to shared vectors |
| **Context in every record** | "Context decides": the phrase, the register, the sound, the mood | The record keeps passage and sound since 12-12; mood is not captured |
| **A baseline to beat** | MelGen's lesson: a model is worth shipping only if it beats the transparent chain on the same seeds | Harmonize, proggen and GloriArp's cell walk are the baselines; no shared evaluation harness yet |
| **A vocabulary to explain itself** | INTENT B5 asks for explainability, *especially* for the weird parts | GLOSSARY, pitch-ontology and the trace exist separately; nothing links a model's answer to them |
| **Data rules** | Local learning stays local; only numbers learned may leave; The Session's data is off-limits | Written (PLAN_2027 §3.1.1, INTENT D7); not enforced by code |

### 8.2 Work that suits code

Sized, as PLAN_2027 suggests, by what each touches. All of these can be done and checked without a
device or an ear, though several end in something to try.

**For MTILT and the library (in order):**

1. **Choice records from every chooser.** ProgGenie's likes and cuts, Consort's version picks and
   harmonize's taste updates write `choice-log` items through the adapters already in `choice.ts`. Small;
   pure code; tests can say "right". *(Done 12-13 on the `choice-records` branch. Consort's Keep saves the
   log as a file until Consort writes the library; the listen prototype's ear picks and the CLI's
   arrange, counter and melody picks don't write it yet.)*
2. **MIDIcurator writes the shared folder** (SUITE_MAP §6, item 1), then **ProgGenie saves progressions
   there** (item 2), then **Consort reads styles and takes** (item 3). Each is small to medium.
3. **One library implementation for the native side.** Today the plugins each read or write the folder
   their own way (midicurator-plugin's `SuiteLibrary.h`, Vane's takes, GloriArp through its page). A small,
   framework-free C++ reader and writer, held to the TypeScript package by shared vectors, would serve
   JUCE, DPF and later the FM-1. Medium.
4. **GloriArp's learning headless**, through QuickJS as Consort's engine already is, so it keeps learning
   with its window closed. Medium.
5. **An evaluation harness**: the same seeds and the same takes through harmonize, proggen, the cell walk
   and any later model, with the numbers side by side. This is the gate MelGen wrote for itself (S6, S7),
   moved to the suite level. Medium.
6. **Link the knowledge layer**: GLOSSARY, pitch-ontology concepts and Knowledge Transfer entries given
   stable ids that a trace or a model's "why" can cite. Small to start.
7. **Enforce the data rules in code**: a `localOnly` flag that the library honours on export, and a
   refusal list for sources whose licences forbid this workflow. Small.

**For the suite's health:**

8. **Extract `enkerli-dpf`** from the three copies (§9). Days. *Started 12-13* (`plugins/enkerli-dpf`: glue, entry, scene delegate, patches).
9. **A single status ledger** (this document's §5, as a file that scripts can check against the code where
   possible), and the stale lines fixed: SUITE_MAP's codes, MIDIcurator's roadmap marked historical
   (INVENTORY's Twirl row is fixed with this document). Small. *Started 12-13 as
   [STATUS.md](STATUS.md), checked by `tools/status-check.mjs`.*
10. ~~**A suite page for the Swift line**~~ *Done 2026-12-13: [SWIFT_LINE.md](SWIFT_LINE.md).* What each
    plugin is, what it does that the JUCE build can't, and its status.
11. **Prune merged branches** across music-suite, Vane, Serpe and twirl-dpf, keeping any with unmerged
    commits. Small; reversible only through the reflog, so worth listing first.
12. **README pointers in the superseded repos** (MIDIcurator, PickPCS, Exquisite fingerings) saying where
    the work lives now. Trivial.
13. **A `jam` verb for the CLI** (INTENT H1): everything it needs exists. Small, and a natural MTILT workshop tool.
14. **MelGen's X1/X2** (MIDI out and drag-out), if the Swift line is kept: the one wall between MelGen and
    the rest of the iPad.

### 8.3 Work that makes more sense for the maintainer

These need an ear, hands, a device, an account, a person or a decision. Code can prepare each one
(checklists, kits, builds), and that preparation is offered in brackets.

**Listening and playing (the real bottleneck):**

1. **Listening sessions** for Cushion, adaptive tuning, Consort's played mode and the factory presets,
   each ending in keep, change or drop. *(A one-page checklist per item.)*
2. **Three takes on one idea** (the Dio Smoothie, or a Coral Flower backdrop under Vane), so the model plan
   can compare profiles across takes (SMALL_LOCAL_MODEL, next steps 3). *(Tap to play is built in GloriArp;
   it has not been tried in a DAW.)*
3. **Hear Frankensax inside a Consort section.**

**Decisions only Alex can take:**

4. ~~**What happens to the Swift line**~~ *Decided 2026-12-13: parked.* The choice was to keep it as a set of skateboards (documented, frozen), grow one or two
   where Swift is the point (SwiftDrawnQurve for Pencil pressure, MelGen for Foundation Models), or archive.
   *(§8.2 item 10 makes the choice easier to see.)*
5. **JUCE or DPF per plugin**, from the draft in §9.
6. ~~**Which comes after "GloriArp answers"**, and the model plan's other open questions~~ *Decided 2026-12-13
   (SMALL_LOCAL_MODEL, "Decisions, December 13").* Three takes on one idea come first; playing is the vote,
   with one footswitch for a strong keep; answers come at breath phrase ends, landing on the next beat.
7. ~~**Whether audio generation is part of the dream**~~ *Decided 2026-12-13: not in the suite.* The suite
   stays with material a musicker can edit and keep; timbre models trained on Alex's own sounds are a later track.

**People:**

8. **Twirl playtests** with people who "don't know music". *(The kit exists.)*
9. **The blog series**, starting from the turlutte story and the Player Kit.
10. **An MTILT workshop** using the representation cabinet and two or three suite tools. *(MTILTprep's
    scenarios, revised to the clarified stance.)*

**Accounts, licences, backups:**

11. **The Apple developer account**: App Groups (one library per iPad), icons through TestFlight, signed
    iPad builds of Consort and GloriArp.
12. **Refresh the backups** of the private corpus and the planning repo, and keep a second copy off the
    machine (HANDOFF §5).
13. **A licence look at Progressions-from-JazzStandards**: it publishes chord charts taken from iReal Pro
    playlists, while INTENT D7 keeps the private jazz corpus unpublished. The two may be different cases;
    it is worth deciding so on purpose.
14. **Frankensax's release path**: the answer the private roadmap is waiting for, which decides between
    the current core and one of the project's own.
15. **Check Quebec collections** for licences, since turlutte, reels and rigodons are where Consort's new
    feel comes from.

### 8.4 A suggested order

| When | Code | Maintainer |
|---|---|---|
| **Rest of December** | Choice records from every chooser; MIDIcurator writes the library; `enkerli-dpf` extracted; the ledger and stale lines | Listening sessions; three takes on one idea; backups |
| **January** | ProgGenie saves and Consort reads the library; GloriArp headless; the evaluation harness | Decide the Swift line and the DPF table; one Twirl playtest; the Apple account |
| **Q1** | "GloriArp answers" as its first source; Flue and Progression Studio on DPF; the knowledge layer linked | Play into the answer loop; the blog's first posts; an MTILT workshop |
| **Q2** | The first learned picker compared with the baseline; breath by example or your feel; a headless Vane LV2 | Judge the comparison by ear; a Pi rig if wanted |

---

## 9. Follow-up: what can move from JUCE to DPF

[DPF_MIGRATION.md](DPF_MIGRATION.md) (12-06) covers eleven plugins with line counts, what each takes from
JUCE, gains, losses and stages. This section only adds what changed in the week since, and turns its
findings into the per-plugin table PLAN_2027 §7.4 asked for.

### 9.1 What changed since the study

- **Two plugins moved, neither of them the study's first pick.** Consort took over its JUCE identity on
  DPF on 12-07, and GloriArp was built on DPF from the start (12-12). The study recommended Flue, then
  Progression Studio, as pathfinders; the active work went first instead. That worked, but it skipped
  stage 0.
- **So the shared layer exists three times.** Each DPF plugin carries its own glue, scene delegate,
  embedding script and the same four patches to DPF. This is exactly what stage 0 was meant to prevent,
  and the cost of extracting it grows with each copy.
- **Every JUCE plugin moved to JUCE 9.0.7** (12-09) and gained a `StateNotifier` that tells the host when
  state outside the parameters changes; with Flue and Workspace joining on 12-12, all of them build in CI on
  macOS, Linux and Windows. Staying on JUCE is
  cheaper than it was a week ago.
- **The suite now has an installer** (`Enkerli Suite.pkg`, built from CI's Mac bundles, 12-13). Whatever
  the framework, a plugin should land in that package. A universal build was tried and reverted the same
  day; DPF plugins built through clap-wrapper need the same decision.
- **GloriArp's Mac build has not yet been run on a Mac**, and Consort's sessions saved by the JUCE build
  are not yet confirmed in Linux LV2 and VST3 (PLAN_2027 §7.2). Both are checks for the decision point.

### 9.2 The per-plugin table

| Plugin | Recommendation | Why | Waits on |
|---|---|---|---|
| **Twirl** | On DPF (done) | The pathfinder | Windows; parameter changes reaching the host |
| **Consort** | On DPF (done) | Took over its identity 12-07 | Old sessions in Linux LV2 and VST3 |
| **GloriArp** | On DPF (done) | Built there | A first Mac build and a host run |
| **Flue** | Move next | C core, no host parameters, no Linux build today; a breath controller into a Pi is a real rig | `enkerli-dpf` |
| **Progression Studio** | Move next | The smallest shell; builds the clip scheduler, transport, input and file pieces into `enkerli-dpf` | `enkerli-dpf` |
| **MIDIcurator** | Move after Progression Studio | Same shape; its library code should become the shared native library at the same time (§8.2 item 3) | Progression Studio's pieces |
| **Suite Workspace** | Move after Progression Studio | Same shape, plus its live scheduler | Progression Studio's pieces |
| **PitchFold** | Move later | 19 host parameters need gestures reaching the host | Parameter gestures in `enkerli-dpf` |
| **DrawnQurve** | Decide first (PLAN_2027 §9.2) | 32 parameters, and a 5,700-line native editor to delete; the Swift twin is the other path for Pencil pressure | The DrawnQurve decision; parameter gestures |
| **RND Companion** | Stay on JUCE for now | Opens MIDI devices from inside the plugin; DPF has no API for that | A MIDI-device layer (RtMidi or CoreMIDI) |
| **Serpe** | Stay on JUCE | `juce::String` runs through the engine; free the core first, for its own sake | A framework-free `Source/Core` |
| **Vane, Vane FX** | Stay on JUCE; add a headless DPF LV2 for MODEP | The synthesiser, convolution and files are JUCE; the voice is not | A Pi rig being wanted |
| **Cushion** | Stay on JUCE for now | Needs a zero-latency convolver and a microphone in the iPad app | FFTConvolver or similar; a play-and-record session in clap-wrapper's iPad host |
| **Frankensax** | Follows Vane | Its licence question disappears only when Vane leaves JUCE | Vane; the release path (§8.3 item 14) |
| **MelGen and the Swift line** | Stay Swift, or freeze | Foundation Models and Pencil pressure are why they exist; no framework change helps | The Swift-line decision |
| **mvane yard** | Not a plugin framework question | Its plugin route is VIBE FM (WebAssembly), or a shell around `core/` later | The VIBE converter |

### 9.3 Stages, updated

0. **Extract `enkerli-dpf` from Twirl, Consort and GloriArp** (days). One CMake function with the identity
   in one place, one glue, one scene delegate, one patch set, the icon set, the App Group, and a bridge
   backend so a page does not know its framework. All three must build as before.
   *Started 12-13:* [`plugins/enkerli-dpf`](../plugins/enkerli-dpf) has the one glue, entry, scene
   delegate and patch set, with all three plugins on it; the CMake function, the page on Apple, icons,
   App Group and bridge backend are still to come (its README, "Not here yet").
1. **Flue on DPF beside Flue on JUCE**, under a test identity, on macOS, Linux, the iPad and a Pi.
2. **Progression Studio on DPF**, adding the shell pieces.
3. **The decision point**: validators, the hosts on the ladder, a Windows build, old sessions per format,
   and the installer.
4. **MIDIcurator and Workspace**, then PitchFold and DrawnQurve once parameter gestures reach the host.
5. **Headless Vane for MODEP**, and Serpe's core freed of `juce::String`, both worth doing whatever happens
   to the rest.

### 9.4 Why this matters for MTILT

- **One engine, every place.** DPF plus QuickJS already runs Consort's TypeScript engine inside the
  plugin. The same route lets GloriArp learn with its window closed, and lets a model trained against the
  TypeScript engine meet that same engine in a DAW, a Pi or a CLI.
- **A model inside a plugin.** If a learned picker ever needs inference in C++, RTNeural and anira run
  small networks off the audio thread inside a DPF plugin (SMALL_LOCAL_MODEL, "What exists out there").
- **Licence.** A plugin that carries a model trained on Alex's own playing, or a private pack like
  Frankensax's, is simpler to share under ISC and MIT than under AGPL.
- **The Pi.** LV2 is DPF's first format, and the model plan's smallest learners (breath by example, feel)
  are the ones meant for a stage rig.

---

*Sources: the 40 repositories as of 2026-12-13 (GitHub API for dates, commits, branches and open pull
requests; code read on the main branches), and in music-suite: HANDOFF, INVENTORY, INTENT, PLAN_2026-12,
PLAN_2027, BIG_BETS, SUITE_MAP, SMALL_LOCAL_MODEL, DPF_MIGRATION, JUCE_INDEPENDENCE, LIBRARY_SPEC. Not
read: the private planning repo, and Alex's machine.*
