# Brief: a movable library folder, and sync beyond iCloud

For the Claude Code session in `/Users/alex/Documents/Coding/mtilt-suite`.
Read STATE_OF_PLAY.md (same folder) for the house rules, then the design this
brief builds: [LIBRARY_LOCATION_SYNC.md](LIBRARY_LOCATION_SYNC.md). This brief
covers its steps 1 to 4. Encryption (the sealed mirror) is not in it: Alex
hasn't decided, and the design's "now" part needs no code.

## How this relates to your iCloud work

You were working on iCloud sync for the shared library before this was
written, and nothing of it had been pushed when this brief was (latest
library push: `claude/suite-library-native` `8a637ae`, Dec 13 18:50 UTC).
So:

1. **Finish and push your iCloud work first**, on whatever branch you were
   using. This brief must not redo or undo it.
2. **Start this work from your pushed iCloud head**, on a new branch
   `library/location` in each repo you touch (mtilt-suite, and the repos
   that carry copies of `SuiteLibrary.hpp`: midicurator-plugin,
   progression-studio-plugin, Vane). If your iCloud work changed
   `mirrorDir()` or `mirrorNow()`, keep your version and apply step 2.6
   below on top of it.
3. Leave `SuiteLibraryCloud.mm`, `SuiteAppGroup.cmake` and the iPad's App
   Group logic as they are: the iPad keeps the App Group as its library and
   gets no pointer file.

## Where the code is

| What | Where |
|---|---|
| Folder rules, mirror, names (the one source) | `packages/library/native/SuiteLibrary.hpp` |
| Its tests and shared name cases | `packages/library/native/test.cpp`, `vectors.json`, `Makefile` (`make test`, `make test-juce JUCE_DIR=…`) |
| TypeScript twin of the name rule | `packages/library/src/folder.ts` (`isLibraryFileName`) and its tests; `packages/learner/src/library-vectors.test.ts` |
| The list / load / save answers | `plugins/consort-dpf/core/LibraryMessages.hpp` (DPF), `packages/library/native/SuiteLibraryJuce.h` (JUCE) |
| Byte-identical copies | midicurator-plugin and progression-studio-plugin `Source/`, Vane `Source/`; `tools/library-copies.test.mjs` checks them |
| The spec to update | `docs/LIBRARY_SPEC.md` §3 and §8 |

## The work

### Step 1: ignore sync tools' conflict copies (small, do first)

Syncthing's conflict copy of `my-item-5f0c1a2b.json` is
`my-item-5f0c1a2b.sync-conflict-20261214-101500-ABCDEFG.json`. It passes
`safeFileName()`, so the item would be listed twice. Make a name containing
`.sync-conflict-` fail the rule, in the C++ and in `isLibraryFileName`, with
cases in `vectors.json` (also: iCloud's `my-item 2.json`, Nextcloud's
`my-item (conflicted copy 2026-12-14).json`, rclone's
`my-item.json.conflict1`, all of which should already fail; pin them).

### Step 2: the marker, the pointer, and missing drives

Follow design §2.1 to §2.3. In `SuiteLibrary.hpp`:

1. **Marker** `mtilt-library.json` at the library root
   (`format: "mtilt-library"`, `libraryId`, `createdAt`, `name`). Write one
   into a default folder the first time it's used, beside the existing
   `.copied-from-enkerli` step. A small hand-rolled reader is enough (the
   header has no JSON library; follow `isLocalOnlyText()`'s loose style, but
   check `format` and read `libraryId` and `name` exactly).
