# Arranger (plugin)

The [Arranger page](../../apps/arranger) as a MIDI-effect plugin: chords,
then a melody, then a sax soli, a barbershop quartet, a choir or
counterlines. Each step offers versions, and your picks teach it a taste.
In a DAW, the version you choose plays as MIDI with the host's transport,
one channel per part, ready for your own instruments.

| | |
|---|---|
| Type | MIDI effect (`aumi`), manufacturer `Enke`, plugin code `Arrg` |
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
- **Auditions.** Play on a version sends it to the host instead of the
  page's own sound. When the host is stopped, the plugin runs on its own
  clock at the page's tempo, so you can compare versions without pressing
  the DAW's play. Stop returns to the chosen version.
- **Recording from MIDI in.** "Record from MIDI in" (step 2) takes what you
  play into the plugin's MIDI input. With "chords under it" on, the
  progression loops while you play a line over it and the pass you start
  in is kept. With it off, play the line and its chords together: the
  chords become step 1 (a chord per half bar, as detected). Notes snap to
  sixteenths. Played notes also pass through to the output.
- **The session.** The page's state (chords, key, tempo, section, the
  chosen line and arrangement, and the three tastes) is saved in the DAW
  session, and so is the chosen clip, which plays with the editor closed.
  The tastes in a session replace the ones on the device when it opens,
  since they are what that song was arranged with.
- **Files.** MIDI and taste files go through the host's native dialogs (a
  plugin WebView can't download).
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
download: `music-suite-macOS` holds `Arranger.component` (AU),
`Arranger.vst3`, `Arranger.clap` and `Arranger.app`.

On a Mac, put the AU in `~/Library/Audio/Plug-Ins/Components/`, the VST3 in
`~/Library/Audio/Plug-Ins/VST3/` and the CLAP in
`~/Library/Audio/Plug-Ins/CLAP/`. Two things the download loses must be put
back, or the host won't load them: GitHub's downloads drop the executable
bit, and macOS quarantines unnotarized files.

```bash
cd ~/Library/Audio/Plug-Ins
chmod +x Components/Arranger.component/Contents/MacOS/* VST3/Arranger.vst3/Contents/MacOS/* CLAP/Arranger.clap/Contents/MacOS/*
xattr -dr com.apple.quarantine Components/Arranger.component VST3/Arranger.vst3 CLAP/Arranger.clap
```

**In Bitwig Studio**, the CLAP is a note effect: put it on an instrument
track before the instrument. It sends each part on its own channel (the
saxes on 1 to 5), so one instrument hears them all at once; for a sound per
part, give each part a track that receives the Arranger's notes and keeps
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
cmake -S . -B build -DARRANGER_BUILD_TESTS=ON
cmake --build build --target ArrangerProcessorTests
./build/ArrangerProcessorTests_artefacts/ArrangerProcessorTests   # path varies by generator/config
```

They check the processor without a page or a DAW: each part on its own
channel, free-running playback, an audition leaving the kept clip alone,
the session restoring and playing with the editor closed, and captured
notes carrying the host's beat (or the recording's own clock when the host
is stopped).

## The bridge

The page talks to the plugin through `apps/arranger/src/bridge.js` (a copy
of enkerli-juce's `web/enkerli-bridge.js`). Besides the suite's common
events (`uiReady`, `state`, `enkerliSetClip`, `enkerliClearClip`,
`enkerliState`, `enkerliSaveFile`, `enkerliOpenFile`, `fileOpened`,
`transport`, `runtime`), the Arranger uses:

| Event | Direction | Payload | What it does |
|---|---|---|---|
| `enkerliSetClip` | page → plugin | `{ notes, lengthBeats, loop, keep }` | `keep: true` marks the chosen version, which the session saves; auditions send `keep: false` |
| `arrangerFreeRun` | page → plugin | `{ on, bpm }` | Run without the host's transport (auditions; recording over the chords) |
| `arrangerRecord` | page → plugin | `{ on, bpm }` | A recording starts: the plugin's own clock restarts at beat 0 |
| `arrangerCapture` | plugin → page | `{ events: [{ beat, note, velocity, on }] }` | Notes from MIDI in, 10 times a second; beats are the host's PPQ while it plays |
| `state` | plugin → page | the page's saved state, or `null` | Sent in answer to `uiReady`, always, so the page knows when it may start sending |

The saved state is JSON: `{ "v": 1, "ui": <the page's state>, "clip": <the kept clip> }`.

## What hasn't been tried

It has been run on Linux only (Debug, under a virtual display): the page
loads in JUCE's web view, a melody chosen there reaches the processor's
saved clip, and the standalone restores it on relaunch. CI now builds it for
macOS, iPadOS and Windows, which shows that it compiles there, nothing more.
It has not been run in a DAW (Bitwig's CLAP included), or put through auval
or pluginval. Recording from MIDI in has been tested with simulated events in
the page and with the processor tests, not with a played instrument.
