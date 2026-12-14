# The Swift line — parked

*Written 2026-12-13 so the native Swift plug-ins are visible from the suite's
own docs. Every fact here is checked against the repos' READMEs, `GAPS.md` in
`enkerli-swift`, and the GitHub API (last commit dates). The repos themselves
are the record; this page is a map to them.*

## Status, in one paragraph

**Parked.** Work stopped on 2026-09-06: no repo in the line has had a commit
since that day. On 2026-12-13 Alex confirmed it is parked: nothing is being
built on it, and the suite's iPad route is the DPF one (Twirl, Consort,
GloriArp). None of the repos is archived. Parked is not retired: whether a piece
comes back later (SwiftDrawnQurve for Pencil pressure and MelGen for Foundation
Models are the two where Swift is the point) is Alex's call, and this page does
not make it. The options as they stood are in
[LANDSCAPE_2026-12.md](LANDSCAPE_2026-12.md) §8.3 item 4.

## What the Swift line is

Eleven repositories: one shared foundation and ten AUv3 plug-ins built on it.
They are **AUv3 only, macOS and iOS only (Xcode 26+, iOS/macOS 26.0+)**, with
SwiftUI interfaces and no web view. That trade gives up Windows, Linux, VST3,
CLAP and LV2. It buys three things the JUCE and DPF builds cannot do:

- **Apple Pencil pressure** reaches a native drawing surface. Through a web view
  it never arrives (SwiftDrawnQurve).
- **Apple's on-device Foundation Models and Core ML** are reachable (MelGen).
- **No bridge on iPadOS**: the interface talks to the audio unit directly.

Each Swift twin uses its own component code *and* its own bundle identifier, so
it can be installed beside its JUCE counterpart and compared. The table below
lists both codes so nobody mistakes one for the other.

The line was built quickly on purpose. MelGen grew through August 2026; the
foundation was cut out of it on 2026-09-05; the other nine plug-ins were built
on 2026-09-05 and 06 to test whether that foundation could carry a second
plug-in, then a ninth. It could. Attention then went to the DPF route (Twirl,
then Consort and GloriArp), which keeps one web panel on every platform,
including the iPad.

## The foundation

