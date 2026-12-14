# Take Player (plugin and app)

Every take the suite's pieces kept, in one place: found in the suite library and
the takes folders on this computer, played with their lanes and views, rated and
tagged, and shared as a `.zip` or as one HTML file anyone can open in a browser.

It is the Take Player page that already ran in a browser
([`docs/excerpts/lab.html`](../../docs/excerpts/lab.html), "Your takes in the
suite library"), moved into a plugin and an app so that nobody has to find the
library folder in a file dialog. The player and the library panel are the same
code in both places: [`player.js`](../../docs/excerpts/player.js) and
[`lab-library.mjs`](../../docs/excerpts/lab-library.mjs). What this folder adds
is the shell that reads the folders for the page, and the page around it.

The take format is [LIBRARY_SPEC §8](../../docs/LIBRARY_SPEC.md) (takes, add-ons
from other pieces, rating and tags, shared zips); the messages the page and the
shell trade are §8.4.

## What it does

- **Finds the takes.** The library's take items (`mtilt-take`, Vane's
  `vane-take`, GloriArp's `learner-take`) and the take folders under the takes
  folders: `~/Music/MTILT/Takes` (or `ENKERLI_TAKES_DIR`), Vane's older
  `~/Music/Vane/Takes`, and on the iPad the suite's App Group folder. **Look
  again** reads them afresh after a piece keeps a new take.
- **Plays one**, with everything the browser page shows: the notes, the
  sound, other pieces' sounds beside it (Cushion's wet and dry), Twirl's
  gestures, Serpe's patterns, the grid, TUBS and spectrogram views.
- **Gets out of the way.** On a wide window the takes are a column on the
  left of the player; on a narrow one they fold away once a take plays.
  *Hide the takes* / *Show the takes* does either by hand.
- **Lets you put the lanes in your order.** Drag a lane by the grip at the
  start of its name (mouse, pen or finger), or focus the grip and use the up
  and down arrow keys. The order is remembered and goes with a download.
- **Takes a sound you bring.** *Add a sound…* (say, the render you bounced in
  your DAW) keeps it in the take's folder and lists it in
  `lanes/musicker.json`, so it plays as a lane, with a spectrogram, every time
  the take opens. A take with no folder here (one opened from a zip) plays it
  for this visit only. *Play a MIDI file…* plays a MIDI file that belongs to
  no take, and *Add a sound…* adds its render beside it.
- **Rates and tags it.** Written into the take's own folder as `curation.json`
  (§8.2), so the rating travels with the take. This is the only file the
  player ever writes; `take.json` and everything a piece kept stay as kept.
- **Shares it**, through a save dialog: *Share this take as .zip* (the take,
  its add-ons, its rating and the views in use, §8.3, with no path of this
  computer in it), and under the player's Details, *One HTML file* (the
  player and the take in one page that opens anywhere, offline), a folder for
  a web host, or a video. A take marked private (`localOnly`) asks once before
  any of these: sharing it is the musicker's call, and the player doesn't make
  it for them.
- **Opens a shared take** (*Open a shared take (.zip)*), including one the
  Finder compressed.
- **Plays it into the host.** The take's sound comes out of the plugin's
  stereo output and its notes out of its MIDI out, so the DAW's mixer, its
  effects and its synths get them. While the host's transport runs, the take
  follows it (it starts where the host's timeline starts, and a host loop
  loops it) and the cursor follows the host; when the host is stopped, Play
  in the page plays it through the host on the plugin's own clock. *Play
  through the host* turns this off, and the page plays it through the
  computer's output as the browser page does. The standalone app plays through
  its audio device the same way.
- **Remembers which take was open**, with the host's project.

It loads as an instrument (AU `aumu`), so a host gives it an audio track.
MIDI that comes in passes through untouched, merged in time order with the
take's own notes.

## What it doesn't do yet

Said plainly, because each of these is the obvious next question:

- **Through the host, only the heard sound and the notes.** One sound at a
  time goes to the host (the one picked with Hear), not the parts' own sounds
  or the voice input, and of the MIDI only notes, breath (CC2) and expression
  (CC11): bends and pressure are drawn but not sent yet. A take with no
  recorded sound sends its notes only (the sketch synth stays in the page).
- **No time stretch.** Following the host, a take plays at its own tempo from
  the start of the host's timeline, whatever the project's tempo.
