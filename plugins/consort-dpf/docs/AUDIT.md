# Source audit and first findings (S0/E0 start)

*2026-12-06. Refactor brief §12.1. Everything below was read or run, not assumed; what wasn't run is marked.*

## Pinned sources

| Source | Commit | Date |
|---|---|---|
| music-suite `main` | `cf3e946` | 2026-12-06 |
| twirl-dpf `main` | `3a53047` | 2026-12-05 |
| DPF (Twirl's pin, `develop`) | `1fb9d03` | 2026-10-25 |
| clap-wrapper `main` (0.18.0) | `c3a2531` | 2026-11-19 |
| enkerli-juce `main` | `7143cf0` | — |
| quickjs-ng `master` | `6ec2310` | — |

## The bridge (brief §4): confirmed, with one gap

The message list in the brief matches `PluginEditor.h` and the page, and is now data:
`apps/arranger/src/bridge-contract.js` (with a checker and tests).

- **Gap fixed:** the page decided it was in a plugin with `bridge.kind === "juce"` (App.jsx:55). Under any
  other shell every plugin feature would have switched off silently. Now `bridge.inPlugin`; the DPF
  backend sets it. That is the page's only change.
- **DPF wire:** the shell injects `window.__ENKERLI__ = { post(string) }` before the page loads;
  page → shell is `"enkerli " + JSON.stringify({id, payload})`; shell → page evaluates
  `window.__ENKERLI__.receive(id, payload)`. Same ids and payloads as JUCE. Twirl's shells already
  inject a raw `postMessage` on Linux (DPF) and Apple (WKWebView), so the C++ side is a string parse.

## Three channel conventions, all kept

| Where | Convention |
|---|---|
| Page clip `notes[].channel` | 1–16 |
| Page clip `events`, `setup` | raw status bytes: channel 0–15 in the low nibble |
| Engine `Part.channel` and `@enkerli/midi` | 0–15 |

The contract checker rejects a 0-based note channel and velocity 0 (a note-off in disguise). The
shell converts notes once (`ClipNote::fromPage`).

## The scheduler port (`core/ClipScheduler.hpp`)

The JUCE `MidiClipScheduler`'s behaviour is kept. Four issues found and fixed in the port:

1. `active.push_back` could allocate on the audio thread; now a fixed array.
2. A replaced clip was freed on the audio thread (`current = std::move(next)`); now handed back
   to the non-real-time side (`reclaim()`).
3. `std::atomic_*` on `shared_ptr` isn't lock-free in libstdc++; now a raw-pointer exchange.
4. A note shorter than a block got its note-off a block late.

Two more, found while porting:

5. An older note's note-off could cut a newer note on the same pitch and channel inside one block.
   Now: the new note retriggers it, ending the old one where it should.
6. DPF's `writeMidiEvent` doesn't sort (JUCE's `MidiBuffer` did); events now leave sorted by frame,
   offs before expression before ons.

Tests: 5,203 checks, plain, with ASan/UBSan and with TSan (clips swapped from another thread
during 20 s of playback); zero allocations in `process()`.

## DPF time positions: the format matters

DPF gives bar/beat/tick, not a quarter-note position, and **its CLAP wrapper counts CLAP's
quarter notes as beats of the time signature's denominator** (`DistrhoPluginCLAP.cpp` ~953).
VST3, LV2 and JACK give real beat-unit beats. So in 6/8:

- `beats × 4 / beatType` is right for VST3/LV2/JACK and wrong (×0.5) for CLAP;
- plain beats are right for CLAP and wrong for the others.

`core/HostTime.hpp` takes the convention; the plugin asks `getPluginFormatName()` at run time
(DPF compiles the plugin's source once, so an `#if` per format can't work). On Apple, clap-wrapper's
AU and VST3 go through DPF's CLAP, so "CLAP" is right there too. The CLAP host test plays 6/8 and
fails with the naive formula (checked by forcing it).

Twirl computes `beat` without the `4 / beatType` scaling (TwirlPlugin.cpp:500): right under CLAP,
off in compound meters under LV2/VST3/JACK. Small fix for Twirl; candidate upstream fix for DPF.

## Gate G0, Linux half

`bin/consort-next.{lv2,clap,vst3}` and the JACK app build with no warnings from the plugin code.
The LV2 is `lv2:MIDIPlugin` with `time:Position`; the CLAP declares `note-effect` (clap-wrapper
maps that to AU `aumi`, and handles a note effect with no audio buses in both AUv2 and AUv3:
`wrapasauv2.cpp:2891`, `auv3_audiounit.mm:1842`).

`tests/clap_host_test.cpp` loads the real `.clap` as a host would: 2,527 checks pass for 4/4 at 120,
stop, 6/8 at 90, a start mid-bar, no transport with free run (the iPad-app case), and MIDI passing
through in order.

**Not run here:** LV2, VST3 and JACK in real hosts (no LV2 host or JACK server in this workspace);
Bitwig, Carla, Ardour, Reaper; anything on macOS or the iPad, including `auval` and Logic. The Apple
half of G0 needs a Mac.

## The engine contract: E0

`packages/consort-engine` (music-suite): `generate(request) → result`, JSON in and out, wrapping
`arrangeVersions` and `counterVersions` unchanged. Request fixtures for sax soli, SATB,
barbershop and two counterlines are built from the engine's own section definitions.

- **T01 baseline holds:** same notes, leans and costs as calling the kernels directly.
- **A finding for the validator:** with every SATB full range set to an impossible `[20, 21]`, the
  kernel returned "ok" with one version: the lead alone (fallback, `candidates.ts:550`),
  octave-moved to 21–29, outside the range it was told is hard. The page would have offered it.
  E0 now runs the first slice of the independent validator on every version (notes inside each
  part's full range) and withholds what fails: `searchExhausted` with the reason, never a bad version.
- A recipe is answered `unsupportedRule` until E1, never ignored.

## D09 preview: one engine, two runtimes

The engine bundles to one 132 KB script with no clock, randomness, browser or Node APIs (the
bundle script fails the build otherwise). In quickjs-ng the four fixtures give **byte-identical**
canonical results to Node:

| Fixture | Node | QuickJS | |
|---|---:|---:|---:|
| barbershop | 30 ms | 50 ms | ×1.7 |
| counter-two-lines | 477 ms | 1,942 ms | ×4.1 |
| satb | 86 ms | 247 ms | ×2.9 |
| sax-soli | 18 ms | 41 ms | ×2.3 |

x86-64 cloud workspace, one run, Node timings include JIT warm-up order effects. **Not a Pi 5
measurement.** Counterlines (beam search) are the slow case: four bars already take about 2 s in
QuickJS here. That's the kernel to watch at G2.
