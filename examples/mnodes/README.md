# The music suite in MNodes

[MNodes](https://marionietoworld.com/mnodes/) (Mario Nieto World, 1.2.0, macOS and Windows, VST3/AU/standalone) is a
node-based modular environment. Two of its nodes take code. The **Script** node runs JavaScript between cables: it
receives messages, sends values, CV and MIDI with sample-exact `at` times, and draws its own interface on a Scene. The
**Nucli** node runs a JavaScript-like language every sample. Much of the suite is JavaScript already, so its logic can
move into MNodes almost as it is.

This folder holds the suite's MNodes versions. Each has its source (tested here), the Script or Nucli code built from
it, and a project description that Claude Desktop's MNodes extension turns into a `.mnprt` file.

## How a version gets into MNodes

1. `node examples/mnodes/build.mjs` writes each version's code and `project.json`.
2. In Claude Desktop with the **MNodes extension** (`mnodes-docs.mcpb`, from the
   [Claude + MNodes](https://mnodes-docs.marionietoworld.com/guide/claude.html) page), ask:
   *"Call create_project with check_only true, using this description"*, and paste `project.json`. When it checks
   out, ask again without `check_only`. The extension checks every node, setting and cable against MNodes' own node
   list, compiles any Nucli code with MNodes' compiler, and writes the `.mnprt` to Downloads. Drag it onto MNodes.
3. Without the extension: put a Script node in a project, set **Inputs** 2, **Outputs** 2, **MIDI Outputs** 2,
   **Tick** 60 a second, and point its **File** at `rosette/rosette.js`. MNodes reloads it on every save, so the code
   can be edited in any editor. Wire it as the header of `src/rosette-mnodes.js` says.

The descriptions are checked here against the node list of MNodes 1.2.0 (types, settings, choices and the pins of
every cable). They have not been opened in MNodes itself yet. The extension's check is the next step, and then the
ears.

## Versions, by impact against effort

Impact is what a version adds that MNodes and the suite do not already have. Effort is the work to build it here.

| # | Version | From | Impact | Effort | State |
|---|---|---|---|---|---|
| 1 | **Rosette**: a harmonic phase sequencer | Harmony Bloom's picture, ProgGenie's harmony, MIDIcurator's density and chord naming, Serpe's rule of derived time | high: no MNodes node does harmony-aware polyrhythm | medium | **built (v0)**, tested; to check in MNodes |
| 2 | **ProgGenie Pads**: corpus progressions into MNodes' Chord Palette | ProgGenie (`@enkerli/proggen`) | medium: Chord Palette takes a progression, so ProgGenie's corpus can feed it | low (Rosette's harmony half) | next |
| 3 | **PitchFold**: notes folded into a chosen set | PitchFold | medium | low (one Script, a MIDI effect) | planned |
| 4 | **Vane Horn**: WindCore, the physical wind model, as a Nucli voice | Vane (`WindCore`, its C port in mvane-yard) | high: a breath-driven physical model, played by a wind controller | high (about 400 lines of Nucli) | designed (below) |
| 5 | **Serpe Rhythms**: UPI notation, Euclidean and Barlow patterns | Serpe (`@enkerli/upi`) | high: rhythm as text, with transforms | medium | planned |
| 6 | **Twirl / DrawnQurve**: drawn gestures that loop on the beat | Twirl, DrawnQurve | high on screen | medium to high (Scene drag events, timing derived from the beat) | planned |
| 7 | **PickPCS / Chord Dictionary**: the ring explorers, sounding | PickPCS, Chord Dictionary | low to medium | medium | later |
| - | MIDIcurator | | its lessons only: a Script reads no files, so a clip library does not fit. Its density and chord naming are in Rosette. | | |
| - | Workspace | | MNodes is itself a workspace of tools on cables | | |

## Rosette

Petals turn round a centre and gates sit at fixed angles. A petal passing a gate plays a note.

- **Polyrhythm:** each petal makes `base + i x spread` whole turns per cycle (16 beats). So the polyrhythm comes back
  every cycle, and SPREAD fans the speeds outward, or inward when it is negative.
- **Harmony:** the notes are tones of the chord sounding at that beat. The chord comes from a progression walked
  through ProgGenie's corpus transitions (the 36 commonest chords of each mode and their six likeliest successors,
  pruned at build time from `@enkerli/proggen`'s data). Inner petals play low and outer petals high. The pads on
  MIDI 2 are voice-led, as ProgGenie leads voices.
- **Density:** DENSITY keeps the strongest notes, on strong beats first and then by a roll fixed for each event. Every
  lower density is a subset of a higher one, as MIDIcurator's density variants are.
- **Loop:** LOOP repeats the rolls every cycle.
- **Held notes:** hold two or more notes on the input and they become the chord, named from the suite's dictionary
  (E G C is C/E).
- **Time:** every event is solved from its petal's phase and the transport's beat. Nothing is counted, so ticks of any
  length give the same notes, and a jump in the transport (a loop, a locate) cannot drift anything.
- **Running without a transport:** PLAY runs it on its own clock when no transport plays.

Files: `src/rosette-core.js` (the logic, pure), `src/rosette-mnodes.js` (the Script's callbacks, clock and drawing),
`rosette/rosette.js` and `rosette/project.json` (built), `rosette.test.js` (the core's promises, and the built
Script run against a stand-in for the Script API).

## Vane Horn (designed)

WindCore is per-sample code with a delay line, a few filters and a control rate. That is Nucli's shape:

- the bore is `delay bore(4096)` with `bore.cubic(d)` for its Lagrange read;
- the reed, mouth and flow are `history` values;
- the body's five resonances and the vowel's two are a `function peak(x, ...)` with its own `history z1, z2` (each
  call keeps its own state);
- `control()` runs `if (tick == 0)` once in 16 samples.

The voice sits in a Poly Module, one WindCore per voice:

- `note` and `gate` come from Voice Pitch and Voice Gate;
- `breath` comes from MIDI CC Extract (CC 2, or CC 11, or pressure), as Vane and mvane-yard read wind controllers;
- the character's knobs are params, which become both pins and DAW parameters.

The C port's `make windcore-golden` hash and `make windcore-cmp` give the reference to check a Nucli version against,
by rendering both from the same performance.

## The FM-1

None of this runs on the M-VAVE FM-1. Two things carry over:

- Rosette's core is small, pure and derived from the beat, as mvane-yard's arpeggiator and history are. A C port with
  the pruned table (a few KB) could become a mode of the firmware.
- A Nucli WindCore and the FM-1's C WindCore are the same per-sample program, so a change found in one can be checked
  in the other.
