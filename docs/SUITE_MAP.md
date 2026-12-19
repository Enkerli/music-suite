# How the suite pieces fit together

*Started 2026-12-12, on the `suite-map` branch. A map of the chord- and
part-related pieces: what each one is for, what moves between them, the
order they sit in on a track, and how they share the suite library. It
complements [PLAN_2027.md](PLAN_2027.md) (where the work goes next),
[LIBRARY_SPEC.md](LIBRARY_SPEC.md) (the library's format) and
[GLORIARP.md](GLORIARP.md) (the GloriArp plugin, formerly Learner, in depth).

Renamed the same day: **the Learner plugin is now GloriArp**
(`plugins/gloriarp-dpf`). This map was written just before, so where it
says *Learner* it means that plugin; `@enkerli/learner` stays the name of its
learning engine.*

---

## 1. The short version

- **One question per piece.** ProgGenie answers *what the harmony is*.
  Learner answers *how a part moves*, by listening. GloriArp answers *how a
  part plays over these chords*, from a phrase or a style. PitchFold answers
  *which pitches are allowed*. Consort answers *how the whole tune is
  arranged*. MIDIcurator answers *what we keep and how we find it again*.
- **Three things move between them**, and only three: **chords** (a
  progression), **material** (a phrase, a style, or a Learner model), and
  **notes** (a clip, or live MIDI).
- **On a track, chords travel on MIDI channel 16.** Consort already sends its
  chords there and Learner already listens there. ProgGenie now can too.
- **The library is the meeting place for material.** Every piece that makes
  something worth keeping writes it to the shared folder; every piece that
  plays material reads from it.

## 2. One job per piece

| Piece | Its job | Takes in | Gives out | Where it runs |
|---|---|---|---|---|
| **ProgGenie** | Writes progressions from corpus statistics; voices them | key, mode, bars, style settings; played chords (MIDI in) | a progression (leadsheet), a voiced clip | webapp; plugin `aumi Prst` (JUCE, `progression-studio-plugin`, product name *Progression Studio*) |
| **Learner** (now the GloriArp plugin) | Learns how a part moves (comping, bass, melody, drums) from what is played, and plays new takes of it over any chords | MIDI in (the part, and chords on 16); typed chords; styles from the library | takes (live MIDI and clips); models; styles | plugin `aumi GlAr` (DPF, `plugins/gloriarp-dpf`) |
| **GloriArp** | Plays a part over chords from one curated phrase or a style, with variety, pocket and articulation | a source phrase or a style; a progression | a phrase, as notes | the `accompaniment` package, played by MIDIcurator, Workspace, `msuite accompany`, and Learner's replay and style sources |
| **PitchFold** | Folds incoming pitches into a chosen pitch-class set | MIDI in | MIDI out | plugin `aumi Pqf1` |
| **Take Player** | Finds the takes every piece kept, plays them with their lanes, and keeps the musicker's ratings and tags with them; shares a take as a .zip or one HTML file | the suite library; the takes folders (`Music/MTILT/Takes`); a shared .zip | `curation.json` in a take's folder; shared zips and HTML pages | webapp (`docs/excerpts/lab.html`); plugin and app `aumu TkPl` (DPF, `plugins/takeplayer-dpf`) |
| **Serpe** | Rhythm patterns in UPI notation | its pattern, host transport | MIDI out | plugin `aumi RPEd` (JUCE, `rhythm_pattern_explorer`) |
| **Consort** | The arranging hub: melody, chords, parts, versions | a tune (leadsheet, ABC, recorded line) | a part per channel, chords on 16 | page; plugin `aumi Arrg` (DPF) |
| **MIDIcurator** | The library and its curation: browse, tag, audition, compare | clips, files, library items | clips, phrases, styles | webapp; plugin `aumi Mcur` |
| **Workspace** | Modular glue for trying combinations | modules on one bus | bus notes, host MIDI | webapp; plugin `aumi Wksp` |
| **Vane** (and other instruments) | Sound | MIDI | audio | plugin `aumu VAne` |

Every plugin code above was checked against the plugin's own build files on
2026-12-13, and [STATUS.md](STATUS.md) §2 lists them all; `tools/status-check.mjs`
fails if a code here is missing there. `Prst` and `RPEd` are the JUCE
plugins' codes and stay: the parked Swift twins use `PgGn` and `Srpe` on
purpose, so each can sit beside its JUCE build.

GloriArp is an engine more than a device. "GloriArp as its own plugin" is
still open in PLAN_2027 §3.2; this branch answers it for now by making
**Learner the live GloriArp on a track**: Learner already replays the bars
just heard through GloriArp's engine, and now also plays a GloriArp style
from the library (§5). A separate GloriArp plugin would only add a second
device with the same engine and less listening.

**Decided 12-12 (Alex): Learner becomes GloriArp.** The "glorified
arpeggiator" is about making and playing fun patterns from chords: a plain
arp repeats up, down or bloom; a glorified one makes those patterns
expressive and adaptive; GloriArp goes further with styles it learns,
without getting into complexity. Learning and playing "in style" is one
piece, so Learner takes the GloriArp name and is built as a suite plugin and
app like the others (with an icon, for the iPad first). GloriArp was never
its own plugin or app, so nothing clashes. MIDIcurator's GloriArp panel keeps
playing styles, and the shared library is what links the two (§6).
**Done 12-12:** renamed on this branch (plug-in ids, files, page, docs); its
icon is `packages/ui/icons/gloriarp.svg` (a chord unfolding into a moving
pattern that lands on one bright note), with the iPad's sizes in
`plugins/gloriarp-dpf/apple/Assets.xcassets`. The iPad build followed the
same day: an AUv3 (`aumi GlAr Enke`) in an app that is also a standalone
GloriArp, as Consort's is (`apple/build.sh --ios`), compiled by GitHub's
`gloriarp-dpf` check. On the iPad the app and its AUv3 each keep their own
library folder until an App Group lets them share one.

## 3. What moves between pieces

| What | Format | Who makes it | Who uses it |
|---|---|---|---|
| **Chords** | bar notation (`Dm7 \| G7 \| Cmaj7`), or notes on channel 16 | ProgGenie, Consort, a typed field, a player | Learner (Play over / Follow the chord channel), GloriArp, Consort |
| **Phrase** | GloriArp `AccompanimentPhrase` (notes as chord-relations) | MIDIcurator (from a clip), Learner replay (from the bars heard) | GloriArp (source phrase) |
| **Style** | GloriArp `StyleModel`: one bar of per-slot statistics over one chord | MIDIcurator (learned from clips), Learner (Save as style) | GloriArp in MIDIcurator, Workspace, `msuite accompany`; Learner's style source |
| **Model** | `enkerli.learner`: cells, transitions, step statistics, per mode | Learner | Learner only; it can become a style |
| **Clip** | notes with timing (`.mid`, or the host clip a plugin loops) | everything that plays | the host, MIDIcurator, Learner (Open .mid) |

### Model or style?

These stay two formats, on purpose, and the words are kept apart:

- A **model** is Learner's working memory. It keeps whole bars as cells,
  the order they came in, and how much each was varied, and it keeps
  learning. Only Learner reads it.
- A **style** is the suite's exchange format for "how a part plays". It is
  smaller: one bar of statistics against one chord. Every player in the
  suite reads it.

So "Export for GloriArp" becomes **Save as style**: a Learner model folded
into the format everyone shares. Learner can play a style too, whoever made
it. One format would mean either throwing away what Learner keeps, or
teaching every player Learner's cells. Neither helps a musicker today.

## 4. On a track

A MIDI-effect chain reads left to right. The rule of thumb: **what decides
the harmony first, what makes the part next, what constrains pitch last,
then the instrument.**

```
 ProgGenie ──▶ Learner ──▶ PitchFold ──▶ instrument
 (chords on 16)  (part on its     (optional)     (Vane, a sampler…)
                 output channel)
```

- **ProgGenie** passes what it receives straight through and adds its
  progression. Its *Channels* setting puts the whole chord on 1 or on 16 (or
  splits it); Learner's *Chord channel* setting picks the same one. Before
  this branch ProgGenie only had channel 1, which Learner would have learned
  as the pattern unless told otherwise.
- **Learner** listens for the part on any channel but 16 (or one you pick),
  follows chords on 16, and plays its take on its output channel. Its
  *Pass input through* lets the chords reach the instrument too, if you want
  to hear them.
- **PitchFold** after Learner folds the take into a scale or set. Put it
  *before* Learner instead to fold your own playing before it is learned.
- **Instrument** last. To hear chords and part on different sounds, filter
  by channel on two tracks, as Consort's README suggests.

**Consort** is a track of its own: a part per channel (1 to 5), chords on
16 (or 1: *Chord channel*, beside *Chords heard under it*). Its chords can feed Learner the same way ProgGenie's do (Consort on
the track, Learner after it with *Follow the chord channel*).

