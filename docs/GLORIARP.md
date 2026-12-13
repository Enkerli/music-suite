# GloriArp: what it does, and its part in the suite

*GloriArp was called Learner until 2026-12-12, when Alex decided it takes the
GloriArp name: a glorified arpeggiator that learns and plays in style
([SUITE_MAP.md](SUITE_MAP.md) §2). The learning engine underneath keeps its
package name, `@enkerli/learner`, and saved files keep their formats
(`enkerli.learner` models, `learner-take` takes), so earlier saves still open.*

*Written 2026-12-12, before the suite looks again at how its pieces work
together. It says what GloriArp is now and what it hands to the rest of the
suite; the open questions at the end are for that review, not decided here.
That review is [SUITE_MAP.md](SUITE_MAP.md), which answers most of them.*

## In one paragraph

GloriArp listens to a musicker play, and learns **how** they play: the rhythm,
the push and pull against the beat, the velocities, the lengths. It keeps each
note not as a pitch but as **what the note was in its chord** (a root, a 3rd, a
♭9, an approach into the 5th). Because of that, what it learned over one chord
can be played over any other, and over any progression. It never decides the
chords: it plays over the chords it is given.

## How it works

1. **Listen.** GloriArp sits on a MIDI track in a DAW (a DPF plugin: CLAP, VST3,
   AU, LV2). Each bar played into it is learned in the current mode: comping,
   bass, melody or drums, one model per mode. The chords it learns over come
   from a typed line, from notes on the chord channel, or from the notes
   themselves.
2. **Learn.** Each bar becomes a *cell* (its hits on a grid, with timing,
   velocity, length and each tone as a chord function). The model also keeps
   which cell followed which.
3. **Play.** A *take* is a walk through those cells, each tone placed over the
   new chord. **Variation** changes hits inside a bar; **Wander** decides how
   often the walk leaves the order the bars were heard in; **Changes over**
   makes the loop several rounds long, each round a new pass, so it doesn't
   repeat every time round. Or GloriArp plays back *the bars just heard* over
   new chords, or *a GloriArp style* from the library, through the GloriArp
   engine (`@enkerli/accompaniment`). The two sliders mean the same in all three sources
   (`docs/SUITE_MAP.md` §7).
4. **Keep.** New takes go to the suite library as they come (while *Keep
   every new take* is on), and Save and Export put models and styles there:

| GloriArp's word | Library kind (format) | What it is |
|---|---|---|
| model | `style-model` (`enkerli.learner`) | the cells and how they follow each other |
| GloriArp style | `style-model` (`gloriarp-style-model`) | the model folded into one bar of per-slot statistics, for GloriArp |
| take | `clip` (`learner-take`) | notes it played, with the chords, seed and settings |

Models stay on the musicker's computer (`localOnly`), since they hold the
gestures of whatever was played into them.

## Tap to play

Added 2026-12-12, as the first playflow for the small local model
([SMALL_LOCAL_MODEL.md](SMALL_LOCAL_MODEL.md)): instead of picking from a list,
the musicker plays chords by tapping, and the taps become what the model learns
from.

- **Chords to tap.** Up to eight chords, typed or taken from the chords played
  over (*From the chords*: each chord once, in order).
