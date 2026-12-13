# Master plan

> **2026-08-07.** §4's immediate next actions predate the Diosynth direction.
> Current sequencing lives in [`PRIORITIES_2026-08.md`](PRIORITIES_2026-08.md)
> (refreshed 08-07) and the arc itself in [`WIND_JAM.md`](WIND_JAM.md). The
> roadmap spine in §1 and the product layer in §2 still stand — what changed is
> the order, not the destination.

*Started 2026-07-14. The **public** counterpart to the private
`SUITE_AUDIT_AND_PLAN.md` (see [HANDOFF.md](../HANDOFF.md) §5) — that file
stays the planning document of record for the corpus-bound work; this one
carries the parts that belong with the open-source suite: the roadmap
spine, and the product layer (personas → use cases → user testing →
training) that the suite did not have written down yet.*

*This is a living document. It makes commitments about **sequence and
principle**, not dates. Where a claim can drift from the code, it names the
file that is authoritative instead.*

---

## 0. The two things that govern everything

1. **Integration before features.** The moratorium in
   [HANDOFF.md](../HANDOFF.md) §1 still holds: no new features until
   integration is robust. The §1 roadmap below is sorted by that rule —
   the "extend what integrates" work comes before the "new capability"
   work, and each item is tagged accordingly.
2. **The conventions are deliberate** ([CONVENTIONS.md](../CONVENTIONS.md)):
   leftmost = LSB, structural note spelling, derived-statistics-only
   corpus data. Every item below inherits them; none of them are open to
   re-litigation as a side effect of a feature.

---

## 1. Roadmap spine

### 1.1 The unifying insight — the control & interop plane

Four separate-looking wishes are facets of **one** system:

- run every tool headless, driven over MIDI;
- pipe one tool's output into another;
- keyboard and MIDI shortcuts that send messages to a tool ("change the
  pattern");
- expose parameters so they can be modulated and automated.

They all reduce to two primitives — **every tool publishes a named
parameter/command surface**, and **messages flow between tools** — and the
substrate already exists: [`@enkerli/protocol`](../packages/protocol) is a
versioned SysEx-JSON envelope with `from`/`to` routing and `scale` /
`chord` / `progression` / `pattern` message types. What is missing is
small and mechanical relative to the payoff:

- **`param` and `command` message types** in the protocol envelope (with
  vectors, like every other cross-language contract here);
- **a parameter manifest per tool** — a small declared table of
  `{ id, label, range, unit, default }` — so a parameter is addressable
  the same way from a knob, a MIDI CC, a keystroke, or another tool;
- **a binding layer** — key / MIDI-CC → command or param — per app,
  reading the manifest.

Because this is *extension of a shipped foundation* and the whole point is
integration, it sits **inside** the moratorium, not against it. It is the
highest-leverage thread in the suite: done once, it delivers headless-MIDI,
piping, shortcuts, and modulation together.

> Design detail lives in its own spec, started 2026-07-14:
> [CONTROL_PLANE.md](CONTROL_PLANE.md). Its core move — *one message model,
> several transports, two new verbs* (`param`/`command`) — is what makes the
> workspace and the Shortcuts hooks into adapters rather than features.

### 1.2 Roadmap items, sorted by the moratorium

**Tier A — extend what integrates (moratorium-approved):**

| Item | Existing prep | Named gap |
|---|---|---|
| Control/interop plane (§1.1) | `@enkerli/protocol`, `@enkerli/cli`, [HEADLESS.md](HEADLESS.md) | ✅ **shipped**: `param`/`command`/`manifest` types, NDJSON transport, Vane+Serpe manifests, `@enkerli/control` binding layer |
| Every tool headless | [HEADLESS.md](HEADLESS.md) inventory | ✅ Serpe → `@enkerli/upi`, ProgGenie → `@enkerli/proggen` (`msuite generate`); **remaining:** **DrawnQurve has no headless path**; CLI verbs for PitchFold / MIDIcurator |
| Parameter exposure for modulation | protocol envelope | ✅ **shipped**: the parameter-manifest schema + `param` verb (Vane 36 params, Serpe) |
| Keyboard + MIDI shortcuts | protocol routing | ✅ **shipped**: `@enkerli/control` + `msuite bind`; **remaining:** in-app control-map editor UI (Track B) |
| Preset / pattern curation (your work) | `createLibraryBrowser` shipped ([UX_AUDIT.md](UX_AUDIT.md) §4 Q2), `@enkerli/library` model | content authoring — coding-light, see §2.4 |

**Tier B — new capability (the "wait" pile; scheduled, not started):**

| Item | Why it waits | Note |
|---|---|---|
| **Polyrhythmic Serpe** — concentric circles + stacked step lanes | genuine new feature; **long-held goal, not pressing** (2026-07-14) | mirrors the just-shipped DrawnQurve polyphonic pattern (commit `5aae20a`); the cheapest new feature to reach because the interaction grammar is proven — so it stays on the shelf, ready, rather than urgent |
| **Single-page movable-module workspace** | large; *depended on* §1.1 | ✅ **shipped 2026-07-15** (`apps/workspace`): a `SuiteBus` (in-page + BroadcastChannel) hosts movable modules — a manifest-driven control surface, a `@enkerli/upi` pattern module, a bus monitor — all speaking SuiteMessages. It came in as the *thin adapter* the plan predicted (~600 LOC over the plane), confirming the ordering claim |
| **Apple Shortcuts / widgets** | platform-specific whim; lowest leverage | naturally becomes cheap *after* §1.1 — a Shortcut is just another sender of a `command`/`param` message; the last remaining projection |

The ordering claim, now **borne out**: **§1.1 made B2 small.** The workspace
arrived as "just another client of the control plane" — a bus + a few
modules over the shipped manifests/protocol/upi, not a rewrite. The
Shortcuts hook (B3) is the same shape, still to come.

### 1.3 Polyrhythmic Serpe — the shape (Tier B, sketch)

Parallel to DrawnQurve's polyphony (per-lane qurves, chips + `+` button,
overlaid canvas, one playhead per sounding curve):

