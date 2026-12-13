# Moving the plugins to DPF: a study

*Written 2026-12-06, from the code on disk that day, after Twirl became a plugin on macOS and the iPad
through DPF and clap-wrapper (2026-12-05). Research only: nothing is ported here. It follows
[JUCE_INDEPENDENCE.md](JUCE_INDEPENDENCE.md) (2026-07-01) and the "Exploring a move from JUCE to DPF" item
in [PLAN_2026-12.md](PLAN_2026-12.md).*

## In short

- **The route works.** Twirl (`twirl-dpf`) is DPF's CLAP, built without DPF's UI on Apple platforms, with a
  WKWebView of our own as its panel, wrapped by clap-wrapper 0.18 into CLAP, VST3 and AUv2 on macOS (auval
  passes) and an AUv3 inside a standalone app on the iPad. On Linux, DPF makes LV2, CLAP, VST3 and a JACK
  app with its own web view.
- **Most of the suite is easy to move.** Seven of the eleven plugins are web pages in a thin JUCE shell
  (250 to 700 lines) plus a framework-free core. What they take from JUCE is mostly enkerli-juce: the
  web-view bridge, the clip scheduler, the transport snapshot, file import and export. Port those once and
  each of these plugins is days of work, not weeks.
- **Three are not.** Vane (with Cushion and Frankensax), Serpe and, to a lesser degree, DrawnQurve lean on
  JUCE itself: the MPE synthesiser, `juce::dsp` convolution and FFT, audio files, `juce::String` through
  the engine, dozens of parameters in `AudioProcessorValueTreeState`. Leave them on JUCE until the small
  ones have shipped.
- **First tries: Flue, then Progression Studio.** Flue's core is already C, it has no documented Linux build
  today (a DPF build gives it LV2 and MODEP), and its shell is small. Progression Studio then builds the shared
  web-shell layer that five other plugins need.
- **A shared `enkerli-dpf` is worth it**, grown out of Twirl's `apple/` folder and Flue's port, not designed
  ahead of them.

## 1. Per plugin

Lines are the plugin's own C++/Objective-C/C in `Source/` (and `core/`), not counting JUCE, tests, tools,
the web UI or build trees. "Shell" is the part that touches JUCE.

