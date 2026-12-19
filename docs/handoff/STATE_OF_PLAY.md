# MTILT Suite: state of play (2026-12-13)

Where the week's work stands, written for a Claude Code session on Alex's Mac
that picks it up. Branch figures were checked on GitHub on 2026-12-13 around
23:50 UTC. Check them again before relying on them:

```sh
gh api repos/Enkerli/mtilt-suite/compare/main...<branch> --jq '{ahead: .ahead_by, behind: .behind_by}'
```

House rules that carry over:

- Atomic commits; push working branches freely. No PR or merge unless Alex asks.
- Anything Alex has to run goes to Alex as paste-ready Mac Terminal steps,
  with the folder and branch spelled out. Local folder:
  `/Users/alex/Documents/Coding/mtilt-suite`.
- Mac builds are Apple Silicon only, and standalone apps are wanted beside plugins.
- "Musicker" is the default word for anyone taking part in music.

## 1. Branches in this repo (Enkerli/mtilt-suite)

`main` is at `f436937` ("Merge the mtilt-suite folder name").

| Branch | Ahead / behind main | What it holds |
|---|---|---|
| `take-player/play-kept-takes` | 37 / 98 (head `106bf3c`) | Take spec (LIBRARY_SPEC §8), Take Player reader, views beside lanes, Cushion lanes, library panel, Keep in Twirl. Contains all of `take-player/takes-v1`. |
| `take-player/takes-v1` | 3 / 98 | Superseded by the branch above. |
| `twirl/keep-takes` | 12 / ? (head `ea48af9`) | Keep in Twirl. Its two fixes are on `play-kept-takes` as cherry-picks (worklet fix `bdd7f01` → `0678bf2`, and a test fix). |
| `serpe/keep-takes` | 9 / 2 (head `efeda36`) | Keep in Serpe (web). Pairs with `rhythm_pattern_explorer` `serpe/keep-takes`. |
| `claude/suite-library-native` | 27 / 115 (head `8a637ae`) | Native suite library, iPad App Group, iCloud mirror. Not merged with main: conflicts in Twirl and GloriArp files. |
| `playback/gloriarp-app` | 9 / 106 (head `622aee4`) | Playback rounds 3–4: direction, feedback guard, "Hear the port it plays to". |
| `playback/consort-app` | 12 / 12 (head `1e9d476`) | Playback round 5: playhead fix on direction change. Mac build was pending. |
| `claude/melody-merge` | stale | Safe to delete. |

Fully merged (0 ahead): `playback/shared-transport`, `claude/gloriarp-mac-app`,
`claude/consort-mac-app`, `ui/display-and-play`, `claude/melody-spans`, `serpe-tap-it-in`.

## 2. Branches in the other repos

| Repo | Branch | Head | State |
|---|---|---|---|
| Vane | `claude/suite-library-native` | `d2a4abc` | Library work for Vane / Vane FX on iPad. |
| Vane | `cushion/keep-takes` | `2ee28bc` | Cushion answers Keep with lanes and dry/wet sound. CI green. |
| rhythm_pattern_explorer | `serpe/keep-takes` | `3abe003` | Keep in Serpe's plugin. CI run 49177914757 green. **Before merge:** remove `music-suite-ref: serpe/keep-takes` from `ci.yml`, and remove the Serpe keep-events KNOWN line from this repo's bridge audit. |
| midicurator-plugin | `claude/suite-library-native` | `73210c9` | Library reads in the plugin. |
| midicurator-plugin | `ci/test-faster-builds` | `0fac52b` | Deletable. |
| progression-studio-plugin | `claude/suite-library-native` | `e45229b` | Library reads and writes. |
| enkerli-juce | `claude/suite-library-native` | `3bbf8bc` | Shared library code for the JUCE pieces. |
| mvane-yard | `security/pin-builder` | `b22f350` | Waits on Alex to merge. |

Mains: Vane `2dbc7d7`, rhythm_pattern_explorer `7f5896c`, midicurator-plugin
`ba01db7`, progression-studio-plugin `c191014`, enkerli-juce `efe2892`,
mvane-yard `5c983eb`.

## 3. Workstreams

### Takes (Retroactive takes plan)

Done on branches: the take format (LIBRARY_SPEC §8, §8.1 keep calls, §8.2
curation); the Take Player reader; views beside lanes (grid, TUBS,
spectrogram, Exquis layout); Cushion lanes and a Hear switch for dry/wet;
library panel with ratings and tags; Keep in Twirl; Keep in Serpe (web and
plugin); Serpe takes shown as drums.

Plan order: 1 views beside lanes (done), 2 Cushion lanes and dry/wet (done),
3 library panel (done), 4 Keep in Serpe (done), **5 sharing as a .zip (next,
see BRIEF_TAKE_ZIP.md)**, 6 Take Player as an app/plugin that records its own
video, 7 RND layered takes.

Not done: .zip sharing; video export draws lanes only; grand staff view; the
Twirl plugin has no audio lane; nothing has been tried in a real browser or
host yet.

