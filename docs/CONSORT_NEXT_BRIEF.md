# Consort Next — implementation brief for a coding agent

**Status:** proposed specification, 2026-12-06. **Target:** Music Suite, CC0-1.0. **Working name:** Consort Next (not a proposed product rename). Treat MUST as release acceptance requirements, SHOULD as recommended design, MAY as later extensions. This brief is a source-informed design proposal, not a claim that code has been built or tested.

## 1. Mission

Extend Consort into a local, deterministic, explainable, programmable arrangement environment. A user supplies any combination of melody, harmonic timeline, rhythms, existing parts, ensemble definition and arranging instructions; the system generates several musically distinct, valid arrangements, allows audition and partial revision, learns optional preferences, and exports interoperable material. It must be possible to introduce new musical knowledge in data without editing engine source, wherever existing primitives suffice. This is arrangement and musical exploration, not just orchestral doubling or automatic chord selection. Prioritize sax/horn sections, jazz arranging, vocal ensembles and independent lines; do not make common-practice harmony a universal default.

Prefer incremental extension of existing Consort in `apps/arranger`, `plugins/arranger` and shared packages. If an experimental sibling is desired, isolate it behind a separate app/feature flag; use a distinct plugin identity only if it is actually a separate installable product. Preserve `Enke/Arrg`, `com.enkerli.arranger`, old sessions and the public route for an in-place upgrade. No repository write or release without maintainer approval.

## 2. Source reconnaissance and first agent task

Pin and report the actual checkout SHA and inspect package manifests, tests, UI state, plugin bridge, CI, BUILD.md, HANDOFF.md and CONVENTIONS.md before editing. The following public main-branch files were examined on 2026-12-06; branch may change. Directory listing and full UI implementation were not available to this review; the agent must inspect them locally. No builds or audio auditions were conducted.

