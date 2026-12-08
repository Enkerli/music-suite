# Risks, each with a question for the maintainer

*2026-12-06. Refactor brief §12.3. Ordered by how early they can stop the work.*

| # | Risk | Evidence so far | How it gets settled | Question |
|---|---|---|---|---|
| 1 | Logic won't accept clap-wrapper's MIDI effect (AUv2 `aumi` on macOS, AUv3 on the iPad) | `auval -v aumi Arrn Enke` passes (2026-12-06), Cocoa UI found; untested in Logic | Logic (MIDI FX slot), then the iPad app in Logic and AUM | — |
| 2 | Hosts that mishandle zero-audio-bus plugins in a format | none yet | D03 host matrix; add a silent pass-through per format only if needed | Which hosts matter most after Bitwig and Logic? |
| 3 | Time positions differ per format in DPF | **Confirmed** for CLAP vs VST3/LV2/JACK in compound meters; handled in `core/HostTime.hpp`, tested for CLAP | LV2/VST3/JACK checked in real hosts in 6/8 (D03) | Offer the fix upstream to DPF? Fix Twirl's beat the same way? |
| 4 | QuickJS too slow on a Pi 5 for headless generation | ×1.7 to ×4.1 slower than Node on x86; counterlines about 2 s for 4 bars | Time the fixtures on a Pi 5 (`npm run compare-runtimes -- <qjs>` builds and compares) | Is the Pi 5 reachable for a run? Acceptable wait for a headless regenerate? |
| 5 | Old sessions don't find or restore the new plugin | **Handled** 2026-12-07 on Apple platforms: the JUCE identity, and JUCE's state read in AU, AUv3, VST3 and CLAP (README: "Identity"). Linux LV2 and VST3 start empty | A real DAW session per format | Worth reading JUCE's LV2 and VST3 state on Linux? |
| 6 | The existing kernels return results that break their own hard limits | **Confirmed** once (lead-alone fallback outside full range); the E0 validator now catches that case | E1 validator grows with each hard rule; legacy outputs audited against it | When the validator withholds a version the page used to show, should the page say so (yes, by the brief), and where? |
| 7 | The page and the expression layer keep moving | #92, #93, #95 recent | Bridge contract frozen and tested; `bridge.test.js` fails if the page sends an unlisted message | OK to treat new page→shell messages as needing a contract entry first? |
| 8 | Identity choices | **Settled** 2026-12-07: Consort Next took over the JUCE Consort's identity ("Consort", `Enke`/`Arrg`, `com.enkerli.arranger`) and the JUCE build is retired. Sessions saved with Consort Next (`Arrn`) no longer find a plugin | — | — |
| 9 | Windows | out of P0 by the brief | after G3 | — |
| 10 | No CI yet for consort-dpf | `.github/workflows/consort-dpf.yml`: Linux build and all tests; macOS build and the CLAP host test | — | — |