- **Concentric circles** = multiple rhythm cycles sharing a center,
  each its own period (the polyrhythm) — the circular analogue of
  DrawnQurve's stacked curves.
- **Stacked step lanes** = the linear view of the same thing: one lane per
  cycle, independently editable, playing simultaneously.
- The **selected cycle** renders at full strength; companions mid-weight;
  a per-cycle playhead. The single-cycle field stays a **mirror** of the
  selected cycle so existing consumers work unchanged — exactly the
  DrawnQurve tactic.
- Engine question to settle first: does `apps/serpe/engine` model one mask
  or many? (This intersects the `@enkerli/upi` promotion — decide the data
  shape once, for both.)

Full spec when we pick it up: `docs/SERPE_POLY.md`.

---

## 2. Product layer

*More product research exists than the roadmaps acknowledged — but it is
**per-tool and unreconciled**, which is exactly the gap "bringing things
together" names. Inventory first, then the skeleton for what's missing
(use cases, a suite-wide test protocol, training).*

### 2.0 What already exists (inventory, 2026-07-14)

- **Suite personas** — [personas.md](personas.md): design targets used as
  lenses by [A11Y_TEST_PLAN.md](A11Y_TEST_PLAN.md). Five at this inventory's
  date; **seven** after the §2.1 reconciliation (added a by-ear newcomer and
  a systematic maker); **six** suite-wide personas since 2026-12-13.
- **MIDIcurator design-research set** —
  `apps/MIDIcurator/docs/design/` (dated 2026-02-12): a full Design-Thinking
  arc — **its own five personas** (Jordan · Aisha · Riley · Sam · Marcus),
  empathy maps, journey maps, scenarios, competitive/stakeholder analysis,
  accessibility audit+plan, and **[15-testing-plan.md](../apps/MIDIcurator/docs/design/15-testing-plan.md)**
  (recruitment matrix, SUS targets, task list). This is the one real,
  written usability-testing protocol in the suite today — tool-scoped, not
  suite-scoped.
- **DrawnQurve user-testing notes** — believed to exist **local-only**
  (pre-April 2026); **not in this repo or its git history.** Action:
  recover and push, then fold into the suite protocol. Until then it is
  at-risk like any unbacked local artifact.

### 2.1 The reconciliation job — ✅ done (2026-07-15)

