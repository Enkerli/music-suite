# The big bets of December 2026: arranging, tuning, a warm room

Written 2026-12-04. This page gathers three pieces of work started from
[PLAN_2026-12.md](https://github.com/Enkerli/music-suite/blob/main/docs/PLAN_2026-12.md)'s big bets:
- **arranging**: one line in, a section out;
- **adaptive intonation**: each chord a slice of one harmonic series;
- **Cushion**: a warm room reverb for wind and voice sections.

For each, it gives how it works, what you can tweak and where, and the playflows (the step-by-step ways to use it).
The detailed specs stay where they were; this page links them.

The three are meant to stack, like a section in a room:
- a line becomes a section;
- the section tunes to itself;
- the room holds the sound.

They are built separately, though. Where they don't join yet, this page says so.

## Where each one stands

| | Built | Checked by numbers | Heard |
| --- | --- | --- | --- |
| **Arranging** | Engine (`@enkerli/arrange`, `@enkerli/melody`, and `@enkerli/harmonize` for chords under a melody), CLI, the Arranger page, the Arranger plugin (Linux), the FM-1 port and playflow (mvane yard 0.21-dev) | Tests in each package; the C port matches the suite on 29 phrases (302 notes, 3,078 candidates) | The page plays it in a browser; a first session on an FM-1; **not yet in a DAW** |
| **Tuning** | Engine (`@enkerli/theory`'s `intonation.ts`), the Arranger page's preview, the FM-1's TUNING in CHORDS mode and the arranger (mvane yard 0.22-dev) | 19 tests; the C port matches on 2,946 steps (worst 0.0002 cent) | The page's preview; a first session on an FM-1; the plugin still sends equal temperament |
| **Cushion** | DSP core, measurements, a plugin with its own panel, light or dark (0.3.0): VST3 and LV2 on Linux, AU and VST3 on macOS (auval passes), AUv3 on iPadOS (built unsigned) | Decay on target, smooth tail, no ringing, in tune, against Vane's Room, Schroeder and noise | **Not yet judged by ear** |

**One question runs through all three:** can you answer "why did it do that?" Each one has a place that answers it:
- the arranger's **trace**: for every note, the technique, the runner-up and what decided between them;
- the tuning's **readings**: every note's cents and harmonic, on the page and on the FM-1's screen;
- Cushion's **displays**: the decay across frequency against the knobs' aims, and the reflections.

---

## 1. Arranging: one line in, a section out

Spec: [ARRANGE.md](https://github.com/Enkerli/music-suite/blob/main/docs/ARRANGE.md). FM-1: mvane yard's
[docs/ARRANGE.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/ARRANGE.md).

### How it works

1. **In:** a melody (a MIDI file, a line played in, or one the melody generator wrote) and the chords under it (a
   leadsheet string such as `Cm7 | F7 | Bbmaj7`, or chords detected under a played line).
2. **Candidates for each melody note.** Each technique proposes voicings:
   - block voicings: close, drop 2, drop 3, drop 2 and 4, five-part with a tension, spread, quartal, unison;
   - approach voicings for notes outside the chord: chromatic, diatonic, the next chord's dominant, a diminished
     seventh;
   - barbershop's and the chorale's own voicings.

   Hard rules filter them, and no taste can change these: ranges, the lead on top (or second, in barbershop), no
   stray minor ninths, no doubled avoid notes.
3. **A cost for everything else.** Each candidate and each move between two candidates adds named features times
   weights. Examples:
   - crowding low in the spectrum: two notes closer than about 30 Hz;
   - distance from a part's comfortable range;
   - inner-voice motion and leaps;
   - switching technique;
   - parts dropping out (autodivisi);
   - parallel octaves;
   - barbershop's ring (closeness to one fundamental's harmonics);
   - the chorale's voice-leading rules.
4. **The whole phrase at once.** A Viterbi search picks the path with the lowest total cost. Because it sees the
   whole phrase, the inner voices move smoothly even though each note is voiced on its own.
5. **Versions and taste.** Three versions are offered: the best path, then paths leaning toward other techniques.
   Picking one moves the weights a small step toward the features of what you picked (a Bradley-Terry update).
   The weights live in a **taste file** you keep; nothing is sent anywhere.

The **melody generator** works the same way one step earlier. It takes a motive and develops it over the chords:
repeated, sequenced, inverted, displaced. It offers three versions, and your picks teach a melody taste.
**Counterpoint** writes independent lines against the melody, each with its own rhythm, by a beam search over the
same kind of named costs.

### The sections

| Section | Parts | The melody goes to | What it leans on |
| --- | --- | --- | --- |
| Five saxes (`sax-soli`) | alto 1, alto 2, tenor 1, tenor 2, baritone; one written range, C4–C6, moved by each transposition | alto 1, on top | drop 2, close, five-part, quartal; the baritone on the root |
| Barbershop (`barbershop`) | tenor, lead, baritone, bass | the lead, under the tenor | the bass on roots and fifths, the baritone free to cross the lead, ring |
| Choir (`satb`) | soprano, alto, tenor, bass | the soprano | complete chords, leading tones up, sevenths down, no parallel fifths or octaves, held voices tied |
| Lines against it (page and `msuite counter`) | the melody and one or two lines | stays itself | contrary motion, moving while the melody holds, echoes of its figures |

### What you can tweak

**On the [Arranger page](https://enkerli.github.io/music-suite/apps/arranger/)** (`apps/arranger`, or the Arranger
plugin, which is the same page):

| Step | Controls |
| --- | --- |
| 1 · Chords | the bars (typed), Key, Mode, **New progression** (a generated one) |
| 2 · Melody | **Write three melodies** / **Three more**; **Bring your own line** (a MIDI file's top line); **Record from MIDI in** (plugin only); *chords under it*; Tuning (section 2 below); Tempo |
| 3 · Arrange | **With the melody**: a section, or lines against it; *busier (eighths)* for lines; **Three more versions** |
| 4 · Take it with you | the melody and the section as MIDI (a track per part); export or import each taste; **Learn from a tune** (a MIDI file with its chords: only its features are kept); **Reset tastes** (tap twice) |

Clicking a note in the chosen version opens its line in "Why each chord sounds the way it does".

**From the command line** (`msuite`; `node packages/cli/dist/cli.js` after `npm run build-packages`):

| Command | Options worth knowing |
| --- | --- |
| `arrange` | `--leadsheet song.mxl` (a MusicXML lead sheet: the melody and its chord symbols) and `--musicxml out.musicxml` (the arrangement as a score); `--section sax-soli\|barbershop\|satb`; `--min-hz 30` (the crowding limit: higher keeps low notes further apart); `--versions N --seed N`; `--model taste.json`; `--explain` (the trace, readable) or `--trace trace.json`; `--bpm N` |
| `melody` | `--range D4:G5`; `--density 3.5` (notes per bar); `--form aaba\|abab\|sentence\|abac`; `--chromatic 0..1`; `--versions N`; `--model`; `--learn-from file.mid\|URL`; `--arrange out.mid --section …` to voice it straight away |
| `counter` | `--lines below\|above\|above,below`; `--grid 1\|0.5` (beats or eighths); `--range E2:B3,F4:A5` per line |
| any of the three | `--choose K --versions-file stem.versions.json --model taste.json`: learn from a pick after listening |

**In a taste file, by hand.** A taste is plain JSON:
`{ "v", "kind", "weights", "choices", "history" }`. Its `weights` replace the defaults by name, and any weight it
leaves out keeps its default. So you can open one and set a weight yourself. A few of the voicing defaults
(`packages/arrange/src/search.ts`, `defaultWeights`):

| Weight | Default | Raise it for |
| --- | --- | --- |
| `crowd` | 3 | more open voicings low down |
| `motion` | 0.08 per semitone | stiller inner voices |
| `switch` | 0.6 | one technique held longer |
| `divisi` | 0.4 per part | fewer parts dropping out and coming back |
| `rests` | 0.6 per resting part | fuller sections |
| `ring` | 1.2 | barbershop chords closer to one harmonic series |
| `par58` | 5 | stricter chorale fifths and octaves |
| `tech:<technique>@short\|mid\|long` | per technique | a technique less often at that note length (lower it: more often) |

The melody taste works the same way (`packages/melody/src/generate.ts`, `defaultMelodyWeights`):
- `leaps`, `chromatic`, `surprise`, `repeats`;
- buckets such as `contour@arch`, `form@aaba`, `density@busy`, `sync@lots`, `cadence@root`.

Learning then carries on from whatever you set. The hard rules are not weights.

**On the FM-1:** SECTION (OFF, SOLI, QUARTET, CHOIR) and VERSION (1 to 3); the taste is learned from SAVE and kept
in the settings. The FM-1's taste uses the suite's weight names and order, so it is the same taste in principle. It
cannot yet be moved between the device and the page (a page feature still to add).

### Playflows

**A. On the page: a whole chain from one button.**
1. Step 1: type chords or tap **New progression**; set Key and Mode.
2. Step 2: **Write three melodies**. Play each (A, B, C); tap **This one** on the one you like. The melody taste
   learns from that pick.
3. Step 3: choose a section. Three voicings appear; play them, tap **This one**. The voicing taste learns.
4. Read "Why each chord sounds the way it does"; click a note to jump to it.
5. Step 4: take the section as MIDI, a track per part.

**B. On the page: your own line.** Step 2, **Bring your own line**: the file's top line is used, cut where each
note's next one starts. Then step 3 as above. A tune you love, with its accompaniment, can also teach the melody
taste (**Learn from a tune**) without being copied.

**B2. On the page: chords for your line.** Step 1, **Chords for a line (MIDI)**, in the contemporary or functional
style: three chord versions to play with the line, each chord with its reasons (**Why these chords**). The one you
pick becomes step 1, the line becomes the melody, and voicings follow. A melody written in step 2 can be
re-harmonized the same way (**Suggest other chords for it**). [Chords for a Melody](https://github.com/Enkerli/music-suite/blob/main/docs/HARMONIZE.md) has the details.

**C. In a DAW (the Arranger plugin; built and run on Linux, not yet tried in a DAW).**
1. Put the plugin on a MIDI track.
2. Type or generate chords.
3. **Record from MIDI in**: play a line over the looping chords (or play the line and its chords together, and the
   chords become step 1).
4. Pick versions as on the page.
5. The chosen version loops with the host's transport, each part on its own MIDI channel (the chords on 16). Route
   each channel to an instrument; the session keeps everything.

**D. From the command line: listen, then choose.**

```sh
msuite arrange --chords "Cm7 | F7 | Bbmaj7" --line "Eb5:1 D5:1 C5:1 Bb4:1 A4:1 C5:1 Eb5:1 E5:1 F5:4" \
  --versions 3 -o soli.mid --model taste.json        # soli.v0.mid … v2.mid and soli.versions.json
msuite arrange --choose 2 --versions-file soli.versions.json --model taste.json
msuite generate --length 8 --bars-only | msuite melody -o line.mid --arrange soli.mid   # the whole chain
msuite chords --melody line.mid --explain                       # chords for a line you have, and why each one
```

**E. On the FM-1.**
1. Record chords and a line over them, either both at once (the chords on the keys, the line from a wind
   controller over USB MIDI) or the chords looped and the line overdubbed.
2. SEQ (RECORDINGS), **K3 SECTION**: SOLI, QUARTET or CHOIR. The recording is split into its line and chords and
   arranged in three versions.
3. **PLAY**. The section plays through the current sound and out over MIDI, a part a channel (2 to 6). Your breath
   and pressure go to every part; your bend goes to the lead only.
4. **K4 VERSION** 1 to 3, even while it plays.
5. **SAVE** keeps the version you hear as notes, and the taste learns from the pick. K3 back to OFF plays the
   recording as it was.

### Not yet

- Heard in a DAW; timed on the FM-1.
- The live, note-by-note mode: the FM-1 plays back a whole phrase; it doesn't answer as you play.
- A sound per part on the FM-1 (multitimbral).
- Taste files between the page and the device.
- Grid and tab views of each line. (MusicXML in and out is done: [four examples, and a comparison with Bach](https://github.com/Enkerli/music-suite/blob/main/docs/ARRANGING_EXAMPLES.md). Chords for a melody are done too, [checked by numbers only](https://github.com/Enkerli/music-suite/blob/main/docs/HARMONIZE.md).)
- For a choir, a note for each syllable (the inner voices now hold shared notes) and words; a bass that follows slash chords.
- Counterpoint on the FM-1, and lines against a voiced section.

---

## 2. Tuning: each chord a slice of one harmonic series

Spec: [INTONATION.md](https://github.com/Enkerli/music-suite/blob/main/docs/INTONATION.md) (the maintainer's brief and examples, the model, the API). FM-1: mvane yard's
[docs/INTONATION.md](https://github.com/Enkerli/mvane-yard/blob/main/docs/INTONATION.md).

### How it works

Each chord is read as **harmonics of one fundamental**, each divided down by octaves: 5/4, 3/2, 7/4, 9/8, 15/8.
Voices tuned this way share partials. Every note comes out as **cents from equal temperament**, which a pitch bend
can carry (one per note, over MPE). Three rules:

1. **Inside a chord, voices tune to one another.** Of every way to read the chord as harmonics of one fundamental,
   the one whose notes make the simplest intervals pair by pair wins. That keeps wolf fifths out. For example, A
   minor is read over F (10:12:15), which gives a just 6/5 third.
2. **The minor seventh is the 7th harmonic (7/4)**, the maintainer's choice: "all" chords with a third and a minor
   seventh, by default. A chord without a third (sus, quartal) is never bound by it, so its fourths stay pure.
3. **Between chords, common tones stay.** The new chord is placed so its shared notes keep their pitch. A held note
   never moves; the fundamental moves instead. The pitch level drifts freely, as singers' does. The maintainer's
   two examples:
   - A7 → Em7: E and G stay;
   - A7 → Dm7: A stays, and D lands a just fifth below it.

### What you can tweak

| Where | What | Settings |
| --- | --- | --- |
| Arranger page, **Tuning** (step 2) | the seventh rule | Equal temperament; Just: minor sevenths 7/4; Just: dominant sevenths 7/4; Just: sevenths free (9/5 in m7) |
| FM-1, SEQ on the SOUND page, **TUNING** | the same four | EQUAL; JUST, 7/4 ALL; JUST, 7/4 DOM; JUST, NO 7/4 (SAVE keeps it) |
| FM-1, **BEND** (MPE OUT's range) | how finely the bends go out | 2 semitones: 0.02-cent steps; 48: 0.6 cent |
| Code (`readChord`, `tuneProgression`, `tuneNotes` options) | how far a harmonic may stand from equal temperament, and how firmly common tones hold | `maxDeviation` 35 cents (keeps 11 and 13 out); `commonWeight` 0.2; `heldWeight` 2 |

What the seventh rule changes, in one chord:

| Rule | Dm7 reads | Its minor third |
| --- | --- | --- |
| 7/4 for every minor seventh (`all`) | 12:14:18:21, over G | 7/6: dark, very still |
| 7/4 for dominants only, or free | 10:12:15:18, over B♭ | 6/5, with a 9/5 seventh |

### Playflows

**A. On the page.**
1. Choose a Tuning in step 2.
2. The chord line in step 1 now shows each chord's pitch level (its root's cents); hover a chord for every note's
   cents and harmonic.
3. Play a melody or a section. The preview's sawtooths make beating easy to hear, so switch between equal and just
   on the same version.

**B. On the FM-1, CHORDS mode.**
1. Set TUNING to a JUST setting.
2. Play a chord: the screen shows each note's offset and harmonic, and the fundamental ("OVER C").
3. Change chords legato. A key kept down stays where it was, and the new chord is tuned around it.
4. After 3 seconds of silence, the next chord starts afresh at equal temperament. That reset is a choice made for the
   bend range and for other instruments, not the maintainer's; it is open to change.

**C. On the FM-1, with the arranger.** With TUNING on JUST, each part of the section is bent before its note to the
chord under the line, read from the chord before. A part held over keeps its pitch. Each loop pass starts afresh, so
a looping take doesn't drift. SAVE keeps the bends with the notes.

### Not yet

- Timed on the FM-1.
- The Arranger plugin's host output (it sends equal-tempered MIDI; only the page's preview is tuned).
- NOTES mode and MIDI in on the FM-1 (no chord context there yet).
- Chord-scale quantization while playing (the function exists: `quantizeToPcs`).
- Gliding a held note that has to give way; melodic pulls (a leading tone up); a drone; tuning tables.
- **To decide by ear:**
  - `all` against `dominant`;
  - whether a struck common tone moving 49 cents (I → vi7 under `all`) sounds like an ensemble adjusting or a wrong
    note;
  - the 35-cent limit.

---

## 3. Cushion: a warm room for a section

In the [Vane repository](https://github.com/Enkerli/vane/tree/main/Cushion), as `Cushion/`:
- [Cushion/README.md](https://github.com/Enkerli/vane/blob/main/Cushion/README.md): the
  knobs, the build, the panel;
- [docs/DESIGN.md](https://github.com/Enkerli/vane/blob/main/Cushion/docs/DESIGN.md): the
  goals, the signal path, the measurements, the listening plan;
- [docs/LITERATURE.md](https://github.com/Enkerli/vane/blob/main/Cushion/docs/LITERATURE.md):
  what the research says.

![Cushion's panel: the knobs in four groups and Mix, the decay across frequency against the knobs' aims, and the early reflections](assets/big-bets/cushion-panel.png)

*Paper and ink, like the suite's pages. **Look** (top right) switches to the warm dark, or follows the system.*

### How it works

The brief: a small woody rehearsal room with carpet and fabric panels. Warm, not dry, lingering, its highs dying
sooner than its mids, not ringy, "the opposite of metallic, which isn't anechoic either".

1. **Pre-delay**, then two paths.
2. **Early reflections** (96 taps over the first 90 ms, in three groups, each later group darker and smeared by a
   diffuser) go to the output only.
3. **The tail** is a feedback delay network of 64 lines (20–65 ms, prime lengths, spread and shuffled), fed by the
   input itself.

   The key finding of the measurements: feeding the reflections into the tail imprinted their comb on it, and that
   was the ringing.
4. **Each line loses energy by band** (three gentle shelves at 180 Hz, 3 kHz and 7 kHz). So the lows, mids, highs
   and air each decay at the time the knobs ask, with a slow roll-off between them, like soft materials.
5. **Motion** turns the tail's mixing slowly (32 rotations at 0.06–0.35 Hz). That keeps the tail from settling into
   fixed resonances, without bending the pitch of a held note.

Measured at the defaults:

| Measure | Cushion | As first built |
| --- | --- | --- |
| Mid decay | 1.1 s | — |
| One slope (EDT) | 0.96 | 0.52 |
| Dense by (normalized echo density 0.7) | 52 ms | — |
| Ringing | 1.9 / 0.0 | 79 / 75 |
| Pitch spread on a held note | 0.0002% | — |

For comparison, Vane's Room rings at 26 to 30.

### What you can tweak

| Group | Knob (default) | What it changes |
| --- | --- | --- |
| ROOM | Size (50%) | a booth to a large rehearsal room (delays 0.6× to 1.5×) |
| | Room (1 of 64) | another room of the same kind: other reflection times, delays, signs |
| | Pre-delay (6 ms) | before anything comes back |
| DECAY | Decay (1.1 s) | the mids' decay |
| | Low Decay (0.9×) | the lows against the mids (under 1: no boom) |
| | Warmth (60%) | how much sooner the highs and air die; also darkens the later reflections |
| REFLECTIONS | Early (70%) | their level |
| | Diffusion (60%) | distinct taps to soft bursts |
| SPACE | Motion (35%) | how much the tail's mixing turns |
| | Width (80%) | the wet's stereo width |
| | Tone (0) | a tilt, darker to brighter |
| | Mix (30%) | wet against dry, equal power |

**Under the hood**, for the curious (`Source/CushionReverb.h`, `Design`): the number and lengths of the lines, the
taps, the shelves, Motion's rates and depth, and how much the reflections feed the tail. `cushion-measure --sweep`
reruns the steps that chose them, and prints the measures for each.

### Playflows

**A. In a DAW (VST3 and LV2 on Linux, AU and VST3 on macOS, AUv3 on iPadOS).**
1. Put Cushion on the section's bus (or on a send at Mix 100%).
2. Start at the defaults, and watch the decay display while turning Decay and Warmth. The blue line should pass
   near the amber dots.
3. For a bigger, darker room: Size up, Decay up, Warmth up, a little Pre-delay.
4. Where to reach first, by what each knob does (guesses, untried by ear):
   - for "glassy", lower Tone or raise Warmth;
   - for "static", raise Motion;
   - for "dry", raise Early before Mix.
5. Pointing at a knob shows what it does; double-click gives its default; Shift-drag gives fine steps.

**B. Listen to it before building anything.** `cushion-measure --wav DIR` writes the impulse responses (Cushion,
its variants, Vane's Room, Schroeder's 1962 reverberator, decaying noise). Any convolution reverb can load them, to
compare on real recordings.

**C. The listening plan** (DESIGN.md, "Listening"). Triads first, without words: which two belong together? Then
the listener's own words for the differences, as a repertory grid. This is where "cushion", "warm" and "metallic"
get tested against the measures.

### Not yet

- Judged by ear.
- Built on Windows; installed on an iPad (CI builds the AUv3 unsigned).
- Seen at a real display's scaling.
- Whether what it learns should feed back into Vane's Room.

---

## How they meet, today and next

**Today**, the three meet in a DAW:
1. The Arranger plugin sends a part a channel.
2. Each channel plays an instrument (Vane, a sampler).
3. The section's bus goes through Cushion.

Tuning is not in that chain yet: the plugin sends equal temperament, and only the page's preview is tuned. On the
FM-1, arranging and tuning already meet (the section is tuned as it plays). Cushion is not on the FM-1; it is a
separate plugin.

**Next**, from the list of later big bets:
- timing on the device;
- taste files between the page and the FM-1;
- the live, note-by-note arranger;
- grid and tab views of each line;
- tuning in NOTES mode;
- the plugin's host output tuned (MPE);
- the reverse shimmer.

Listening comes before any of them: all three are checked by numbers and need ears.
