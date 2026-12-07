# Breath Router

Sits between a breath controller and a synth. It filters the controller's
glitches, reshapes the breath, smooths 7-bit steps into a 14-bit curve, and
sends it to whatever the synth listens to. Notes and everything else pass
straight through. Spec: [SETUPS.md §5.1](../../docs/SETUPS.md), built from
Manifold probe measurements of the Zefiro and the Diosynth.

**Use:** open `index.html` in Chrome or Edge (Web MIDI), choose the controller
as **From** and a virtual port as **To** (IAC Driver on macOS, loopMIDI on
Windows), and set the synth or DAW to listen to that port. Start from the
**Zefiro** or **Diosynth** preset, or press **Learn** and blow for two
seconds. **Demo input** imitates a Zefiro (glitch and lip sensor included),
so the scope shows the effect with no hardware.

| Stage | What it does | Why (measured) |
|---|---|---|
| Glitch window | A fall to 0 that comes back within N ms is ignored | Zefiro: 127 → 0 → 70 within 10 ms when blowing hard |
| Deadzone, curve, ceiling | Shape the breath; curve > 1 keeps low/mid quieter | Zefiro: 127 on most phrases (gain runs high) |
| Attack / release | One-pole smoothing at the frame rate (3 ms default); optionally two stages in series | Zefiro: 5 ms steps; Diosynth: ~6.4-bit content, held 70–80 ms then sent as a burst of 2–3 steps, which two stages turn into an S-curve |
| Lip gate | A gate CC closes the breath, fading over the release | Zefiro: CC1 is an on/off lip sensor |
| Drop CCs | Remove duplicates from pass-through | Diosynth: breath on CC2 and CC11 |
| Destinations | 14-bit CC pair, 7-bit CC, channel pressure; own channel and range each | Triode-style synths listen on another CC |

| Bend | The controller's pitch bend (bite or lip) gets a rest point, a deadzone, travel each way, a curve and semitones up and down, then is smoothed and sent as 14-bit bend. **Learn bite** measures rest, jitter and travel; **Lip zero** is no bend at rest and up to 2 st | Bite modes on the Diosynth give little control of range or deadzone |
| Key delay | Holds each legato change N ms; a note replaced within it never sounds, and the old note's release waits so legato stays legato | Flubs that get past the Dio's own key delay |

**Notes and flubs** analyses every legato note: lengths as a histogram,
the latest short ones with their neighbours (e.g. D4 → E♭4 (9 ms) → D4),
and a suggested key delay (the 90th percentile of flub lengths, + 2 ms).

**Capture** keeps the last minute and saves the last phrase as JSON (raw
and shaped breath with timing, notes, and a 256-point curve for
DrawnQurve), CSV, or MIDI (notes + 14-bit CC2/CC34 breath).

Added latency is about one frame. Timing runs in a Web Worker; keep the page
open while playing.

**Structure:** `src/router.ts` is the pure core (no MIDI, no DOM), tested by
`src/router.test.ts` (run with the suite's `npx vitest run examples`).
`src/main.ts` is the page. The core is small and deterministic on purpose,
so it can be ported to PdLua, a plugin or firmware later and checked against
the same tests.

**Build:** `node examples/breath-router/build.mjs` → `index.html` (one
self-contained file). Commit the rebuilt file with any source change.