The two persona sets — the suite's five role-based targets and MIDIcurator's
five named personas — are **merged into [personas.md](personas.md) as the
single authority** (LIS: one controlled vocabulary). The decision made: keep
the role-based backbone (it covers the instrument/performance world
MIDIcurator's set never did), enrich roles 3–5 with the named personas'
detail, and **add two** the role set had no seat for — a **by-ear newcomer**
(Jordan) and a **systematic maker** (Sam, whom the headless/explicit design
serves almost by construction). Seven canonical personas; MIDIcurator's doc
stays the worked example. One call left to the maintainer (noted in
personas.md): whether #7 stays a persona or becomes a cross-cutting
"cognitive style" dimension. Every use case below names the merged
persona(s) it serves.

*Update 2026-12-13:* the seven gave way to **six suite-wide personas**
(doodler, ear player, session keeper, facilitator, tinkerer, rig player),
written for pieces like Twirl and Consort's newcomer start that reach people
without specialized skills. The systematic maker became a facet of the
tinkerer plus the cognitive-style axis, which settles the open call above.
[personas.md](personas.md) has the set, the mapping from the seven, and a
piece-by-persona reading; USE_CASES.md names the six. The §2.2 table below
keeps the 2026-07-15 names as a record.

### 2.2 Use cases — ✅ drafted in full ([USE_CASES.md](USE_CASES.md), 2026-07-15)

The bridge between personas and features. All seven are now written out in
full — each doubling as a **plane requirements-check** and a **user-testing
script** (§2.3 draws its tasks straight from them), with "works today" kept
separate from "what it surfaces as a gap." Shape per use case:

> **Title** · persona(s) · trigger · tools involved · the flow · what
> "success" looks like (observable) · what it exercises · what it surfaces.

The seed set that became the full doc:

| # | Persona | Sketch |
|---|---|---|
| U1 | Wind-controller performer | Recall a Vane preset hands-free and switch density to Performance mode from a foot controller — exercises the shipped `command` bindings |
| U2 | Grid-instrument learner | Build a fingering in exquisite-fingerings, push its PCS to PickPCS/PitchFold — exercises `scale` messaging (the shipped pair) |
| U3 | Theory explorer/educator | Follow one chord across Chord Dictionary → PickPCS → Progression Studio with synchronized representations |
| U4 | Producer curating material | Batch-tag clips in MIDIcurator, export a Serpe pattern into the DAW, never lose work — exercises library + export idioms |
| U5 | Accessibility-first performer | Drive a full session with keyboard + switch only, via a saved control-map — the binding layer is the enabling feature, not an add-on |
| U6 | Curious newcomer | Hear a generated progression, then discover *why* it works — sound-first, plain-language on-ramp (`generate` → play → optional theory) |
| U7 | Systematic maker | Script a batch headless: `generate`/`upi` → `smf`/`render`, inspect every step with `describe`/`--validate` — the CLI as first-class path |

The **cross-tool** use cases (U2, U3, U4) justify the control plane; **U6/U7**
are the two the reconciliation added, and both are now buildable — U7 against
the shipped headless CLI, U6 against `generate` + playback. Capturing them well
is how we keep the plane honest about what it must support.

### 2.3 User-testing protocol — *generalize MIDIcurator's*

Don't write this from scratch: **MIDIcurator's
[15-testing-plan.md](../apps/MIDIcurator/docs/design/15-testing-plan.md)
already is one** — objectives, a recruitment matrix, SUS>70 and
task-completion targets, quant+qual criteria. The job is to **lift it to
the suite level**: same structure, personas swapped for the merged §2.1 set,
tasks swapped for the **§2.2 use cases** — which were written with observable
success criteria and a "readiest to run" note precisely so they drop in as
test tasks ([USE_CASES.md](USE_CASES.md); U7 is fully real now, U6 next). A
MIDIcurator-only plan can't exercise U1–U3 — that lift *is* the "bringing
things together" work. Skeleton once lifted:

- **Method** — moderated task-based sessions; think-aloud; small-n
  (5 is enough to surface the majority of issues) — as MIDIcurator's plan
  already specifies.
- **Recruitment** — one participant matched to each persona where possible;
  the accessibility-first persona recruited with real assistive tech, not
  simulated.
- **Tasks** — drawn directly from §2.2 use cases (a use case *is* a test
  script).
- **Instrumentation** — what to capture (completion, time, error, quotes),
  and the ethics/consent note (Public-Domain project, but sessions are
  still people's data — no recording without consent, no PII retained).
- **Reporting** — reuse the [A11Y_TEST_PLAN.md](A11Y_TEST_PLAN.md)
  reporting format so accessibility and usability findings live in one
  ledger.
- **Cadence** — when in the roadmap testing happens (proposal: after §1.1
  ships the binding layer, because U1/U5 can't be tested before it exists).

### 2.4 Training & documentation plan — **written 2026-07-31**

> Now a document: **[TRAINING_PLAN.md](TRAINING_PLAN.md)**. Two ladders — a
> musician's (A0 make a sound having installed nothing → A7 cross-tool use
> cases) and a contributor's (B0 read the brief → B6 how we know things) —
> ordered by what each rung assumes rather than by obligation, since a course
> you must finish in order contradicts INTENT B2.
>
> It also names what is missing rather than implying completeness: no
> screenshots or audio on the rungs that are about hearing, `msuite jam` felt
> exactly where it does not exist, nothing on the corpus side, and the fact
> that Part A has never been walked by an actual newcomer.

The shape it was written to (retained as the record):

- **User-facing** — per-tool quickstarts and the cross-tool use-case
  walkthroughs; single-sourced through the existing site pipeline
  ([site.md](site.md) → `build-site.mjs`), copy staying plain and humble
  per the HANDOFF principle. The existing `docs/content/*` (user-guide,
  the-story, architecture) is the seam to extend.
- **Contributor/agent-facing** — the HANDOFF + CONVENTIONS + per-package
  docs already serve this well; the gap is a single index that says "start
  here for X."
- **Reference substrate** (both audiences) — two catalogues started
  2026-07-15, to grow as the docs pass proceeds:
  - [GLOSSARY.md](GLOSSARY.md) — the suite's recurring terms (apps,
    conventions, content model, control plane) in plain definitions.
  - [NOTATION_SYSTEMS.md](NOTATION_SYSTEMS.md) — every way the suite writes
    down a musical object (rhythm · PCS · chord · scale · fingering ·
    voicing), each with its canonical form and authority. The editorial
    goal is a "Rosetta" example per object — one value in all its forms.

The **your-work-heavy** items you named — presets, pattern curation — live
here: they are content authored on top of shipped mechanism
(`createLibraryBrowser`, the library model), and they double as training
material (a curated preset set *is* a lesson).

---

## 3. What this plan is deliberately not deciding yet

- The three-vs-one design-system question — owned by the Design pass
  ([UX_AUDIT.md](UX_AUDIT.md) §4), not this document.
- JUCE independence — owned by [JUCE_INDEPENDENCE.md](JUCE_INDEPENDENCE.md).
- Anything gated on the Apple Developer account (live App-Group inbox) —
  tracked in the private plan doc §6, not re-opened here.

---

## 4. Immediate next actions (proposal)

1. ✅ **Control plane, steps 1–3** ([CONTROL_PLANE.md](CONTROL_PLANE.md) §6)
   — **shipped 2026-07-15**: `manifest` + `param`/`command` types in
   `@enkerli/protocol` (schema, validation, committed vectors) and the
   stdio-NDJSON transport in `@enkerli/cli` (`send`/`recv`/`describe`).
   `msuite send --to serpe --param density=0.7 | msuite recv` carries the
   message model over a Unix pipe — headless piping, demonstrated, pure
   package work inside the moratorium. **Next code:** item 4 (pilot manifest).
2. ✅ **Personas merged** (§2.1, seven) **and use cases drafted in full**
   (§2.2, [USE_CASES.md](USE_CASES.md)) *(2026-07-15)* — U1–U7 double as the
   plane's requirements check *and* the §2.3 test scripts. **Next:** the
   user-testing protocol (§2.3), lifting MIDIcurator's plan over these.
3. **Recover the local DrawnQurve testing notes** (§2.0) and push them —
   an at-risk artifact until it is in the repo.
4. ✅ **Pilot manifest — Vane** *(shipped 2026-07-15)*:
   `apps/vane/manifest.json` (36 continuous params) +
   `msuite describe vane`; the pilot surfaced and fixed the `scale`
   (linear/log) gap in the manifest schema.
5. ✅ **Message → sound** *(shipped 2026-07-15)*: `msuite render --stream`
   applies a control-plane `param` NDJSON stream to Vane's real DSP, so
   `msuite send --to vane --param morph=1.0 | msuite render 69 -o out.wav
   --stream` makes audio from a message, headless. The whole plane now runs
   end to end: intent → message → transport → tool → sound.
6. ✅ **Serpe / `@enkerli/upi` promotion + manifest** *(shipped 2026-07-15)*:
   `apps/serpe/engine/{upi,rhythm,analysis,syncopation,mutate}.js` → the new
   `@enkerli/upi` package (framework-agnostic; the DOM views stay app-side);
   `msuite upi` speaks the full notation language headless; `apps/serpe/
   manifest.json` (steps/tempo/swing + rotate/invert/complement/mutate)
   proves the manifest pattern generalizes from an instrument (Vane) to a
   pattern engine. The engine gained its **first tests** (14) in the move.
7. ✅ **The binding layer** *(shipped 2026-07-15)*: `@enkerli/control`
   (framework-agnostic `resolveEvent` + `createBindingEngine`, 18 tests) maps
   keyboard / MIDI-CC / MIDI-note → `param`/`command`, reading the manifests
   (CC-normalization honors each param's scale automatically). A **control-map**
   is the library-item shape (§1.1). `msuite bind stage.json --cc 74=40 |
   msuite render 69 -o out.wav --stream` runs the **whole plane from a MIDI
   knob to Vane audio, headless**. This turns the plane from pipeline into
   instrument — and it is the last core plane component, so the projections
   (§1.2 B2/B3, the workspace and Shortcuts) are now the thin adapters the
   roadmap promised.
8. ✅ **Workspace projection** *(shipped 2026-07-15)*: `apps/workspace` — a
   `SuiteBus` (in-page + BroadcastChannel, the third transport) hosts
   movable modules that talk SuiteMessages: a **manifest-driven control
   surface** (36 Vane sliders / Serpe commands generated from the manifests,
   scale-aware), a **`@enkerli/upi` pattern module** (both source and sink),
   and a **bus monitor**. Layout persists; modules drag. It landed as the
   *thin adapter* the plan predicted — the ordering claim (§1.2) is now
   borne out. Verified end-to-end under happy-dom (16 tests).
9. ✅ **ProgGenie → `@enkerli/proggen`** *(shipped 2026-07-15)*: the last
   engine promotion — `apps/progression-studio/src/{generate,curation}.js` +
   the derived tables → `@enkerli/proggen`; `msuite generate` is the full
   **params → progression → SMF** pipeline (Roman bars reproducible by seed,
   realized with `--tonic`, or straight to SMF with `-o`; chains with `smf`).
   Both engine promotions (Serpe, ProgGenie) are now done — every core engine
   has a headless version. 52 tests moved with the engine.
10. ✅ **Product layer** *(2026-07-15)*: personas reconciled to one authority
    (§2.1, seven), U1–U7 use cases drafted ([USE_CASES.md](USE_CASES.md), §2.2),
    a published control-plane user guide (§2.4), and a stale-reference sweep.
    Remaining in §2: the user-testing protocol (§2.3).
11. ✅ **In-app adoption — every web app** *(shipped 2026-07-15)*: a per-app
    `control.js` maps the plane's messages onto each app's handlers and the
    shared bus. **Serpe** (React) — keyboard map + `command`/`param`, both ways
    (`applyControlMessage`, 11 tests). **Vane** (vanilla + worklet) — `param`
    receive → the voice (`applyVaneParam`, 8 tests), real sound, plugin UI
    untouched. **PickPCS → PitchFold** — the canonical `scale` pair over the bus
    (first data-message adoption; PitchFold reuses its SysEx `onScale`; 7
    tests). **exquisite-fingerings** → `scale` (closes U2's fingering hop) and
    **Chord Dictionary** → `chord` (feeds U3), source-only, 4 tests. Every web
    app across every architecture (React · vanilla-class · worklet) and both
    message kinds (command/param · data) — the pattern fully generalized.
12. ✅ **Control-map editor** *(shipped 2026-07-15)*: the workspace's **Bindings
    module** edits a control-map (key → app command/param, drawn from the
    manifests) *and runs it* via `createBindingEngine` — a keystroke in the
    workspace fires a message on the bus and drives the real app. Built on pure
    immutable map-edit helpers in `@enkerli/control` (add/remove/updateBinding).
    Verified end-to-end under happy-dom (edit → key → bus → app). User-editable
    bindings, no fixed map.
    **Next choices:** the user-testing protocol (§2.3, start with U6/U7); the
    *time-varying* `--stream` form ([CONTROL_PLANE.md](CONTROL_PLANE.md) §7 #6);
    the **Apple Shortcuts** adapter; the narrow headless remainder (DrawnQurve
    path; PitchFold/MIDIcurator CLI verbs); MIDI-CC capture + library-item save
    in the editor; or **Vane UI-knob reflection** (deferred — needs a setter
    hook in Vane's plugin-shared `index.html`, verified via
    [BROWSER_TEST.md](BROWSER_TEST.md) §8). That protocol *(added 2026-07-15)*
    is the step-by-step manual pass for everything only a real browser can show
    — the cross-tab loops, audio, and the deferred items — and unblocks the
    browser-gated work. Polyrhythmic Serpe stays shelved (§1.2) — the `@enkerli/upi`
    data shape is where its multi-cycle model will live.

*Sequence rationale: 1 and 2 are mutually reinforcing and both sit inside
the moratorium; the spec de-risked the design so the next move is code, not
more planning. Item 4 was the first real fork between "more integration" and
"the fun new feature" — a deliberate choice, not a drift. Items 4→8 then
walked the plane to structural completion; the open question now is whether
to keep extending it or turn to the product layer that validates it.*