| Plugin | Repo | Lines | Kind | What it takes from JUCE | DPF port |
|---|---|---:|---|---|---|
| **Flue** | `Flue` | 1,380 (C core 400) | MIDI effect | `BridgedWebView`, `FileExport`, JSON state, a timer; SysEx passes through | **Small.** `core/wind.c` and `FlueEngine.h` have no JUCE. |
| **Progression Studio** | `progression-studio-plugin` | 240 | MIDI effect | `BridgedWebView`, `MidiClipScheduler`, `TransportSnapshot`, `MidiInputCollector`, `FileImport`/`FileExport`, `FileChooser`, JSON state | **Small**, once enkerli-dpf has those pieces. |
| **MIDIcurator** | `midicurator-plugin` | 250 | MIDI effect | as Progression Studio, without the input collector | **Small**, same. May merge with Consort (PLAN_2026-12): port Consort instead. |
| **Suite Workspace** | `workspace-plugin` | 460 | MIDI effect | as above, plus its own `LiveNoteScheduler` and `MidiInCollector` | **Small.** |
| **Consort** (done: `plugins/consort-dpf` took over its identity on 2026-12-07) | `music-suite/plugins/arranger` (retired) | 670 | MIDI effect | `BridgedWebView`, `MidiClipScheduler`, `TransportSnapshot`, files, JSON state (the page's state and the kept clip), `ExpressionLane` (bend, CC74, pressure per channel: section or MPE output) | **Small to medium.** MPE *output* is plain channel messages, nothing JUCE-specific. Wait until the expression work settles. |
| **PitchFold** | `PitchFold` | 1,980 | MIDI effect | its own `WebBrowserComponent` editor (not `BridgedWebView`), 19 parameters in `AudioProcessorValueTreeState`, `ApplicationProperties`, direct and virtual MIDI outputs in the standalone | **Medium.** The quantizer and PCS engine have no JUCE. |
| **DrawnQurve** | `DrawnQurve` | 12,850 | MIDI effect | 32 parameters in APVTS, a virtual MIDI port in the standalone, `ApplicationProperties`; the web editor (`WebCurveEditor`) is the one in use, but a 5,700-line native JUCE editor is still in the tree | **Medium**, after deleting the native editor. The gesture engine uses only `jlimit`, `Random`, `MidiMessage`. |
| **RND Companion** | `rnd-companion` | 3,240 | MIDI effect + probe | `BridgedWebView`, SysEx both ways, and **MIDI devices opened from inside the plugin** (`juce::MidiInput/MidiOutput::openDevice`), the "direct port" that Logic and Bitwig need | **Medium to hard.** DPF has no MIDI-device API: needs RtMidi or CoreMIDI in the plugin, and on the iPad from inside an AUv3. The protocol codec has no JUCE. No documented Linux build today. |
| **Serpe** | `rhythm_pattern_explorer` | 17,170 | MIDI effect | 28 parameters in APVTS, `ValueTree` presets (`PresetManager`), and `juce::String` all through the engine (about 300 uses in `Source/Core`); its web editor is already split out (`EditorFactory.cpp`) | **Hard.** First make `Source/Core` free of `juce::String`, the way `vane-dsp.cpp` freed Vane's voice. |
| **Vane** (and VaneFX) | `Vane` | 12,600 + WindCore 1,700 | instrument (and effect) | `MPESynthesiser` and its voices, `juce::dsp::Convolution` and `FFT`, WAV writing (Takes) and reading, `SmoothedValue`, about 116 parameters, presets and profiles as `juce::File`, MTS-ESP, **audio input** (voice following, with microphone permission on the iPad), a headless LV2 for MODEP (`VANE_LINUX_HEADLESS`, `modgui/`) | **Hard.** The voice itself is light on JUCE (it already builds to WASM against a small stub); the synthesiser around it, the convolution and the files are not. |
| **Cushion** | `Vane/Cushion` | core 11,280 (no JUCE) + plugin 1,960 | effect | `juce::dsp::Convolution` (non-uniform, zero latency), a `juce::Thread` making the room, APVTS (8 parameters), **microphone input in its iPad app** | **Medium.** Needs a zero-latency partitioned convolver (FFTConvolver or similar, MIT) and a microphone in the iPad app, which clap-wrapper's host doesn't give (below). |
| **Frankensax** | public Vane + a private model pack | — | instrument | whatever Vane uses; the pack joins as a CMake `INTERFACE` library through `-DVANE_EXTRA_MODELS_DIR` | **Follows Vane.** Nothing in the pack is tied to JUCE's plugin layer, so it moves when Vane does. |

### What "the shell" means for the thin seven

The thin plugins share one shape, and enkerli-juce holds most of it (921 lines):

| enkerli-juce piece | What it does | Without JUCE |
|---|---|---|
| `EnkerliWebView.h` (`BridgedWebView`) | The page from embedded bytes, events both ways through `window.__JUCE__` | On Apple: Twirl's `TwirlPageApple.mm` (WKWebView, `WKScriptMessageHandler`). On Linux: DPF's web view (out of process, with Twirl's four patches). Windows: untried. |
| `web/enkerli-bridge.js` | The page's one view of its shell: `send(id, payload)`, `on(id, cb)` | A third backend beside `juce` and `webmidi`: the same contract over `webkit.messageHandlers` (Apple) and DPF's injected functions (Linux). **The pages don't change.** |
| `MidiClipScheduler.h` | Plays a beat-positioned clip in time with the host, or on its own clock | Plain C++ already, apart from `juce::MidiBuffer`; write events into DPF's `writeMidiEvent` instead. |
| `TransportSnapshot.h` | The host's tempo, position and playing state | DPF's `TimePosition` (`DISTRHO_PLUGIN_WANT_TIMEPOS`). |
| `MidiInputCollector.h` | Incoming notes to the page | A lock-free queue on DPF's `run()` MIDI events. |
| `FileExport.mm`, `FileImport.mm` | Save dialog, share sheet, document picker | The iPad half is already UIKit; the macOS half needs `NSSavePanel`/`NSOpenPanel` in place of `juce::FileChooser`; Linux needs a GTK or portal dialog. |
| `RuntimeInfo.h` | Which host, which format, standalone or not | From clap-wrapper's host info, and the bundle check Twirl uses for its iPad app. |
| `cmake/EnkerliPlugin.cmake` | `enkerli_add_midi_effect_plugin`, `enkerli_add_instrument_plugin`: formats per OS, codes, iPad orientations and background audio, the Logic plist fix | `enkerli_dpf_plugin()`: DPF's CLAP plus `make_clapfirst_plugins` and the iPad app (Twirl's `apple/CMakeLists.txt`, generalised). |

State is already simple in these seven: the page's JSON, kept by the shell and given back on load. That
maps straight onto DPF's state (`DISTRHO_PLUGIN_WANT_STATE`, `WANT_FULL_STATE`), as Twirl does.

## 2. What we gain, what we lose

### Gains

- **Licence.** JUCE 8 is AGPLv3 or a paid licence. DPF is ISC, clap-wrapper and the CLAP SDK are MIT, and
  the VST3 SDK is MIT since VST 3.8. The suite's own code is public domain, so AGPL is met today, but:
  - the binaries can never be anything but AGPL while JUCE is linked;
  - **Frankensax** is public Vane plus a private pack. A Frankensax binary given to anyone (a tester, a
    performer) is an AGPL work whose source, private pack included, must be offered to them, unless a
    JUCE licence is bought. With DPF and clap-wrapper that question goes away.
- **Size.** Twirl's AU is **1.1 MB** (its CLAP 0.76 MB, VST3 1.4 MB), with a 560 KB page and a whole
  synthesiser built in. MIDIcurator's AU is **9.2 MB**, with a 630 KB page and 250 lines of its own code:
  nearly all of the rest is JUCE. (Both arm64 only, measured in `~/Library/Audio/Plug-Ins`.)
- **LV2, Linux, the Pi and MOD.** LV2 is DPF's first format, and MOD's own plugins are DPF. Headless LV2s
  (no UI at all, controls from the ports) are the normal case, which is what MODEP wants for Vane, Cushion
  and possibly Consort. Flue and RND Companion have no documented Linux build today (suite-build refuses them on Linux).
- **CLAP first.** Today CLAP comes from clap-juce-extensions, a third party to JUCE. Here CLAP is the
  plugin, and every other format is made from it: one plugin, one set of host behaviours to debug. CLAP's
  note expressions and MPE dialect are there for Consort's MPE output and Vane's MPE input.
- **Builds.** DPF is a few source files in the plugin's own build; JUCE compiles its modules per build tree.
  On disk: DPF 15 MB against JUCE's checkout plus about 165 MB per JUCE build tree (MIDIcurator's). Build
  times weren't measured for this note: time Flue both ways in stage 1. Small, fast builds matter most on
  a Pi.

