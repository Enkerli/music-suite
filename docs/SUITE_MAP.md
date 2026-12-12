# How the suite pieces fit together

*Started 2026-12-12, on the `suite-map` branch. A map of the chord- and
part-related pieces: what each one is for, what moves between them, the
order they sit in on a track, and how they share the suite library. It
complements [PLAN_2027.md](PLAN_2027.md) (where the work goes next),
[LIBRARY_SPEC.md](LIBRARY_SPEC.md) (the library's format) and
[LEARNER.md](LEARNER.md) (Learner in depth).*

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
| **ProgGenie** | Writes progressions from corpus statistics; voices them | key, mode, bars, style settings; played chords (MIDI in) | a progression (leadsheet), a voiced clip | webapp; plugin `aumi Prst` (JUCE, separate repo) |
| **Learner** | Learns how a part moves (comping, bass, melody, drums) from what is played, and plays new takes of it over any chords | MIDI in (the part, and chords on 16); typed chords; styles from the library | takes (live MIDI and clips); models; styles | plugin `aumi Lrnr` (DPF) |
| **GloriArp** | Plays a part over chords from one curated phrase or a style, with variety, pocket and articulation | a source phrase or a style; a progression | a phrase, as notes | the `accompaniment` package, played by MIDIcurator, Workspace, `msuite accompany`, and Learner's replay and style sources |
| **PitchFold** | Folds incoming pitches into a chosen pitch-class set | MIDI in | MIDI out | plugin `aumi Pqf1` |
| **Serpe** | Rhythm patterns in UPI notation | its pattern, host transport | MIDI out | plugin `aumi RPEd` |
| **Consort** | The arranging hub: melody, chords, parts, versions | a tune (leadsheet, ABC, recorded line) | a part per channel, chords on 16 | page; plugin `aumi Arrg` (DPF) |
| **MIDIcurator** | The library and its curation: browse, tag, audition, compare | clips, files, library items | clips, phrases, styles | webapp; plugin `aumi Mcur` |
| **Workspace** | Modular glue for trying combinations | modules on one bus | bus notes, host MIDI | webapp; plugin `aumi Wksp` |
| **Vane** (and other instruments) | Sound | MIDI | audio | plugin `aumu VAne` |

GloriArp is an engine more than a device. "GloriArp as its own plugin" is
still open in PLAN_2027 §3.2; this branch answers it for now by making
**Learner the live GloriArp on a track**: Learner already replays the bars
just heard through GloriArp's engine, and now also plays a GloriArp style
from the library (§5). A separate GloriArp plugin would only add a second
device with the same engine and less listening.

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
  progression. With *Channels → Chord channel (16)* the whole progression
  goes out on 16, which is where Learner's *Follow the chord channel*
  listens. Before this branch ProgGenie sent chords on channel 1, which
  Learner would have learned as the pattern.
- **Learner** listens for the part on any channel but 16 (or one you pick),
  follows chords on 16, and plays its take on its output channel. Its
  *Pass input through* lets the chords reach the instrument too, if you want
  to hear them.
- **PitchFold** after Learner folds the take into a scale or set. Put it
  *before* Learner instead to fold your own playing before it is learned.
- **Instrument** last. To hear chords and part on different sounds, filter
  by channel on two tracks, as Consort's README suggests.

**Consort** is a track of its own: a part per channel (1 to 5), chords on
16. Its chords can feed Learner the same way ProgGenie's do (Consort on
the track, Learner after it with *Follow the chord channel*).

**Serpe** is a source, like ProgGenie: put it first, and Learner in drum
mode after it learns its patterns.

### The channel convention

| Channel | Carries |
|---|---|
| 16 | the chords (Consort, ProgGenie's *Chord channel*, Learner's default chord channel) |
| 2–15 | MPE notes, when an instrument wants them (Consort's MPE out) |
| 1–5 | parts and patterns (Consort's parts, Learner's take by default) |
| 10 | drums, by General MIDI habit (Learner's drum takes) |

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
describes: `~/Library/Application Support/Enkerli/Library` on macOS,
`$XDG_DATA_HOME/enkerli/library` on Linux, `%APPDATA%\Enkerli\Library` on
Windows.

| Kind (format) | Written by | Read by |
|---|---|---|
| `style-model` (`enkerli.learner`) | Learner (Save model) | Learner (Load) |
| `style-model` (`gloriarp-style-model`) | Learner (Save as style); MIDIcurator (next) | Learner (style source); MIDIcurator (import) |
| `clip` (`learner-take`) | Learner (every new take, named for you) | MIDIcurator (import), Learner |
| `progression` | ProgGenie (export to MIDIcurator), MIDIcurator | Consort, MIDIcurator |
| `clip`, `phrase`, `pattern` | MIDIcurator, Serpe, others | MIDIcurator |

The library's app ids now include `consort`, `gloriarp` and `workspace`, so
items those pieces make can say where they came from.

**What is still missing, in order of use:**

1. MIDIcurator reading and writing the shared folder itself, not only
   importing files. Then its styles reach Learner without a file step.
2. ProgGenie saving progressions to the folder, so Learner's *Play over*
   and Consort can pick one by name.
3. Consort reading styles for its comping part (PLAN_2027 §3.2).

## 7. Learner's two sliders, in every source

| Slider | Means | What it learned | The bars just heard | A style |
|---|---|---|---|---|
| **Variation** | how far a take strays from what it learned or heard | drops, borrows and loosens hits (cells) | GloriArp variety and pocket | GloriArp variety and pocket |
| **Wander** | how far it leaves the order it learned, and how much each round changes from the last | leaves the learned order of cells; re-rolls per round | plays the heard bars in another order; re-rolls per round | re-rolls each round's sample and variety |

Before this branch, Wander did nothing on *The bars just heard* with one
round, and the drum replay ignored both sliders.

## 8. Open questions for Alex

- Should ProgGenie default to the chord channel when it runs as a plugin?
  It stays on *single* for now, so existing sessions sound the same.
- Is Learner the right home for the live GloriArp, or should the "GloriArp
  as its own device" question stay open?
- The next library step: MIDIcurator reading the folder (most useful for
  styles), or ProgGenie writing to it (most useful for chords)?