- **One groove, eight chords.** With *Tap to play* on, the page makes the take
  once per chord, over that chord alone, with the same seed and settings, so
  every chord shares one rhythm. The plugin gets them as one clip, each note
  marked with its chord (Consort's ClipScheduler groups).
- **Tapping.** Notes on the tap channel (15 by default) choose a chord: the
  first pad note (36, a pad controller's first pad) and the seven above it are
  the eight chords, and the next note (44) is a rest. The page's pads do the
  same. The plugin switches at once, in the audio thread: notes of the old chord
  end and the new chord's notes already under way sound, so a tap lands in the
  groove without waiting for the next hit. Nothing plays until the first tap.
  Tap notes are never learned and never pass through.
- **Taps as choices.** Each tap comes back to the page with when it came, and
  becomes a choice record (`@enkerli/learner`'s `fromTap`): a chord held for a
  beat or more is a *hold* (stronger the longer it was held, up to two bars),
  one left in under a beat is a *skip*, and one tapped again after another is a
  *return*. Each carries the idea typed on the page, which take of it this is,
  and where in the loop the tap came.
- **Sliders as choices** (added 2026-12-13). Setting **Variation** or
  **Wander** by hand is a steering choice too (`fromSlider`, dimension
  `rhythm`): its ends are offered (*as learned* or *loosened*; *in order* or
  *wandering*) and the position says how hard it leans. Only the last setting
  of each slider since the last keep counts, so dragging about leaves one
  choice. A session coming back is not a choice.
- **Keep these choices** saves them to the suite library as a `choice-log`
  item, local only, and starts the next take of the same idea.
- **Follow at once** (added 2026-12-13, for the playflow where ProgGenie
  chooses the chords and GloriArp plays them). With Tap to play on, a chord
  struck on the chord channel chooses as a tap does, in the audio thread. The
  page sends the plugin a chord map (`gloriarpChordMap`): each memorized
  chord's pitch classes with its pad, plus sets heard before that play as one
  of them. Letting go keeps the groove on that chord. A chord the map doesn't
  know comes back once (`gloriarpChordHeard`, its pitch classes and lowest
  note); the page names it, adds it to the chords to tap (in place of the one
  chosen longest ago, never the one playing, when all eight are full), makes
  the loops again and sends the map, and the plugin switches if the chord is
  still held. With all eight full, a richer chord on a memorized root (Dm9
  over Dm7) plays as that chord instead. Chords that steer are not taps, so
  they make no choice records: ProgGenie keeps those.

Drums have no chords: with Tap to play on, the first pad plays the take and the
rest note stops it.

## Its part in the harmony side of the suite

The harmony side, roughly: **ProgGenie** writes and edits progressions;
**Consort** builds a melody and voices over chords; **GloriArp** (in
MIDIcurator) plays grooves over chords, a little differently each pass;
**MIDIcurator** keeps and analyses clips.

GloriArp adds one thing none of them has: **a way of playing, learned from a
person**, that can be laid over anyone's chords.

- **What it takes in:** progressions (typed, or from the chord channel, so
  any chord track sent to that channel can steer it, a progression exported
  from ProgGenie for one), and playing to learn from.
- **What it gives out:**
  - takes, as MIDI and as library items, to play or to keep;
  - GloriArp styles, so the GloriArp engine (here, in MIDIcurator, Workspace
    or `msuite accompany`) can play "in the manner of" what it heard,
    semi-generatively (smidgen);
  - models, for GloriArp itself or for anything that later reads them.
- **What it doesn't do:** choose or analyse chords (ProgGenie, MIDIcurator),
  voice several parts together (Consort), or judge what sounds good (Consort's
  taste, the musicker's ears).

In short: ProgGenie says *what* the harmony is, GloriArp says *how* a part
moves through it, and plays it, from its own model or through the GloriArp
engine.

## Open questions for the suite review

- **Who reads the library folder.** GloriArp writes models, styles and takes to
  the shared folder. MIDIcurator reads it too since 2026-12-12 (its Suite
  library panel); nothing else does yet.
- **Two learners of style.** The cell model (cells chained over chord
  functions) and the GloriArp style (per-slot statistics over one bar) both
  learn from playing. One plugin now holds both, so the question is which a
  musicker reaches for first, not which piece owns it.
- **Takes and phrases.** A GloriArp take is saved as a `clip`. The library also
  has `phrase` (the GloriArp engine's chord-relative fragments). Whether a take
  should be a phrase, so the engine can use it directly, is open.
- **Consort.** Consort's roles say when a part sounds, how long, and which
  pitches. A GloriArp model holds the same three things learned from playing.
  Whether a model could become a role, or feed Consort's taste, is open.
- **One way of naming chord tones.** GloriArp has its own scheme for tones over
  chords (docs/OVER_CHORD.md); moving it onto the suite's shared one changes
  what a saved model holds, so it waits for a model version change.
