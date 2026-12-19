# Suite status ledger

*Started 2026-12-13. The one place for where each piece and each idea stands.
Roadmaps, plans and handoffs say what was meant; this file says what is true
now, and when someone last checked. Other docs link here for status instead of
repeating it. It grew out of [LANDSCAPE_2026-12.md](LANDSCAPE_2026-12.md) §5
and §8.2 item 9, which found that roadmaps drift and that
[`tools/doc-audit.mjs`](../tools/doc-audit.mjs) checks links and counts, not
status.*

**How to keep it.** When a branch merges, a decision is taken or something is
heard, change its row here in the same commit, with the date. A row says what
was confirmed and how; where nobody could confirm it, the row says so.
`node tools/status-check.mjs` checks every **Evidence** entry against the code
(see [the end of this file](#checking-this-file)), and runs with the tests.

**Status words.** **Built** (code on main) · **Checked** (tests cover it) ·
**Played** or **Heard** (Alex used or listened to it, per a doc) · **Open**
(still wanted) · **In progress** (a branch or thread is on it) · **Faded** (no
work and no decision) · **Parked** (set aside on purpose, with a reason) ·
**Decided** (a choice that closes a question) · **Dropped** (decided against).

**Confirmed** says how a row was checked: *code* (read on main), *PR* (merged
pull request), *Alex* (Alex's own words, with the date), or *not rechecked*
(carried from LANDSCAPE_2026-12 without a fresh look).

---

## 1. Decisions

| Decision | Date | Confirmed |
|---|---|---|
| **The Swift AUv3 line is parked**: `enkerli-swift`, MelGen and the nine twins. Nothing is built on it; the iPad route is DPF. | 2026-12-13 | Alex; commit 72eb558 |
| **The JUCE or DPF split per plugin is handled in its own task.** Its first step, extracting `enkerli-dpf` from Twirl, Consort and GloriArp, is under way. LANDSCAPE §9.2 is the draft it starts from. | 2026-12-13 | Alex |
| **Learner is GloriArp** (plugin, page, ids). `@enkerli/learner` stays the engine's name. | 2026-12-12 | Alex; [SUITE_MAP](SUITE_MAP.md) §2 |
| **The chord channel is a setting, 16 or 1**, on both ends; defaults stay on 16. | 2026-12-12 | Alex; Consort #143, Twirl #141 |
| **Drums on channel 10** when GloriArp's output is *Auto*; Serpe and the drum-kit pieces should follow. | 2026-12-12 | Alex; SUITE_MAP §8 |
| **MIDIcurator and Consort stay two pieces**, borrowing through packages. | 2026-12 | PLAN_2026-12; not rechecked |
| **Consort is DPF only**: the DPF build took over `aumi Arrg Enke`; the JUCE build is retired. | 2026-12-07 | PR #123 |
| **Mac builds are Apple Silicon only**, with standalone apps where a piece has one. A universal build was tried and reverted. | 2026-12-13 | Alex; commits 5e0a53a, bdd8d2f |
| **Vane is in maintenance mode by choice.** | 2026-12-07 | PLAN_2027 §5; not rechecked |
| **Middle C is C4 (MIDI 60)** everywhere. | 2026-12-12 | merge d3a4207 |

## 2. Pieces

Plugin identity is the AU type, subtype and manufacturer. Hosts key saved
sessions on these, so they never change; every subtype below was read from the
plugin's own build files on 2026-12-13. Manufacturer is `Enke` throughout.

| Piece | Where | Framework | Identity | Status | Evidence |
|---|---|---|---|---|---|
| **Consort** | `plugins/consort-dpf`; page in `apps/arranger` | DPF | `aumi Arrg` | Active. Chord channel 16 or 1 (#143). Old JUCE sessions in Linux LV2 and VST3 not yet confirmed | `plugins/consort-dpf/plugins/Consort/DistrhoPluginInfo.h#DISTRHO_PLUGIN_UNIQUE_ID Arrg` |
| **GloriArp** | `plugins/gloriarp-dpf` | DPF | `aumi GlAr` | Active. Tap to play and Follow at once built 12-12. Its Mac build has not been run on a Mac (not confirmed either way) | `plugins/gloriarp-dpf/plugins/GloriArp/DistrhoPluginInfo.h#DISTRHO_PLUGIN_UNIQUE_ID GlAr` |
| **Take Player** | `plugins/takeplayer-dpf`; page from `docs/excerpts` | DPF | `aumu TkPl` | New 12-14. Built and tested on Linux; Mac and iPad compiled by CI only; not yet opened in a host. Plays its sound and notes into the host (tested block by block, not yet heard) | `plugins/takeplayer-dpf/plugins/TakePlayer/DistrhoPluginInfo.h#DISTRHO_PLUGIN_UNIQUE_ID TkPl` |
| **Twirl** | [twirl-dpf](https://github.com/Enkerli/twirl-dpf); page in `apps/twirl` | DPF | `aumu Twrl` | Active. abc tunes in the Music box, chord channel, Walk through bar notation (#141, #142). Features frozen until playtests (PLAN_2027) | `twirl-dpf:plugins/Twirl/DistrhoPluginInfo.h#Twrl` |
| **ProgGenie** | [progression-studio-plugin](https://github.com/Enkerli/progression-studio-plugin) (product name *Progression Studio*); page in `apps/progression-studio` | JUCE | `aumi Prst` | Steady. Tap to play panel on the page (12-12) | `progression-studio-plugin:CMakeLists.txt#PLUGIN_CODE  Prst` |
| **Serpe** | [rhythm_pattern_explorer](https://github.com/Enkerli/rhythm_pattern_explorer); page in `apps/serpe` | JUCE | `aumi RPEd` | Steady | `rhythm_pattern_explorer:CMakeLists.txt#PLUGIN_CODE RPEd` |
| **PitchFold** | [PitchFold](https://github.com/Enkerli/PitchFold) | JUCE | `aumi Pqf1` | Steady | `pitchfold:CMakeLists.txt#Pqf1` |
| **MIDIcurator** | `apps/MIDIcurator`; plugin [midicurator-plugin](https://github.com/Enkerli/midicurator-plugin) | JUCE | `aumi Mcur` | Steady. Reads the shared library (12-12); does not write it yet | `midicurator-plugin:CMakeLists.txt#PLUGIN_CODE  Mcur` |
| **Suite Workspace** | `apps/workspace`; plugin [workspace-plugin](https://github.com/Enkerli/workspace-plugin) | JUCE | `aumi Wksp` | Steady | `workspace-plugin:CMakeLists.txt#PLUGIN_CODE  Wksp` |
| **DrawnQurve** | [DrawnQurve](https://github.com/Enkerli/DrawnQurve) | JUCE | `aumi Dqau` | Steady. Its framework waits on a decision (LANDSCAPE §9.2) | `DrawnQurve:CMakeLists.txt#Dqau` |
| **RND Companion** | [rnd-companion](https://github.com/Enkerli/rnd-companion) | JUCE | `aumi Rndc`; the probe `aumi Rsxp` | Steady | `rnd-companion:CMakeLists.txt#Rndc` |
| **Flue** | [Flue](https://github.com/Enkerli/Flue) | JUCE | `aumi Flue` | Steady; first in line for DPF once `enkerli-dpf` exists | `Flue:CMakeLists.txt#PLUGIN_CODE  Flue` |
| **Vane** | [Vane](https://github.com/Enkerli/Vane) | JUCE | `aumu VAne`; Vane FX `aufx VAfx` | Active, maintenance by choice. Factory presets built 12-06; not all heard | `vane:CMakeLists.txt#"VAne"` |
| **Cushion** | inside Vane | JUCE | `aufx Cush` | Built; not yet heard | `vane:Cushion/Plugin/Plugin.cmake#Cush` |
| **mvane yard** | [mvane-yard](https://github.com/Enkerli/mvane-yard) | C firmware | none (FM-1 firmware) | Active; docs at 0.21. Built only by CI | not rechecked |
| **Web apps** | `apps/` | TypeScript | none | 14 apps on Pages | not rechecked |
| **enkerli-juce** | [enkerli-juce](https://github.com/Enkerli/enkerli-juce) | JUCE foundation | none | Active. `MTILT Suite.pkg` built in CI from the Mac bundles of 12 pieces; unsigned until Developer ID secrets exist | `enkerli-juce:tools/ci-mac-bundles#Enkerli/twirl-dpf` |
| **enkerli-dpf** | not yet a repo | DPF foundation | none | In progress (extraction from the three DPF plugins) | none yet |
| **The Swift line** | `enkerli-swift`, MelGen, ProgGenie (Swift), SwiftSerpe and seven more | Swift AUv3 | their own codes on purpose (ProgGenie `PgGn`, SwiftSerpe `Srpe`), so they can sit beside the JUCE builds | Parked 12-13 | `docs/LANDSCAPE_2026-12.md#Parked on 2026-12-13` |

## 3. Work under way

Started 2026-12-13 from LANDSCAPE §8.2. Each line changes to Built, with its
pull request or commit, when it lands.

| Work | Status | Confirmed |
|---|---|---|
| A note in the suite docs that the Swift line is parked | Built | commit 72eb558 |
| Archiving quiet repositories | In progress | coordinator, 12-13 |
| Extracting `enkerli-dpf` from Twirl, Consort and GloriArp | In progress | coordinator, 12-13 |
| Choice records from ProgGenie's likes and cuts, Consort's version picks and harmonize's taste updates | In progress (only tap to play writes them today) | code: `apps/progression-studio/src/tapChords.js`, GloriArp's page |
| MIDIcurator writes the shared folder, then ProgGenie saves progressions there | In progress | coordinator, 12-13 |
| README pointers in MIDIcurator, PickPCS and Exquisite fingerings | In progress; MIDIcurator's is on its main, and that repository is archived (12-13) | MIDIcurator commits 2520927, cb14713 |
| Pruning merged branches in mtilt-suite, Vane, Serpe and twirl-dpf | In progress; Alex sees the list before anything is deleted | coordinator, 12-13 |
| This ledger, SUITE_MAP's codes, MIDIcurator's roadmap | In progress (branch `docs/status-ledger`) | this file |

## 4. Ideas from the suite's plans

The rows of LANDSCAPE §5.1, rechecked where the code can answer, then new
ideas from [BACKLOG.md](BACKLOG.md) as they are added.

| Idea | Written in | Status | Confirmed | Evidence |
|---|---|---|---|---|
| Serpe plugin sends UPI straight to the C++ engine | HANDOFF | Built; a handful of parity rows partial or lost | not rechecked | |
| A content model for the library | HANDOFF, LIBRARY_SPEC | Built; written by GloriArp and Vane, read by MIDIcurator and the Take Player | code | `packages/library/src/index.ts#export const KINDS` |
| The choice record | SMALL_LOCAL_MODEL | Built as a draft; written only by tap to play (GloriArp, ProgGenie's page) | code | `packages/learner/src/choice.ts`, `apps/progression-studio/src/tapChords.js#choiceLogItem` |
| ProgGenie to MIDIcurator inbox through an App Group | HANDOFF | Open; waits on the Apple account | not rechecked | |
| PWA packaging, Safari WebMIDI | HANDOFF | Parked 07-01 | not rechecked | |
| A VoiceOver pass on real pages | HANDOFF §7 | Open; test plans exist, no pass recorded | code | `docs/A11Y_TEST_PLAN.md` |
| French localization | HANDOFF §7 | Started: Twirl and MIDIcurator only | code | `apps/twirl/i18n/fr.json`, `apps/MIDIcurator/src/i18n/locales/fr-CA` |
| A `jam` verb for `msuite` | INTENT H1 | Open; no such command | code | |
| Morphing between accompaniment patterns | INTENT H2 | Faded | not rechecked | |
| MIDIcurator variants with GloriArp | INTENT H3 | Partly: styles travel through the library | code | `apps/MIDIcurator/src/components/SuiteLibraryPanel.tsx` |
| Serpe concentric circles | INTENT H4 | Built; never tried with anyone | code | `apps/serpe/main.jsx#polyView === 'circle'` |
| Exquisite fingerings as a plugin | INTENT H5 | Faded | not rechecked | |
| A Linux validation ladder | INTENT H6 | Open; `validate.sh` covers macOS and iOS only | code | `enkerli-juce:tools/validate.sh#macOS + iOS compile` |
| The blog series | INTENT H8 | Started (the Frankensax post) | not rechecked | |
| Vane panel pass 1 | PLAN_2026-12 | Built 11-29 | not rechecked | |
| Vane panel pass 2 | PLAN_2026-12 | Parked; waits for a design direction | PLAN_2027 §5 | |
| Vane factory presets | PLAN_2026-12 | Built 12-06; not heard as a set | not rechecked | |
| Vane Player Kit on Pages | PLAN_2026-12 | Built 12-05 (#94); chord lane in the Take Player 12-12 | code | `tools/player-kit` |
| Orba 1 as an eight-pad pitch-class-set selector | PLAN_2026-12 | Faded: `pcsSelect` built, no device mapping | code | `packages/theory/src/pcsSelect.ts` |
| ROLI and Artiphon repurposing | HARDWARE_REPURPOSING | Parked 11-26 | not rechecked | |
| Breath curves (`.bwcurves`) shared by Flue, the Router, Vane and DrawnQurve | PLAN_2026-12, PLAN_2027 §4 | Open; no code reads the format | code | |
| Manifold as the source for Vane's rigs and Flue's presets | PLAN_2026-12 §5 | Open; 24 of 29 profiles are stubs | not rechecked | |
| A plugin census across platforms | PLAN_2026-12 | Faded; §2 of this file covers the suite's own | | |
| Livecoding written by a small model | PLAN_2026-12 | Parked | PLAN_2027 §7.7 | |
| Twirl as a plugin everywhere, the iPad first | PLAN_2026-12 | Built 12-05; Windows not tried | not rechecked | |
| CI for every plugin | PLAN_2026-12, PLAN_2027 §7.3 | Built 12-12; Mac zips for all 12 pieces | code | `enkerli-juce:tools/ci-mac-bundles#Enkerli/Flue` |
| A suite installer for the Mac | 12-13 | Built; unsigned | code | `enkerli-juce:.github/workflows/suite-pkg.yml` |
| A headless Vane LV2 for MODEP on a Pi 5 | PLAN_2026-12 | Parked until the DPF task decides | Alex, 12-13 | |
| A UX redesign across the suite | PLAN_2026-12 | Open, as landmarks from playtests | not rechecked | |
| Consort reads and writes MusicXML; .svp both ways | PLAN_2026-12 | Built (#92, #114, #117); not heard in SynthV | PR | |
| Expressive Consort | PLAN_2026-12 | Built (#93); not judged by ear | PR | |
| Adaptive tuning in Consort | PLAN_2027 | Built (#115), off by default; not heard | PR | |
| Cushion presets | PLAN_2026-12 | Built; not heard | not rechecked | |
| Frankensax for Consort | PLAN_2026-12 | Built (Vane #25, 12-06); not heard inside a section | not rechecked | |
| iPad AUv3 icons (red X in AUM and Loopy Pro) | PLAN_2026-12 | Parked; TestFlight not tried | not rechecked | |
| ABC import | PLAN_2027 §3.1 | Built 12-07 (#122); Twirl plays abc tunes since 12-13 | PR, code | `packages/abc` |
| A recipe learned from a MusicXML arrangement | PLAN_2027 §3.1 | Open | not rechecked | |
| Jazz lines from the Weimar Jazz Database | PLAN_2027 §3.1 | Open | not rechecked | |
| Pitch tracking (pYIN, CREPE, basic-pitch compared) | PLAN_2027 §3.1 | Open | not rechecked | |
| SATB stem splitting | PLAN_2027 §3.1 | Open, research | not rechecked | |
| Drums as a section of roles | PLAN_2027 §3.3 | Open | not rechecked | |
| Consort to the FM-1 | PLAN_2027 §3.4 | Arranger and tuning on the device (0.21); feel and roles open | not rechecked | |
| Twirl playtest kit | PLAN_2027 §4 | Built; no playtest held yet | code | `apps/twirl/PLAYTESTING.md` |
| DrawnQurve curated gestures | PLAN_2027 §4 | Open | not rechecked | |
| "How Consort thinks", and sliders over recipes | PLAN_2027 §3 | Open | not rechecked | |
| A per-plugin JUCE or DPF table | PLAN_2027 §7.4 | Drafted (LANDSCAPE §9.2); the DPF task decides | Alex, 12-13 | |
| One way across the suite for presets, themes and panel habits | PLAN_2027 §7.5 | Open | not rechecked | |
| A Quebec folk collection checked for licences | PLAN_2027 §3.1.1 | Open | not rechecked | |
| Data rules enforced in code (a `localOnly` flag honoured on export) | PLAN_2027 §3.1.1, INTENT D7 | Open: choice logs set `localOnly`, the library does not act on it | code | `packages/learner/src/choice.ts#localOnly` |
| An evaluation harness across harmonize, proggen and GloriArp | LANDSCAPE §8.2 | Open | | |
| GloriArp learning headless | LANDSCAPE §8.2 | Open; Consort's engine already runs in QuickJS | not rechecked | |
| Grid pads: layout, PC number, colour coding, microtuning | [BACKLOG](BACKLOG.md) §1 | Open | Alex, 12-14 | |
| Didactic on drop-2 and other voicings | [BACKLOG](BACKLOG.md) §2 | Open | Alex, 12-14 | |
| Chord library in shared library (equivalent chords/inversions, etc.) | [BACKLOG](BACKLOG.md) §3 | Open | Alex, 12-14 | |
| Scale library, with modes | [BACKLOG](BACKLOG.md) §4 | Open | Alex, 12-14 | |
| Prepping setlists and chordpads and scale lists for modulation/transposition | [BACKLOG](BACKLOG.md) §5 | Open | Alex, 12-14 | |
| Prepared chord progs | [BACKLOG](BACKLOG.md) §6 | Open | Alex, 12-14 | |
| Leadsheets as takes | [BACKLOG](BACKLOG.md) §7 | Open | Alex, 12-14 | |

## 5. Per-piece roadmaps

Where each piece keeps its own list, and whether that list is current.

| Piece | Roadmap | Is it current? |
|---|---|---|
| MIDIcurator | [apps/MIDIcurator/ROADMAP.md](../apps/MIDIcurator/ROADMAP.md) | Marked up 12-13: each phase says what happened to it and where |
| Twirl | [apps/twirl/ROADMAP.md](../apps/twirl/ROADMAP.md) | Features frozen until playtests |
| Serpe | [FEATURE_PARITY.md](https://github.com/Enkerli/rhythm_pattern_explorer/blob/main/Documentation/FEATURE_PARITY.md) | Current; it is a ledger of its own |
| Vane | [ROADMAP.md](https://github.com/Enkerli/Vane/blob/main/ROADMAP.md) | Mostly; phase 6 (FM and additive engines) has faded |
| DrawnQurve | [ROADMAP.md](https://github.com/Enkerli/DrawnQurve/blob/main/ROADMAP.md) | No status column; LANDSCAPE §5.2 marks it from the code |
| mvane yard | [docs/ROADMAP.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/ROADMAP.md) | Current (M3, M4, M7, M9 open) |
| MelGen and the Swift line | [GAPS.md](https://github.com/Enkerli/enkerli-swift/blob/main/GAPS.md) | Frozen with the line (parked 12-13) |

## 6. What only Alex can confirm

These rows stay as they are until Alex says otherwise: nothing in a repository
can show them.

- Listening: Cushion, adaptive tuning, Consort's played mode, the .svp import,
  Vane's factory presets, Frankensax inside a Consort section.
- Hosts and devices: GloriArp's Mac build on a Mac; Consort's old sessions in
  Linux LV2 and VST3; Tap to play in a DAW.
- Accounts and backups: the Apple account (App Groups, TestFlight, signing
  secrets for the suite package); the age of the private corpus backups.

---

## Checking this file

`node tools/status-check.mjs` reads every backticked entry in an **Evidence**
column:

- `path` must exist in this repository.
- `path#text` must exist and contain *text*.
- `repo:path` or `repo:path#text` is checked when that repository is checked
  out beside this one (the same sibling layout `doc-audit.mjs` uses), and
  reported as *not here* otherwise.

It also checks that every plugin code in [SUITE_MAP.md](SUITE_MAP.md) matches
§2. It cannot check whether a piece is *played* or *heard*; those rows say who
confirmed them.