- **Nobody has opened it in a host or on an iPad yet.** On Linux the plugin is
  built and tested here (below), the host playback block by block in a test
  host; the Mac and iPad builds are compiled by CI only. Nobody has listened
  to a take through it, through a host or otherwise.
- **Large takes are slow to open.** Each file crosses from the shell to the page
  as base64 text; a few minutes of WAV is fine, an hour is not.
- **Two take folders with the same name** (the same take under two takes
  folders) show as one: the first found.
- **Moving the library** (the movable location, mtilt-suite #154) isn't wired
  in: `takesDir()` in `TakeMessages.hpp` is a stand-in until that lands in
  `SuiteLibrary.hpp`, and the player has no Move control.

## Where things are

| | |
|---|---|
| `core/TakePlayerCore.hpp` | the messages, without DPF (session, save and open dialogs, and the two shared handlers below) |
| `core/HostPlayback.hpp` | the take into the host: reads the WAV, plays it and the MIDI on the host's clock or its own, ends every note it starts (`takePlayerHost…` messages) |
| `../consort-dpf/core/TakeMessages.hpp` | the takes folders: finding take folders, reading their files, writing `curation.json`, and the rules on what a page may reach |
| `../consort-dpf/core/LibraryMessages.hpp` | the suite library, as every DPF shell answers it |
| `plugins/TakePlayer/` | the DPF plugin, its Linux UI and its WKWebView page (Mac and iPad) |
| `page/` | the page: `index.html` (the library panel's markup, same ids as `lab.html`), `main.mjs` (connects it to the shell), `shell.mjs` (asking the shell, matching answers), `host.mjs` (the take through the host) |
| `WebUI/index.html` | the page built into one file by `WebUI/build.mjs`, committed; CI checks it is current |
| `apple/` | Mac and iPad, through enkerli-dpf's glue and clap-wrapper, as GloriArp |

Identity, which never changes once a project has saved it: CLAP
`com.enkerli.takeplayer`, AU `aumu` `TkPl` `Enke`, bundle id
`com.enkerli.takeplayer`. It was `aumi` (a MIDI processor) on 2026-12-14
only, before anyone saved a project with it, and became an instrument so its
sound reaches the host.

## Building

On Linux:

```
git submodule update --init --recursive plugins/consort-dpf/dpf plugins/enkerli-dpf
make -C plugins/takeplayer-dpf          # bin/: TakePlayer (JACK), .lv2, .clap, .vst3
make -C plugins/takeplayer-dpf test     # the core (plain, ASan, TSan) and the CLAP in a minimal host
make -C plugins/takeplayer-dpf install  # into ~/.lv2, ~/.clap, ~/.vst3
```

On the Mac (Apple Silicon), from `~/Documents/Coding/mtilt-suite`:

```
git submodule update --init --recursive plugins/consort-dpf/dpf plugins/enkerli-dpf
plugins/takeplayer-dpf/apple/build.sh
```

That installs `TakePlayer.clap`, `.vst3` and `.component` in
`~/Library/Audio/Plug-Ins` and builds `TakePlayer.app` in
`plugins/takeplayer-dpf/build-mac/`. For the iPad,
`IOS_TEAM=XXXXXXXXXX IPAD="My iPad" plugins/takeplayer-dpf/apple/build.sh --ios`.

After changing the page, or `player.js`, `player.css`, `chords.js` or any of
the library modules in `docs/excerpts`: `node plugins/takeplayer-dpf/WebUI/build.mjs`.
With Playwright installed it then runs `page/smoke.mjs`: the built page in
Chromium behind a pretend shell that answers from `docs/excerpts/samples`,
through listing, playing, rating, sharing as .zip and as one HTML file, and
reopening on the take that was open.

## What was checked, and how

- `tests/core_test.cpp`: 40 checks on the shell's side, against a copy of the
  sample takes, including thirteen ways a page might try to read outside a take
  folder (`..`, links out, hidden files, other folders, a take folder outside
  the takes folders) and four ways to write something other than a rating.
  Two of those checks were planted against (the link check and the hidden-file
  check removed) and failed as they should.
- `tests/clap_host_test.cpp`: the built CLAP in a minimal host: identity,
  ports, MIDI through in time order, the session.
- `page/shell.test.mjs` (in `npx vitest run`): answers matched out of order,
  refusals, a shell that never answers, files read once.
- `page/smoke.mjs`: the page end to end in Chromium, as above.

None of this is the plugin in a real host, which is the next check, and it
needs a Mac or an iPad.