| Repo | What it is | Its suite counterpart |
|---|---|---|
| [enkerli-swift](https://github.com/Enkerli/enkerli-swift) | A Swift package in stacked targets: `Core` (a seeded random number generator), `Theory` (the 172 chord qualities generated from `packages/theory`, chord-scale, voice leading, the progression generator, and rhythm: Björklund, Barlow and the codecs), `Carrier` (the pattern format, curation as dispositions and passes, MIDI file read and write, the suite's SysEx protocol and the RND codec), `UI` (a SwiftUI kit with a contrast audit), `Shell` and `Kernel` (the AU plumbing and its C++ render kernel), plus `AUHost`, `AudioKernel` and `Instrument` for SwiftVane. Upward references are compile errors | [enkerli-juce](https://github.com/Enkerli/enkerli-juce), and the TypeScript packages here, which its `Theory` is held to through the shared vectors |

`GAPS.md` in that repo is the line's shared register: every missing feature
sorted into **build**, **decide** or **won't**, with the reasoning, including
two "won't build" entries that were later reversed (SwiftVane and
SwiftWorkspace) and kept beside their correction. Nothing in it has moved since
September.

## The plug-ins

"Heard on a device" means somebody played it on real hardware. "Builds and
checks pass" means the repo's own `verify.sh` was green, which each README says plainly
is not the same thing.

| Repo | Code | Mirrors (and that build's code) | What it does | How far it got |
|---|---|---|---|---|
| [MelGen](https://github.com/Enkerli/MelGen) | `aumi` | none: its own product | Composes melodic lines, comps and basslines over a leadsheet progression with Apple's on-device Foundation Models, then loops them as MIDI | The most developed of the line (109 commits). Heard on a device several times, 2026-08-23 to 08-26. Wave 1 of its roadmap is built (chunked generation, rests, gates, the piano roll, curation, re-harmonization, comping, learning from incoming MIDI). Open: MIDI export and drag-out (X1, X2), styles as files (S4), and a trained Core ML model only if it beats the transparent chain on the same seeds (S6, S7). `TRAINING.md` and `COREML.md` are the suite's first written reasoning about on-device learning |
| [ProgGenie](https://github.com/Enkerli/ProgGenie) | `aumi PgGn` | ProgGenie, the JUCE plugin in [progression-studio-plugin](https://github.com/Enkerli/progression-studio-plugin) (`aumi Prst`). **Name trap:** this repo is the Swift twin | Generates progressions from corpus transition statistics, and keeps a lasting opinion about individual chord *changes*, as multipliers rather than scores | Builds and checks pass. Not heard on a device. Curation steers by rejection sampling; no corpus browsing yet |
| [SwiftSerpe](https://github.com/Enkerli/SwiftSerpe) | `aumi Srpe` | Serpe, in [rhythm_pattern_explorer](https://github.com/Enkerli/rhythm_pattern_explorer) (`aumi RPEd`) | Turns UPI notation into rhythm, played as a trigger, a chord or an arpeggio | All 59 cases in `packages/upi/vectors/upi.json` pass, and those vectors were written for this port. Not heard on a device. Progressive notation and poly lanes not ported |
| [SwiftPitchFold](https://github.com/Enkerli/SwiftPitchFold) | `aumi PtFd` | [PitchFold](https://github.com/Enkerli/PitchFold) (`aumi Pqf1`) | Folds incoming notes into a pitch-class set: the first Swift plug-in that transforms notes rather than generating them | Builds and checks pass, including the three shapes of stuck note. Not heard on a device. Voice modes and time quantization not ported |
| [SwiftDrawnQurve](https://github.com/Enkerli/SwiftDrawnQurve) | `aumi DrwQ` | [DrawnQurve](https://github.com/Enkerli/DrawnQurve) (`aumi Dqau`) | Turns a drawn line into looping MIDI on four lanes, **with Pencil pressure** | Builds and checks pass. Not heard on a device, which matters most here because the product is how a gesture feels. No tilt, grid snapping, CC-learn or host sync yet |
| [SwiftMIDIcurator](https://github.com/Enkerli/SwiftMIDIcurator) | `aumi MdCr` | [MIDIcurator](https://github.com/Enkerli/MIDIcurator), the JUCE plugin in [midicurator-plugin](https://github.com/Enkerli/midicurator-plugin) (`aumi Mcur`) | A library of MIDI clips, played one at a time, judged in passes with seven dispositions and nothing ever deleted | About a thousand lines of its own; the curation model is all foundation. Builds and checks pass. Not heard on a device. No export, search or folders |
| [SwiftRndSysExProbe](https://github.com/Enkerli/SwiftRndSysExProbe) | `aumi SxPr` | the JUCE probe in [rnd-companion](https://github.com/Enkerli/rnd-companion) (`aumi Rsxp`) | Asks one question per host: does SysEx survive in and out of a plug-in? | Builds and checks pass. Never run against an RND or a host loop, so its OUT verdict has never been established with this build |
| [SwiftRndCompanion](https://github.com/Enkerli/SwiftRndCompanion) | `aumi RnCo` | RND Companion, in [rnd-companion](https://github.com/Enkerli/rnd-companion) (`aumi Rndc`) | Follows a Cymaforma RND Synth, sends it seeds, and keeps a curated library of seeds | Builds and checks pass. **Never run against the hardware.** Its library is not yet the suite's library envelope, so it opens nowhere else |
| [SwiftVane](https://github.com/Enkerli/SwiftVane) | `aumu Vayn` | [Vane](https://github.com/Enkerli/Vane) (`aumu VAne`) | A mono, MPE-aware wind voice where breath is the amplitude: the line's only instrument | **Played on a device on 2026-09-06: "limited but working"** (Alex's words in its README). One wavetable, low-pass only, no presets, MTS-ESP or modulation matrix |
| [SwiftWorkspace](https://github.com/Enkerli/SwiftWorkspace) | `aumi Bnch` | Suite Workspace, in [workspace-plugin](https://github.com/Enkerli/workspace-plugin) (`aumi Wksp`) | Puts the suite's message bus inside a DAW: shows what crosses it and plays its notes as host MIDI. Deliberately not a port of the web workspace's modules | Both directions pass the committed protocol vectors. Never run against the web app live. Note-offs come from a timer rather than the render block |

*(The JUCE codes are as INVENTORY lists them; DrawnQurve's code, `Dqau`, is
from the Swift twin's README, since INVENTORY leaves it blank.)*

## What the suite already took from it

Even parked, the line left habits that now run through the suite:

- **Curation in passes, not scores.** The seven dispositions and the pass
  number came from `Carrier`; the choice record in `packages/learner` follows
  the same idea.
- **"A missing control is a gap. A control that lies is a bug."** From `GAPS.md`,
  after two plug-ins shipped three inert parameters.
- **Keeping reversed decisions next to their correction**, rather than tidying
  them away.
- **The learning ladder MTILT follows**: transparent statistics first, a trained
  model only where they cannot reach, compared on the same seeds (MelGen S6, S7).
- **Shared vectors as the contract across languages.** `packages/upi/vectors/upi.json`
  exists because SwiftSerpe needed it.

## Picking it up again

Whichever way the decision goes, these hold:

- **Nothing builds without `enkerli-swift` checked out beside the plug-in repo**
  (`../enkerli-swift`, or `../../enkerli-swift` for MelGen). MelGen's checks
  against the TypeScript also want a suite checkout (mtilt-suite, or a folder still named music-suite) beside it.
- **Xcode's test targets reach almost nothing.** The real check is the
  `verify.sh` script in each repo's `Scripts` folder, run from a terminal on a Mac.
- **The component codes and bundle ids are permanent.** Each repo's
  `verify.sh identity` checks them against every sibling, Swift and JUCE alike.
- **All but SwiftVane and MelGen are unheard.** Any resumption starts with
  someone playing them, and judging by ear is Alex's.
- MelGen's `HANDOFF.md` and each repo's `CLAUDE.md` are the cold-start notes.
