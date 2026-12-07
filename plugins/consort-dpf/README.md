# Consort Next: Consort on DPF

Consort (`plugins/arranger`, the JUCE build) rebuilt on [DPF](https://github.com/DISTRHO/DPF), by the
route [twirl-dpf](https://github.com/Enkerli/twirl-dpf) proved:

- **Linux:** DPF's own JACK, LV2, CLAP and VST3, with the page in DPF's web view.
- **macOS:** DPF's CLAP, wrapped by [clap-wrapper](https://github.com/free-audio/clap-wrapper) into CLAP,
  VST3 and AUv2 (`aumi`, a MIDI processor), with the page in WKWebView.
- **iPad:** the AUv3, inside an app that is also a standalone Consort Next.

It is the whole plugin, not a sketch. The page is the JUCE build's own page
(`plugins/arranger/WebUI/index.html`), speaking the same messages through the suite's bridge
(`apps/arranger/src/bridge.js`, its DPF wire). The behaviour is the JUCE processor's and editor's, ported
test for test.

## Identity: beside the JUCE Consort, for now

| | Consort Next (this) | Consort (JUCE) |
|---|---|---|
| Name | Consort Next | Consort |
| AU | `aumi` `Arrn` `Enke` | `aumi` `Arrg` `Enke` |
| CLAP id, bundle id | `com.enkerli.consort-next` | `com.enkerli.arranger` |
| Session state | one state, `session`: `{"v":1,"ui":…,"clip":…}` | the same JSON |

Both install side by side. Whether Consort Next takes over the JUCE identity, so existing sessions open in
it, is a later decision. The session format is already the same, and a JUCE session's JSON reads as is
(`tests/core_test.cpp` checks it).

## Layout

| Folder | What |
|---|---|
| `core/` | Framework-free and real-time-safe: `ClipScheduler.hpp` (the clip player), `ExpressionLane.hpp` (CC, pitch bend, the MPE setup), `HostTime.hpp` (the host's position in quarter notes, per format), `Json.hpp`, and `ConsortCore.hpp` (what the JUCE processor and editor did: the page's messages, clocks, capture, the session) |
| `plugins/ConsortNext/` | The DPF plugin: `ConsortNextPlugin.cpp` (a thin shell around the core), the page (`ConsortPage.hpp` on Linux, `ConsortPageApple.mm` on Apple), the Linux UI |
| `apple/` | CMake for macOS and the iPad (clap-wrapper), Twirl's glue renamed |
| `patches/` | Twirl's four DPF fixes, applied by `make patch` until they're upstream |
| `tests/` | Core tests, and a minimal CLAP host that loads the built plugin |
| `docs/` | `AUDIT.md` (what the G0 audit read and found), `RISKS.md` |

DPF is a submodule at Twirl's pin (`1fb9d035`).

## Build and test

```sh
git submodule update --init --recursive plugins/consort-dpf/dpf
cd plugins/consort-dpf
```

**Linux:**

```sh
make           # bin/: consort-next (JACK), .lv2, .clap, .vst3
make test      # the core tests (plain, ASan/UBSan, TSan), then the built CLAP in a minimal host
make install   # ~/.lv2, ~/.clap, ~/.vst3
```

**macOS:**

```sh
apple/build.sh             # build, and install into ~/Library/Audio/Plug-Ins
apple/build.sh --no-install
make test-core
make -C tests clap CLAP="../build-mac/Consort Next.clap/Contents/MacOS/Consort Next"
auval -v aumi Arrn Enke
```

**iPad:**

```sh
IOS_TEAM=<team> IPAD=<device> apple/build.sh --ios
```

The page is built in on Apple platforms and copied into each bundle on Linux. When `apps/arranger`
changes, rebuild it first with `node plugins/arranger/WebUI/build.mjs`.

CI (`.github/workflows/consort-dpf.yml`) builds Linux and macOS and runs the tests on both.

## What's checked, and what isn't

Checked:

- The core: 5,157 scheduler checks and 88 core checks, plain and under ASan/UBSan and TSan. The core
  checks cover every JUCE ProcessorTests case, the page's messages, the session format, a damaged
  session, and the audio thread not allocating.
- The built Mac CLAP in a minimal host: 2,107 checks. These cover the session restored with the window
  closed, 4/4 and 6/8, starting mid-bar, stopping, and MIDI passing through.
- `auval` passes for the AU, and finds its Cocoa UI.

Not yet checked:

- The page inside a real host's window, and Logic and Bitwig.
- The iPad build.
- Linux in a real host (CI builds and tests it, without a host).
- Moving the identity over from the JUCE build.

Headless generation (QuickJS, `packages/consort-engine`) isn't in the plugin yet. As in the JUCE build,
the page generates, and the plugin plays and keeps what the page chose.
