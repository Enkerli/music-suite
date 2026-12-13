# Brief: sharing a take as a .zip

For a Claude Code session in `/Users/alex/Documents/Coding/mtilt-suite`.
This is step 5 of the Retroactive takes plan. Read STATE_OF_PLAY.md (same
folder) first for the house rules.

## Where to work

Start from `take-player/play-kept-takes`, which holds the take format, the
Take Player reader and the lab page. Alex's Terminal steps start you in a separate worktree
(`../mtilt-suite-share-zip`) already on a new branch `take-player/share-zip`
off it; check with `git status`. If you're in the main folder instead, make
that branch yourself (second line below). Commit atomically and push the
branch as you go. No PR or merge unless Alex asks.

```sh
git fetch origin
git switch -c take-player/share-zip origin/take-player/play-kept-takes   # main folder only
npm ci && npx vitest run docs/excerpts
```

If `git switch` refuses because of `plugins/*/WebUI/index.html`, those files
were rewritten by a build: `git restore plugins/consort-dpf/WebUI/index.html plugins/gloriarp-dpf/WebUI/index.html`.

## What a take is

The spec is `docs/LIBRARY_SPEC.md` §8 (with §8.1 keep calls and §8.2
curation) on this branch. In short:

- **Desktop:** `~/Music/MTILT/Takes/<Piece>/<yyyy-mm-dd hh-mm-ss> <name>/`
  holding `take.json`, `take.mid`, any `<stem>.wav`, `screen.mp4`,
  `flow.json`, `state/`, `lanes/<piece>.json` add-ons from answering pieces
  (Cushion adds `cushion-wet.wav` and `cushion-dry.wav`), and
  `curation.json` (rating and tags).
- **iPad:** the app's own `Documents/Takes/<Piece>/` until the App Group
  `group.com.enkerli.mtilt` holds them.
- **Library item:** `Library/items/<id>.json`, kind `clip`, format
  `mtilt-take`, with `payload.folder` (an absolute path today),
  `payload.take` (a copy of `take.json`), facets, and `localOnly: true`.
- A lane is listed only when it holds something.
- Answering pieces never touch `take.json`; they write `lanes/<piece>.json`.

Sample takes to test with: `docs/excerpts/samples/` (a Twirl take with a
Cushion add-on and its dry/wet sounds, a Serpe take with `state/patterns.json`,
and their library items). Its README says how they were made.

## What exists

| Where | What it does with a zip |
|---|---|
| Twirl (web), `apps/twirl/index.html` | `keepTake()` (~line 7691) hands over a stored zip via `keepZip(files, when)` (~7487) holding `Takes/Twirl/<folder>/…` and `Library/items/<id>.json`. A web page can't write into `~/Music/MTILT`, so this is how a page keeps a take. |
| Serpe (web), `apps/serpe/engine/keep.js` | `takeZip(files, when)` (~175) and `keepTake({...})` (~217): `Takes/Serpe/<folder>/…`, `Library/items/<takeId>.json`, plus pattern items. |
| Serpe plugin (rhythm_pattern_explorer, branch `serpe/keep-takes`) | Writes the folder directly. No zip. |
| Cushion / Vane (Vane repo, `cushion/keep-takes`) | Writes lanes and sounds directly. No zip. |
| Take Player, `docs/excerpts/player.js` | `zip(files)` (~932, stored, not deflated) and `exportZip` (~909): a folder zip of an **excerpt** for any web host, plus "One HTML file". Exported on `window.VanePlayer`. |
| `tools/player-kit/excerpt.mjs --package` | Writes an excerpt folder and its zip from the command line. |
| `apps/twirl/test/keep.test.js` | A minimal zip **reader** (central directory, CRC checks) used in tests. |
| Lab page, `docs/excerpts/lab.html` + `lab-library.mjs` | Opens the library folder (plain folder input) and the takes folder (`showDirectoryPicker`, id `vane-takes`, or a folder input). **It cannot open a .zip.** Pure logic lives in `take-library.mjs` (`takesFrom`, `takeFiles`, `addonSounds`, `patternMarks`, curation helpers). |

Chosen views (grid, TUBS, spectrogram, their layout, order and options) are
remembered in localStorage by `player.js` and are already "kept with a
download" in the excerpt export. Find that in `exportData()` and reuse it.

## What to build

1. **One shared take zip.** Name: `<take name>.mtilt-take.zip`. Layout, so
   that the Twirl and Serpe zips already fit it:
   ```
   Takes/<Piece>/<folder>/take.json, take.mid, …, lanes/, state/, curation.json
   Library/items/<id>.json
   views.json            (optional: the views chosen when it was shared)
   ```
   Write the layout into LIBRARY_SPEC §8 as a new subsection (§8.3), with
   `views.json` described.
2. **Share as .zip** in the lab page's library panel and in the Take Player:
   build the zip from the folder handles (or from the files the page already
   holds) with the existing `zip()` from `player.js`. Include add-ons,
   `state/`, `curation.json` and the views in use.
3. **Open a .zip** in the lab page, beside the two folder buttons. A small
   reader that handles stored entries and deflated ones
   (`DecompressionStream("deflate-raw")`), turning the zip into the same file
   list that `takesFrom` / `takeFiles` already take. Apply `views.json` when
   present. Put the reader in its own module (for example
   `docs/excerpts/zip-read.mjs`) with tests, and let `keep.test.js` use it
   if that's simpler than keeping two.
4. **No home paths in a shared zip.** Rewrite `payload.folder` in the
   shared library item to the path inside the zip (`Takes/<Piece>/<folder>`).
   The security audit flagged absolute paths. Leave `localOnly: true` alone:
   sharing a take is the musicker's own act, so the flag stays, and the
   iCloud mirror still skips it.
5. **Keep the single-file HTML excerpt working**, unchanged.
6. Optional, only if the above is done: a way for the desktop pieces to
   unpack a shared zip into `~/Music/MTILT/Takes` and the library folder.

## Acceptance checks

- Each sample take in `docs/excerpts/samples/` round-trips: share as zip,
  open the zip, and the lanes, add-on sounds, Serpe pattern marks, rating,
  tags and views come back the same. Write these as vitest tests next to
  `take-library.test.mjs`.
- A zip made by Twirl's Keep and one made by Serpe's (web) Keep both open
  directly in the lab page.
- A deflated zip made by macOS Finder ("Compress") from a take folder opens.
- No string in a shared zip contains `/Users/` or `$HOME`.
- `npx vitest run docs/excerpts apps/twirl apps/serpe` passes. (The Surge
  `Cabasa` test in `apps/twirl/surge` already fails on main; leave it unless
  you fix it on purpose, in its own commit.)
- Alex can try it: give paste-ready Mac Terminal steps to serve the lab page
  locally and open it in a browser, with the folder and branch spelled out.

## When done

Push the branch, update §8.3 in LIBRARY_SPEC, and tell Alex in a few lines
what's on the branch and how to try it. Next in the plan is step 6: the Take
Player as an app or plugin that records a video of itself.
