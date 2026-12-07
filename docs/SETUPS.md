# Setups and playflows

*Started 2026-11-28. A working map of Alex's gear, the playflows it serves,
and the repurposing experiments worth doing. Controller **facts** live in
[Manifold](https://github.com/Enkerli/manifold) (one YAML profile per
controller). This file holds what Manifold deliberately doesn't: what each
device is *for* in these setups, where it causes friction, and what to try
next.*

*Device claims below come from Alex's own experience unless marked
**(verify)**. Nothing here is a spec sheet.*

Related: [WIND_JAM.md](WIND_JAM.md) (interactive accompaniment, the "jam
with software that answers" direction), [HARDWARE_REPURPOSING.md](HARDWARE_REPURPOSING.md)
(ROLI and Artiphon in depth), [personas.md](personas.md), [USE_CASES.md](USE_CASES.md).

---

## 1. Playflow, not workflow

Musicking here is mostly play: experimentation, exploration, noodling.
"Productive" is the exception, not the goal. There is **no ideal setup**,
only a **diversity of setups for a variety of playflows**, plus one that
just works (today: the Diosynth, the most "productive" piece of gear for a
sax player, even without loving its internal sounds).

What characterises the playflows:

| Value | What it asks of a setup |
|---|---|
| **Smooth legato and breath modulation** | Breath at more than 7 bits where possible; legato that survives the synth (mono/legato modes, glide, no retrigger) |
| **MPE** | Per-note pitch, pressure and timbre end to end, not just at the controller |
| **Continuous pitch** (theremin-like) | Pitch bend ranges, tuning-aware synths, no quantise by default |
| **Tuning systems** | MTS-ESP or per-note bend; JI chords (see HARDWARE_REPURPOSING §6) |
| **Seamless chording**, smooth voice leading, rotating (Kilgore-style) chords | Polyphony (or chord engines) on the sound side; chord/scale-aware software in the middle |
| **Keep a trace** of noodling, even if never used | Always-on capture somewhere in the chain |
| **Explore, share, move on** | Low setup cost per new app or plugin |
| **PhysMod, waveguide woodwinds, "woody" sounds** (reverb too) | VL-70m, Vane, physical-modelling plugins |
| **PCM, single-cycle, wavetables, wavesequencing, vector, LA** | XV-2020, Vane, mvane-yard / FM-1 |
| **The voice** as input, vocoder, talkbox | Mic path, pitch tracking, carrier routing |
| **Generative bass and comping**; jazz progressions, generated or from leadsheets | The suite's `accompany` / `generate` / comp styles |
| **Chord/scale relationships** (still being learned) | Displays and tools that teach while playing (PCS work, PickPCS) |
| **Countering pianocentrism** | Grids, hex layouts, wind, hands-in-air, not keyboards by default |
| **Small and portable**: café on headphones, jam into a PA | Few boxes, bus power, one bag, quick to set up |
| **Cross-platform**: prepare on one device, play on another | Mac ↔ iPad ↔ standalone hardware (PiSound, Bela, Axoloti/Akso) |
| **Music ↔ visuals**, audioreactive to image-based sound | Virtual ANS 3, Pen2bow, visual feedback |
| **Jamming with people**, and with software that responds | WIND_JAM's listening accompaniment |
| *Less emphasis:* drum sounds, "beats" | Rhythm as material, not as a backbeat |

Layouts in play: rows in fourths on a square grid (Launchpad X, GeoShred),
and the Dualo-style hex layout in thirds (Exquis), which Alex is adapting
to.

---

## 2. Inventory

### 2.1 Controllers

| Device | Role it could play | Friction / notes | Manifold |
|---|---|---|---|
| **Diosynth** | The one that just works; wind controller *and* synth, USB audio | Internal sounds not yet satisfying | *missing, add* |
| **Sylphyo** | Wind controller | | `wind/sylphyo` (draft) |
| **WX-11** (modified, CV out) | Wind into the Neutron via CV | CV only usable as AM into a normal audio input (not DC-coupled); breath fixed to CC2 | `wind/wx11` (stub) |
| **Zefiro** (base, spare too) | Breath beside a grid or keys | 7-bit breath; the base model has no motion sensing; needs a way in alongside other controllers | `wind/zefiro` (stub) |
| **Papritech Airmotion Neo** | Breath beside the Exquis or LPX | Lots of trouble so far; may be returned | *missing, add* |
| **Exquis** | Hex MPE, Dualo layout | | `mpe-surface/exquis` (stub) |
| **Launchpad X** | Square grid in fourths | | `standard-midi/launchpad-x` (stub) |
| **Launchpad Pro (mk1)** | Grid with features the LPX lacks | Novation published open-source firmware for it **(verify)**: custom layouts possible | `standard-midi/launchpad-pro` (stub, mk unspecified) |
| **ROLI Lightpad / Lightpad M** | MPE surface, on-device code | ROLI's fate; Littlefoot | `mpe-surface/lightpad` (stub) |
| **ROLI Control Blocks** | Mode and macro selectors | No MPE; integrate with the ROLI Play app | `cc-only/control-block` (stub) |
| **Artiphon Orba 1** (×2), **Orba 2**, **Instrument 1** | Chord and gesture instruments | Artiphon's fate; see HARDWARE_REPURPOSING | `expressive/orba`, `orba-2` (stubs); Instrument 1 *missing* |
| **Leap Motion** (spare too) | Hands in the air: continuous pitch, gesture | macOS support has stalled; never official on iPad; GECO needed a lot of setup | *missing, add* |
| **KORG nanoKONTROL** | Macro surface | Rarely used | `cc-only/nanokontrol` (draft) |
| **Behringer FCB1010** | Looping, switching chords | Bulky, hard to set up (a working mode exists); not a jam device | *missing, add* (README roadmap lists it) |
| **Audiofront MIDI Expression** + 1 expression pedal + 2 dual footswitches | Portable foot control | Software improved but still complicated | *missing, add* |
| *Wishlist:* **Aodyo Loom** | | | — |

### 2.2 Software controllers and voice

| App | Role | Friction |
|---|---|---|
| **GeoShred** | Grid in fourths, expressive | iPad has no Z axis ("finger size" isn't enough); iPad ↔ Mac pairing finicky |
| **Pen2bow** and other Pencil apps | Pencil as bow or gesture | |
| **Virtual ANS 3** | Image-based sound | |
| **DRUW** and the Beatsurfing lineage | Playable custom surfaces | No modules yet for chords and melodies the way Alex wants |
| **MusiKraken**, Geert's Vision Pro / Watch / iPad apps, **GECO** | Body and hand tracking | Little alignment with Alex's playflows |
| **Vochlea Dubler** | Voice to MIDI, live | Fiddly to set up |
| **Synthesizer V** | Best pitch tracking, good phonemes | Not real-time |
| Many sequencers and arpeggiators | | |

### 2.3 Sound sources

| Synth | Why it's here | Friction |
|---|---|---|
| **M-VAVE FM-1** (mvane-yard firmware) | Small, own firmware, the reference for "spoiled" | |
| **Vane** (suite) | Wavetables, PhysMod-adjacent, the suite's own voice | |
| **Yamaha VL-70m** | PhysMod sounds Alex loves; WX port | Hard to patch; needs separate power (Ripcord); bulky, fragile, "precious" |
| **Roland XV-2020** | PCM polysynth; MPE via Roger Linn's multi-part approach **(verify)** | Hard to edit; no convenient USB path to the Mac so far; MPE attempts unsuccessful |
| **Modal CRAFTsynth 2** | Breath support, sounds neat | "Monophonic with chord wavetables": no real chording |
| **Behringer Neutron** | Analogue voice for WX-11 CV | CV path needed AM workaround; high-res breath might remove the need |
| **Meeblip Triode** | | Filter cutoff isn't on CC2 (Alex recalls CC52 or so; **verify**), so the WX-11 can't reach it directly; with the Diosynth on the right CC it still didn't satisfy (legato?) |
| **Arturia MicroFreak** | | TRS-MIDI of the "wrong" type for a plain 3.5 mm cable from a controller |
| **IK UNO Synth** | | 2.5 mm TRS MIDI (adapters on hand) |
| **ASM Micromonsta 2** | | Sounds unimpressive next to the FM-1; **no USB audio**; may be returned |
| **KORG Poly-800** | | Never out of its box for lack of space |

### 2.4 Glue

Belkin USB-C hub (arriving) · WIDI UHost (BLE ↔ USB host, unused for a
while) · 2.5 → 3.5 mm adapters · Ripcord power · PiSound, Bela,
Axoloti/Akso as standalone hosts.

---

## 3. Designing a setup without the surprise

The recurring disappointment: excitement about one possibility, then a
part of the setup nobody thought about blocks it. A **setup card** forces
each factor to be looked at once, before carrying anything anywhere.

| Factor | Ask |
|---|---|
| **Playflow** | Which of §1's values is this setup for? What's the first thing I'll play? |
| **Power** | What needs mains, what is bus-powered, what has batteries? How many outlets or banks? |
| **Connectors** | Every MIDI hop: USB device or host? DIN, TRS type A or B, 2.5 mm? BLE pairing? |
| **Host** | Mac, iPad or standalone? Does every device enumerate there? (iPad: class-compliant only; hubs and power) |
| **Merging** | Two controllers into one synth: who merges (hub, WIDI, host software)? Channel clashes? |
| **Audio path** | USB audio or analogue? Monitoring on headphones? Into a PA: what output and level? |
| **Mapping** | Does the controller's CC land where the synth listens (CC2 vs CC52)? Who remaps? |
| **Resolution** | 7-bit breath or 14-bit? Smoothing, or zipper noise? |
| **Legato** | Mono/legato mode, glide, retrigger: does the synth honour the controller's phrasing? |
| **Polyphony** | Chords at the sound source, or a chord engine in the middle? |
| **MPE end to end** | Controller, middle software and synth all in MPE, with matching bend ranges? |
| **Tuning** | Tuning-aware synth, or per-note bend? |
| **Recall** | What must be set again each time (patches, maps, pairings), and where is it saved? |
| **Capture** | Where does the trace of a noodle go? |
| **Time to sound** | Minutes from bag to first note. Is it a café setup or a desk setup? |
| **Fragility** | Anything precious, loose or one-of-a-kind in the bag? |
| **Fallback** | If one link fails mid-jam, what still plays? |

A card is short. Example, as a template:

```yaml
setup: café-breath-grid
playflow: [legato-breath, chording, small-portable]
host: ipad
controllers: [exquis, zefiro]
sound: ios-au-synth
glue: [belkin-hub]          # or widi-uhost for the BLE leg
power: bus + zefiro battery
audio: headphones
mapping: zefiro breath → synth cc?  # TODO
recall: au preset + exquis layout
capture: host recorder
time_to_sound: ~5 min       # estimate, then measure
fallback: exquis alone
open_questions: [is zefiro breath smooth enough at 7 bits?]
```

Cards could live as files next to this one (`setups/*.yaml`) once there are
a few. They share Manifold's vocabulary on purpose.

---

## 4. Candidate setups (proposals)

| Setup | Playflow | Gear | Main unknown |
|---|---|---|---|
| **Just play** | Sax-like, no setup | Diosynth, headphones | Better internal sounds |
| **Café breath + grid** | Legato chords, headphones | Exquis or LPX + Zefiro (or Airmotion) → iPad AU synth | Merging BLE + USB on the iPad (hub, or WIDI UHost); breath resolution |
| **Wind jam** | Playing with responsive software | Diosynth (USB audio + MIDI) → Mac, suite accompaniment | WIND_JAM's input side |
| **Harmony desk** | Chord/scale exploration, PCS | Control Block (mode) + Lightpad (PCS, chords) + breath → FM-1 or Vane | Littlefoot upload without Dashboard |
| **Loop and chords by foot** | Chord switching, looping | Audiofront + pedals (portable) or FCB1010 (desk) driving cued chord/PCS changes | Mapping pedals to "next set at the next bar" (`@enkerli/theory` pcsSelect cueing) |
| **Hands in the air** | Theremin-like pitch, gesture timbre | Leap Motion (Mac) or camera hand-tracking (Mac/iPad) → MPE synth | Leap on current macOS; a mapping that needs no setup |
| **Voice** | Voice as controller or carrier | Mic → Dubler (live) or SynthV (offline) → synth or vocoder | Real-time pitch tracking with less fiddling |
| **Precious PhysMod** | Woody wind sounds at home | WX-11 or Diosynth → VL-70m | (Home only, by choice) |

---

## 5. Repurposing experiments, in priority order

Ordered by value to the playflows divided by cost, and by what unblocks
the most later work. Each has a first step small enough to do in one
sitting.

| # | Experiment | Why first | First step | Done when |
|---|---|---|---|---|
| 1 | **Manifold probe**: measure what a controller really sends | Every other experiment needs real numbers (resolution, rate, CCs) | Browser tool in `manifold/tools/probe` (Web MIDI, Mac Chrome) | A YAML snippet for the Zefiro, from playing it |
| 2 | **Zefiro: breath beyond 7 bits** | Breath is the core value; spares on hand, so low risk | Probe it: distinct values, update rate, CC2 + CC34 (14-bit) pairs, any config tool **(verify what exists)** | We know whether the *sensor* is finer than its *output* |
| 3 | **Breath router** (software): curve, smoothing, rescale, re-target (CC2 → whatever the synth listens to), 14-bit in and out | Fixes Triode-style mismatches and 7-bit zipper today, whatever the Zefiro allows | Spec it against the probe's output; host in Workspace (browser) first | Triode filter follows breath smoothly |
| 4 | **Zefiro alongside other controllers** on iPad/Mac | Needed for the café setup | Try the Belkin hub (USB) and WIDI UHost (BLE leg); log latency with the probe | One card in §3 filled with measured numbers |
| 5 | **Control Block as a MIDI command surface** | HARDWARE_REPURPOSING's quickest proof | Littlefoot button → CC, uploaded without Dashboard | Survives power-off, works over BLE |
| 6 | **Foot control for cued chords and PCS** | Chord switching is the reason the FCB1010 exists here | Audiofront footswitch → "cue next" in PCS Pads | A chord change lands on the bar, hands-free |
| 7 | **Launchpad Pro mk1 custom layout** (e.g. hex-like thirds, PCS-aware lighting) | Open firmware **(verify)**, so a real layout experiment, not a remap | Build and flash the stock open firmware unchanged first | A layout Alex wants that the LPX can't do |
| 8 | **Leap Motion on Mac**, then **camera hand-tracking** for iPad and Mac | Hands-in-air is unique among these; GECO's setup was the barrier | Check current Ultraleap support on Apple Silicon **(verify)**; in parallel, a browser hand-tracking sketch | One-gesture mapping to continuous pitch with no setup screen |
| 9 | **Lightpad PCS** (port `pcsSelect` to Littlefoot) | Vectors already exist for the port | After #5 proves upload | PCS Pads' octal mode on the Lightpad |
| 10 | **Orba 1 chords and scales** from a config file | Community tools exist | Run `subskybox/Orba` against the reference unit | Custom voicings without the vendor app |
| 11 | **XV-2020 as an MPE target** | A rare polysynth; Roger Linn's multi-part method **(verify)** | 16 parts, same patch, one channel each, matching bend range | Exquis MPE plays it per note |
| 12 | **Airmotion Neo: keep or return** | Decide before the return window closes | Probe it the same way as the Zefiro | A clear yes or no |

### 5.1 First measurement: Zefiro breath (2026-11-28)

Experiment #1 works: [Manifold's probe](https://github.com/Enkerli/manifold/tree/main/tools/probe)
measured the base Zefiro (now recorded in its profile).

| Measured | Value | What it means for playing |
|---|---|---|
| Message | CC2, channel 1, 7-bit, no 14-bit pair | Smoothing has to happen downstream |
| Values used | 126 of 128 | The full 7-bit range is really used |
| Timing | Only on change, 5 ms grid, ≤ 200 msg/s | Fast enough; steps, not lag, are the issue |
| Slow breath | Single steps, dithering 20 ↔ 21 at a steady level | Hints at a finer sensor signal behind the 7 bits |
| Attack to the top | Slow crescendos step finely to 127; fast attacks reach it in a few steps; 127 on most phrases | No curve cliff, but the gain runs high |
| Release | Slow: 3, 2, 1, 0. Fast: quick, sometimes a final jump to 0 from 10–40 | Short release smoothing helps |
| Hard blowing | Glitch: 127 → 0 → ~70 within 5–10 ms, repeatedly | Must be filtered, or it sounds like stutter |
| Lip (CC1) | On/off only, 0/127, follows lip contact | A free legato/phrase gate |

*(Corrected after a second, longer capture: the first one suggested a cliff
at the top and frequent snaps to 0; most of that was fast playing.)*

So the **breath router** (#3) is worth more than chasing a 14-bit output.
From this data its first version needs:

0. **Dropout filter**: a fall to 0 that recovers within ~10 ms is ignored
   (the hard-blowing glitch).
1. **Interpolation**: upsample 200 Hz, 7-bit steps into a smooth 14-bit
   curve (CC2 + CC34, or whatever the target takes), with at most a few ms
   of added latency.
2. **A curve and gain**: lower the effective gain so 127 is rare, and
   shape the low end, so expression uses the whole range.
3. **A release ramp**: smooth the final drop to 0 (the length to be chosen
   by ear), optionally gated by the lip sensor, so lips off ends the phrase.
4. **Re-targeting**: send it to the CC the synth listens to (the Triode case).

**Built (2026-11-28):** [`examples/breath-router`](../examples/breath-router), with
Zefiro and Diosynth presets from these measurements. The Diosynth capture
added two facts: its breath goes out on CC2 *and* CC11 at 400 msg/s with only
≈ 6.4 bits of content, so it benefits from the same smoothing.

Still worth checking on the device: whether the Zefiro has a sensitivity or
curve setting **(verify)** that lowers the gain at the source.

Deliberately later: the Instrument 1 investigation, Orba 2, firmware-level
Orba work, real-time voice tracking in the suite, and the Aodyo Loom (not
here yet).

---

## 6. Where this connects to the suite

- **pcsSelect cueing** (`@enkerli/theory`) is the shared "what's next"
  model for foot pedals, Control Blocks and PCS Pads.
- **PCS Pads** (`examples/pcs-pads`) is the stand-in for any eight-pad device.
- **Workspace's Web MIDI bridge** is the host for anything interactive on
  a Mac (WIND_JAM), and so the natural home of the breath router.
- **Manifold profiles** are the controller vocabulary the control plane
  ([CONTROL_PLANE.md](CONTROL_PLANE.md)) can read.
- **budscale** (`tools/budscale`) writes sets in ScaleBud 2's custom-scale
  format, one of several outside formats the suite can speak.
