# Suite inventory — every tool and module, one line each

*Started 2026-07-19 as the tracking base for the plain-language
documentation pass: if it isn't listed here, it won't get documented.
Names and one-liners are checked against the code (package descriptions,
module registries, CMake targets) — update this file in the same commit
that adds or removes a deliverable. Vocabulary lives in
[GLOSSARY.md](GLOSSARY.md); build steps in [../BUILD.md](../BUILD.md).*

## Plugins (8 repos and 1 in this repo, JUCE on enkerli-juce except Vane/DrawnQurve)

| Plugin | Code | Formats | What it does |
|---|---|---|---|
| Vane | `aumu VAne` | AU·VST3·CLAP·Standalone·AUv3; LV2·VST3·CLAP·Standalone on Linux (desktop default; `-DVANE_LINUX_HEADLESS=ON` for MODEP/Pi = LV2·Standalone) | Breath-first wind-controller synth; WASM voice powers the browser standalone |
| Serpe | `aumi RPEd` | AU·VST3·Standalone·AUv3; LV2·VST3·CLAP·Standalone on Linux | Rhythm-pattern engine; UPI notation; engine-authoritative WebView UI |
| DrawnQurve | — | AU·AUv3·VST3·Standalone (macOS/iPadOS); VST3·LV2·Standalone (Linux) | Draw/record gesture curves ("qurves") that drive MIDI; polyphonic lanes |
| PitchFold | `aumi Pqf1` | AU·VST3·Standalone·AUv3·LV2 | Folds incoming pitch into a chosen pitch-class set |
| ProgGenie | `aumi Prst` | AU·VST3·Standalone·AUv3 | Chord-progression generator/editor over corpus statistics |
| MIDIcurator | `aumi Mcur` | AU·VST3·Standalone·AUv3 | Clip library and curation; host-synced auditioning; file-backed library |
| Suite Workspace | `aumi Wksp` | AU·VST3·Standalone·AUv3; LV2·VST3·CLAP·Standalone on Linux | The workspace webapp in a DAW: bus notes out as host MIDI, host MIDI in to bindings |
| Consort (formerly the Arranger) | `aumi Arrg` | AU·VST3·CLAP (macOS) and AUv3 with a standalone (iPadOS), through clap-wrapper; LV2·VST3·CLAP·JACK on Linux (in this repo, `plugins/consort-dpf`, on DPF; CI `consort-dpf.yml`; `suite-build consort`). Took over the JUCE build's identity on 2026-12-07 | The Consort page in a DAW: the chosen version plays with the host, a MIDI channel per part; records a line from MIDI in |
| GloriArp (formerly Learner, renamed 2026-12-12) | `aumi GlAr` | CLAP·VST3·AUv2 (macOS, through clap-wrapper, not yet built on a Mac); LV2·VST3·CLAP·JACK on Linux (`plugins/gloriarp-dpf`, on DPF) | Learns a pattern from MIDI in and plays takes over typed or incoming chords; or replays the bars just heard, or a GloriArp style, over new chords |
| Take Player (2026-12-14) | `aumu TkPl` | CLAP·VST3·AUv2 and an app (macOS) and an AUv3 with an app (iPadOS), through clap-wrapper, compiled by CI only; LV2·VST3·CLAP·JACK on Linux (`plugins/takeplayer-dpf`, on DPF) | Finds every take in the suite library and the takes folders, plays it with its lanes, rates and tags it, shares it as a .zip or one HTML file. Plays its sound and notes into the host, on the host's clock |
| RND Companion | `aumi Rndc` | AUv3·AU·VST3·CLAP·LV2·Standalone (its repo's CMake; not yet in `suite-build`) | Capture, send and curate patch seeds on a Cymaforma RND Synth, over SysEx |

Twirl is a plugin too, in its own repo on DPF (`twirl-dpf`: LV2, CLAP, VST3,
AUv2 and an iPad AUv3 since 2026-12-05; [apps/twirl/ROADMAP.md](../apps/twirl/ROADMAP.md)).

## Webapps (14, on Pages: `…/mtilt-suite/apps/<slug>/`)

workspace · proggenie · midicurator · serpe · pitchfold · vane ·
drawnqurve · pickpcs · chord-dictionary · exquisite · style-gallery ·
twirl · arranger · breath-router
— see GLOSSARY.md for what each one is (breath-router is
`examples/breath-router`, the page Flue's panel is made from). Five of them (serpe, pitchfold,
vane, drawnqurve, workspace) are the same code their plugins embed, and
proggenie and midicurator are embedded whole by theirs. A thirteenth app
directory, `apps/rnd-companion`, is the RND Companion plugin's UI and is not
on Pages. The slugs above are checked against `scripts/sync-apps.mjs`'s
`MANIFEST` by `npm run check-inventory`.

## Packages (23, `@enkerli/*`, TypeScript/JS)

| Package | One line (from its manifest) |
|---|---|
| theory | Zero-dependency music theory core: pitch classes, PCS, chords, voice leading, rhythm, notes over chords ([OVER_CHORD.md](OVER_CHORD.md)) |
| ui | Design tokens + shared web components (browsers and JUCE WebViews) |
| midi | Standard MIDI File writing (promoted from MIDIcurator) |
| webmidi | Shared real-time Web MIDI layer (wrapper over WEBMIDI.js) |
| upi | Serpe's UPI rhythm engine: notation, generators, transforms, analysis |
| proggen | ProgGenie's progression engine: Markov/trigram generation, curation, voicing |
| accompaniment | GloriArp's engine: curated phrases reharmonized across a progression, seeded |
| learner | Learns a pattern bar by bar in one of four modes (comping, bass, melody, drums) and plays new takes over any chords, or replays the bars just heard over new chords through GloriArp's engine (the Learner plugin, `plugins/learner-dpf`) |
| arrange | One line in, an ensemble out: a melody voiced for a section (sax soli first), whole-phrase search, traced ([ARRANGE.md](ARRANGE.md)) |
| consort-engine | Consort's one engine API: a JSON request in, versions and diagnostics out; the same seeded code in the page, Node and QuickJS (the DPF plugin). Stage E0 wraps `arrange` unchanged and adds the first validator check |
| melody | Melodies over a progression: a motive developed through a form, ranked by a taste learned from your choices ([ARRANGE.md](ARRANGE.md) §15) |
| harmonize | Chords for a melody: the corpus's chords in a key (plus colour chords in the contemporary style), ranked over the whole melody by named features, in versions a taste learns from; traced ([HARMONIZE.md](HARMONIZE.md); `msuite chords`, the Consort page) |
| musicxml | MusicXML in and out: lead sheets read (melody, chord symbols, repeats played out), arrangements written as scores with transposing parts ([ARRANGING_EXAMPLES.md](ARRANGING_EXAMPLES.md)) |
| abc | ABC notation in: tune books listed (titles, keys, rhythms, sources) and a tune read as a lead sheet (melody, chord symbols, repeats played out, other voices kept) |
| control | Binding layer: keyboard / MIDI-CC / MIDI-note → param/command via tool manifests |
| drumsynth | A small synthesised drum kit — x0x-style voices, no samples, ten sounds on ten distinct pitch classes. Renders hits for `msuite upi --wav`, the examples and the Workspace |
| voice-routing | Voice routing primitives: round-robin Voice Split + priority note-stealing Mono Merge (extracted from PitchFold, KT item 8) |
| protocol | SysEx-JSON message protocol: versioned envelope, 7-bit codec, chunking |
| library | LIS-informed content envelope (identity, provenance, facets) |
| corpus-tools | Lead-sheet corpus pipeline (no corpus data ships) |
| codegen | Lua/C++ generation from theory data |
| rnd | Cymaforma RND Synth wire codec: 32-bit seeds over SysEx, status frames, CC/note map. Twin of the C++ in the rnd-companion repo, pinned to it by shared vectors |
| cli | `msuite` — the headless tools (below) |

## `msuite` CLI (20 commands)

`accompany` · `arrange` · `bind` · `bridge` · `chord` · `chords` · `counter` · `describe` · `drums` ·
`generate` · `melody` · `pattern` · `play` · `recv` · `render` · `rnd` · `send` ·
`smf` · `style` ·
`upi` — matrix of what runs where: [HEADLESS.md](HEADLESS.md).

## Workspace modules (22, `apps/workspace/modules.js` `MODULES`)

Control Surface · MIDI I/O · Vane Synth · Drum Kit · Drum Style · Pattern (UPI) ·
PCS Pads · Voice Split ·
Mono Merge · Pattern Transforms · Pattern Player · Rhythm Analysis ·
Progression · GloriArp · Keys · Chord Namer · Recorder · Library ·
Bindings · RND Companion · Bus Monitor · Bridge (CLI)
*(PCS Pads · Voice Split · Mono Merge are the KT-item-8 additions.
RND Companion talks to Cymaforma RND hardware over Web MIDI.)*

## Firmware

- **mvane yard** — a firmware for the M-VAVE FM-1 (C, on fm1-base): chords
  from any pitch-class set, UPI rhythms for its arpeggiator, WindCore, a
  retrospective recorder. Its own repo; what it shares with the suite:
  [MVANE_YARD.md](MVANE_YARD.md).

## Data & foundation repos

- **enkerli-juce** — the shared plugin foundation (archetypes, bridge,
  schedulers, validate.sh ladder).
- **enkerli-swift** — the Swift foundation for native AUv3 twins of the
  plugins, plus MelGen and nine plugin repos built on it. **Parked**
  (no commits since 2026-09-06; confirmed parked 2026-12-13). What each repo
  is, what it mirrors and how far it got: [SWIFT_LINE.md](SWIFT_LINE.md).
- **manifold** — controller capability database (YAML).
- **vane-wavetable-library** — wavetable banks + provenance metadata.
- **JazzPatterns** — melodic vocabulary (ODbL; keep the notice).
- **Jazz Progs and Gen** *(private, local-only)* — corpus + planning
  document of record.

## Documentation set (docs/)

CODE_CENSUS (dead code + stopped migrations, 2026-07-27) · GLOSSARY (vocabulary) · BUILD (all build commands) · HEADLESS (CLI/where
things run) · MASTER_PLAN (roadmap spine) · PLAN_2027 (the current front map) · USE_CASES · CONTROL_PLANE ·
WORKSPACE_PLUGIN · GLORIARP_BRIEF + GLORIARP_AUDIT · LIBRARY_SPEC +
schemas/ · JUCE_INDEPENDENCE · A11Y_TEST_PLAN + A11Y_AUDIT + UX_AUDIT ·
BROWSER_TEST · NOTATION_SYSTEMS · MVANE_YARD (the FM-1 firmware) · TUNING
(a proposal) · JAM · personas · site (single-source
site copy) · LANDSCAPE_2026-12 (every repo, every roadmap's ideas, what next) · SWIFT_LINE (the parked Swift AUv3 line, repo by repo) · **HANDOFF.md** (repo root — start there).