**Serpe** is a source, like ProgGenie: put it first, and Learner in drum
mode after it learns its patterns.

### The channel convention

The chord channel is a **setting** on both ends, not a fixed number
(Alex, 12-12). Chords are global information, and MPE has two global
channels: 1 (the lower zone's) and 16 (the upper zone's). Channel 1 is
Alex's preference for anything global in an MPE setup; 16 is safer when
channel 1 is crowded, since many non-MPE controllers send on 1. The suite's
defaults stay on 16 (Consort, Learner, ProgGenie's *whole chord on 16*).

| Channel | Carries |
|---|---|
| 16 or 1 | the chords: 16 by default; 1 where it is free (MPE's lower-zone global channel) |
| 2–15 | MPE notes, when an instrument wants them (Consort's MPE out) |
| 1–5 | parts and patterns (Consort's parts, Learner's take by default) |
| 10 | drums, by General MIDI habit: Learner's drum takes when its output channel is *Auto*; the convention to apply to Serpe and the drum-kit pieces next |

## 5. Learner and ProgGenie both feeding GloriArp

There are two paths, and both now work.

**Live, on one track.** ProgGenie (chord channel) → Learner. Learner plays
GloriArp's engine from one of three sources:

1. **What it learned**: new takes from its model.
2. **The bars just heard**: the last bars you played, as a GloriArp source
   phrase, replayed over the chords.
3. **A style from the library** (new): any GloriArp style, from MIDIcurator
   or saved by Learner itself, sampled fresh on each round.

In every source, ProgGenie's chords arrive on 16 and Learner plays over
them. *Variation* and *Wander* mean the same thing in all three (§7).

**Through the library.** Learner saves a model as a style; MIDIcurator's
GloriArp (and Workspace, and `msuite accompany`) plays it over a
ProgGenie progression that ProgGenie exported to MIDIcurator.

## 6. The shared library

One folder, one envelope file per item (`items/`), as LIBRARY_SPEC.md
describes: `~/Library/Application Support/MTILT/Library` on macOS,
`$XDG_DATA_HOME/mtilt/library` on Linux, `%APPDATA%\MTILT\Library` on
Windows.

| Kind (format) | Written by | Read by |
|---|---|---|
| `style-model` (`enkerli.learner`) | Learner (Save model) | Learner (Load); MIDIcurator (Suite library panel, folded into a GloriArp style) |
| `style-model` (`gloriarp-style-model`) | Learner (Save as style); MIDIcurator (Suite library panel, Keep in the library, plugin; a browser downloads the file) | Learner (style source); MIDIcurator (Suite library panel) |
| `clip` (`learner-take`) | Learner (every new take, named for you) | MIDIcurator (Suite library panel, into its clips), Learner |
| `progression` | ProgGenie (Save to library, in the plugin, also keeps it in the folder), MIDIcurator | Consort, MIDIcurator |
| `clip`, `phrase`, `pattern` | MIDIcurator, Serpe, others | MIDIcurator |
| `phrase` (`abc`), and plain `.abc` tune books in the folder | nobody yet | Twirl (Tunes tab: a tap plays a tune in a Music box) |

The library's app ids now include `consort`, `gloriarp` and `workspace`, so
items those pieces make can say where they came from.

**What is still missing, in order of use:**

1. ~~MIDIcurator *writing* the shared folder~~: done 12-13 for learned
   styles (Suite library panel, *Keep in the library*; midicurator-plugin
   `claude/suite-library-write`, which also carries the unmerged
   `suite-library` reading branch). Reading is done (12-12): its **Suite
   library** panel lists Learner's styles, models and takes; a style joins
   the GloriArp list, a take becomes a clip with its chords as the
   leadsheet. The plugin reads the folder (midicurator-plugin
   `Source/SuiteLibrary.h`); a Chromium browser reads it once the musicker
   picks it; Safari and Firefox can't open a folder. The iPad AUv3 sees its
   own sandbox until an App Group shares the folder.
2. ~~ProgGenie saving progressions to the folder~~: done 12-13 in the
   plugin (progression-studio-plugin `claude/suite-library-write`). Still
   to do: Learner's *Play over* and Consort picking one by name.
3. Consort reading styles for its comping part (PLAN_2027 §3.2).

## 7. Learner's two sliders, in every source

| Slider | Means | What it learned | The bars just heard | A style |
|---|---|---|---|---|
| **Variation** | how far a take strays from what it learned or heard | drops, borrows and loosens hits (cells) | GloriArp variety | GloriArp variety |
| **Wander** | how far it leaves the order it learned, and how much each round changes from the last | leaves the learned order of cells; re-rolls per round | plays the heard bars in another order; re-rolls per round | re-rolls each round's sample and variety |

Before this branch, Wander did nothing on *The bars just heard* with one
round, and the drum replay ignored both sliders.

Since 12-13, GloriArp's pocket has a slider of its own on those two
sources, beside its gate, slides and rhythm (the plugin's README, item 5).
Variation no longer moves the pocket; an older session keeps half its
Variation as its pocket.

## 8. Decisions (Alex, 12-12)

- **Chord channel:** a setting on both ends, 1 or 16 (§4). Defaults stay
  on 16.
- **Drums on 10:** Learner's drum takes play on 10 when its output channel
  is *Auto*. Serpe and the drum-kit pieces should follow (their channels
  are per lane, in the JUCE plugin, so that is a change there).
- **Learner becomes GloriArp** (§2): renamed, and built as a suite plugin
  and app, with an icon for the iPad.
- **Next library step:** MIDIcurator reads the library folder, starting
  with styles, so its GloriArp panel and Learner share them. Done on this
  branch (§6, item 1); writing comes next.