- [Plugin README](https://raw.githubusercontent.com/Enkerli/music-suite/main/plugins/arranger/README.md), [CMake](https://raw.githubusercontent.com/Enkerli/music-suite/main/plugins/arranger/CMakeLists.txt), [processor](https://raw.githubusercontent.com/Enkerli/music-suite/main/plugins/arranger/Source/PluginProcessor.h): existing host transport, audition, persistence, incoming note capture and expression scheduling. The app uses React, shared Suite UI tokens, and is bundled as embedded HTML. Do not put generative search on the real-time thread.
- [ARRANGE](https://raw.githubusercontent.com/Enkerli/music-suite/main/docs/ARRANGE.md), [arrange.ts](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/arrange/src/arrange.ts), [search.ts](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/arrange/src/search.ts), [section.ts](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/arrange/src/section.ts): phrase-based block voicing, named node/transition features, Viterbi and runner-up traces, configurable parts, style inference from part IDs; SATB/soli/barbershop and sequential counterpoint. Reuse these kernels. Do not assume documented rules are hard constraints: e.g. SATB parallel-perfect intervals have a finite default penalty in search.ts. Verify actual enforcement.
- [HARMONIZE](https://raw.githubusercontent.com/Enkerli/music-suite/main/docs/HARMONIZE.md): melody-first harmonic suggestions and preference learning. Also reuse `@enkerli/melody`, `@enkerli/proggen`, `@enkerli/accompaniment`, `@enkerli/musicxml` as needed.
- [CONSORT_EXPRESSION](https://raw.githubusercontent.com/Enkerli/music-suite/main/docs/CONSORT_EXPRESSION.md): separate score/performance, swing, microtiming, bend, pressure and CC74; optional MPE. Existing note-only input capture does not preserve per-note channel/expressive data; extend later if required, not by assuming it is already implemented.
- [UPI public interface](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/upi/index.d.ts), [CONVENTIONS](https://raw.githubusercontent.com/Enkerli/music-suite/main/CONVENTIONS.md): reuse parser, poly-lane input, pattern analysis and shared bit order.
- [Progression](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/theory/src/leadsheet.ts), [leadsheet-smf](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/midi/src/leadsheet-smf.ts), [SMF core](https://raw.githubusercontent.com/Enkerli/music-suite/main/packages/midi/src/index.ts): interoperable progression payload, markers, note tracks. Existing progressionToSMF renders fixed-length chord slots; preserve authored timing in a shared, backward-compatible extension rather than blindly using that function for complex forms. Existing readSmfNotes flattens tracks and returns 1-based channels while writer uses 0-based channels; introduce a detailed reader or adapter with explicit channel conventions.
- [INVENTORY](https://raw.githubusercontent.com/Enkerli/music-suite/main/docs/INVENTORY.md): existing CLI, shared packages, build targets and related tools. See also [Suite](https://github.com/Enkerli/music-suite), [enkerli-juce](https://github.com/Enkerli/enkerli-juce).

Baseline tests, golden outputs, versioned state migration and actual host smoke tests precede any claim of parity. Document differences between spec and checkout. Never duplicate theory codecs or infer a public API solely from this brief.

## 3. Architectural model

Inputs → normalized musical document → dependency-aware playflow → candidate providers → rule compiler/evaluator → constrained search → independent validator → versions and trace → optional performance → export/schedule.

Separate concepts:
- **Ensemble**: stable voice IDs, instrument/transposition, full/comfortable concert ranges, channel/port preferences, monophony/polyphony, breathing and articulation capabilities.
- **Texture**: block, unison, octave, parallel intervals, independent lines, held pads, bass, call/response, interlocking, rhythmic hits, mixed. Texture can change over a phrase and groups can coexist.
- **Technique**: candidate-generating operator (drop2, spread, approach chord, quartal, imitation, rhythm complement etc.). A technique is not a style.
- **Recipe**: declarative scoped rules, operators, texture plan and optional default parameters. An ensemble and a recipe are independently selectable.
- **Taste**: learned, bounded soft-weight adjustments, scoped by recipe and context; never modifies a hard rule or a locked input.
- **Performance**: separate realization of selected written score, including tuning, dynamics, breath/pressure and articulation.

Proposed package boundaries (adapt after repo audit): existing `@enkerli/arrange` for candidate/search reuse; `@enkerli/arrange/rules` or separate `@enkerli/arrange-rules` for pure rule compiler, feature registry and validators; `@enkerli/arrange/playflow` or `@enkerli/playflow` for orchestration and state; `@enkerli/theory` for general pitch/voicing math; `@enkerli/upi` for rhythmic primitives; `@enkerli/midi` for shared file formats; UI and native adapters remain thin. Do not create packages just to match names here. TS strict, Vitest, shared fixtures, CC0, browser/CLI same engine. No cloud, LLM, model download or new runtime dependency required. External agents can author recipes but are not required to execute them.

## 4. Canonical musical document

Use stable IDs and a versioned serializable document. Reuse existing `Progression`, `Part`, `MelodyNote` where possible. Normalize internally to integer ticks (PPQ configurable, default 480); rational grid calculations until one deterministic quantization boundary. For compound meter, bar length is numerator × 4 / denominator quarter notes. Honor pickup offsets, exact chord changes, tempo/meter maps and named sections. Preserve original authored material separately from derived data. Include provenance, seed, engine/rule versions, locks, pitch domains, rhythm specifications, arrangement candidates, selected version, performance settings. Notes have stable voice/note ID, onset, length, pitch, velocity, optional spelling, expression and tuning intent. Internal channel convention 0–15, UI/host bridge 1–16; convert only at boundaries. Separate role (lead/bass/counter/etc.) from voice identity; assign by span. Explicitly represent no-chord and silence rather than assuming previous harmony. Unsupported input must be reported, not silently replaced. Preserve pitches as concert semitones and optional cents/ratios; distinguish written transposition from sounding pitch. Store exact input and semantic realized output separately.

### Pitch-class sets (P0)

Use Suite canonical LSB mapping `mask = sum(2^pc)`, 0..4095; C=1, C major triad=145, C Ionian=2741, C Lydian=2773, chromatic=4095. Relative vs absolute is explicit; rotate relative masks by root modulo 12. 0 is empty, not chromatic; valid as an empty set but infeasible for a required sounding voice. UI decimal field + ring + named set; display notes/cardinality, optional Forte/prime form as derived analytics. Never replace a concrete transposed set with its prime form.

Pitch domains may apply to project, section, chord, role or voice; distinguish `allowed` (hard membership), `preferred` (soft), `required coverage` (vertical sonority), `forbidden` and allowed exceptions by contextual note function. Preserve distinction between scale PCS, chord PCS, voicing (octave/doubling), and chord root/spelling/slash bass. Use structural spelling where a harmonic context exists. Support unnamed rootless sets and custom chord masks; candidate generator must enumerate ordered pitch realizations rather than guessing a chord name. Locked melody remains unchanged, and conflicts with a strict domain produce diagnostics unless the rule expressly excludes the lead. Non-chord approach tones can be independently permitted by rule. Arbitrary 12-bit PCS does not imply arbitrary tuning; tuning is a separate dimension.

### Rhythm / Serpe integration (P0)

Use `parseUPI`, `parsePolyUPI`, `analyse`, `analyzeSyncopation` and other existing exports; consult actual grammar and fixtures before accepting notation. Preserve source UPI and normalized step arrays, accents, width, optional length and placement modifiers. For example `0x94:8` and `d73:8` represent the same tresillo, onsets 0,3,6; preserve terminal rest. `parseUPI` returns `ok`, errors, steps, accents, LS and PD. Do not invent new UPI syntax for arrangement controls. Wrap it in explicit recipe fields for role, span, cycle length, phase, gate, hold/tie, rotation, reset and repeat policy. UPI onset pattern alone does not define durations: offer fixed gate, until next onset, until harmonic boundary, explicit tie/hold; rest != hold. Separate authored rhythmic onset from expression/microtiming; do not apply PD twice. Accent is distinct from new onset. Cycles can be bar-aligned or independent; use rational alignment and cap pathological LCM display/computation. Allow additive meters, triplets and multiple lane resolutions without forcing all to a 16th grid. Initially limit to bounded cycle lengths; error clearly if resolution cannot represent them.

Rhythm can be specified as exact, candidate vocabulary, preferred density, metric weights, overlap/syncopation targets, complement, interlocking or call/response. Cross-voice rules operate on rendered onsets over a shared time window, not on raw unequal bitstrings. Locks preserve rhythm during pitch-only regeneration. A sax soli can share the lead's exact onsets while a background line follows a separate UPI pattern; neither should require a new style implementation.

### Lead-sheet MIDI interchange (P0)

Reuse `Progression`, `progressionTextEvent`, `progressionFromSMF` and existing `MCURATOR:v1 PROG ` payload in SMF text meta event 0x01. Preserve canonical progression JSON and human-visible chord markers (0x06), playable melody and harmony tracks, and score/arrangement per-part tracks. Add optional versioned supplemental metadata for timing/pickup/role identities not expressible in current Progression, only after inspecting existing protocols; do not fork the canonical PROG payload. Extend shared multitrack writer for conductor text events and time/key/tempo map where needed. Extend reader to retain track identity, note channels, marker ticks, tempo/meter and raw unknown metadata where practical; validate lengths, event bounds and embedded JSON. Preserve explicit chord beat/dur and locked voicings, section keys, source text, slash bass, pickup and variable harmonic rhythm. The old fixed-step writer must keep its historical default for existing callers unless versioned; ensure audible notes and metadata agree in new lead-sheet export. Import priority: validated embedded progression, then recognized chord markers, then user-confirmed chord detection. Distinguish melody track from accompaniment via roles/names/explicit selection, not automatic highest-note extraction when metadata exists. Flag conflicting markers, timing or modified notes, unknown chords, ambiguous tracks, missing information; never silently regenerate a user's progression. Round trip via ProgGenie/MIDIcurator/Consort; if DAW strips metadata, explain degraded recovery. Ordinary format-0 and format-1 MIDI remain playable; not a new proprietary container. MusicXML remains first-class; retain score vs performance export choice, including controller events for performed MIDI if selected.

## 5. Formal Arranging Recipe Language (ARL, proposed v1)

Use JSON as canonical, YAML optional authoring adapter. JSON Schema plus semantic validation, safe registry of typed feature and operator IDs, no arbitrary JS/eval, no embedded executable code. Rule files are independent of engine implementation and can be generated by humans, coding agents or external LLMs. Agent output is proposed data; validation and user review before applying. Version every schema and feature definition. Unknown fields/operators must fail with source path; known-but-unimplemented features must be reported as unsupported, never accepted and ignored. Support recipe inheritance via explicit immutable base/version; merge rules by ID, stable order, no cyclic inheritance. Scope by span (ticks/section/bar), role/group/voice IDs, pair selector, event type, metric position, harmony function, texture, phrase region. Selectors resolve to stable IDs; empty accidental selectors are errors. Explicitly define pair ordering and event sample domain. Rule modes:
- `require`/`forbid`: hard predicate; no violations accepted.
- `prefer`/`avoid`: soft goal, nonnegative weight × nonnegative violation magnitude. Use normalized units (per eligible onset/pair/beat) where comparisons across lengths matter. Legacy weights may be signed; adapt with documented semantics, do not silently reinterpret.
- Hard rules are ANDed; contradictory hard rules produce infeasibility diagnostics, not priority overrides. Exception is explicit via selector or condition. Soft rules compete by weighted cost; explicit priority tiers MAY be added later, not implied by weight.

Example below is a **proposed** contract and fixture to implement, not current Consort syntax. Implement this subset before extending. `scope` defaults to whole selection. `metric` values are typed and per-metric schema validates `params`, predicate and units. For MVP `test` operators `eq`, `lte`, `gte`, `between`, and membership as metric-specific documented parameters; `prefer` penalizes distance to satisfying test. `forbid` reverses predicate. Recipe rules may be locked against learning. The example assumes ensemble IDs lead, inner1, inner2, bass, bg; missing roles require explicit mapping.

```yaml
schemaVersion: 1
id: jazz-mixed-texture
name: Horn soli with independent background
base: null
seed: 42
pitchDomains:
  - id: key-pool
    mask: 2741
    reference: tonic-relative
    appliesTo: [inner1, inner2, bg]
    mode: prefer
    exceptions: [chromatic-approach, anticipation]
textures:
  - id: soli
    voices: [lead, inner1, inner2, bass]
    kind: block
    operators: [close, drop2, spread, approach-chromatic]
  - id: background
    voices: [bg]
    kind: independent
    rhythm:
      upi: '0x94:8'
      cycleQuarterNotes: 4
      phaseSteps: 0
      gate: {kind: fixed, steps: 1}
      reset: section
      mode: exact
rules:
  - id: playable
    scope: {voices: all}
    metric: fullRangeViolation
    mode: require
    test: {op: eq, value: 0}
  - id: preserve-melody
    scope: {voices: [lead]}
    metric: lockedNoteChanges
    mode: require
    test: {op: eq, value: 0}
  - id: inner-motion
    scope: {voices: [inner1, inner2]}
    metric: melodicLeapSemitones
    mode: prefer
    test: {op: lte, value: 5}
    weight: 2
  - id: low-clearance
    scope: {pairs: adjacent-sounding, maxLowerMidi: 55}
    metric: frequencyGapHz
    mode: prefer
    test: {op: gte, value: 30}
    weight: 1
  - id: counter-motion
    scope: {pairs: [[lead, bass]]}
    metric: contraryOrObliqueFraction
    mode: prefer
    test: {op: gte, value: 0.6}
    weight: 1.5
  - id: independent-background
    scope: {pairs: [[lead, bg]], windowQuarterNotes: 4}
    metric: onsetJaccard
    mode: prefer
    test: {op: lte, value: 0.35}
    weight: 2
  - id: no-parallel-perfects
    scope: {pairs: [[lead, bg]]}
    metric: parallelPerfectCount
    params: {intervalClasses: [0, 7]}
    mode: require
    test: {op: eq, value: 0}
  - id: shared-cadence
    scope: {pairs: [[lead, bg]], phraseRegion: ending}
    metric: onsetJaccard
    mode: prefer
    test: {op: gte, value: 0.7}
    weight: 2
```

Define the metrics precisely. Motion uses sounding pitch of fixed voice IDs, not sorted pitch slots. Compare consecutive union-of-change events with both voices sounding before/after; classify similar, parallel (same directed chromatic displacement if using strict definition; parallel perfects separately require same direction and same perfect interval class), contrary, oblique (one stationary), stationary (both; excluded from motion denominator), and rest/entry (excluded unless dedicated metric). Do not classify rearticulation of same pitch as melodic motion. Use separate crossing and overlap metrics. Frequency spacing uses actual tuning when available, else A4=440 12TET and documents it; Hz floor is a style heuristic, not psychoacoustic law. Adjacent sounding is a register-sorted pair selector; identity-adjacent is a different selector. Melodic leaps use successive sounding notes within one voice; document whether reset after a rest (v1: reset at explicitly defined phrase boundary, otherwise compare). Onset Jaccard = |A∩B|/|A∪B| on exact shared written ticks; empty union is undefined and reported not applicable, not treated as perfect success. Window boundaries half-open. Contrary/oblique denominator excludes stationary/rest transitions; insufficient observations are not applicable unless a rule requires minimum support. For hard rules with no eligible observations, distinguish vacuous predicate from explicit minimum evidence; report evaluation counts. Rule diagnostics include ID, scope, observations, violation magnitude, unit, contribution, and illustrative notes/ticks. Locked input conflicts must not be hidden by solver penalties.

### Feature registry (minimum viable + extensible)

| Domain | MVP primitives | Later primitives |
|---|---|---|
| Pitch | PCS membership/coverage, chord roles, register, full/comfort range | degree resolution, contextual chord substitution, set-class transitions |
| Melodic movement | absolute leap, common tone, step/leap ratios, contrary/oblique/similar, crossings, overlap, parallel perfects | directed diatonic interval, leap recovery, contour and motive transforms |
| Vertical spacing | semitone gap, Hz gap, total span, unisons/doublings | register-dependent tables, tuning-dependent roughness, voicing shape |
| Rhythm | exact UPI onset, density, onset Jaccard, onset coverage | metric diversity, Barlow weight, complement, cyclic phase, motif rhythm distance |
| Texture | active voice count, lead lock, technique, group rhythm sharing | divisi, role exchange, hocket, staggered entries, chordal hits |
| Form | span/section/phrase start/end selectors | tension arcs, repetition/variation, cadence types, long-term motivic coherence |
| Playability | ranges, note duration, monophony | breathing, tessitura over time, instrument-specific articulation |

Each registry entry defines parameter schema, units, scope types, evaluation horizon (`node`, `transition`, `window`, `phrase`), supported solver adapters, aggregation, trace text, hard/soft capability and tests. If a feature requires phrase history, don't use it as a first-order transition without state augmentation. New metric implementations require code and tests; new combinations of known metrics do not. Avoid building a Turing-complete DSL.

## 6. Search and generation architecture

Implement in stages; do not replace a working Viterbi solver with an unbounded general solver.

1. Compile recipes into per-node filters, transition filters/weights, and scope-aware feature evaluators. Existing block arranger's candidate pools and Viterbi search remain fast path. Apply hard filtering on both nodes and edges; if no path, return a structured failure. Preserve existing behavior when no recipe supplied, including old weights and deterministic tie-breaking.
2. Decouple section style from part IDs via explicit texture/technique provider. Providers enumerate candidates for arbitrary PCS and role assignment; start with bounded register-based search, coverage constraints and allowed doubling. Keep existing style-specific operators for traditional voicings. Provide safe candidate limits and diversity-aware pruning.
3. For independent rhythms, construct event lattice from lead, harmony boundaries, UPI onsets, note ends and requested changes. State records each voice's current pitch/rest/hold, durations, relevant previous movement, active constraints, and finite history needed by rules. Use beam search over bounded joint or grouped candidates; sequential counterpoint remains quick baseline. At each event choose attack/hold/release, pitch where attacking, evaluate joint constraints and use future-feasibility checks. A held note spanning a chord boundary may become a suspension; do not reattack solely for scoring. Avoid Cartesian explosion: group operators, prune by range/PCS, cap branching/beam, use deterministic ordering, cache feature results. Declare which constraints are enforced during search vs independent final verification.
4. Handle phrase-level targets via bounded lookahead, state summaries, or rerank complete feasible candidates. Hard phrase constraints must be verified before emitting; if heuristic search did not find a solution, say `searchExhausted`, not `provenInfeasible`. Optional later exact solver for small cases, but no requirement for heavyweight dependencies. Support cancellation in worker where platform supports it, or cooperative yielding; never freeze UI or run search on audio thread.
5. Diversity: produce default three alternatives using seeded weight perturbation or k-best/novelty, enforce all hard constraints, compare voice pitch/rhythm/texture distance, and report if fewer distinct valid versions found. Diversity must be musically meaningful, not minor velocity variation. User can request variant axes (smoother, more rhythmic independence, wider spacing, greater density, etc.). Preserve best candidate, cost breakdown, score and recipe snapshot. Tastes affect soft weights only, are opt-in, bounded and resettable; compare alternatives generated for same material/recipe, avoid learning from invalid versions or unrelated candidates. Recompute exact metrics in independent validator for every output.

Failure payload: `status: invalidInput | unsupportedRule | provenInfeasible | searchExhausted | cancelled`, relevant spans, rule IDs, locks, candidate counts, and suggested explicit relaxations; never silently weaken hard constraints. Example: lead locked at MIDI 76 and range max 72 → conflict with input; user can transpose, change range, or scope the rule away. Store no invalid version as selected.

## 7. Playflow and user experience

A playflow is a versioned, typed, declarative DAG of musical transformations, not just a wizard or playback sequence. User can enter from harmony, melody, rhythm, existing arrangement, live input or imported lead sheet. MVP nodes: import/record, harmonize, generate melody, choose pitch domain, define rhythms, arrange, validate, audition, select, perform, export. Node outputs are content-addressed or revision-ID objects with input lineage; deterministic caching uses canonical inputs, versions and seed. Editing chords invalidates dependent harmony/arrangements, not original melody or locked parts; rhythm edit invalidates dependent parts, not unrelated source. Preserve stale candidates labelled stale and never silently audition as current. No hidden regeneration of selected/locked input. Nodes have typed inputs/outputs and execution status, dependencies, rules/recipe refs and optional span. A directed cycle is invalid; later explicitly bounded iteration is separate from DAG.

MVP surface stays simple: a linear overview with branching via variants, not a mandatory graph editor. Main screen contains material (lead sheet and melody), ensemble/texture, rules, versions, audition and selected arrangement. Provide compact quick controls (motion, spacing, density, independence) mapped to visible recipe rules; advanced editor with syntax validation, rule cards, examples, import/export, effective inherited rule view and change diff. Make notation direct-entry accessible (UPI, decimal PCS, chord bar text). Show synchronized piano roll by part with rhythm lanes and chord symbols; lock a part, note, span, rhythm or voicing. Regenerate only selected unlocked material and include continuity at boundaries. Audition same transport position for A/B, solo/mute individual parts, repeat section, compare metrics and trace. Keep shared UI components, keyboard/touch accessible, light default following Suite conventions. Do not depend on Web MIDI in WebKit; native bridge routes MIDI. Local file exports and saved project/DAW state, no accounts required.

Example playflow (proposed conceptual JSON, validate with versioned schema):
```json
{"schemaVersion":1,"nodes":[
 {"id":"sheet","op":"importLeadsheet","inputs":{}},
 {"id":"pulse","op":"rhythmSpec","inputs":{},"params":{"upi":"0x94:8"}},
 {"id":"ensemble","op":"ensembleSpec","inputs":{},"params":{"preset":"sax-soli"}},
 {"id":"arr","op":"arrange","inputs":{"material":"sheet","rhythm":"pulse","ensemble":"ensemble"},"recipe":"jazz-mixed-texture","params":{"versions":3,"seed":42}},
 {"id":"check","op":"validate","inputs":{"arrangement":"arr"}},
 {"id":"pick","op":"select","inputs":{"versions":"check"}},
 {"id":"play","op":"perform","inputs":{"score":"pick"}},
 {"id":"out","op":"export","inputs":{"score":"pick","performance":"play"}}
]}
```
For a runnable fixture, map/extend ensemble roles to the recipe, add required import artifact, and make selection a user-provided version ID. The graph above illustrates node types, not a prevalidated project. Recipe and playflow are separate assets: one describes arranging intentions, the other how material moves through tools. CLI can run a fully bound graph headlessly without UI. CLI proposal (extend existing commands, don't break syntax): `msuite arrange --recipe recipe.json --leadsheet song.mid --versions 3 --seed 42 --explain -o out.mid`; `msuite recipe validate recipe.json`; `msuite playflow run project.json`; `msuite arrange --validate-only ...`. Publish real help and examples once implemented. CLI exit nonzero on invalid input/no feasible output; JSON diagnostics machine-readable.

## 8. Performance and integration

Retain written/performed A/B. Separate note/voice identity from MIDI channel, support per-part channel and existing lower-zone MPE configuration with explicit allocation limits. Preserve tuning intent independent of intonation rendering (later JI or MTS-ESP adapters subject to host support); do not conflate pitch class with tuning. For wind-oriented sounds consider native CC2 alongside pressure/CC74, opt-in, avoiding double modulation. Preserve incoming expression later with per-note channel identity, pitch bend and CC capture (current processor captures only note/velocity/beat/on-off); retain plain MIDI compatibility. Ensure safe channel resets, note-offs on swaps, stop/seek/loop, no channel collisions with passthrough or chord preview, graceful MPE exhaustion (never silently steal sustained voices), accurate host PPQ, and playback with editor closed. Keep existing `MidiClipScheduler`, `TransportSnapshot`, WebView bridge and native file dialogs. Rebuild generated WebUI HTML via existing script; don't hand-edit generated artifacts. Browser, CLI and plugin share score results; performance adapters may differ only in explicit target capability. Target macOS AU/CLAP/VST3, iPad AUv3/standalone, Linux LV2/CLAP/VST3/standalone and current Windows builds. Build success is not host validation; smoke test Logic Pro mac/iPad and Bitwig Linux/mac where available; report unavailable targets. FM-1/C port optional after schema/fixtures stabilize; maintain portable algorithm semantics and small preset subset rather than promising full desktop search on firmware.

## 9. Initial recipes to ship

1. Existing sax soli compatibility (legacy default, no change to golden outputs); explicit drop2/spread/approaches recipe.
2. Two-horn writing: unison/octaves, thirds/sixths, contrary/oblique options, two independent rhythms and controlled dissonances.
3. SATB/TTBB chorale: independent motion, chord completeness, optional strict parallel fifth/octave prohibition, tendency resolution; strict vs permissive profiles. Barbershop separate (lead not necessarily highest, baritone may cross; ring heuristic not JI guarantee).
4. Mixed jazz texture: block lead group plus held or syncopated background; switch density at phrase boundaries, independent UPI and cadence alignment.
5. PCS exploration: unnamed sets, role-specific PCS, strict membership vs soft tension, planing, common-tone/parsimonious movement. No assumed diatonic scale.

Recipes are hypotheses, not universal musical laws. Include authored descriptions and auditability. Big-band full ensemble roles (trumpets/trombones/saxes, backgrounds, shout chorus) and a cappella tags/swipes are subsequent examples built using common primitives, not separate engines. Use original synthetic musical fixtures, public-domain material where license verified; do not distribute private corpus or proprietary scores.

## 10. Delivery plan and acceptance gates

**A — baseline and interoperability (P0):** checkout audit and tests; PCS UI/codec; UPI rhythm lane; lead-sheet MIDI import/export round trip; no recipe behavior change. Demonstrate ProgGenie → Consort → MIDIcurator with exact metadata and musical timing. Add fixture and report limitations.

**B — rule layer (P0):** schema + typed registry, validation, hard node/edge filters and scoped soft rules, traces, import/export; preserve Viterbi and default golden outputs. Ship strict/relaxed examples; prove changing rules changes metrics or report that alternatives don't permit it.

**C — rhythmic independence and generalized texture (P0/P1):** arbitrary ensemble IDs with explicit roles, shared event lattice and bounded search; two horns, mixed block plus independent background; locked partial regeneration; joint optimization after sequential baseline. P0 release is A/B plus one independent UPI part under a lead; expand joint N-voice solver as P1 if needed, explicitly label capabilities.

**D — playflow (P1):** versioned DAG, provenance, editable stages, locks, recipe diff and variant comparisons, CLI replay and persistence. Simple UI first. Add style learning scoped to recipes and explicit overrides; preserve legacy taste migration.

**E — platform and expression (P1/P2):** performance MIDI export, routing safeguards, native host tests; advanced tuning, per-note expressive recording and firmware port only when proven feasible. Maintain backwards compatibility at each slice, don't defer all integration to E.

Acceptance fixtures (automate where possible):

| ID | Fixture and expected result |
|---|---|
| T01 | Legacy seeds, settings and inputs give identical score/trace except explicitly versioned metadata; prior DAW state loads and plays editor closed. |
| T02 | All 4096 masks round-trip; 145, 2741, 2773, 4095 and 0 correct; rotate masks all roots; rootless set not coerced to dictionary name. |
| T03 | UPI binary, hex and decimal equivalents produce same onset ticks; `d73:8` has 8 steps; preserve final rest, accents, independent lengths, phase and triplets; invalid input rejected. |
| T04 | Exact UPI pattern vs hold/gate policy yields correct onset/duration; 3/4, 6/8, pickup, change inside bar and chord boundary held note; no rounding drift over repeats. |
| T05 | Embedded PROG payload round trips fields including degree/absolute source, slash bass, locked voicing, section key and unequal beat/dur; marker and audible note positions agree; metadata-less file prompts for ambiguous roles. |
| T06 | SMF format 0/1, track identity, channel 0/15 boundaries, velocity-zero offs, running status, malformed/truncated payload and note overlaps; no channel off-by-one. |
| T07 | Rule schema rejects unknown operator, invalid selector, unknown units, out-of-bounds mask; no ignored instructions. |
| T08 | Contradictory range and lead lock yields structured conflict, no invalid MIDI. Test hard transition prohibition (parallel perfects) separately from finite soft penalty. |
| T09 | Motion classification: up/up, up/down, up/hold, hold/hold, rest/entry, rearticulation and crossing; frequency gap compares tuning-aware frequencies; Jaccard verified with unequal patterns/empty observations. |
| T10 | On small enumerable fixture, optimal path equals brute force; all emitted variants pass independent evaluator; same seed/config/version yields same scores and normalized output. |
| T11 | Preference-only spacing/motion/rhythm changes improve target metric on hand-designed feasible fixture; test weight zero, high weight, locked rule, no alternative; learning cannot violate hard constraint. |
| T12 | Mixed rhythm: lead UPI onsets 0,2,4,6 and background 1,3,5,7 in eight steps yield Jaccard 0; shared cadence fixture aligns end, hard pitch rules still hold. |
| T13 | Custom unnamed ensemble (two horns, TTBB or odd voice count) works without relying on specific part IDs; role switch changes lead assignment only in selected span. |
| T14 | Regenerate selected 2 bars, all locked score events unchanged, seam validated; change harmony invalidates dependent output, not source; graph cycle rejected. |
| T15 | Distinct alternatives, replay via CLI/UI; diagnostics report insufficient diversity or search exhaustion honestly; cancel long search without UI blocking. |
| T16 | Written vs performed output: expression never changes stored score; MIDI/MusicXML export correct; MPE setup and channel reset; no stuck notes after swaps, seek or stop. |
| T17 | Browser + CLI fixture equality, bridge transport/loop/saved-state round trip, native processor tests; actual host smoke test documented separately from CI builds. |

Performance targets (proposed, measure on named reference hardware rather than claim): 8 bars/5 voices/3 versions of block arrangement within 1 s typical desktop after load, 8 bars mixed texture within 3 s, bounded 32-bar generation with progress/cancel; profile candidate count, beam size, peak memory, score quality vs legacy. If targets fail, report baseline and tradeoffs. No allocations/locks introduced into audio callback; audit real-time thread safety rather than relying on comments. Use worker or cooperative async generation, snapshot input at invocation. Bound file size, rule count, event count, candidate/beam budgets, nesting and runtime; never execute imported code or fetch arbitrary URLs implicitly.

## 11. Agent deliverables

Start by returning a source audit and concrete implementation map (actual files/symbols, compatibility risks, test baseline, proposed schemas). Then implement A and B in reviewable commits, with fixtures and demo before C. Include JSON Schema(s), example recipes, machine-readable diagnostics, documentation and migration notes; add CLI help and UI demo with real generated MIDI artifacts. Follow current `npm test`, `npm run typecheck`, inventory and docs checks; regenerate WebView bundle; run processor tests with `-DCONSORT_BUILD_TESTS=ON` using repo build instructions, plus available cross-platform builds. Record commands, results, failures, untested environments and remaining work. No claims of listening quality from unit tests alone: export comparison examples for human A/B. Do not add dependencies or change licenses, plugin identity, shared notation or protocol without documenting rationale and getting approval for breaking changes.

**Definition of success:** a musician can hand Consort a new formal arranging recipe combining motion, vertical spacing, PCS and UPI rhythms, apply it to a Suite lead-sheet MIDI, audition several valid versions, understand their differences, lock material, regenerate and export, without rewriting an engine or uploading data. A coding agent can introduce a new recipe using existing primitives and test it headlessly, with failures visible rather than silently ignored.
