# Consort (plugin)

The [Consort page](../../apps/arranger) as a MIDI-effect plugin: chords,
then a melody, then a sax soli, a barbershop quartet, a choir or
counterlines. Each step offers versions, and your picks teach it a taste.
In a DAW, the version you choose plays as MIDI with the host's transport,
one channel per part, ready for your own instruments.

Consort is built on [DPF](https://github.com/DISTRHO/DPF), by the route
[twirl-dpf](https://github.com/Enkerli/twirl-dpf) proved:

- **Linux:** DPF's own JACK, LV2, CLAP and VST3, with the page in DPF's web view.
- **macOS:** DPF's CLAP, wrapped by [clap-wrapper](https://github.com/free-audio/clap-wrapper) into CLAP,
  VST3 and AUv2 (`aumi`, a MIDI processor), with the page in WKWebView; and
  **Consort.app**, clap-wrapper's standalone around the same CLAP: Consort without a DAW, its MIDI in
  and out picked in its Audio/MIDI settings (or its own virtual port), playing on its own clock.
  It doesn't hear a port it plays to (an IAC bus, or one port of a device), so recording
  from MIDI in never takes in its own playback; listening on one port and playing on
  another works as before.
- **iPad:** the AUv3, inside an app that is also a standalone Consort.

Until 2026-12-07 Consort was a JUCE plug-in (`plugins/arranger`, on
enkerli-juce), and this one was "Consort Next", installed beside it. This one
has taken over its identity, below, and the JUCE build is retired (its code is
in the git history). Consort was called the Arranger before 2026-12: the
folders (`apps/arranger`), the site's URL and the plug-in's identity keep the
old name, so links, saved sessions and installed copies carry over.

## Identity: the JUCE Consort's

| | |
|---|---|
| Name | Consort |
| AU, AUv3 | `aumi` `Arrg` `Enke` (the Arranger's codes) |
| CLAP id | `com.enkerli.arranger` |
| VST3 class id | `ABCDEF019182FAEB456E6B6541727267`, JUCE's for `Enke`/`Arrg` |
| Bundle id (iPad app, Mac bundles) | `com.enkerli.arranger` (the Mac bundles add `.auv2`, `.vst3`, `.clap`) |
| LV2 URI (Linux) | `https://enkerli.com/plugins/Consort` |
| Session | one state, `session`: `{"v":1,"ui":…,"clip":…}`, the JUCE build's JSON |

So a session saved with the JUCE Consort opens with this one, and installing
it replaces the JUCE one. How each format gets there:

- **AU (Mac):** the state stays under JUCE's key, `jucePluginState`
  (clap-wrapper's JUCE dictionary format), read and written there.
- **AUv3 (iPad):** clap-wrapper keeps its own key, `clapState`; a session with
  only JUCE's `jucePluginState` is read from that (`apple/ConsortJuceAUv3.mm`).
- **VST3 (Mac):** JUCE's class id, so hosts find it; JUCE's state is the
  session followed by JUCE's private data, which is dropped.
- **CLAP:** the same id; JUCE's state is the session alone.

What the JUCE build saved is the session itself, which DPF can't read as it
is. `apple/ConsortGlue.cpp` gives it to DPF as DPF's own stream
(`core/JuceSession.hpp`), and DPF's own stream goes through untouched. Checked:
the core tests, the built CLAP in the host test (a JUCE session alone, and
with JUCE's VST3 private data), and the installed AU with a state taken from
the JUCE AU.

Not covered: on **Linux**, DPF's own LV2 and VST3 don't read a JUCE session
(the plug-in is found by its URI and CLAP id, but starts empty), and its VST3
class id is DPF's, not JUCE's. Sessions saved with **Consort Next** (`Arrn`,
`com.enkerli.consort-next`) no longer find a plug-in.

## What the plug-in adds to the page

- **Host playback.** The chosen version (an arrangement, or only the melody
  if no arrangement is chosen) loops with the host's transport. Each part
  has its own MIDI channel: the saxes on 1 to 5, the quartet and the choir
  on 1 to 4, the melody and counterlines on 1 to 3, and the chords under
  it ("chords under it" on the page) on 16. Put an instrument per channel
  after the plugin, or filter by channel on separate tracks.
- **Harmony in the parts** (step 3): *plain* keeps triads as triads and has the
  other parts hold the chord while the melody passes; *jazz* is the sax soli
  sound (added 6ths and 9ths, tensions, approach chords); *auto* is plain for
  a tune opened from ABC and jazz otherwise. Such a tune also gets functional
  chord suggestions (docs/ARRANGING_SPEC.md §3.4).
- **Shape** (step 3, sections and quartets): *Tension* (calmer keeps the parts
  on chord notes, with plain triads on offer; tenser looks for notes outside
  the chord), *Space* (parts resting, where the section allows it),
  *Independence* (parts moving against the melody or staying put) and *Held
  notes* (a part keeps its note, tied). Moving one makes the versions again,
  and under each version its shape in numbers: how much sits outside the
  chord, rests, moves with the melody, and is held (docs/ARRANGING_SPEC.md §2).
- **Your picks, in the suite library.** Each time a pick teaches one of your
  tastes (the first pick from two or more versions), it is also written to the
  suite library folder as a choice log: what was offered, which one you kept,
  and where (the tune, key, metre, texture). It stays on this computer, like
  the tastes, and it is what MTILT, the small local model, learns from beside
  GloriArp's taps (docs/LIBRARY_SPEC.md §7). The page asks the core
  (`enkerliLibrarySave`), which writes a new file in `items/` and never
  replaces one (`core/LibraryMessages.hpp` over
  `packages/library/native/SuiteLibrary.hpp`, shared with GloriArp). The
  core also answers `enkerliLibraryList` and `enkerliLibraryLoad`, for when
  the page reads the folder.
- **Mute and solo.** Each part's name in step 3 has an **M** (mute) and an
  **S** (solo) button. With any part soloed, only the soloed parts are heard;
  otherwise every part but the muted ones. This changes what is heard (the
  page's sound, the plugin's host playback and auditions, MIDI out) and never
  the notes: saved files keep every part. Mutes are kept per texture with the
  settings, so a session brings them back (docs/ARRANGING_SPEC.md §5).
- **Voice leading and edits by chord.** *Voice leading* draws each part's
  move at every chord change on the grids (common tone, step, leap, named
  moves such as 7→3, warnings for parallels and crossings), and says it in
  words underneath. A click on a chord name or a bar selects that chord;
  a second click, Enter, or *Edit* opens a chord-by-chord editor there (the arrows
  move the selection, Escape lets go): change
  a part's note to another degree, a step, a passing note, the note before
  held over, or a rest; every change is listed and can be undone. Edits are
  heard, exported and saved with the session (docs/ARRANGING_SPEC.md §4).
- **Played, not only written** (docs/CONSORT_EXPRESSION.md). With *Played*
  on the page, the notes come with swing, accents, the melody over the
  other parts and microtiming, and each part's channel carries its own pitch
  bend (vibrato, scoops), CC74 and channel pressure. *MIDI out* in Expression
  settings switches to MPE instead: a channel per note (2 to 15, the chords
  still on 16), with the MPE zone and bend range (48) sent to the synth once.
  *As written* sends the notes as before, without controllers.
- **A line from SynthV** (docs/CONSORT_SVP.md). *Bring your own line* takes a
  SynthV Studio project (.svp), such as a take converted from a recording. Consort
  finds its beat, snaps it to the grid and reports the timing error. With *Keep
  the singer's tuning* and *Played*, the melody's channel bends to each note's
  own cents.
- **Tunes from ABC tune books** (docs/CONSORT_ABC.md). Step 1's *Open ABC tunes*
  lists every tune in one or more `.abc` files, to search by title, key, metre,
  rhythm or book, or to take at random. The tune picked becomes the lead sheet:
  its melody, key, metre and chords, or chords suggested when it has none.
- **Auditions follow the host.** Play on a version sends it to the host
  instead of the page's own sound. While the host plays, the audition is
  locked to its beats: the clip's first beat falls on the host's beat 0, so
  a clip (always whole bars) stays on the host's bar lines, and an audition
  started with the host stopped locks to it as soon as the host starts. With
  the host stopped, it plays on the plugin's own clock at the page's tempo,
  so versions can be compared without pressing the DAW's play; or, with
  "Play waits for the host's Play" ticked, it stays silent until the host
  plays. When the host stops, an audition waits for it rather than carrying
  on. The page says which of these it is doing. Stop returns to the chosen
  version.
- **Recording from MIDI in.** "Record from MIDI in" (step 2) takes what you
  play into the plugin's MIDI input. With "chords under it" on, the
  progression loops while you play a line over it and the pass you start
  in is kept. With it off, play the line and its chords together: the
  chords become step 1 (a chord per half bar, as detected). Notes snap to
  sixteenths. Played notes also pass through to the output.
- **The session.** The page's state (chords, key, tempo, section, the
  chosen line and arrangement, the settings and setups, and the four tastes) is saved in the DAW
  session, and so is the chosen clip, which plays with the editor closed.
  The tastes in a session replace the ones on the device when it opens,
  since they are what that song was arranged with.
- **Lead sheets in MusicXML.** "Open a lead sheet (MusicXML)" (step 1) takes a
  `.musicxml`, `.xml` or `.mxl` (Synthesizer V, MuseScore, OpenEWLD): its melody
  becomes step 2's and is voiced at once, its chord symbols step 1's, where the
  file puts them, with its key, time signature, tempo and pickup. The bars show
  as text; edited, their chords are spread evenly in each bar, still after the
  pickup. A `.mxl` is unzipped in the page (`inflateRaw` from `@enkerli/musicxml`).
  What the reader set aside (da capo jumps, crowded chord symbols) is listed
  under the bars. In a browser, a file dropped on the page opens too.
- **Files.** Every generated thing saves as MIDI as soon as it's made (the
  chords, each chord suggestion, each melody, each arrangement), and each
  arrangement also as a score (MusicXML: a part per voice, saxes in their
  written keys, the chord symbols over the lead); the chosen melody and the
  chords save as a lead sheet. "Download all" saves all of them, the tastes and the settings as one zip.
  Names say when, what, the key and the tempo:
  `Consort 2026-12-05 1432 - Five saxes v2 - Bb major, 132 bpm.mid`. They go
  through the host's native dialogs (a plugin WebView can't download): a
  save dialog on the Mac, the share sheet on the iPad.
- **Settings and setups.** The melody's form, density, chromatic approaches
  and range; for a section, the voicings it may use, which saxes play, each
  part's comfortable range, how far apart low notes stay, and how much
  smoothness, comfortable ranges and low crowding weigh; for lines, how many
  and where. Named setups keep them (with the section, chords under it,
  tuning and harmony style) on the device and in the session.
- While the host plays, the page takes the host's tempo.

## In a host

**In Bitwig Studio**, the CLAP is a note effect: put it on an instrument
track before the instrument. It sends each part on its own channel (the
saxes on 1 to 5), so one instrument hears them all at once; for a sound per
part, give each part a track that receives Consort's notes and keeps
only that part's channel. (Not yet tried in Bitwig.)

## Layout

| Folder | What |
|---|---|
| `core/` | Framework-free and real-time-safe: `ClipScheduler.hpp` (the clip player), `ExpressionLane.hpp` (CC, pitch bend, the MPE setup), `HostTime.hpp` (the host's position in quarter notes, per format), `Json.hpp`, `ConsortCore.hpp` (what the JUCE processor and editor did: the page's messages, clocks, capture, the session) and `JuceSession.hpp` (a JUCE build's saved state, for DPF) |
| `plugins/Consort/` | The DPF plugin: `ConsortPlugin.cpp` (a thin shell around the core), the page (`ConsortPage.hpp` on Linux, `ConsortPageApple.mm` on Apple), the Linux UI |
| `WebUI/` | The page: `build.mjs` builds `apps/arranger` into one file, `index.html`, committed |
| `Resources/` | The icon |
| `apple/` | CMake for macOS and the iPad (clap-wrapper), the glue's settings (`ConsortGlue.cpp`, on [enkerli-dpf](../enkerli-dpf)'s shared glue), and what reads JUCE sessions |
| `tests/` | Core tests, and a minimal CLAP host that loads the built plugin |
| `docs/` | `AUDIT.md` (what the G0 audit read and found), `RISKS.md` |

DPF is a submodule at Twirl's pin (`1fb9d035`). The fixes it needs until
they're upstream, the Apple glue, the CLAP entry and the iPad's scene delegate
are shared with Twirl and GloriArp in [`../enkerli-dpf`](../enkerli-dpf);
`make patch` applies the fixes.

## Build and test

```sh
git submodule update --init --recursive plugins/consort-dpf/dpf
cd plugins/consort-dpf
```

**Linux:**

```sh
make           # bin/: Consort (JACK), Consort.lv2, .clap, .vst3
make test      # the core tests (plain, ASan/UBSan, TSan), then the built CLAP in a minimal host
make install   # ~/.lv2, ~/.clap, ~/.vst3
```

**macOS:**

```sh
apple/build.sh             # build, and install into ~/Library/Audio/Plug-Ins
apple/build.sh --no-install
make test-core
make -C tests clap CLAP="../build-mac/Consort.clap/Contents/MacOS/Consort"
auval -v aumi Arrg Enke
```

**iPad:**

```sh
IOS_TEAM=<team> IPAD=<device> apple/build.sh --ios
```

The page is built in on Apple platforms and copied into each bundle on Linux. When `apps/arranger`
changes, rebuild it first with `node WebUI/build.mjs` (below). enkerli-juce's `tools/suite-build consort`
does both, and `tools/mac-install consort` installs what is built.

CI (`.github/workflows/consort-dpf.yml`) builds Linux and macOS and runs the tests on both.

## What's checked, and what isn't

Checked:

- The core: 5,157 scheduler checks and 106 core checks, plain and under ASan/UBSan and TSan. The core
  checks cover every JUCE ProcessorTests case, the page's messages, the session format, a JUCE
  session, a damaged session, and the audio thread not allocating.
- The built Mac CLAP in a minimal host: 2,113 checks. These cover the session restored with the window
  closed, a JUCE session, 4/4 and 6/8, starting mid-bar, stopping, and MIDI passing through.
- `auval` passes for the AU, and finds its Cocoa UI.
- The installed AU reads a state taken from the JUCE AU, and its own saves reopen.

Not yet checked:

- A real session from a DAW (Logic, Bitwig, AUM), saved with the JUCE build and opened with this one.
- The page inside a real host's window, and Logic and Bitwig.
- The iPad build on an iPad, and a JUCE session in AUM (it compiles, unsigned).
- Linux in a real host (CI builds and tests it, without a host).

Headless generation (QuickJS, `packages/consort-engine`) isn't in the plugin yet. As in the JUCE build,
the page generates, and the plugin plays and keeps what the page chose.

## The page

`WebUI/index.html` is the page, built into one file and committed, so the
plugin builds without node. After changing `apps/arranger`, regenerate it:

```bash
node WebUI/build.mjs            # from plugins/consort-dpf: finds ../../apps/arranger, or pass its path, or set MUSIC_SUITE
```

The `tests` workflow rebuilds it and fails when the committed file differs (apart from its build-time stamp),
so a change to the page can't leave the plugin behind. That happened once: until 2026-12-05 the JUCE build carried
the page as it was when it was first built, without the tuning preview or chord suggestions.

It builds the app with Vite, turns the script into a classic one, inlines
the CSS and fonts, and then renders the file as a check: in a real
WKWebView on macOS (enkerli-juce's `tools/webview-smoke.swift`), in headless
Chromium elsewhere when Playwright is installed.

## The bridge

The page talks to the plugin through `apps/arranger/src/bridge.js` (a copy
of enkerli-juce's `web/enkerli-bridge.js`). Besides the suite's common
events (`uiReady`, `state`, `enkerliSetClip`, `enkerliClearClip`,
`enkerliState`, `enkerliSaveFile`, `enkerliOpenFile`, `fileOpened`,
`transport`, `runtime`), Consort uses:

| Event | Direction | Payload | What it does |
|---|---|---|---|
| `enkerliSetClip` | page → plugin | `{ notes, lengthBeats, loop, keep, events?, setup? }` | `keep: true` marks the chosen version, which the session saves; auditions send `keep: false`. `events`: `[[beat, status, data1, data2], …]`, the expression (bend, CC74, pressure), played ahead of the notes at the same beat; `setup`: `[[status, data1, data2], …]`, sent once when it changes (MPE zone, bend ranges) |
| `consortAudition` | page → plugin | `{ on, bpm }` | An audition starts or stops: with the host while it plays, else on the plugin's own clock (or waiting, below) |
| `consortWaitForHost` | page → plugin | `{ on }` | Auditions wait for the host's Play instead of running on the plugin's own clock |
| `consortFreeRun` | page → plugin | `{ on, bpm }` | Run without the host's transport (recording over the chords) |
| `consortRecord` | page → plugin | `{ on, bpm }` | A recording starts: the plugin's own clock restarts at beat 0 |
| `transport` | plugin → page | `{ bpm, playing, beat, audition }` | 10 times a second; `audition` is `off`, `host`, `free` or `waiting` |
| `consortCapture` | plugin → page | `{ events: [{ beat, note, velocity, on }] }` | Notes from MIDI in, 10 times a second; beats are the host's PPQ while it plays |
| `state` | plugin → page | the page's saved state, or `null` | Sent in answer to `uiReady`, always, so the page knows when it may start sending |

The saved state is JSON: `{ "v": 1, "ui": <the page's state>, "clip": <the kept clip> }`.