Next for takes (added 2026-12-14): **group takes**, one take across several
tracks and instances (Consort into several Frankensax, RND's four tracks),
with Cushion as the group's end point. Design in GROUP_TAKES.md, first slice
in BRIEF_GROUP_TAKES.md (both in this folder). The first slice also fixes a
problem that exists now: every Cushion adds its sound to every take, even
one it didn't hear.

Waits on Alex: try Keep in Serpe's plugin. Install from CI:

```sh
cd ~/Downloads && gh run download 49177914757 -R Enkerli/rhythm_pattern_explorer -n rhythm_pattern_explorer-macOS-bundles
```

### Suite library

Built on `claude/suite-library-native` (and siblings): the iPad App Group
`group.com.enkerli.mtilt`, the iCloud container `iCloud.com.enkerli.mtilt`
with an add-only mirror (since 2026-12-14 it carries `localOnly` items too, which now means private), and the desktop folder
`~/Library/Application Support/MTILT/Library` with a one-time copy from
`Enkerli/Library`.

All five iPad apps were installed from these branches on Dec 13. Alex's Vane
take did not show in MIDIcurator. The cause is understood (see
BRIEF_LIBRARY_READS.md): MIDIcurator only reads GloriArp takes, and Vane keeps
its takes in its own sandbox. Not done: Mac plugins from the branch; nothing
tested on device beyond that first try. Items saved into `Enkerli/Library`
after the one-time copy won't come over. `twirl-dpf` isn't on this branch.

Next for the library (added 2026-12-14): a library folder that can move to
another drive, sync with Linux and Windows, and encryption. Design in
LIBRARY_LOCATION_SYNC.md, work in BRIEF_LIBRARY_LOCATION_SYNC.md (both in
this folder). It starts after the iCloud work is pushed.

### Playback

Shared transport is merged. `playback/gloriarp-app` and
`playback/consort-app` hold later rounds, not merged. The playback thread
gives Alex the Terminal steps for these. Open: a listen toggle in Consort;
whether play-once pages (ProgGenie, MIDIcurator) should loop; wiring Serpe.

### Rhythm (Serpe) and Melody

Tap it in is merged (`8da581f`). Melody spans are merged (`d83500b`). Next
ideas for melody: span variety, run length, rhythm overlap.

### Rename to MTILT Suite

Complete. The local folder is renamed; sibling worktrees named `music-suite-*`
still work.

### Security

Finding 1 fixed and merged; settings tightened; the mvane-yard pin branch
waits. Open: msuite bridge CORS `*`; the Pages origin shared across apps and
loaded from jsdelivr without SRI; npm dev-dependency audit; the make-pkg
audio-input entitlement.

### Performance

Top item (Twirl Keep worklet copy) fixed. Remaining: Vane on the Pi (Release
default, voice tracker); Vane TakeKeeper memory; `callAsync` on the audio
thread; the DrawnQurve LaneSnapshot leak; the library listing reparses every
item each time.

### Installers

All merged. Mac: 14 pieces plus the suite .pkg (unsigned until Developer ID
secrets are added). Linux: 12 plus suite. Windows: 9 plus suite, unsigned.
Gaps: no Vane FX or Cushion on Linux or Windows; no Windows builds for the
DPF pieces; Consort.app and GloriArp.app only come from branches.
Linux and Windows choices and portable builds (format presets, Windows
"for me only", a portable zip, an asking `install.sh`, `linux-install`) are
on enkerli-juce branch `installers/options-portable`, green in CI, not
merged: see BRIEF_INSTALLERS_LINUX_WINDOWS.md.

## 4. Known issues

- The `tests` workflow on main fails on `apps/twirl/surge/surge.test.js`
  (Twirl's `Cabasa.fxp` doesn't match `make_patches.py`). It failed before
  `d83500b`, so it is not from this week's merges.
- Builds rewrite tracked files `plugins/consort-dpf/WebUI/index.html` and
  `plugins/gloriarp-dpf/WebUI/index.html`, which blocks `git switch`.
  Restore them first: `git restore plugins/consort-dpf/WebUI/index.html plugins/gloriarp-dpf/WebUI/index.html`.
- `plugins/consort-dpf/dpf` shows as a modified submodule pointer in Alex's
  folder. `git submodule update plugins/consort-dpf/dpf` puts it back.
- Cushion has no on/off for its memory (about 46 MB).

## 5. Suggested next steps, ranked

1. **Merge the takes work**: bring `take-player/play-kept-takes` up to main
   (98 behind), then merge it. It carries the spec everything else follows.
2. **Library reads on the iPad**: run the first check in
   BRIEF_LIBRARY_READS.md, then fix whatever it shows.
3. **Sharing a take as a .zip**: BRIEF_TAKE_ZIP.md.
4. **Merge Keep in Serpe** in both repos, after removing the temporary CI pin
   and the bridge-audit line.
5. **Bring `claude/suite-library-native` up to main** and settle the
   Twirl/GloriArp conflicts, so library work stops drifting.
6. **Fix the Surge Cabasa test** so main's `tests` workflow goes green again.
7. **Stop builds from rewriting tracked WebUI files** (write to a build folder
   or ignore the generated file).
8. **Performance list**: Vane on the Pi first, then TakeKeeper memory.
9. **Security list**: bridge CORS first.
10. **Group takes, first slice** (BRIEF_GROUP_TAKES.md): after step 1, since
    it builds on the take spec; it also stops Cushions answering takes they
    didn't hear.
11. **Linux and Windows installer choices**: try the Ubuntu steps in
    BRIEF_INSTALLERS_LINUX_WINDOWS.md, then Alex decides on merging.

## 6. Docs

Ideas not yet planned live in `docs/BACKLOG.md` (seven added 2026-12-14:
grid pads, voicings, chord and scale libraries, setlists, prepared
progressions, leadsheets as takes), each with a row in `docs/STATUS.md` §4.

Plans in Claude Docs (Alex has the links): Retroactive takes, Playback,
Rhythm, Melody, Rename, Orchestration, Performance, Security audit, and "The
suite library: where it stands, piece by piece". In this repo:
`docs/LIBRARY_SPEC.md` (§8 on `take-player/play-kept-takes`), `HANDOFF.md`
(older, July 2026), `BUILD.md`, `CONVENTIONS.md`.
