# Brief: group takes (first slice)

For a Claude Code session on Alex's Mac. Read STATE_OF_PLAY.md (same folder)
for the house rules, then GROUP_TAKES.md, which holds the design this brief
builds the first part of. LIBRARY_SPEC §8, §8.1 and §8.2 are on
`take-player/play-kept-takes` in this repo.

The work is in two repos:

- **Enkerli/mtilt-suite** (`/Users/alex/Documents/Coding/mtilt-suite`): the spec and schemas.
- **Enkerli/Vane** (Alex's local Vane folder; ask where it is if it isn't
  beside mtilt-suite): Cushion, Vane and Frankensax's shared take code.

Don't touch the library folder's location or sync, or the installers: other
work covers them. No PR or merge unless Alex asks. Atomic commits; push the
working branches as you go. Every step Alex runs goes to Alex as
paste-ready Mac Terminal steps with the folder and branch spelled out.

## Branches

```sh
cd /Users/alex/Documents/Coding/mtilt-suite
git fetch origin
git switch -c takes/group-spec origin/take-player/play-kept-takes

cd <Vane folder>
git fetch origin
git switch -c takes/group-members origin/cushion/keep-takes
```

If `git switch` refuses in mtilt-suite because of
`plugins/*/WebUI/index.html`, restore them first:
`git restore plugins/consort-dpf/WebUI/index.html plugins/gloriarp-dpf/WebUI/index.html`.

## What to build

### A. Spec (mtilt-suite, `takes/group-spec`)

1. **LIBRARY_SPEC §8.4 "Group takes"**, from GROUP_TAKES.md §2, §3, §4.4
   and §5: the words (group, member, end point, caller), the call's new
   optional fields (`group`, `invite`, `answerBy`, `title`, `host`; still
   `formatVersion: 1`), who answers (§3.2), the member add-on (`member`,
   `files.midi`, `state.file`, `titleHint`), `take.json`'s `group`, the
   folder `Takes/Groups/…`, open and closed, the library item written at
   close with `group` and `members` facets. Add `title` to §8.2's
   `curation.json`.
2. **Schemas** in `docs/schemas/`: extend `mtilt-take.schema.json` with
   `group` (today only it and `library-item.schema.json` exist); add
   schemas for the keep call and for `mtilt-take-lanes`, with the new fields. Keep every new field optional so
   today's files stay valid.
3. **Sample**: a group take in `docs/excerpts/samples/` (two members with
   tiny MIDI files and short WAVs, a Cushion add-on with `follows`), valid
   against the schemas. Generate the sounds with a script, as
   `tools/player-kit/make-cushion-sample.py` did for the first one, and
   describe the sample in the samples README.
4. Tests: the new sample validates against the schemas (there is no schema
   test in the repo yet; the first sample was checked with ajv by hand, so
   add a small vitest that does it for every sample), and `take-library.mjs`
   still lists the new sample (members' lanes may show ungrouped until
   slice 4).

### B. Cushion answers only what it heard (Vane, `takes/group-members`)

1. A **Group** setting in Cushion (a short text, saved with its state,
   empty by default). Show it in the editor near the memory controls.
2. In `CushionKeep.h`: answer a call only when the groups match (§3.2:
   equal, or either side empty) and `invite` allows effects (absent or
   `effects` or `members`).
3. **Follows**: when the call's take has a `main` audio lane, compare
   Cushion's dry cut with it (normalised cross-correlation over the
   stretch, allowing a lag of a few blocks). Below a threshold, don't answer
   an ungrouped call. Put the measure in plain C++ beside `TakeRing.h` with
   tests in `Cushion/tests/cushion_tests.cpp`. Write `member.follows` and
   `member.group` in the add-on.
4. Read the call's new fields in `Source/Takes/KeepCall.h` (all optional).

### C. Vane and Frankensax answer as members

1. Move the answering logic shared by Cushion and Vane into
   `Source/Takes/KeepAnswer.h` (finding calls, the seen set, the lock,
   free names, the add-on writer), leaving Cushion's cut and its tail wait
   in Cushion.
2. Give `TakeKeeper` a **cut by shared-clock stretch** (it already keeps
   clock marks for the call it writes) and an **answer**: for a call with
   `invite: "members"` and a matching group, write `<stem>.mid` (type 1,
   one track, the take's start at time 0, tempo from the call's `host` when
   given), `<stem>.wav`, `state/<stem>/take.vanepreset` and any Sound
   changes, and `lanes/<stem>.json` with `member`, `files.midi`, lanes
   (`notes`, `breath` or other controllers when present, `audio` role
   `stem`) and `state`. `<stem>` is `vane` or `frankensax` (from
   `VaneIdentity.h`), numbered under the shared lock.
3. A **Group** setting in Vane (and so Frankensax), saved with its state.
4. When Keep is pressed in a Vane that has a group: write the take into
   `Takes/Groups/<when> <group>/` as `mtilt-take` (its own lanes in
   `take.json`, `group` set), then the call with `invite: "members"` and
   `answerBy` = end + 20 s. Without a group, Keep behaves exactly as today
   (`vane-take`, call without `invite`).
5. Labels: use the host's track name when JUCE gives it
   (`AudioProcessor::updateTrackProperties`), else "Frankensax 2" and so on.
6. Write the library item at close (after `answerBy`), with `group` and
   `members` facets, from a timer on the message thread.

## Acceptance checks

- Cushion's and Vane's core tests pass, with new tests for: group matching,
  the follows measure (a matching signal answers, an unrelated one doesn't,
  a delayed copy within the allowed lag answers), and an add-on written for
  a member cut (files named, lanes listed only when they hold something).
- Old files still read: a call without the new fields is answered by
  Cushion as before; `vane-take` Keep without a group is unchanged.
- mtilt-suite: `npx vitest run docs/excerpts` passes and the group sample
  validates.
- **In Bitwig** (Alex tries it; give the steps): Consort on one track, two
  Frankensax on two tracks taking channels 1 and 2 through Note Receivers,
  each with its own Cushion, all in group *Horns*. Play, press Keep on the
  first Frankensax. Expected: one folder under `~/Music/MTILT/Takes/Groups/`
  with the first Frankensax's lanes in `take.json`, the second's add-on with
  its MIDI and sound, and each Cushion's add-on naming the Frankensax it
  follows. A third Cushion on an unrelated track adds nothing.
- Build on CI for the plugins Alex installs (prefer CI builds over local
  ones); give Alex the `gh run download` steps for the run that built them.

## When done

Push both branches and tell Alex in a few lines what each holds and how to
try it in Bitwig. Next is slice 3 in GROUP_TAKES.md §8: Keep at Cushion as
the group's end point.
