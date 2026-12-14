# Group takes: one take across several tracks, ending in Cushion

Design, 2026-12-14. Written for Alex and for the Claude Code session that
builds it (the work itself is in [BRIEF_GROUP_TAKES.md](BRIEF_GROUP_TAKES.md)).
Nothing here is built yet. Read with LIBRARY_SPEC §8, §8.1 and §8.2 on
`take-player/play-kept-takes`, which this extends.

Alex's ask, in short: a take that spans several tracks. RND plays four
tracks; Consort plays one part per channel into several Frankensax
instances. Keep should keep all of it as one take, and Cushion can be the
end point of the group: it hears the dry and wet sound, can gather the MIDI,
and more can ride along the way (the chords, a name for the take, the
melody and arrangement settings). The suite already has some ways for its
pieces to talk; use them and add what's missing.

## 1. What exists today (read on 2026-12-14)

### The take format

`mtilt-take` (LIBRARY_SPEC §8): a folder per take,
`~/Music/MTILT/Takes/<Piece>/<yyyy-mm-dd hh-mm-ss> <name>/`, with
`take.json` (the manifest: piece, title, when, seconds, clock, keep reach,
files, lanes), `take.mid`, one WAV per audio lane, `flow.json`, `state/`,
and `curation.json` (rating and tags, §8.2). A lane is listed only when it
holds something. The library holds one small item per take (`kind: clip`,
`format: mtilt-take`, `payload.folder`, `payload.take`, facets).

Who writes it: Twirl and Serpe (web, as a .zip), the Serpe plugin (directly).
Vane still writes its older `vane-take` under `<Music>/Vane/Takes/`
(`Source/Takes/TakeKeeper.h`), with a type-0 `take.mid`, `take.wav`, the
Sound as a `.vanepreset` and every Sound change in `sounds/`.

### The keep call, and Cushion's answer

LIBRARY_SPEC §8.1, built on Vane branch `cushion/keep-takes` (`2ee28bc`):

- After Vane keeps a take it writes a **keep call**,
  `<library>/calls/keep-<stamp>-<id8>.json`, naming the take folder and its
  start and end on the **shared clock** (`steady_clock` nanoseconds, the
  same for every process on the computer; `Source/Takes/ClockMarks.h`).
- **Cushion** looks for calls ten times a second (`Cushion/Plugin/CushionKeep.h`),
  cuts the same stretch out of its two-minute memory of dry and wet sound
  (`Cushion/Source/TakeRing.h`), waits for the room's tail (at most 15 s),
  and writes `cushion-wet.wav`, `cushion-dry.wav` and `lanes/cushion.json`
  into the take folder. It never touches `take.json`. A second Cushion
  writes `cushion-2…`; names are reserved under a lock shared across
  processes (`juce::InterProcessLock "enkerli-take-lanes"`).
- The Take Player reads `take.json`, then every `lanes/*.json`, and offers a
  Hear switch between the take's own sound and Cushion's wet and dry.

The folder is the meeting point, so it works when Bitwig runs each plugin in
its own process. On the iPad it only reaches pieces inside one sandbox until
the App Group exists.

**One thing to fix on the way.** Cushion answers every recent call. It only
skips a call when it heard silence. With two Frankensax tracks, each with
its own Cushion, and Keep pressed on one Frankensax, both Cushions add their
sound to that take, though only one of them heard it. Today that rarely
shows, because Keep is pressed on one Vane at a time with one Cushion. A
group makes it common. §4.4 gives the fix.

### How the pieces talk today

| Way | What it carries | Where it reaches |
|---|---|---|
| Host MIDI routing | Consort plays one MIDI channel per part, or MPE; chords go out on the **suite chord channel**, 16 by default or 1 (SUITE_MAP §4, Consort branch `consort/chord-channel`) | Whatever the host routes: in Bitwig, Note Receivers on other tracks, filtered by channel |
| `SuiteMessage` (`@enkerli/protocol`, CONTROL_PLANE.md) | one envelope with `manifest`, `param` and `command` verbs, over SysEx, stdio NDJSON (`msuite`), the in-page bus and BroadcastChannel, and the localhost SSE bridge (`msuite bridge`) | Web pages, the CLI, plugins over MIDI routing |
| The suite library folder | `items/` (one envelope per file; pages ask the shell with `enkerliLibrarySave`, `SuiteLibrary.hpp`), `calls/` (keep calls) | Every native piece on the computer; the iPad sandbox only |
| The shared clock | `steady_clock` nanoseconds and clock marks per piece | Every process on one computer |
| The App Group `group.com.enkerli.mtilt` | (planned, `claude/suite-library-native`) | iPad apps and their AUv3s |

