# Suite personas

Design targets for every piece in the suite. Each feature should name which
personas it serves; accessibility review checks against all of them, through
the axes below.

*This is the **single authority** for personas. It replaces the seven-persona
set reconciled on 2026-07-15 (mapping at the end). That set was built around
pieces made for musickers with specialized skills. Since then, Twirl plays
well for people with no musical training, and Consort's newcomer start
reaches people with a few skills and no wish to be treated as beginners. This
set runs from someone who has never called themselves musical to someone who
teaches music for a living. Each persona learns, each one teaches, and each
one plays. MIDIcurator's five named personas
(`apps/MIDIcurator/docs/design/01-personas.md`) stay the worked example for
that app.*

Written 2026-12-13.

---

## How the set is built

- **Ways of musicking, not profiles.** One musicker can be two personas on
  different days: a producer is the tinkerer on Friday and the facilitator at
  Saturday's workshop.
- **Everyone learns, everyone teaches.** The teaching is mostly informal:
  passing the phone, sharing a preset, playing a tune slowly so someone can
  catch it, choosing which tune comes next in a jam. This is MTILT's learning
  and teaching, without anyone having to be a teacher or a student.
- **Play is the common ground.** Each persona has its own kind of play, from
  scribbling a loop to bending a lesson plan on purpose. Nobody gets a version
  for beginners; the same piece opens further as they go.
- **Handles, not people.** No names, ages, photos or backgrounds, so
  recruitment doesn't cast to type and nobody has to fit a picture to count.
- **Access is a set of modes, not a diagnosis.** Each persona names the input
  and output it relies on. The axes apply to all six.
- **The MTILT tests travel with them.** The four tests from MTILTprep's
  workshop scenarios (mute, no wrong note, description, diversity) show up as
  the question each persona asks of a piece.

---

## 1. The doodler

> "I don't play anything. I just like making sounds."

**Background:** no instrument and no music vocabulary. Hums, taps, sings in the
car. May once have been told they weren't musical. Any age, including a child
with a grown-up beside them.
**Goals:** make something that sounds good within a minute, stay in it a
while, show someone.
**How they learn:** by trying and hearing at once, by copying what someone just
did, by noticing that two things sound different before anyone names the
difference.
**How they teach:** by passing the device and saying "watch this"; a child
showing a grandparent what happens when you draw upward.
**Play:** scribbling, surprises, letting it run, breaking it on purpose.
**Access:** touch first, on a phone or tablet; nothing to install or read
before the first sound; no state that reads as a wrong note; obvious whether
sound is on.
**Contexts:** alone on the couch, at a family table, the first ten minutes of
a workshop.
**What they ask of a piece:** "Can I get it wrong?" If yes, they leave
thinking the problem is them.

## 2. The ear player

> "I've got tunes in my head and three chords on the guitar."