### Losses

- **JUCE's AUv3 polish.** JUCE's AUv3 and standalone have years of fixes we rely on: background audio, all
  four orientations, the microphone permission text, Bluetooth MIDI, its own standalone audio and MIDI
  settings. clap-wrapper's iPad host is younger: Twirl needed a scene delegate, and its audio session is
  playback only (no input).
- **The web view.** JUCE gives one web view on every platform (WKWebView, WebView2, WebKitGTK) with a
  resource provider and native functions. With DPF we own it: our WKWebView on Apple, DPF's web view on
  Linux (out of process, and Twirl needed four patches to DPF to make it behave in Bitwig and Carla).
- **Windows.** Every JUCE plugin builds on Windows in enkerli-juce's CI, with WebView2. DPF builds for
  Windows, and clap-wrapper's standalone has WASAPI, but nobody has tried the suite's web view there. Until
  someone does, a DPF port is a Windows regression.
- **auval: not lost.** clap-wrapper's AUv2 passes auval (Twirl, 2026-12-05), and pluginval runs on the
  VST3 and AU whatever made them. The loss is JUCE's track record across Logic, GarageBand, AUM and Loopy,
  which we would earn again host by host.
- **JUCE's classes.** For the heavy three: `MPESynthesiser`, `juce::dsp::Convolution` and `FFT`, audio
  file reading and writing, `AudioProcessorValueTreeState` (parameters, smoothing, attachments),
  `ApplicationProperties`, MIDI devices, and `juce::String`, `var` and `JSON` throughout. Each has a small
  permissive replacement (pffft or KissFFT, FFTConvolver, dr_wav, RtMidi, a JSON library), but each is work
  and a new source of bugs.
- **Old sessions.** Hosts identify an AU by its codes and a CLAP by its id, so a DPF build can keep both.
  But a VST3 is found by a class ID that JUCE derives one way and clap-wrapper another, and JUCE wraps its
  AU and VST3 state in its own container. A project saved with the JUCE build may not find, or may not
  restore, the DPF build. Check this per format before replacing a released plugin.

