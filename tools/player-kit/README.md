# Player Kit: excerpt pages

Turns a recording into a page under `docs/excerpts/<slug>/`, published with the rest of the site at
`https://enkerli.github.io/music-suite/excerpts/`. Each page shows what was played (the notes, and the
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
| `--offset s` | Shift the MIDI against the audio |
| `--slug name` | Choose the slug; otherwise it comes from the title and **stays** with that take after |
| `--standalone out.html` | Also write one self-contained HTML file (media inlined) |
| `--index` | Only rebuild `docs/excerpts/index.html` |

Running it again on the same take updates the page in place (same slug), keeping its voice, screen
and video unless you give new ones. Audio is stored as AAC (`audio.m4a`, 192 kb/s, about 1.4 MB a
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
- `tools/player-kit/excerpt.mjs`: the command above. `video.mjs`: the MP4.

This replaces the v0.5 kit (`vane_package.py`, `vane_video.py`, one template with everything inlined as
base64): pages now share the player and keep media as small sibling files.