2. **Pointer** `library-location.json`: macOS
   `~/Library/Application Support/MTILT/`, Linux `$XDG_CONFIG_HOME/mtilt/`
   (else `~/.config/mtilt/`), Windows `%APPDATA%\MTILT\`. Fields `root`
   (absolute, or `~/…`), `libraryId`, `mirrors` (step 4). Not on iOS.
3. **Portable mode:** a `library-location.json` beside the running binary,
   with a relative `root`. Find the binary with `dladdr` on the header's own
   function (works for a plugin bundle and an app), `GetModuleHandleEx` on
   Windows. For a macOS bundle, look beside the `.app` / `.vst3` / `.clap` /
   `.component`, not inside `Contents/MacOS`.
4. **Resolution**, one function returning `{ dir, source, state, name }`:
   code → `ENKERLI_LIBRARY_DIR` → portable → pointer → default; `state` is
   `ok`, `missing` or `default`. `libraryDir()` keeps its signature and
   returns the folder actually used (the default folder when the root is
   missing). Read the pointer at each call (cheap), not once per process, so
   a move doesn't need the DAW restarted.
5. **Never create a pointed root.** `writeNewItemIn()` may create `items/`
   only under a root whose marker is present. The default folder keeps
   today's behaviour.
6. **The Mac's iCloud mirror follows a pointed or portable root**: in
   `mirrorDir()`, the automatic iCloud folder applies unless a folder was set
   in code or by `ENKERLI_LIBRARY_DIR` (today it also requires the default
   folder).
7. **Catch-up:** when the root is `ok` again, copy into it the items saved
   in the default folder meanwhile (`copyNewItemsInto`, add-only). Don't
   delete anything; `tidy` (step 3) does that on request.
8. **The answers carry the state:** add `state`, `source` and `name` to the
   `enkerliLibrary` list answer in `LibraryMessages.hpp` and
   `SuiteLibraryJuce.h`, so a page can say "Alex's library (on Studio SSD)
   isn't connected. New items are kept on this Mac until it is." Wiring the
   message into each page is a follow-up, not this brief. Check the bridge
   audit still passes (it scans for message names; adding fields is fine).

Tests in `native/test.cpp`, using temporary folders and `setenv` for `HOME`,
`XDG_CONFIG_HOME` and `APPDATA`: each resolution step; a pointer to a folder
with no marker gives `missing` and creates nothing there; a pointer whose
`libraryId` doesn't match the marker gives `missing`; saving while missing
lands in the default folder; catch-up copies it over and replaces nothing;
the iCloud mirror condition; portable mode with a relative root. Run them
plain and with the sanitizers as the Makefile already does.

### Step 3: the `mtilt-library` command-line tool

A small C++17 program beside the header (`packages/library/native/mtilt-library.cpp`,
a `make cli` target), using only the header's functions:
`where`, `move <folder>`, `check`, `tidy`, `reset`, as in design §2.4. The
`move` order matters: make the folder and its marker (same `libraryId`) →
copy add-only → compare every file byte for byte → write the pointer to a
temporary file and rename it → copy once more for anything saved during the
move → leave `MOVED-TO.txt` in the old folder. `tidy` removes only files
whose bytes match the root's copy, and lists what it removed. Build it in
the existing native CI job on macOS, Linux and Windows. Putting it in the
installers is a later step (tell Alex, don't do it here).

### Step 4: more than one mirror

`mirrors` in the pointer file: a list of library-shaped folders, each
mirrored the way the iCloud folder is (add-only both ways, local-only items
skipped, `.no-mirror` turns all of it off). Keep `ENKERLI_LIBRARY_MIRROR_DIR`
and the automatic iCloud folder. Then write a short how-to in
`docs/LIBRARY_SPEC.md` §8 for carrying a mirror folder with Syncthing
between the Mac and Ubuntu, with paste-ready Terminal steps for each.

## Don't

- Don't make the library folder itself a sync tool's folder, and don't let
  any step carry `localOnly` items into a mirror.
- Don't add encryption, tombstones or deletes; they are later steps in the
  design.
- Don't merge main into `claude/suite-library-native` as part of this.
- No PR and no merge unless Alex asks. Atomic commits; push `library/location`
  freely.

## Acceptance checks

- `make test` (plain and sanitizers) and `make test-juce` pass; the vitest
  name-rule tests pass; `tools/library-copies.test.mjs` passes with the
  copies updated in the three plugin repos.
- On Alex's Mac, with paste-ready Terminal steps: `mtilt-library where`
  shows the default folder; `mtilt-library move` to a folder on another
  drive works; a plugin in Bitwig lists the same items afterwards without a
  restart; with the drive unplugged, a save lands on the Mac and the list
  says `missing`; plugging it back in brings that item over.
- LIBRARY_SPEC §3 and §8 describe the pointer, the marker, portable mode,
  missing drives, mirrors and the conflict-copy rule.

## When done

Push `library/location` in each repo you touched, and tell Alex in a few
lines what changed and the Terminal steps to try it.
