# Consort (plugin)

Consort was called the Arranger until 2026-12. The folders (`apps/arranger`,
`plugins/arranger`), the site's URL and the plugin's identity keep the old
name, so links, saved sessions and installed copies carry over.

The [Consort page](../../apps/arranger) as a MIDI-effect plugin: chords,
then a melody, then a sax soli, a barbershop quartet, a choir or
counterlines. Each step offers versions, and your picks teach it a taste.
In a DAW, the version you choose plays as MIDI with the host's transport,
one channel per part, ready for your own instruments.

| | |
|---|---|
| Type | MIDI effect (`aumi`), manufacturer `Enke`, plugin code `Arrg`, bundle id `com.enkerli.arranger` (all kept from the Arranger) |
| Formats | macOS: AU, VST3, CLAP, Standalone · iPadOS: AUv3 (and its Standalone) · Linux: VST3, LV2, CLAP, Standalone · Windows: VST3, CLAP, Standalone (from enkerli-juce's MIDI-effect archetype) |
| Engine | `@enkerli/melody` and `@enkerli/arrange`, running in the page (docs/ARRANGE.md) |
| Built on | [enkerli-juce](https://github.com/Enkerli/enkerli-juce): `EnkerliPlugin.cmake`, `BridgedWebView`, `MidiClipScheduler`, `TransportSnapshot`, `FileExport`/`FileImport` |

## What the plugin adds to the page

- **Host playback.** The chosen version (an arrangement, or only the melody
  if no arrangement is chosen) loops with the host's transport. Each part
  has its own MIDI channel: the saxes on 1 to 5, the quartet and the choir
  on 1 to 4, the melody and counterlines on 1 to 3, and the chords under
  it ("chords under it" on the page) on 16. Put an instrument per channel
  after the plugin, or filter by channel on separate tracks.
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

## Building

It is a normal enkerli-juce plugin, kept in the monorepo beside the app it
embeds for now. It is laid out to become its own repo (with `enkerli-juce`
as a submodule) without changes.

```bash
# From this directory. enkerli-juce is found from -DENKERLI_JUCE_PATH,
# $ENKERLI_JUCE_PATH, ./enkerli-juce, or a checkout beside music-suite
# (the suite's sibling layout, BUILD.md §4.0); else it is fetched.
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

JUCE is resolved by enkerli-juce as usual (`$JUCE_PATH`, a local `JUCE/`,
`/Applications/JUCE`, else a download of 8.0.13). On Linux, the LV2 and
VST3 steps run the plugin after linking and need a display: build from a
desktop session, or wrap the build in `xvfb-run -a`. The web view on Linux
needs `libwebkit2gtk-4.1-dev` (and `libgtk-3-dev`).
`-DENKERLI_INSTALL_PLUGINS=OFF` keeps a branch build out of the shared
plug-in folders.

### Trying it without building

Each push that touches `plugins/arranger` builds it for every platform
(`.github/workflows/arranger-plugin.yml`, through enkerli-juce's shared
workflow). On the workflow's run page on GitHub, each platform's build is a
download: `music-suite-macOS` holds `Consort.component` (AU),
`Consort.vst3`, `Consort.clap` and `Consort.app`. (An older `Arranger.*` in
the plug-in folders is the same plugin under its old name: remove it, or
hosts see two with the same code.)

On a Mac, put the AU in `~/Library/Audio/Plug-Ins/Components/`, the VST3 in
`~/Library/Audio/Plug-Ins/VST3/` and the CLAP in
`~/Library/Audio/Plug-Ins/CLAP/`. Two things the download loses must be put
back, or the host won't load them: GitHub's downloads drop the executable
bit, and macOS quarantines unnotarized files.

```bash
cd ~/Library/Audio/Plug-Ins
chmod +x Components/Consort.component/Contents/MacOS/* VST3/Consort.vst3/Contents/MacOS/* CLAP/Consort.clap/Contents/MacOS/*
xattr -dr com.apple.quarantine Components/Consort.component VST3/Consort.vst3 CLAP/Consort.clap
```

**In Bitwig Studio**, the CLAP is a note effect: put it on an instrument
track before the instrument. It sends each part on its own channel (the
saxes on 1 to 5), so one instrument hears them all at once; for a sound per
part, give each part a track that receives Consort's notes and keeps
only that part's channel. (Not yet tried in Bitwig.)

The iPadOS build (`music-suite-iOS`) is unsigned: it proves the AUv3
builds, but an iPad won't install it. To put it on an iPad, generate an
Xcode project on a Mac (`cmake -S . -B build-ios -G Xcode
-DCMAKE_SYSTEM_NAME=iOS`), choose your team for the Standalone and AUv3
targets, and run the Standalone on the iPad.

### The web UI

`WebUI/index.html` is the page, built into one file and committed, so the
plugin builds without node. After changing `apps/arranger`, regenerate it:

```bash
node WebUI/build.mjs            # finds ../../apps/arranger, or pass its path, or set MUSIC_SUITE
```

The `tests` workflow rebuilds it and fails when the committed file differs (apart from its build-time stamp),
so a change to the page can't leave the plugin behind. That happened once: until 2026-12-05 the plugin carried
the page as it was when the plugin was first built, without the tuning preview or chord suggestions.

It builds the app with Vite, turns the script into a classic one, inlines
the CSS and fonts, and then renders the file as a check: in a real
WKWebView on macOS (enkerli-juce's `tools/webview-smoke.swift`), in headless
Chromium elsewhere when Playwright is installed. The page shows a small
badge with the time the bundle and the binary were built; a ⚠ there means
the bundle is newer than the binary.

### Headless tests

```bash
cmake -S . -B build -DCONSORT_BUILD_TESTS=ON
cmake --build build --target ConsortProcessorTests
./build/ConsortProcessorTests_artefacts/Release/ConsortProcessorTests   # path varies by generator/config
```

They check the processor without a page or a DAW: each part on its own
channel, expression events ahead of their notes and in time with the host, the setup sent once, free-running playback, an audition leaving the kept clip alone,
an audition on its own clock locking to the host's beats when it starts
(bar-aligned), waiting for the host when it stops, and waiting for its Play
when asked,
the session restoring and playing with the editor closed, and captured
notes carrying the host's beat (or the recording's own clock when the host
is stopped).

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

## What hasn't been tried

First run on Linux (Debug, under a virtual display): the page loads in
JUCE's web view, a melody chosen there reaches the processor's saved clip,
and the standalone restores it on relaunch. Since 2026-12-05 it is built and
installed on a Mac (AU, VST3, CLAP; auval passes) and an iPad (AUv3), where
the first tests asked for what Consort now does: auditions following the
host, saving at every step, names that say what a file is, more settings
and setups, an icon. Host sync is checked by the processor tests, not yet
in each DAW. It has not been put through pluginval. Recording from MIDI in has been tested with simulated events in
the page and with the processor tests, not with a played instrument.
