# Player Kit: excerpt pages

Turns a recording into a page under `docs/excerpts/<slug>/`, published with the rest of the site at
`https://enkerli.github.io/mtilt-suite/excerpts/`. Each page shows what was played (the notes, and the
breath as CC2) against what came out, on one time line, and links back to the suite tool that made it.

What a page can hold, from least to most:

1. **MIDI alone.** The page plays it through a plain sketch synth (CC2 drives level and brightness).
2. **MIDI + the bounced audio.** The audio is the clock; the roll, CC2 and waveform follow it.
3. **+ a screen capture**, played in sync above the roll (muted; the audio carries the sound).
4. **+ the audio input** that drove the sound (a voice into a synth, a sidechain, an effect's dry
   signal): a second waveform, muted until the reader turns on **Hear input**, for a before/after.

## What the roll shows

Notes as bars at the pitch played. When a note is bent (MPE, or plain pitch bend), its pitch line follows the
bend, as thick as its pressure. The range comes from the file (RPN 0) or, as in Vane, 48 semitones on MPE member
channels and 2 elsewhere. The lane below shows whichever controllers the take uses, in Vane's colours: breath
(CC2), expression (CC11), pressure (channel or polyphonic) and slide (CC74), each with a switch. Above the roll,
**Now** names what sounds at the playhead, bends in cents (as in the video), and **the span** shows it as Vane's
Play view does: one cell per note over the range, and for each sounding note a mark at its note plus its bend,
as wide as its pressure or the breath (whichever is stronger), with a dot as high as its slide. MPE voices keep
one colour (Vane's voice colours) across the span, the roll and the lane, where slide is dashed.

## Views beside the lanes

The lanes (the span, the roll, the chord lane, what you did and the sound) always show. **Add a view**, at the
top of the player, adds another view beside them: **Grid** and **TUBS** whenever the take has notes, and
**Spectrogram** whenever it has recorded sound. Each added view has its own line with its options, ↑ and ↓ to
change the order, and **Remove**. Views that run along time go under the roll, in the order chosen; the
grid, which shows the moment rather than time, stands upright on the right of the lanes unless it is set to lie
down as a lane (under the lanes on a narrow screen). The player remembers the views, their order and where the
grid stands, and a download keeps them: a page can set `views` (e.g. `["grid", "spectrogram"]`) and
`gridPlace` ("side" or "lane") in its data. A page from before, with `view` ("lanes", "grid", "tubs" or
"spectrogram"), still opens with that one view added. From code: `api.setViews([...])`, `api.addView(v, option)`,
`api.removeView(v)` and `api.setGridPlace(p)`.

## Grid view

The grid lights the notes as they sound on an isomorphic layout, where each step across or up is always the
same interval, so a chord or a run keeps its shape wherever it sits:

- **Hex, Exquis (thirds):** right a semitone, up-right a major third, up-left a minor third, as Exquis starts
  (the default). Upright it is the device itself: 11 rows of 6 and 5 cells.
- **Hex, harmonic table:** right a major third, up-right a fifth, up-left a minor third.
- **Hex, Wicki-Hayden:** right a whole tone, up-right a fifth, up-left a fourth.
- **Square, in fourths:** right a semitone, up a fourth.

Lying down, the grid takes the fewest rows that hold every note of the take; upright, it starts from the
layout's own height and grows only if a note falls outside (all parts, so hiding one moves nothing). Parts and
MPE voices keep their colours as a dot in the lit cell. The player remembers the layout; a page can set `grid`
("exquis", "harmonic", "wicki" or "fourths") in its data.

## TUBS view

**TUBS** (the time unit box system) shows the take as rows of boxes, one box per step, filled where a note
starts, darker the harder it was played. It suits rhythm and loop takes, and it reads the same way UPI does.

- **Rows:** a drum part (MIDI channel 10, or every note when the page sets `drums: true`, as the library
  does for a take whose notes lanes say `role: "drums"`, like Serpe's) gets a row per drum, named as in General MIDI, cymbals on top and
  the kick at the bottom. Pitched notes get a row per pitch, high to low, while the take fits in 16 rows;
  past that, each part gets one row.
- **Box:** 1/8, 1/16 (the default), 1/16 triplets or 1/32. The boxes count from the start of the file, in its
  tempo map and its first time signature (4/4 when it names none). A note more than a quarter of a box off
  its box is counted, and the count shows beside the menu.
- **Pages:** two bars at a time (one when a bar has more than 32 boxes), turning as the take plays. The box
  that is playing is outlined; bar numbers and beat numbers run along the top.

Rows cover every part, so hiding a part dims its rows rather than moving the others. The player remembers
the box length; a page can set `tubsStep` ("8", "16", "16t" or "32"), and `api.addView("tubs", "8")` adds
the view with that box from code. The video export still draws the lanes.

## Trying pages on your own computer

Serve the repository with `python3 tools/serve.py` from its top folder, then open a page under
http://localhost:8000/docs/excerpts/. Unlike `python3 -m http.server`, it turns caching off, so after a
`git pull` a reload always runs the new player.js instead of the one the browser kept.

## Spectrogram view

**Spectrogram** shows the take's recorded sound as frequencies over time, louder darker, from 40 Hz to 16 kHz
on a log scale, on the same time line as the lanes (click or drag it to move the playhead). It is worked out
in the page from the sound that is the clock (the rendered sound, else the first part's audio), the first
time the view is shown; nothing goes to a server. A MIDI sketch from the built-in synth has no timbre worth
looking at, so a take without recorded sound doesn't offer the view.

- **Brightness line:** the spectral centroid, the frequency the sound's energy balances on, smoothed over a
  tenth of a second and left out where the sound is quiet. It is the one timbre descriptor with a clear
  acoustic correlate (brighter sounds sit higher). The value at the playhead shows top right, and the
  description on the view's own line gives the take's usual brightness.
- The line is on by default and can be switched off, for listening first and looking after; the player
  remembers the choice, and a page can set `brightness: false`.

Roughness and fullness lines, and a switch between two renderings of the same notes, are planned next to it.
The video export still draws the lanes.

## Chords

Between the span and the roll, the **chords** lane shows the take's chords in time, one block per chord with
its name, the current one outlined; **Now** starts with the chord at the playhead, and clicking the lane seeks.
The lane's heading says where the chords come from, in this order:

1. **Written in the file:** chord markers (meta 0x06), as GloriArp, the Learner, ProgGenie and MIDIcurator
   write them. Markers that are not chord names (such as Vane's "Vane take: …") are skipped.
2. **Played on the chord channel:** notes on channel 16 (or 1), when the take also has notes elsewhere.
   **Details → Chord channel** picks 16, 1 or none, and shows only when it matters (a page can set
   `chordChannel` in its data).
3. **Read from the notes:** wherever three or more pitch classes sound together. A take that never has more
   than two notes at once (a wind line, legato overlaps) says "No chords: the take is a single line".

Names come from the theory core (`detectChord`, the shared chord dictionary and its spelling), so they match
the rest of the suite. That code is bundled into `docs/excerpts/chords.js` (window.EnkerliChords), loaded
before `player.js`; without it the player works as before, with no lane. After changing
`docs/excerpts/chord-lane.mjs` or the theory core, regenerate it with `node tools/player-kit/chords-bundle.mjs`
(`--check` fails when it is stale, and so does `chord-lane.test.mjs`).

## Parts

A MIDI file with notes on more than one track (a type-1 file, one track per voice, as Consort or a DAW writes
it) shows each track as a part: its own colour on the span, the roll and the lane (breath and expression per
part, expression dashed), its name in **Now**, and a switch to hide it. Parts can also come from separate files
(`--part`, or several MIDI files in the lab), each with its own audio if it has one: that audio plays along
with its own lane, and hiding the part mutes it. With one mixed recording, give it as the audio as usual.

## Lining up the MIDI with the sound

Under the player, **Line up the MIDI with the sound** has the MIDI's offset (in ms; positive is later) with
nudge buttons, and its tempo. Keys: `[` and `]` move the MIDI 10 ms (with Shift, 1 ms). **Guess from the
sound** matches the MIDI's loudness (breath, or velocity, with pressure) and its note starts against the
sound's loudness and its jumps, over offsets and tempos, and keeps the file's tempo unless another one fits
clearly better, with a dozen notes or more to go on (a tempo within 0.4% of a whole number is taken as that number). It says how good the match is;
check it by ear. On Alex's Scarborough Fair, it found 132 BPM for a file written at 110, and 120 BPM for a
Vane take that Bitwig had squeezed into a 132 BPM project.

**Fit to the sound's length** is for a MIDI file whose beat grid is wrong but whose playing is right (a Vane
take dragged into a project at another tempo, before Vane wrote the host's tempo): it stretches the notes,
first start to last end, over the sound, from where it starts to where it falls away, and says by how much.
On take 2026-12-05 23-51-01 against Bitwig's export of it (`track1.mid`, 132 BPM) it finds ×1.098, so 120
BPM, with the MIDI 286 ms later: the take's own tempo and first note.

The panel shows the options that keep the setting (`--offset 0.03 --bpm 132`): give them to the excerpt
tool. A download (below) keeps them too.

## Taking an excerpt elsewhere

**Details → Download this excerpt** gives either **one HTML file** (the player and every file inside it: it
opens from the disk and goes anywhere a single file can) or **a folder (.zip)** with `index.html`, the player,
the media and a README with the iframe to paste, for any web host (WordPress uploads, Netlify, GitHub Pages).
The lab has the same buttons, so files that were never published can be packed too. From the command line:
`--standalone out.html` and `--package DIR` (the folder and its .zip).

## Other sounds of the same take (Cushion's wet and dry sound)

When another piece adds its sound to a take (LIBRARY_SPEC §8.1: Cushion answers Vane's Keep with the wet
sound and the dry sound it heard), the page's data lists them under `sounds`:
`[{ name, audio, audioType, start, role }]`, where `start` is where the sound begins in the take, in
seconds, and `role` is `wet`, `input` and so on. Each gets a lane under the take's own sound, lined up
with it, and every sound lane has a **Hear** choice: one sound is heard at a time, and switching goes on
from the same moment, playing if it was. The clock plays the sound heard, so a reverb's tail rings past
the end of the take. The waveform of the sound heard is drawn in full, the others faded, and the
spectrogram shows the sound heard (worked out once per sound).

The first sound heard is the page's `hear` (a role, or `main` for the take's own sound), else the kind
picked last on this computer, else the wet sound. Downloads keep the sounds and which one is heard; a
video records the sound heard.

The lab reads them from the take's `lanes/` folder, for Vane's takes and the suite's. The sample take
(`docs/excerpts/samples`) has a made-up Cushion answer, to try the switch without Vane and Cushion.

## From the suite library

The lab page (`docs/excerpts/lab.html`) also opens the suite library folder and lists the takes in it,
newest first, with a search over the Sound, the chords and the date. Vane (Frankensax included) adds a
take to the library each time you keep one (an item of format `vane-take` that points at the take's
folder), and GloriArp adds its takes with their MIDI file inside.

- A **GloriArp take** plays at once, through the sketch synth.
- A **Vane take** needs its folder, since the library item only points at it: the page asks once for
  Vane's takes folder (`Music/Vane/Takes`). In Chromium the page remembers that folder and only asks
  next time whether it may read it again.

The library folder is opened with a plain folder input, because Chromium's folder picker refuses
`~/Library` on macOS and `%APPDATA%` on Windows, which is where the library is. Nothing is uploaded
and nothing is written to the library. The pure part (reading items, searching, matching a take to its
folder) is `docs/excerpts/take-library.mjs`, with its tests.

**Rating and tagging.** Choosing a take in the list also shows its rating (five stars, or "No rating")
and its tags (type them and press Enter; commas separate several). The row shows both, the search box
finds tags, and the filters above the list show only takes rated at least so many stars, or tagged with
the chips you press, and can put the best rated first. They're kept in this browser and, when the takes
folder came from Chromium's picker, in the take's own folder as `curation.json` (LIBRARY_SPEC §8.2);
the browser asks once before the page writes there.

**Sharing a take as a .zip.** "Share this take as .zip" (in the library section, and "The take, to share"
under the player's Details) packs the chosen take as `<take name>.mtilt-take.zip`: its folder, the sounds
other pieces added, its state, its rating and tags, its library item (its folder rewritten to the path inside
the zip, so no home path goes with it) and the views in use. "Open a shared take (.zip)" opens one, a zip a
piece's Keep made in a browser (Twirl, Serpe), or a take folder compressed in the Finder; the take joins the
list, with its rating, tags and views. Layout: LIBRARY_SPEC §8.3. `docs/excerpts/samples/zips` holds two
zips to try.

To put a shared take on this computer, where the pieces and the library find it:

```sh
node tools/player-kit/unpack-take.mjs "Twirl, Two rings.mtilt-take.zip" --dry-run   # what it would write
node tools/player-kit/unpack-take.mjs "Twirl, Two rings.mtilt-take.zip"
```

The take goes in `~/Music/MTILT/Takes/<Piece>/` (`--music` for another MTILT folder), its items in the
library folder's `items/` (`--library`), each item's folder made the real path again. A take or an item
already there is left as it is.

**Serpe's takes.** Serpe's notes pick General MIDI drums, so its takes say their notes lanes are drums:
the sketch synth sounds them as drums (a thump, a noise burst, a click, as plain as the rest of the sketch;
notes on channel 10 sound this way in any take), the TUBS view opens first unless you chose other views,
and your taps have a row of their own. Each pattern is marked on a lane when it went on stage, by its UPI,
from the take's `state/patterns.json`. `docs/excerpts/samples` holds a Serpe take to try.

## One command per take

```bash
node tools/player-kit/excerpt.mjs "~/Music/Vane/Takes/2026-11-30 05-23-12 Frankensax (Dio)" --title "Tongued descent"
```

From a Vane take folder it reads `take.mid`, `take.wav`, the Sound (`take.json`) and the preset's name
(`take.vanepreset`; the preset file itself is never copied). Options:

| Option | What it does |
|---|---|
| `--title "…"` | The page title (default: Sound and date) |
| `--voice in.wav` | The audio input, for the before/after lane |
| `--screen cap.mov` | A screen capture to play in sync (`--screen-offset s` if it starts late or early) |
| `--video` | Also render an MP4 (for Substack), see below |
| `--note "…"` | A sentence for the index |
| `--app consort` | The tool that made it (default `vane`; any card id in `docs/site.md`) |
| `--audio f.wav` | Use other audio than `take.wav` (a DAW's recording, the signal after an effect). With a take folder it is **lined up with `take.wav` automatically** (cross-correlation) |
| `--align-from dry.wav` | For a wet recording (after Cushion, say), take the offset from the dry one recorded alongside it |
| `--audio-start s` | Or set the offset by hand: seconds to cut from the start (negative: silence to add) |
| `--normalize` | Bring the audio's peak to −1 dB |
| `--midi f.mid` | Without a take folder (any tool's MIDI; `--audio` for its bounce) |
| `--offset s` | Move the MIDI later (negative: earlier) against the audio, in seconds |
| `--bpm N` | The tempo the MIDI should have had (a file written at the wrong tempo): its times scale by file tempo / N |
| `--guess` | Find the offset and the tempo from the sound, as the player's **Guess** does |
| `--fit-tempo` | Stretch the notes over the sound's length (the file's beat grid is wrong, the playing right), as **Fit to the sound's length** does; prints the ratio |
| `--no-fit` | Leave the MIDI's length alone (otherwise it is fitted to the audio's, see below) |
| `--part "Name=f.mid[,f.wav]"` | A part from separate files (repeat for each) |
| `--package DIR` | Also write the excerpt as a folder for any web host, and its .zip |
| `--slug name` | Choose the slug; otherwise it comes from the title and **stays** with that take after |
| `--standalone out.html` | Also write one self-contained HTML file (media inlined) |
| `--index` | Only rebuild `docs/excerpts/index.html` |

The page's MIDI file is lined up with its audio and says so: with `--offset`, `--bpm` or `--guess` it is
rewritten (one tempo, the same seconds), and with audio it is **fitted to the audio's length**: notes that start
after the end are dropped, notes that last past it are cut, controllers after it are dropped (by track, since a
DAW that exports a clip of the wrong length can leave a track's breath a whole clip after its notes), notes
without an end are ended, and the end marker goes where the audio ends. Each change is printed, and kept in
`excerpts.json` as `midiFixes`. The MIDI file on the page then lines up with the audio in a DAW too, at its tempo.

Running it again on the same take updates the page in place (same slug), keeping its voice, screen, video,
offset and tempo unless you give new ones. Audio is stored as AAC (`audio.m4a`, 192 kb/s, about 1.4 MB a
minute); checked against the WAV in Chromium, it keeps sample-accurate sync with the MIDI.

`docs/excerpts/excerpts.json` lists the published excerpts; `index.html` is generated from it, with
copy buttons for each excerpt's WordPress iframe and its Substack link and MP4.

## Video (for Substack)

`--video` draws the player's frames one by one (no screen recording, so nothing drops) and muxes the
excerpt's audio (aligned and normalized as above): `docs/excerpts/<slug>/<slug>.mp4`, 1280×720, light palette, about 0.5 MB for 15 s.
It needs ffmpeg and Playwright's Chromium (`npx playwright install chromium`; if the version Playwright
wants is missing, it uses any headless shell already in its cache). Run `npm ci` first in a fresh
worktree. The screen capture and the voice are not in the video yet.

## Try it without publishing

`docs/excerpts/lab.html` loads MIDI, audio, screen capture and input files from your disk into the
same player. Nothing is uploaded.

## Files

- `docs/excerpts/player.js`, `player.css`: the player (no dependencies), shared by every page.
- `docs/excerpts/chords.js`: the chord lane's logic (`chord-lane.mjs` and the theory core), generated by
  `tools/player-kit/chords-bundle.mjs`.
- `tools/player-kit/excerpt.mjs`: the command above. `video.mjs`: the MP4.

This replaces the v0.5 kit (`vane_package.py`, `vane_video.py`, one template with everything inlined as
base64): pages now share the player and keep media as small sibling files.
