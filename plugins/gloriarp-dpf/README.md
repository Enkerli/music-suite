# GloriArp (plugin)

[`@enkerli/learner`](../../packages/learner) as a MIDI-effect plug-in. Put it
on a track, play MIDI into it, and it learns the pattern bar by bar in one of
four modes (comping, bass, melody, drums). With Play on, it loops a take of
what it learned, over chords you type or over chords that come in on a
chord channel, on the host's transport.

*Called Learner until 2026-12-12* ([docs/GLORIARP.md](../../docs/GLORIARP.md)).
The rename gave it new plug-in ids, so hosts list it as a new plug-in: a
project that used Learner won't find it under the old name. The files it saved
(models, GloriArp styles, takes in the suite library) open as before. On a Mac
that had Learner, its old bundles can go: `Learner.clap`, `Learner.vst3` and
`Learner.component` in `~/Library/Audio/Plug-Ins`.

Built on [DPF](https://github.com/DISTRHO/DPF) exactly as
[Consort](../consort-dpf) is: the same submodule and web view, and the
shared glue and DPF fixes in [enkerli-dpf](../enkerli-dpf).

- **macOS:** CLAP, VST3 and AUv2 (a MIDI processor, `aumi`): DPF's CLAP,
  wrapped by [clap-wrapper](https://github.com/free-audio/clap-wrapper), with
  the page in WKWebView, as Consort does. `apple/build.sh` builds them and
  installs them in `~/Library/Audio/Plug-Ins`. Beside them, **GloriArp.app**:
  clap-wrapper's standalone around the same CLAP, GloriArp without a DAW, its
  MIDI in and out picked in its Audio/MIDI settings (or its own virtual port).
  No host gives it a transport, so it runs its own clock, with Play and Pause
  and a tempo: 4/4, for learning and playing takes. A pause holds its place,
  and Shift+Space goes back to bar 1. It doesn't hear a port it plays to
  (an IAC bus, or one port of a device), so it can't learn its own playback;
  listening on one port and playing on another works as before. "Hear the
  port it plays to", beside Listen, turns that off, for a port that also
  carries what you play.
- **Linux:** JACK, LV2, CLAP and VST3 (`make`, then `make install`).
- **iPad:** an AUv3 (`aumi`), in an app that is also a standalone GloriArp,
  as Consort's is. `apple/build.sh --ios` builds, signs and installs it.

### On the Mac

```
git submodule update --init --recursive plugins/consort-dpf/dpf
plugins/gloriarp-dpf/apple/build.sh
```

It needs Xcode's command-line tools and CMake 3.21 or later; clap-wrapper is
fetched on the first build (or taken from a checkout beside mtilt-suite).
Logs are in `plugins/gloriarp-dpf/build-mac/`. In Logic, GloriArp is under
MIDI FX; in Bitwig and other CLAP hosts, use the CLAP.

### On the iPad

```
IOS_TEAM=XXXXXXXXXX IPAD="My iPad" plugins/gloriarp-dpf/apple/build.sh --ios
```

It needs Xcode, an Apple team to sign with (`IOS_TEAM`) and the iPad's name or
UDID (`xcrun devicectl list devices`); without `IPAD` the app is only built,
in `plugins/gloriarp-dpf/build-ios/Release-iphoneos/`. In AUM or Loopy Pro,
GloriArp is a MIDI processor. The app and its AUv3 each keep their own suite
library for now (each has its own sandbox), until an App Group lets them share
one. GitHub's `gloriarp-dpf` check compiles the app unsigned on every push.

## Using it

1. Put GloriArp on a MIDI track before an instrument, or on a track of its own
   whose output goes to one. Feed it a clip (or play live).
2. Pick a mode. Each mode keeps its own model, so what you teach as bass stays
   bass.
3. **Listen** on (the default) and play the host. Each finished bar is learned.
   Chords for what it hears come, in order: the "Learn over" field, notes on
   the **chord channel** (16 by default; a held chord or a comping part is
   enough), or a guess from the notes themselves.
4. **Play** on: the take loops in time with the host. Type what to play over
   ("Dm7 | G7 | Cmaj7 | A7"), or tick **Follow the chord channel** to play over
   the last bars of chords that came in. **New take** changes the seed;
   **Keep learning into new takes** makes a new take each time a loop's worth
   of new bars has been learned.
   **Wander** is how often the take leaves the order the bars were learned
   in (a long performance otherwise comes back nearly in order), and how
   much changes each time round. **Changes over** makes the loop 1, 2, 4 or
   8 times round the progression, each round a new pass of the take, so it
   repeats only after that many; the host loops it even with the window
   closed.
5. **Take from** picks where the take comes from. *What it learned* makes a
   new phrase from the mode's model. *The bars just heard* keeps the last bars
   played (as many as the loop is long) and plays them again over the chords,
   with GloriArp's engine (`@enkerli/accompaniment`): the same rhythm and
   contour, each note moved to what it was over the old chord. *A GloriArp
   style* plays a style from the suite library (one GloriArp saved, or one
   learned in MIDIcurator's GloriArp panel) or from a file, over the chords,
   through the same engine. **Variation** and **Wander** do the same job in
   all three (`docs/SUITE_MAP.md` §7): Variation is how loosely it plays
   (GloriArp's variety outside *What it learned*), Wander how far it leaves
   the order and how much each time round changes. Heard drums are loosened
   by Variation and reordered by Wander; drums play no style.
   The two sources that go through GloriArp's engine also take its shaping
   (hidden for *What it learned* and for drums):
   - **Pocket**: push and pull in time, with dynamics. A session saved before
     it had its own slider keeps half its Variation, as before.
   - **Gate**: how long the notes sound (as played, staccato, tenuto, legato,
     or mixed, each note its own).
   - **Slides**: how many joined steps of a line glide into the next note.
     A note that slides is sent with MIDI portamento just before it (CC65 on
     and CC5 for the time, 120 ms; CC65 off before one that doesn't), so the
     synth has to honour portamento; a saved .mid keeps them. Chords never
     slide.
   - **Rhythm**: a UPI rhythm (`E(3,8)`, `10010010`) to play the notes on;
     blank keeps the rhythm heard, or the style's own. The pattern spans the
     bars once, so over two bars `E(3,8)` steps in quarters. A rhythm GloriArp
     can't read gets a word on the page and the take plays on without it.
6. **Pass input through** decides whether you hear what goes in. The chord
   channel never goes through, so a chord track can steer without sounding.
7. **Tap to play** plays the take's groove over one chord at a time, chosen
   as you play. Fill **Chords to tap** (up to eight; *From the chords* takes
   them from what it plays over), turn on Tap to play, and tap: notes on the
   tap channel (15 by default) from the first pad note (36) up choose chords
   one to eight, the next note (44) rests, and the page's pads do the same.
   The chord changes at once, in the groove. Each tap is noted (how long you
   stayed on a chord, which ones you came back to); **Keep these choices**
   saves them to the suite library, on your computer only, under the
   **Idea** you typed, for the small local model to learn from
   (`docs/GLORIARP.md`, Tap to play). With **Follow at once** on as well, a
   chord on the chord channel chooses too, at once, so ProgGenie's Tap to
   play (or a keyboard) steers the groove mid-bar; a chord not on the pads
   joins them (in place of the one chosen longest ago when all eight are
   full).
8. The page uses the suite's look: light by default, with the theme toggle
   at the top right for dark. The plugin remembers the choice.

### Names, and the suite library

GloriArp keeps three kinds of thing, in the suite library's own words
(`docs/LIBRARY_SPEC.md` §4; what each is for is in `docs/GLORIARP.md`):

| In the plugin | In the library | What it is |
|---|---|---|
| model | `style-model`, format `enkerli.learner` | what GloriArp learned of a way of playing: bar cells and how they follow each other |
| GloriArp style | `style-model`, format `gloriarp-style-model` | the same model folded into one bar of per-slot statistics, for GloriArp |
| take | `clip`, format `learner-take` | notes GloriArp played from a model (or the bars it heard, played again) over some chords |

**Names.** Each mode's model has a name, shown in **Model name**. A new model
gets one from the mode and the time ("Comping 2026-12-12 08:54"); type your
own, or press **New name** for a fresh dated one. A take is named after its
model, or the style it plays, and numbered ("Funk vamp take 1", "… take 2";
a replay is "… replay 1"), or type a name in **Take name**. **New take** goes
back to the numbered name. A GloriArp style takes its model's name. Chords are
written with ♭ and ♯, however they are typed ("Bb7" becomes "B♭7").

**Model or style?** A *model* is GloriArp's working memory: every bar it
learned, so it can learn more and make takes. A *style* is the suite's
exchange format: the model folded into one bar, which GloriArp (in
MIDIcurator, Workspace, `msuite accompany`, or GloriArp's third source) plays.
**Save model** keeps the first; **Save as style** makes and keeps the second.

**Save and Keep go to the library; Export also writes a file.** Every new
take is kept in the library as it comes, under its automatic name, while
**Keep every new take in the library** is ticked (a tweak of the same take,
such as moving a slider, isn't a new take); **Keep take** keeps the one
playing now. **Save model** and **Save as style** keep the model or its
style. **Export take (.mid)**, **Export model (.json)** and **Export style
(.json)** write the file you choose *and* keep the same thing in the library,
so the rest of the suite can find it. The library is a folder shared by the
suite's desktop plugins (`docs/LIBRARY_SPEC.md` §3):

- macOS: `~/Library/Application Support/MTILT/Library/items/`
- Linux: `$XDG_DATA_HOME/mtilt/library/items/` (else `~/.local/share/…`)
- Windows: `%APPDATA%\MTILT\Library\items\`

(`ENKERLI_LIBRARY_DIR` points it elsewhere.) Saving never replaces anything:
a name already in the library becomes "… 2", "… 3", and each item is its own
file. A model saved again without having learned anything since isn't written
twice. A style or take made from a saved model points back to it
(`provenance.derivedFrom`), and names it in its facets either way. **Library
models** lists the models there, newest first; **Load** puts one back into
its mode. **Style** (under *A GloriArp style*) lists the GloriArp styles
there, from any app; **Open** also takes a style file. To remove anything, delete its file.

A GloriArp style (`name.style-model.json`) is every bar the model heard
folded into one bar of statistics, which GloriArp samples afresh each pass.
Import it in MIDIcurator's GloriArp panel (the file, or the library item), or
play it with `msuite accompany --source`. MIDIcurator also imports GloriArp's
own model files directly. Drum models stay models: styles are for pitched parts. A take's library item
carries its notes, a standard MIDI file of them, the chords, the seed and the
knobs that made it.

Other apps don't read the folder by themselves yet: that is the next step
for the suite as a whole.

Open a `.mid` (learned as the current mode), an exported model, or a bare
model saved by the CLI (`msuite-learner learn … -o model.json`); save the take
as `.mid`. Everything stays on your computer: the models are in the host's
session, the library folder and files you save, nowhere else.

## How it's built

```
host MIDI ──► core (C++)                         page (TypeScript, web view)
              capture by host bar ──bars────────► LiveSession.learnBar
              chord channel kept apart            (packages/learner/src/live.ts)
              loop the take       ◄──clip──────── LiveSession.take
              session: settings, models,
              bars not yet learned, the take
```

- `core/GloriArpCore.hpp`: the plug-in without DPF. The audio thread only pushes
  note and bar events into a lock-free ring; a service thread (every 20 ms)
  assembles bars: notes still sounding at a bar line are cut there, held chord
  notes carry into the next bar, a jump or a stop drops the unfinished bar.
  Bars wait (up to 512) until the page acknowledges them. Playback is
  Consort's `ClipScheduler`.
- `plugins/GloriArp/`: the DPF shell. On the Mac and the iPad, `apple/GloriArpGlue.cpp` adds
  the window to DPF's CLAP (enkerli-dpf's shared glue, with GloriArp's page and size) and `GloriArpPageApple.mm` shows the page in it:
  Consort's files, with the names that would clash when both are loaded in
  one host changed (Objective-C classes, the page's origin), and DPF built
  under a namespace of GloriArp's own. Host position comes from DPF's
  bar/beat/tick (CLAP beats are quarter notes; LV2, VST3 and JACK beats are the
  meter's unit, as in Consort's `core/HostTime.hpp`).
- `page/`: `controller.ts` (no DOM: what to do with each message) and
  `main.ts` (the controls). `make page` (or `node WebUI/build.mjs`) builds the
  packages, then bundles the page into one `WebUI/index.html` as a classic
  script, which the bundles carry and which is committed, like Consort's.
- The suite library folder: `packages/library/native/SuiteLibrary.hpp` (the
  one copy for the suite) and `../consort-dpf/core/LibraryMessages.hpp` (the
  messages, shared with Consort). The page asks the core to list, load and
  save items with the suite's names (`enkerliLibraryList` for its own kinds,
  `enkerliLibraryLoad`, `enkerliLibrarySave`); the core writes a new file each
  time, refusing a name that exists or one that could leave `items/`. The
  older `gloriarpLibrary*` names are still answered.
- One state key, `session`:
  `{"v":1,"settings":…,"ui":…,"live":{mode,models},"pending":[bars],"clip":…}`.

### With the window closed

Capture and playback are native, so with the window closed GloriArp still
hears bars (they wait in the session) and still loops the last take. Learning
and new takes happen in the page: the bars are learned as soon as the window
opens. Running the engine headless (QuickJS, as Consort's
`docs/RISKS.md` weighs) would lift that; it is not done.

## Tests

- `make test`: the core (plain, ASan, TSan), then the built CLAP through a
  minimal host: input under a host transport is captured into the session,
  passes through except for the chord channel, and a saved take loops on
  host time, in 4/4 and 6/8.
- `make -C tests glue`: the Mac code path (the glue around DPF's CLAP, with a
  stand-in for the web view) built on Linux and run through the same host,
  plus the window's CLAP calls. It fetches the CLAP headers once.
- `npx vitest run plugins/gloriarp-dpf` (from the repo root): the page's logic
  fed the Funkastic clips bar by bar, and the built page in a DOM.

## Identity

| | |
|---|---|
| Name | GloriArp |
| CLAP id | `com.enkerli.gloriarp` |
| LV2 URI | `https://enkerli.com/plugins/GloriArp` |
| AU | `aumi` `GlAr` `Enke` |
| Bundle id (Mac, iPad app) | `com.enkerli.gloriarp` |

The icon is the suite's family grammar (`packages/ui/tools/make-icons.mjs`,
`gloriarp`): a chord unfolding into a pattern that moves and lands on one
bright note. `Resources/icon.png` is the 1024 px render, and
`apple/Assets.xcassets` holds the iPad and iPhone sizes, which the iPad app and
its AUv3 show (in AUM and other hosts); the Mac build doesn't use them.
Re-render after a change with `python3 packages/ui/tools/render-icon.py`.