There is no presence (no piece knows who else is running), no notion of a
group, and no way for one Keep to ask other *instruments* for their part:
only effects with a memory answer.

## 2. What a group take is

> **A group take is one take folder whose lanes come from several pieces
> and instances, cut from the same stretch of time on the shared clock.**

It is not a new format. It is an `mtilt-take` whose `take.json` says it
belongs to a group, and whose add-ons (`lanes/<member>.json`, §8.1) come
from instruments as well as effects. The Take Player already reads add-ons,
so a take with members is read by today's player, just without grouping.

The words:

- **group**: a name a musicker gives to some instances, such as *Horns* or
  *RND*. It is a setting in each instance, saved with the host session.
  Empty means "no group": the instance answers every call, as Cushion does today.
- **member**: an instance in a group that keeps a memory and answers a
  call with its part (Frankensax, Vane, Consort, RND Companion, Cushion).
- **end point**: the place a group's Keep is pressed. Usually Cushion on
  the group's bus; any member can be one, and so can the Take Player or a
  `command`.
- **caller**: whoever pressed Keep. It writes `take.json` and the call.

## 3. The flow

```
Keep pressed at the end point (Cushion on the Horns bus)
  │ 1. reach: since the group last fell silent for 2 s (or bars, or since play)
  │ 2. writes take folder Takes/Groups/<when> Horns/ with take.json
  │    (its own lanes: group dry = "main", group wet)
  │ 3. writes the keep call, with group "Horns" and invite "members"
  ▼
<library>/calls/keep-….json
  │
  ├── Frankensax (Alto, group Horns)   cuts MIDI + sound  → lanes/frankensax.json, frankensax.mid, frankensax.wav, state/frankensax/
  ├── Frankensax (Tenor, group Horns)  cuts MIDI + sound  → lanes/frankensax-2.json, …
  ├── Consort (group Horns)            cuts what it sent   → lanes/consort.json, consort.mid (parts + chords), state/consort/
  └── Cushion on the Alto track (group Horns, follows Alto) → lanes/cushion-2.json, cushion-2-wet.wav, cushion-2-dry.wav
  │
  ▼ answers close (answerBy, about 20 s after end)
caller writes the library item: facets group=Horns, members=frankensax,frankensax,consort,cushion
```

### 3.1 The call, extended (still `formatVersion: 1`)

Today's readers check `formatVersion == 1` strictly and ignore fields they
don't know. So the call gains **optional** fields and keeps version 1. An
old Cushion still answers it as before (and the §4.4 fix makes new ones
answer only their group).

```jsonc
{
  "format": "mtilt-keep-call", "formatVersion": 1,
  "id": "4f0c…", "piece": "cushion", "when": "2026-12-14T20:30:00Z",
  "take": "/Users/…/Takes/Groups/2026-12-14 15-30-00 Horns",
  "clock": "steady", "start": 123456789000, "end": 131456789000,

  // new, all optional
  "group": { "id": "horns", "name": "Horns" },   // absent: no group, as today
  "invite": "members",          // "effects" (today's meaning, the default) or "members": instruments answer too
  "answerBy": 151456789000,     // on the shared clock: after this, the take is closed
  "title": "Bridge, second try",// the name given at Keep, when one was
  "host": { "bpm": 96, "meter": "4/4", "beat": 33.0 }  // quarter notes at `start`, when the caller followed a host clock
}
```

`group.id` is the name's slug, so two instances typed *Horns* and *horns*
meet. The call's `id` stays the take's join key.

### 3.2 Who answers

A piece answers a call when all of these hold:

1. it keeps a memory that reaches the stretch (`start`..`end`);
2. its group matches: the call names its group, or either side has no group;
3. `invite` is `members`, or the piece is an effect (Cushion);
4. it heard or played something in that stretch (the rule that a lane is
   listed only when it holds something, applied to a whole member).

It answers once, by `answerBy`. An effect that needs its tail waits for it,
as Cushion does now, but no later than `answerBy`.

### 3.3 A member's add-on

Same file as §8.1 (`lanes/<piece>[-n].json`, `format: mtilt-take-lanes`),
with three additions so instruments fit:

```jsonc
// lanes/frankensax-2.json
{
  "format": "mtilt-take-lanes", "formatVersion": 1,
  "piece": "frankensax", "call": "4f0c…",
  "member": {
    "label": "Tenor",            // the host's track name when it gives one, else the instance's own label
    "track": { "name": "Tenor", "color": "#c86b2a" },   // from the host (CLAP track-info, VST3 channel context, AU context name), when given
    "group": "Horns",
    "follows": null              // for an effect: the member whose sound it heard (§4.4)
  },
  "files": { "midi": "frankensax-2.mid" },          // new: a member's own MIDI file; lanes name tracks in it
  "lanes": [
    { "id": "frankensax-2-notes", "kind": "notes", "name": "Tenor", "track": 1 },
    { "id": "frankensax-2-breath", "kind": "breath", "name": "Tenor breath", "track": 1, "cc": 2 },
    { "id": "frankensax-2-out", "kind": "audio", "role": "stem", "name": "Tenor (sound)", "file": "frankensax-2.wav", "start": 0, "seconds": 8 }
  ],
  "state": { "preset": "Breathy tenor", "edited": false, "file": "state/frankensax-2/take.vanepreset",
             "changes": "state/frankensax-2/sounds/" },
  "titleHint": null,
  "align": { "clock": "steady" }
}
```

- `files.midi` lets a member bring its own MIDI file. Its `notes` lanes
  name a `track` in that file, not in `take.mid`. A member's MIDI starts at
  the take's start, like every lane.
- `member` groups the lanes on screen and in the zip, and says who played.
- `state.file` points into `state/<member>/`, so each member keeps what
  replays it beside the others.

An add-on only ever adds. `take.json` stays the caller's.

### 3.4 Where a group take lives

`~/Music/MTILT/Takes/Groups/<yyyy-mm-dd hh-mm-ss> <group name or title>/`.
One folder for all group takes, so finding them doesn't depend on which
piece pressed Keep. `take.json`'s `piece` still names the caller, and gains:

```jsonc
"group": { "id": "horns", "name": "Horns", "call": "4f0c…", "answerBy": "2026-12-14T20:30:28Z" }
```

### 3.5 Closing a take, and the library item

A take is **open** until `answerBy`, then **closed**: nobody adds to it.
The caller writes the library item after `answerBy`, reading `lanes/*.json`
for the facets: `group`, `members` (pieces, comma-separated), `lanes`, and
the usual ones. Library items are never replaced (§7), so writing it once,
late, is simpler than writing it early and correcting it. If the host quits
before then, the folder is still there; the Take Player lists a folder with
`take.json` and no item as "not in the library yet".

### 3.6 Sharing as a .zip

Unchanged from BRIEF_TAKE_ZIP's layout: `Takes/Groups/<folder>/…` with
`lanes/`, `state/<member>/` and every member's files, plus
`Library/items/<id>.json`. Every path inside a group take is already
relative, so nothing new is needed beyond what that brief removes
(`payload.folder`'s absolute path).

## 4. Cushion as the end point

### 4.1 What Cushion gathers

| What | How | Needs |
|---|---|---|
| The group's **dry** sound | Cushion on the group bus hears the members' sum before its room | Nothing new: its memory already keeps it |
| The group's **wet** sound | its own output | Nothing new |
| Each member's **own sound** | each member's own memory (Frankensax keeps two minutes of its output already) | Members answer calls (§3.2) |
| Each member's **MIDI** | each member's own memory: Frankensax keeps what it heard; Consort keeps what it sent | Members answer calls; Consort gains a memory of what it sent |
| **Chords** | Consort's `chords` lane (its own chord symbols, as markers), or any member that heard the suite chord channel | Consort as a member; otherwise nothing |
| A **name** | the title typed at Keep (optional, never required), then curation.json later | A field beside Keep; `title` in curation.json |
| **Settings** | each member's `state` (preset, edits, Sound changes; Consort's session, recipe, roles, sliders, the choice log in force) | Members answer calls |

### 4.2 Does Cushion need MIDI?

**Not for the first slices.** Members' own memories give better MIDI than
Cushion could hear: per instrument, after routing, with the same clock marks
as their sound, and in every host. Cushion with a MIDI input is worth adding
later for tracks whose instrument keeps no memory of its own (a third-party
synth, or the RND hardware played from the host). Then Cushion records the
notes it is sent as a `notes` lane, and the suite chord channel as `chords`.

Host constraints on giving Cushion a MIDI input:

- **AU (Logic, Mac) and AUv3 (iPad):** an effect that takes MIDI is a
  different AU type (`aumf`, a music effect) from Cushion's `aufx`. Changing
  it changes Cushion's identity, so saved Logic sessions would lose it.
  Check JUCE's `NEEDS_MIDI_INPUT` behaviour first; if it flips the type, make
  MIDI-in a separate build (*Cushion Keep*) or leave AU without it.
- **VST3 and CLAP (Bitwig):** an event or note input can be added without a
  new identity. Bitwig feeds notes to an audio effect that has a note input
  through a Note Receiver in front of it. Check in Bitwig.
- **Cushion as a MIDI plugin** is not needed for any of this.

### 4.3 Keep in Cushion

Cushion gains a Keep button (and a `keep` command in its manifest, so a
MIDI or key binding can press it). In the end-point role it:

1. picks the reach: since the group fell silent for two seconds (heard on
   its dry input), or the last *n* bars when the host gives bars, or since
   play;
2. writes the take folder and `take.json` with its own lanes: group dry as
   `main` (the take's clock) and group wet as `wet`;
3. writes the call with `group`, `invite: "members"`, `answerBy`, `title`
   and `host`;
4. shows who answered as the answers come in ("Alto, Tenor, Consort"), and
   writes the library item once the take closes.

### 4.4 Which Cushion heard what (the fix)

A Cushion on a track (not the end point) should add its sound only to a
take it actually heard. Two checks, in order:

1. **Group.** A Cushion with a group answers only that group's calls. One
   with no group keeps today's behaviour.
2. **Follows.** When the call's take has a `main` audio lane, Cushion
   compares its dry input with it over the stretch (the `refine: input`
   idea in §8.1, made a test). A Cushion whose dry sound doesn't match any
   sound in the take doesn't answer an ungrouped call. In a group take it
   compares with each member's sound as the answers arrive, and writes
   `member.follows` with the best match, so the player can put the Alto's
   room under the Alto.

## 5. Groups, members and presence

**Setting a group.** Each instance has a *Group* field: empty, or a name.
The menu offers the groups seen in the last calls and in presence files
(below), plus "New group…". It saves with the host session. In Bitwig, a
default from the host's group track would be nice, but CLAP's track-info
gives the track's own name and colour, not its parent's; leave it typed.

**Presence (new).** Each running member writes
`<library>/presence/<instance id>.json` every few seconds:
`{ piece, label, group, track, since, seen }`, and deletes it on close.
Readers ignore files not seen for 10 s. This lets Cushion's end point show
"Members: Alto, Tenor, Consort" before Keep, and the Take Player show what
is live. It is the smallest addition that makes groups visible, and every
later piece reuses it. Written off the audio thread, to a temporary name
and renamed, like calls.

**Labels.** A member's label is the host's track name when the host gives
one (CLAP `track-info` in Bitwig; VST3's channel context; the AU context
name Logic sets, to check), else what the musicker typed, else the piece
and a number ("Frankensax 2").

## 6. Names, chords and settings riding along

- **Name.** Optional at Keep, never asked for (PLAN_2026-12: "never
  required after Keep"). Order for showing: `curation.json`'s `title`
  (given later in the Take Player; add `title` to §8.2), then `take.json`'s
  `title`, then the first member's `titleHint` (Consort can offer one, like
  "Soli, chorus 2"), then group name and time.
- **Chords.** Consort, as a member, writes a `chords` lane as markers in
  `consort.mid` and the chord symbols with their beats in
  `state/consort/chords.json`. A member that follows the chord channel
  (GloriArp, Learner) may write a `chords` lane too; the player shows one,
  Consort's first.
- **Melody and arrangement settings.** Consort writes its session as it
  stood (the `session` state: chosen versions, recipe, roles, sliders,
  spacing) to `state/consort/session.json`, and lists the choice records
  made during the take by library item id (`state.choices`), so a take
  links to the picks that shaped it.
- **Sounds.** Frankensax and Vane already keep the Sound at the start and
  each change; in a group take these go under `state/<member>/`.
- **RND.** RND Companion, as a member, writes each track's seed
  (`state/rnd/seeds.json`, the `rnd-seed` items' payloads) and a `seed`
  lane. The four USB stems are host audio: a Cushion on each stem track in
  a *listen only* mode (mix at dry, memory on) answers with its dry sound as
  that track's stem, labelled by the track name. That is the RND group take
  with no new audio code.

## 7. Host and platform constraints

- **Bitwig (main host).** Plugins may run in separate processes: the folder
  and the shared clock already handle that. Block boundaries differ per
  track, so the clock lines things up to about one buffer (5 ms at 256
  samples, 48 kHz); `refine: input` fine-tunes audio against audio.
  Plugin delay compensation shifts what the bus hears relative to each
  track: the same refine handles it. CLAP track-info gives labels.
- **Logic.** AU only. One process for plugins (or the AU host process); the
  folder works the same. No standard way to learn a track's group. MIDI into
  Cushion needs `aumf` (§4.2).
- **iPad (AUv3).** Each app and its AUv3 has its own sandbox until the App
  Group `group.com.enkerli.mtilt` holds the library (on
  `claude/suite-library-native`). Until then a group take only gathers
  members inside one app's sandbox, which in practice means none across
  apps. Group takes on the iPad wait for the App Group. `steady_clock` is
  shared across processes on iPadOS as on macOS (`mach_continuous_time`
  family); check before relying on it.
- **Linux and Windows.** `steady_clock` is system-wide on both
  (`CLOCK_MONOTONIC`; QueryPerformanceCounter). The library folder moves
  with LIBRARY_LOCATION_SYNC's work; calls and presence follow wherever
  `libraryDir()` points, so nothing here depends on that work's choices.
- **Web pages** (Twirl, Serpe, Consort's page in a browser) can't read the
  library folder. Later: the `msuite bridge` watches `calls/`, relays a call
  as a `command` (`keep`, with the group and the stretch in wall-clock
  milliseconds, converted from the shared clock by sampling both), and
  unpacks the page's answer (a .zip shaped as an add-on) into the take
  folder. Not in the first slices.
- **Memory.** Every member keeps two minutes of audio (about 23 MB each at
  48 kHz; Cushion about 46 MB). Four Frankensax and two Cushions is about
  190 MB. The open item "Cushion has no on/off for its memory" becomes a
  *Keep memory* switch on every member, on by default.

## 8. Slices, smallest first

1. **Spec and the Cushion fix.** LIBRARY_SPEC §8.4 *Group takes* (this
   design's §3, §4.4, §5), schema changes (`group`, `invite`, `answerBy`,
   `title`, `host` on calls; `member`, `files.midi`, `titleHint` on
   add-ons; `group` on `take.json`; `title` in curation.json). Cushion's
   group field and the group/follows checks. Fixes the cross-answering now,
   before any group exists.
2. **Frankensax and Vane answer as members.** A `KeepAnswer` shared by
   Vane and Cushion (`Source/Takes/`), cutting MIDI, sound and Sound changes
   from `TakeKeeper`'s rings into an add-on. A *Group* field in Vane.
3. **Keep at Cushion as end point.** The button and command, the reach,
   `take.json` with group lanes, the call, the answer list, the library item
   at close.
4. **The Take Player groups lanes by member**, reads `files.midi`, shows
   `member.follows` (each room under its instrument), and a Hear choice per
   member (solo, group dry, group wet).
5. **Consort as a member:** a memory of what it sent, `chords`, session
   state, choice ids, `titleHint`.
6. **Presence** and the member list in Cushion and the Take Player.
7. **RND:** RND Companion's seeds as a member; Cushion's *listen only* mode
   for the stems.
8. Later: Cushion with MIDI in (VST3/CLAP first); web pieces through the
   bridge; iPad after the App Group.

**Recommended first slice: 1 and 2 together, tried in Bitwig.** They fix a
real problem today (Cushions adding sound they didn't hear) and give the
smallest group take that proves the idea: two Frankensax in group *Horns*,
Keep pressed on one, and the other's MIDI and sound land in the same take.
Slice 3 then moves Keep to Cushion without changing what members do.

## 9. Open questions for Alex

1. Should the folder be `Takes/Groups/…` (proposed) or under the caller's
   piece (`Takes/Cushion/…`)?
2. When Keep is pressed on a member that has a group (say the Alto
   Frankensax), should it keep the whole group, or only itself with a
   "Keep the group" choice beside it? Proposed: the whole group, since that
   is why the group was set.
3. Is a typed group name enough, or should Consort be able to set the group
   on the instruments it plays (it knows its parts, not which instance has
   which channel)?
4. What does Cymaforma's own app export from the RND (audio, video), if
   anything worth bringing into an RND take? (Asked before; still open.)