**Background:** plays a little, mostly by ear, or had lessons long ago. Knows
the songs they love well. Has some vocabulary, in patches. Consort's newcomer
start was made for them.
**Goals:** turn a melodic idea into something that sounds like a band; find
out why one arrangement works better than another; grow at their own pace.
**How they learn:** from recordings and favourite songs, by repeating, by
comparing versions side by side; experience first, explanation after (Lucy
Green's informal learning).
**How they teach:** shows a tune in a jam, records a voice memo for a friend,
explains a chord shape in their own words.
**Play:** "what if this were a waltz?", trying five versions, keeping the one
they'd play again.
**Access:** plain words first with the proper term beside them on request;
hear before read; undo everywhere; staff notation available, never required.
**Contexts:** practice alone, a kitchen jam, a workshop where they bring their
own tune.
**What they ask of a piece:** "Will it make me feel behind, or talk down to
me?" Both lose them.

## 3. The session keeper

> "My job is making sure everyone gets a tune in."

**Background:** runs or anchors a trad session, an open mic, a choir, a
community band or a regular jam among friends. Strong practical skills, with
formal training or none. Reads a room well.
**Goals:** include people at every level, keep things flowing, remember what
happened, pick tunes and keys that work for the people present.
**How they learn:** from the group: what fell apart, what took off, which tune
someone brought from elsewhere.
**How they teach:** by example and pacing; by choosing the next tune; by
calling changes; by quietly simplifying a part so a newcomer can join.
**Play:** call and response, swapping roles, taking a familiar tune somewhere
new together.
**Access:** hands busy with an instrument; one screen for many people; loud
rooms; no time for setup; a display readable from across the room; works
without a network.
**Contexts:** a jam, a community space, a workshop, a session in a pub or a
living room.
**What they ask of a piece:** "Does this put a screen between people?" If it
does, it stays home.

## 4. The facilitator

> "I want them to hear it before I name it."

**Background:** a music teacher, workshop leader, librarian, youth worker or
private instructor, or a skilled musicker who teaches now and then. Often
works in two languages. May hold deep theory and care that labels are
correct. Includes the very skilled instructor who is also the most playful
person in the room.
**Goals:** set up an encounter for a group; make several representations agree
(sound, grid, ring, name, staff); adapt on the fly; bring colleagues from
formal music education along without losing them.
**How they learn:** by trying a tool alone before using it with a group, by
watching participants, by keeping notes.
**How they teach:** designs the setup, asks the question, then answers on an
instrument while participants play (MTILTprep's answering instrument).
**Play:** subverting their own lesson plan, playing alongside learners, being
visibly wrong in public and laughing about it.
**Access:** projection; a room of mixed devices; no accounts or installs for
participants; a way to show one idea at a time; English and French; keyboard
control while presenting; participants who use assistive technology;
screen-reader-meaningful structure (this persona anchors the screen-reader
pass in [A11Y_TEST_PLAN.md](A11Y_TEST_PLAN.md)).
**Contexts:** a classroom, a workshop, an online session, a one-to-one lesson.
**What they ask of a piece:** "Can someone do the whole thing without a
technical term?" (the mute test).

## 5. The tinkerer

> "Show me what it sends and let me route it."

**Background:** works in a DAW or an iPad host, with synths, MIDI and
sometimes code. Curates libraries of clips, presets and samples. Includes the
systematic maker of the earlier set, who wants explicit, predictable controls
and a scriptable path for everything the GUI does.
**Goals:** fit the piece into their setup; save, find and reuse what they
make; reach every parameter; run things in bulk.
**How they learn:** by tinkering, reading docs and source, forum threads,
comparing two tools on the same material.
**How they teach:** shares presets, styles and setups; posts short videos;
writes precise bug reports; answers questions in forums.
**Play:** chaining pieces, odd routings, generative rigs that keep playing on
their own.
**Access:** keyboard shortcuts, visible state ("what mode am I in?"),
reversible actions, specific error messages (what's wrong and how to fix it),
numbers they can type, a command line, timing they can trust, a dense layout
when they ask for one.
**Contexts:** a home studio, online collaboration, sometimes a stage.
**What they ask of a piece:** "What will happen when I press this, and will it
still work with the window closed?"

## 6. The rig player

> "The instrument is in my hands. The screen is backstage."

**Background:** plays a wind controller, a grid, a keyboard, their voice, or
an adapted setup (one hand, a switch, feet, breath). Performs. Whatever input
works is the instrument; some rig players work by screen reader or with low
vision.
**Goals:** play expressively without looking; recall a setup in a second; trust
it on stage; shape the mapping to their own body.
**How they learn:** practice, feel, slow repetition, recording and listening
back, exploring a new layout (a hex grid is a different instrument, not a
neutral one).
**How they teach:** by performing; by sharing control-maps and setups; by
mentoring someone on technique.
**Play:** improvising, playing against a backing that answers, finding new
fingerings.
**Access:** hands-free control, large targets, high contrast, nothing modal
during play, state legible at a glance, labels and live regions a screen
reader can voice, reduced motion, faithful grid geometry with left/right-hand
parity, and a saved **control-map** as a first-class item they keep and
recall. The suite's collapsible-density layout grammar exists chiefly for
this persona, and benefits everyone.
**Contexts:** a stage, a rehearsal, a practice room, a jam.
**What they ask of a piece:** "Do I have to look at the screen mid-phrase, or
play on a piano layout?"

---

## Axes that cut across every persona

Checked against all six rather than given personas of their own:

- **Access mode:** keyboard only, screen reader, switch, low vision, hearing,
  one hand. Any persona may bring any of these.
- **Cognitive style:** need for predictable, visible state; pace; tolerance for
  surprise. Explicit state helps everyone.
- **Expertise:** from no vocabulary (doodler) to deep knowledge (facilitator,
  tinkerer). The same piece should not condescend to one nor overwhelm the
  other; progressive disclosure serves both.
- **Language:** English and French, at least.
- **Device:** phone, iPad, Apple Silicon Mac, Linux, a browser, a hardware
  device such as the FM-1.
- **Setting:** alone, a pair, a group, a room with a projector.
- **Time:** five minutes between two things, or a long evening.
- **Representation comfort:** staff, tablature, grid, ring, piano roll, or
  none. No single representation is the default.

---

## Each piece through the six (reading of 2026-12-13)

Ratings come from the code, docs and earlier reviews, not from sessions with
people; playtests correct them. ● works well now · ◐ works with help or in
part · ○ not for them yet.

| Piece | Doodler | Ear player | Session keeper | Facilitator | Tinkerer | Rig player |
|---|---|---|---|---|---|---|
| Twirl | ● | ◐ | ◐ | ● | ◐ | ◐ |
| Consort | ○ | ● | ◐ | ◐ | ● | ◐ |
| GloriArp | ◐ | ◐ | ◐ | ◐ | ● | ● |
| ProgGenie | ◐ | ● | ◐ | ● | ● | ◐ |
| MIDIcurator | ○ | ◐ | ◐ | ◐ | ● | ○ |
| Serpe | ◐ | ◐ | ◐ | ● | ● | ◐ |
| PitchFold | ◐ | ● | ◐ | ◐ | ● | ● |
| DrawnQurve | ◐ | ○ | ○ | ◐ | ● | ● |
| Workspace | ○ | ○ | ○ | ◐ | ● | ○ |
| Chord Dictionary, PickPCS | ○ | ◐ | ○ | ● | ◐ | ◐ |
| Exquisite fingerings | ○ | ◐ | ○ | ◐ | ◐ | ● |
| Vane, Flue, Cushion | ○ | ◐ | ◐ | ● | ● | ● |
| mvane yard on the FM-1 | ◐ | ◐ | ● | ◐ | ● | ● |

| Piece | Strongest for | Biggest gap | What would widen it |
|---|---|---|---|
| Twirl | Doodler, facilitator: sound at first touch, no wrong note, a French guide and a playtest kit | Session keeper: one sheet, one person's hand at a time | Several hands on one sheet, each loop marked as whose it is |
| Consort | Ear player: the start strip offers bring a tune, type chords, or start from a profile | Doodler: needs a tune or chords to begin | A hum or a few taps as a way in, turned into a melody |
| GloriArp | Rig player, tinkerer: Tap to play steers the groove from pads | Ear player: three sources and two sliders need explaining | One plain sentence per source, said in sound first |
| ProgGenie | Ear player, facilitator: hear a progression before naming it; likes and cuts | Doodler: the corpus is jazz lead sheets, so the default palette is narrow | Other corpora, or the room's own tunes, as sources (the diversity test) |
| MIDIcurator | Tinkerer: library, tags, styles, the suite library panel | Rig player and doodler: dense, pointer-heavy screens | A listening mode: one clip at a time, keep or skip by key or pad |
| Serpe | Facilitator: MTILT-S-001 and S-002 already run on it in a browser | Doodler: a pattern starts as notation, typed or picked from a list | Start on the ring and a tap, with the notation shown beside it |
| PitchFold | Rig player, ear player: every note belongs to the chosen set | Facilitator: hard to show a room what was folded | A display of notes in and notes out, side by side |
| DrawnQurve | Tinkerer, rig player: draw a gesture, loop it as MIDI | Ear player, session keeper: it shapes other sounds, it makes none | A built-in sound in the web version, so a curve is heard alone |
| Workspace | Tinkerer: modules on one bus | Everyone else: a blank canvas of modules | Ready-made setups, each named for what it lets you do |
| Chord Dictionary, PickPCS | Facilitator: several representations that agree | Doodler, session keeper: names and sets come before sound | Sound first on every row, the name on request |
| Exquisite fingerings | Rig player on an Exquis | Players of other instruments | More layouts, from Manifold's controller profiles |
| Vane, Flue, Cushion | Rig player: breath first, presets, a room to play in | Doodler: needs a breath or MIDI controller to make a note | A way to play Vane by voice or touch in the browser |
| mvane yard on the FM-1 | Session keeper, rig player: a device in the hands, no screen to share | Facilitator: one device per person is costly | The answering-instrument form, with the facilitator on the FM-1 |

Four patterns run through the tables:

- **Group play is the gap.** Only the FM-1 suits the session keeper well, and
  that is because it has no screen. MTILTprep's reading of 52 repositories
  found the same: no multi-user or collaborative feature anywhere.
- **The doodler has one front door.** Twirl and, with a pad controller,
  GloriArp's Tap to play. Every other piece asks for a tune, a term or a
  controller first.
- **Sound before names is uneven.** ProgGenie and Twirl lead with sound; Chord
  Dictionary, PickPCS and Serpe lead with names and notation.
- **The tinkerer is served almost everywhere,** which reflects who built it.
  That is also why testing should start elsewhere.

---

## Learning experiences that can go with the pieces

Each uses pieces that exist today, so none waits for new code.

| Experience | Pieces | Who it serves most | Shape |
|---|---|---|---|
| Bring your tune | Consort, ProgGenie | Ear player, doodler, facilitator | Workshop, 90 min, 4 to 12 people |
| Jam, keep, curate | Vane or the FM-1, GloriArp, MIDIcurator, the choice record | Session keeper, rig player, tinkerer | A jam, then a follow-up a week later |
| Draw the room | Twirl | Doodler, facilitator, session keeper | Opener, 10 to 15 min, any group |
| Same count, different feel | Serpe | Facilitator, doodler, ear player | MTILT-S-001 and S-002, 20 to 45 min |
| Every note belongs | PitchFold, Exquisite fingerings, a grid or wind controller | Rig player, doodler | Pairs, 30 min |
| The answering band | GloriArp and ProgGenie with Tap to play | Rig player, ear player, session keeper | Pairs or a small jam, 30 to 60 min |
| Trade a setup | MIDIcurator, Workspace, the suite library | Tinkerer, facilitator | Meetup, online or in person, 60 min |

- **Bring your tune:** people bring a melodic idea in any form (hummed, a few
  notes of ABC, a line on whatever they play). Consort arranges each tune
  three or four ways; each person keeps the version they'd play again and says
  what changed, in their own words. The words people use for the differences
  are field material for the glossary and pitch ontology.
- **Jam, keep, curate:** a jam where everything is kept as takes, with GloriArp
  or the FM-1 answering and the choice record running; a week later the same
  people curate the takes with MIDIcurator's dispositions (keep, tweak, again,
  elsewhere, partly, later, skip), none of them final. Disagreements are kept,
  not averaged. Choice logs that people choose to export can help the suite's
  small local model learn. Not a gate: the jam half works today with Vane
  takes or GloriArp.
- **Draw the room:** one Twirl sheet on a projector or a passed iPad; each
  person adds one loop, and loops trade notes as they meet. The Music box can
  then play a tune from Twirl's tune book or an abc file someone brings.
- **Same count, different feel:** MTILTprep's two Serpe encounters, as written.
- **Every note belongs:** one person plays through PitchFold; the partner
  changes the set without saying; both describe what changed.
- **The answering band:** one person taps chords on pads, the other plays over
  them, GloriArp answers both; then swap.
- **Trade a setup:** tinkerers swap a style, preset or Workspace setup and use
  someone else's for 20 minutes before saying what they learned.

---

## Recruiting and tagging with the six

The testing plan with musickers recruits by persona and tags feedback with
one. Sign-up and its question 5 use plain sentences, not the handles; people
tick any that fit, or none.

| Persona | English | Français |
|---|---|---|
| Doodler | I don't play an instrument, but I like making sounds. | Je ne joue d'aucun instrument, mais j'aime faire des sons. |
| Ear player | I play a little, mostly by ear, and I have tunes in my head. | Je joue un peu, surtout d'oreille, et j'ai des airs en tête. |
| Session keeper | I often bring people together to play. | Je rassemble souvent des gens pour jouer ensemble. |
| Facilitator | I teach or lead workshops, formally or not. | J'enseigne ou j'anime des ateliers, de façon formelle ou non. |
| Tinkerer | I build setups: software, plug-ins, routings, presets. | Je monte des configurations : logiciels, plugiciels, routages, préréglages. |
| Rig player | I play an instrument or controller set up my own way. | Je joue d'un instrument ou d'un contrôleur configuré à ma façon. |

Each wave keeps at least one participant on an assistive access mode and at
least one French speaker. Test each piece mostly with the personas rated ◐
for it: a ● confirms, a ◐ teaches.

---

## How the earlier seven map onto these six

| Earlier persona (2026-07-15) | MIDIcurator worked example | Now | Note |
|---|---|---|---|
| 1 Wind-controller performer | — | Rig player | |
| 2 Grid-instrument learner | — | Rig player | Learning a layout is part of playing one |
| 3 Theory explorer / educator | Marcus | Facilitator | Teaching widened to workshops, sessions and one-to-one |
| 4 Producer curating material | Aisha | Tinkerer | |
| 5 Accessibility-first performer | Riley | Rig player, plus the access-mode axis on all six | Access stays on every persona, not one |
| 6 Curious newcomer | Jordan | Doodler, ear player | Split: one has no vocabulary, the other has some and dislikes being treated as a beginner |
| 7 Systematic maker | Sam | Tinkerer, plus the cognitive-style axis | Settles the 2026-07-15 open call: a facet and an axis |
| — | — | Session keeper | New: group play had no seat |

Open call for the maintainer: whether the session keeper stays separate or
folds into the facilitator. Kept separate here, since group play is the
suite's biggest gap and a persona keeps it in view.
