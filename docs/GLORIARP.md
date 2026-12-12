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