## 3. Gaps the Twirl route showed

| Gap | What happened | What to do |
|---|---|---|
| **No musical context in the iPad app** | clap-wrapper's iPad host has no tempo, no transport, no Link: Twirl, following the host by default, waited for a Play that never came. Twirl now tells its page it runs in its own app (the main bundle is `com.enkerli.twirl`), and the page keeps its own clock. The host's audio session is also playback only, so **no microphone** in the app. | In enkerli-dpf: a "standalone" flag for every page, and the scheduler's own clock when there's no host transport (enkerli-juce's `MidiClipScheduler` already does this). For Cushion and Vane's voice input, the iPad app needs a play-and-record session: a patch to clap-wrapper's `IOSHostAppDelegate`, or our own host app. Ableton Link is a later question. |
| **The AUv3 factory class name** | clap-wrapper makes an Objective-C class name for the AUv3 and computes it twice, once for the extension and once for the app that loads it in process, in two CMake files. Changing the iPad bundle ID broke Twirl's app this way. In 0.18 the name is a hash of the manufacturer and subtype codes. | Never change a plugin's identity in an existing build tree; build fresh after any change of ID or codes. enkerli-dpf should take the identity in one place, and suite-build's `--fresh` should be the rule for the iPad. Worth an upstream fix: compute the name once. |
| **The scene lifecycle** | iPadOS 27 stops an app at launch that hasn't adopted scenes; clap-wrapper 0.18's iPad host has an app delegate only. Twirl adds `TwirlSceneDelegate.m` and a scene manifest in the app's Info.plist. | Move it into enkerli-dpf as is, and offer it upstream to clap-wrapper. |
| **App Groups** | The app and its AUv3 each had their own container, so what Twirl saved in AUM didn't show in the app. Both now have `group.com.enkerli.twirl`, and the first to run copies its folder over once. | One group per plugin, set up by enkerli-dpf (entitlements, and the files folder in the group). The JUCE plugins don't share either today (no `APP_GROUP` anywhere): a DPF port can fix this for them. |
| **Icons** | The AUv3 had no icon until the asset catalog was added to the extension too, with every size hosts ask for (20, 29, 40, 83.5), and a version bump so iPadOS reread them. Even so, Consort, Cushion (JUCE) and Twirl all show a red X in AUM and Loopy Pro for development installs. | Not a DPF cost: the same on JUCE. enkerli-dpf carries the full icon set; try a TestFlight install before more builds (PLAN_2026-12). |
| **Load order** | clap-wrapper reads the CLAP factory from a static constructor, before DPF's own statics are made, which reset what DPF had set up. Twirl calls DPF's `init()` on every use of the factory (`TwirlGlue.cpp`). | Keep this in enkerli-dpf's glue, with its comment. |
| **The page talks to the plugin directly** | Twirl's page belongs to the plugin, not its window, and its messages reach the plugin without the host's UI channel (DPF's direct access). The page's controls don't yet tell the host of parameter changes. | Fine for every format we ship (UI and DSP in one process), but parameter gestures (begin, change, end) must reach the host for automation to record: needed before PitchFold, DrawnQurve or Serpe. |
| **Windows** | Not tried. | Try with Flue in stage 3, before porting anything Windows users have. |

## 4. Recommendation

### Which first, and why

1. **Flue.** The best first port:
   - its core is already portable C (`core/wind.c`), and its engine (`FlueEngine.h`) already has no JUCE;
   - it has no documented Linux build today, and a breath controller into a Pi running MODEP is a real setup: the
     port gains a platform, not just a framework;
   - its state is the page's config, its shell is about 450 lines, it has no host parameters to map;
   - SysEx passing through tests the MIDI path DPF and clap-wrapper both claim to carry;
   - it has no CI yet, so the port can bring CI with it instead of replacing a working one.
2. **Progression Studio.** The pathfinder JUCE_INDEPENDENCE.md picked, for the same reasons: the smallest
   shell, a page proven on devices, little at risk. Unlike Flue it uses the clip scheduler, the transport,
   the input collector, and file import and export, so porting it builds the web-shell half of enkerli-dpf.
   After it, MIDIcurator, Workspace and Consort are mostly a CMake file each.

Not first: Consort (in active development; let the expression work settle), RND Companion (MIDI devices
inside the plugin), PitchFold and DrawnQurve (host parameters and gestures), and Vane, Cushion and Serpe.

### Stages

Each stage ships something and can be the last.

0. **Extract enkerli-dpf from twirl-dpf** (a few days). Move `apple/` (the glue, the WKWebView page, the
   scene delegate, entitlements, icons, `build.sh`) and Twirl's DPF patches into a repo of their own, with
   Twirl as its first user; Twirl must build as before. Add the bridge backend to `enkerli-bridge.js`, so
   a page doesn't know which framework hosts it.
   *Begun 2026-12-13.* [Enkerli/enkerli-dpf](https://github.com/Enkerli/enkerli-dpf), a repository of
   its own, holds the glue, the CLAP entry, the scene delegate, the page embedding and the DPF patches.
   It started here as a folder and is now a submodule at the same path,
   [`plugins/enkerli-dpf`](../plugins/enkerli-dpf), for Consort and GloriArp, and at `enkerli-dpf` in
   twirl-dpf, so the three build on one copy. Its README says what is not there yet.
1. **Flue on DPF, beside Flue on JUCE** (about a week). Under a test identity (another name, codes and
   bundle ID, as Vane's `VANE_PRODUCT_NAME` allows), so both load in one host. LV2 and CLAP on Linux,
   CLAP, VST3 and AUv2 on macOS, the AUv3 on the iPad. Measure size and build time both ways. Run it on a
   Pi 5 with MODEP.
2. **Progression Studio on DPF** (about a week), adding the clip scheduler, transport, input collector and
   file dialogs to enkerli-dpf.
3. **The decision point.** pluginval and auval; Logic, Bitwig, Reaper, Ardour, AUM, Loopy Pro, MODEP; a
   Windows build; and old sessions, per format (§2). If it holds: give Flue and Progression Studio their
   real identities and retire their JUCE builds. If not: keep the DPF builds for Linux and MODEP only,
   which is still a gain.
4. **The rest of the thin ones**: MIDIcurator (or its merge with Consort), Suite Workspace, Consort, then
   PitchFold and DrawnQurve, once parameter gestures reach the host.
5. **Maybe never: Vane, Cushion, Serpe.** Their JUCE use is in the engine, not just the shell. Two cheaper
   moves first:
   - a **headless DPF LV2 of Vane for MODEP** (no UI, no web view), from the voice that already builds
     without JUCE, with the synthesiser, smoothing and FFT replaced; the plan's headless Vane on a Pi 5
     could start there instead of from JUCE's stale `VANE_LINUX_HEADLESS` build;
   - **Serpe's core free of `juce::String`**, worth doing for its own sake (tests, WASM), whatever the
     framework.

   Frankensax moves when Vane does, and only then does its licence question go away.

### A shared enkerli-dpf

Worth it, because seven plugins would share nearly all of it, as they share enkerli-juce. Grow it from Twirl
and Flue, then Progression Studio, rather than design it first. It would hold:

- **CMake:** `enkerli_dpf_plugin(NAME … CODE … BUNDLE_ID … ARCHETYPE midi_effect|instrument|effect)`, making
  DPF's CLAP, `make_clapfirst_plugins` and the iPad app, with the identity in one place (the factory class
  gap), the scene manifest, the App Group, the icon set and the iPad's lessons from `EnkerliPlugin.cmake`;
- **the glue:** `TwirlGlue.cpp` generalised: DPF's CLAP with a GUI extension added, and the load-order fix;
- **the page:** `TwirlPageApple.mm` generalised (the page from embedded bytes, messages both ways, a
  standalone flag), and on Linux DPF's web view with its patches;
- **the shell pieces**, framework-free: the clip scheduler, transport, input collector, file import and
  export;
- **the bridge:** a backend in `enkerli-bridge.js`;
- **a patch set for clap-wrapper** until upstream takes it: scenes, a play-and-record session, the factory
  class name;
- **CI and suite-build:** a shared workflow (Linux, macOS, an iOS compile; Windows once tried), and a
  `dpf` type in suite-build's manifest alongside today's `script` type for Twirl.

The rule from JUCE_INDEPENDENCE.md still holds: **cores free of any framework, one thin shell per
framework.** Flue's `wind.c`, Twirl's engine, Cushion's core, RND's codec and PitchFold's quantizer already
are; that discipline, more than the choice of framework, is what makes any of this cheap.
