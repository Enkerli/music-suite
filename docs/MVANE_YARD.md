# mvane yard: the suite on an FM-1

[mvane yard](https://github.com/Enkerli/mvane-yard) is a firmware for the M-VAVE FM-1, a small synth with a
keyboard, eight knobs and a screen. It has [its own page](https://enkerli.github.io/mvane-yard/) (which brings takes to a
computer as MIDI) and a card in the site's "Breath and wind" thread. It belongs here because it
carries several of the suite's ideas onto a device, in C, and checks them against the suite's own code.

What it is, in its own words: a lead, bass and chord synth for any scale, always recording, expressive (MPE, wind
controllers). The [manual](https://github.com/Enkerli/mvane-yard/blob/main/docs/MANUAL.md) covers playing it, and its
[CONTEXT.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/CONTEXT.md) covers the links from the firmware's
side.

## What it takes from the suite

| Suite idea | In the firmware | Checked against |
|---|---|---|
| **Pitch-class sets as numbers** (bit 0 the root, C major 2741: [CONVENTIONS.md](../CONVENTIONS.md)) | Every scale is a number, 0 to 4095, dialled on the panel a digit a knob; chords are built from the set | the same masks; the page's scale editor |
| **UPI**, Serpe's rhythm notation ([`@enkerli/upi`](../packages/upi)) | The arpeggiator's RHYTHM: patterns typed as UPI text, parsed on the device | vectors made by the JS engine (`core/upi_test.c` in the firmware) |
| **Serpe's transforms** (rotate, Barlow, short/long, progressive notation) | ROTATE, ONSETS, SHORT, LONG, ROT BY, ONS TO, and `>N`, `%N` on the device | the same vectors |
| **WindCore**, Vane's reed and cone model | WINDCORE: five sounds, up to four horns, breath from a wind controller | a bit-exact hash and a note-by-note comparison with Vane's C++ |
| **Takes as MIDI** | A recorder that never stops; what it keeps goes to a DAW as one clip | the page's converters, tested in both directions |
| **The arranger** ([`@enkerli/arrange`](../packages/arrange), [ARRANGE.md](ARRANGE.md)) | `core/arrange.c`: a line in, a sax soli, barbershop quartet or SATB choir out, versions and a learned taste; `core/arrtake.c` arranges a recording on the FM-1 (RECORDINGS' SECTION, VERSION). Built, not yet run on a device | vectors made by the arranger itself: every note's candidates, the path, runners-up, versions, learning; `detectChordFromPcs` on 5,583 pitch-class lists |

### Pitch-class sets

Most instruments that offer scales offer a list of them. The firmware offers the list too, and then any set at
all: all 4096, named when the set has a known name (about 60 do), played as a number otherwise. That is the
suite's position since PickPCS: a scale is a set of pitch classes, and the familiar names are a small, useful part
of a much larger space. On the FM-1 it comes to this:

- **SEL's layer dials the number**, a decimal digit a knob. The digits do not line up with the notes, so turning a
  knob wanders through sets rather than adding one note. The firmware's manual calls the dial "strange", and it is
  one of the ways people have found to explore scales on it.
- **CHORDS mode** builds chords from the set (the white keys are its degrees, whatever their number), and **the
  ARP's SCALE mode** plays random notes of it above a held note, so a new number is heard as a line at once.
- The suite's sources for the same idea: [`packages/theory/src/pcs.ts`](../packages/theory/src/pcs.ts),
  [NOTATION_SYSTEMS.md §2](NOTATION_SYSTEMS.md#2-pitch-class-sets-pcs), PickPCS and PitchFold.

All of this is in 12-tone equal temperament for now. Tuning is a separate question, and [TUNING.md](TUNING.md)
takes it up.

### UPI

UPI is idiosyncratic, and it is not obvious at first sight. It is also compact and expressive: `E(3,8)` is the
tresillo, `0x94` is the same rhythm as a hex number, `{1010}E(5,8)` accents every other onset, and `E(1,8)B>8` adds
an onset each time the pattern comes round, by Barlow's indispensability, until it is full. Serpe is where it
lives and where it is easiest to learn: type a pattern and hear it.

On the FM-1, UPI drives **one line at a time**: the arpeggiator's steps. An onset plays the next note, a rest lets
the last one ring, and the accents lift the velocity. There is no polyrhythm and no second lane, and the forms
that need randomness or more than 64 steps are left out (`R()`, `;N`, `LS()`, `PD()`, `*N`). The forms it reads,
and the ones it does not, are listed at the top of the firmware's
[`core/upi.h`](https://github.com/Enkerli/mvane-yard/blob/main/core/upi.h). Its
[RHYTHMS.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/RHYTHMS.md) describes the panel's rhythm layer:
the ways to make a pattern without typing (STEPS in hex, EUCLID, BARLOW, MORSE, AKSAK) and the shapes on top.

The firmware's page previews a typed pattern with the suite's own engine, loop by loop, and
`web/rhythms_test.mjs` there checks that the device reads each pattern the same way.

For the notation itself: [NOTATION_SYSTEMS.md §1](NOTATION_SYSTEMS.md#1-rhythm-patterns) here, and the parser,
[`packages/upi/src/upi.js`](../packages/upi/src/upi.js), whose comments are the reference.

## What it gives back

- **A retrospective recorder**: a history that never stops, with takes kept after the fact. The suite's MIDI tools
  could use the same idea.
- **C ports that are checked**: WindCore, the UPI subset, and the breath router's shaping (`core/wind.c`, shared
  with Flue). A change on one side has to be carried to the other, and the tests say when it has not.
- **Field notes on playing**: wind controllers and MPE on a small device, and the bugs a real session finds (the
  WindCore CPU work of December 2026 came from the firmware's playing sessions, and fixed Vane too).

## Ideas, not yet tried

- **Pitch-class sets on a drum kit.** A set chooses which "notes" a pattern plays on. With a kit mapped to the
  twelve classes (kick, snare, hats, toms ...), a set picks the pieces, and the arpeggiator's SCALE mode, or a
  version of it that walks the set in order, spreads one UPI rhythm over them. The firmware has no drum sounds yet,
  so this would start by sending MIDI to a drum machine or a DAW.
- **ProgGenie's progressions on the device** (the firmware's roadmap, M3), voiced for the whole loop.
- **Tuning** beyond 12-TET: see [TUNING.md](TUNING.md). Adaptive intonation by chord is built in the suite
  ([INTONATION.md](INTONATION.md)); its C port for the arranger's parts, CHORDS mode and MPE out is next.
