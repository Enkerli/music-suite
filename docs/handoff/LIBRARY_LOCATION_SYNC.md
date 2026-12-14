# The suite library: a movable folder, sync between machines, and encryption

*Design, 2026-12-14. Written for Alex and for the Claude Code session that
builds it (brief: [BRIEF_LIBRARY_LOCATION_SYNC.md](BRIEF_LIBRARY_LOCATION_SYNC.md)).
It extends `docs/LIBRARY_SPEC.md` §3 and §8 on branch
`claude/suite-library-native`; read those first. Nothing here changes code.*

Three questions, in the order they depend on each other:

1. **Where is the library?** One folder every piece finds the same way, and
   that can move (to an external drive, when storage on the Mac is tight).
2. **How does it reach other machines?** Mac, iPad, Linux (Ubuntu) and Windows.
3. **Who can read it on the way?** Encryption, and what it costs the plugins
   and the iPad.

Short answer:

| Question | Recommendation |
|---|---|
| Where | A **marker file** that names a folder as the library, and a small **pointer file** on each machine that says where that folder is. The default stays where it is today. A missing drive never makes a stray library. |
| Sync | **Keep the iCloud mirror** (Mac ↔ iPad, Claude Code's current work). For Linux and Windows, **Syncthing** carries a mirror folder that the suite feeds the same add-only way. The suite builds no sync engine of its own. |
| Encryption | **Now, no code:** FileVault / BitLocker / LUKS on each disk, an encrypted volume for the external drive, and iCloud's Advanced Data Protection. **Later, opt-in:** a *sealed mirror* where each item is encrypted before it leaves the machine, which is also what would let local-only items (takes, choice logs) travel between one's own devices. |

---

## 1. How the library is found today

All from `packages/library/native/SuiteLibrary.hpp` on `claude/suite-library-native`
(head `8a637ae`), plus the earlier library survey.

| Platform | Library folder | Sync |
|---|---|---|
| macOS (plugins and standalone apps) | `~/Library/Application Support/MTILT/Library` | add-only mirror with `~/Library/Mobile Documents/iCloud~com~enkerli~mtilt/Documents/Library`, found automatically once an iPad app has made it |
| iPad (apps and AUv3s) | the App Group `group.com.enkerli.mtilt`: `Library/Application Support/MTILT/Library` inside it | the standalone apps mirror with the iCloud container on open and on coming to the front; AUv3s don't |
| Linux | `$XDG_DATA_HOME/mtilt/library`, else `~/.local/share/mtilt/library` | none (`ENKERLI_LIBRARY_MIRROR_DIR` can name a folder) |
| Windows | `%APPDATA%\MTILT\Library` (the roaming profile) | none (same variable) |
| Browser pages | each page's own storage (localStorage, IndexedDB); MIDIcurator and Twirl can also open a folder with Chromium's folder picker | none |

Overrides, in order: `setLibraryDir()` in code (tests), then the environment
variable `ENKERLI_LIBRARY_DIR`, then the platform default.

What this means for moving the library:

- **The environment variable is the only way to move it, and it doesn't reach
  a DAW on the Mac.** Apps started from the Dock or Finder don't see variables
  set in a shell profile. `launchctl setenv` works until the next restart.
  On Windows a user variable does reach apps (after signing out and in). On
  Ubuntu, `~/.config/environment.d/` reaches apps of the desktop session. So a
  musicker can't move the library on a Mac today without a Terminal trick
  that fades at each restart.
- **A missing drive would quietly start a second library.** `writeNewItemIn()`
  calls `create_directories()` on whatever folder it is given. If the variable
  pointed at an unplugged drive, a save would either fail with "couldn't make"
  or, where the parent is writable, create a new empty library on the wrong
  disk. Either way nothing tells the musicker why their items are missing.
- **Not everything is in the folder.** Vane's take folders (`payload.folder`,
  the sound and MIDI files) live in Vane's own place; the Take Player's
  `curation.json` lives beside each take; RND Companion keeps
  `seed-library.json`; MIDIcurator and ProgGenie in the browser keep their own
  stores. Only `items/` moves with the folder today.
- **The browser can't follow the folder by itself.** A page can only reach a
  folder the musicker picks, and only in Chromium browsers. Brave turns that
  picker off by default (`brave://flags/#file-system-access-api` turns it on).
  Pages inside plugins are fine: they ask their shell.

What already makes sync easy:

- **One file per item, named from the title and the start of the id, never
  replaced.** Any file-sync tool can carry that with almost no conflicts:
  two machines never write the same file.
- **The mirror is add-only and skips local-only items**, so the privacy
  promise of the consent sheet (choice logs stay on the device) already holds
  across iCloud.
- **`safeFileName()` hides most sync tools' conflict copies**: iCloud's
  `name 2.json` (a space), Nextcloud's `name (conflicted copy …).json` and
  rclone's `.conflict1` suffix all fail the name rule, so they never show up
  as items. **Syncthing's don't**: its conflict copy is
  `name.sync-conflict-20261214-101500-ABCDEFG.json`, which passes the rule,
  so the same item would be listed twice. That is a small fix worth making
  before anyone points Syncthing at a library folder.

---

## 2. One library folder that can move

### 2.1 Two small files

**The marker**, `mtilt-library.json`, at the top of a library folder, beside
`items/`:

```jsonc
{
  "format": "mtilt-library", "formatVersion": 1,
  "libraryId": "5f0c…",            // a UUID, made once with the library
  "createdAt": "2026-12-14T03:00:00Z",
  "name": "Alex's library"         // shown in messages: "Alex's library isn't connected"
}
```

It says "this folder is a suite library", so a piece can tell the right drive
from an empty folder of the same name, and it never treats a bare folder as
one. Default folders get a marker the first time they are used (no change for
the musicker).

**The pointer**, `library-location.json`, one per machine, in a place that
never moves:

| Platform | Pointer file |
|---|---|
| macOS | `~/Library/Application Support/MTILT/library-location.json` (the parent of today's default folder) |
| Linux | `$XDG_CONFIG_HOME/mtilt/library-location.json`, else `~/.config/mtilt/library-location.json` |
| Windows | `%APPDATA%\MTILT\library-location.json` |
| iPad | none: the App Group stays the library (§2.5) |

```jsonc
{
  "format": "mtilt-library-location", "formatVersion": 1,
  "root": "/Volumes/Studio SSD/MTILT Library",   // absolute, or starting with ~/
  "libraryId": "5f0c…",                           // must match the marker
  "mirrors": []                                   // §3.4, later
}
```

It is a plain file, not a plist or a registry key, so a DPF plugin, a JUCE
plugin, a standalone app, a command-line tool and a test all read it the same
way, in any host. It isn't synced: each machine says where its own copy is.

### 2.2 How every piece finds the library

One function in `SuiteLibrary.hpp`, used by every shell, returns the folder
**and** how it was found:

1. `setLibraryDir()` in code (tests).
2. `ENKERLI_LIBRARY_DIR` (CI, Linux power use).
3. **Portable mode:** a `library-location.json` beside the running binary
   (the app, or the plugin bundle), with a relative `root` such as
   `"MTILT Library"`. For the portable apps Alex mentioned: a folder on a USB
   stick holds the app, the pointer and the library, and nothing is written
   anywhere else.
4. **The pointer file**, when it exists.
5. The platform default (today's folder).

Each answer carries a state: `ok`, `missing` (a pointer or portable root whose
marker can't be found, usually an unplugged drive) or `default`. The pointer
is read again at each list and save (a stat and a small read), so moving the
library doesn't need the DAW restarted.

### 2.3 When the drive isn't there

- **Never create a pointed-to folder.** `create_directories()` runs only
  *inside* a root whose marker is present. The root itself is made only by an
  explicit "make" or "move" (§2.4).
- **Keep working.** When the root is `missing`, new items go to the default
  local folder, which already exists on every machine, and the list shows
  what is there. The page's list answer carries `state: "missing"` and the
  marker's `name`, so a page can say: "Alex's library (on Studio SSD) isn't
  connected. New items are kept on this Mac until it is."
- **Catch up when it returns.** On the next list or save with the root back,
  the items saved meanwhile are copied in with the existing
  `copyNewItemsInto()`. That is the same add-only copy the mirror uses, so
  nothing is replaced.
- **Removing the local copies afterwards** is the one place this design
  would delete anything: only files whose bytes match the copy in the root.
  Leave it to the command-line tool (`tidy`, §2.4) rather than doing it
  automatically, at least at first. Alex decides (open question 1).

### 2.4 Moving the library: a small command-line tool

Moving is rare and should be visible, so it belongs in one tool, not in
every piece. A tiny C++ program built from `SuiteLibrary.hpp` itself (one
source for the rules), `mtilt-library`:

| Command | Does |
|---|---|
| `mtilt-library where` | prints the folder, how it was found, the state, item count and size |
| `mtilt-library move "/Volumes/Studio SSD/MTILT Library"` | makes the folder and its marker (same `libraryId`), copies every item add-only, checks each copy byte for byte, writes the pointer (to a temporary file, then renamed), then copies once more whatever was saved during the move. The old folder stays, with a `MOVED-TO.txt` note. |
| `mtilt-library check` | marker present, ids unique, names valid, conflict copies found (`.sync-conflict-`), files only in the cloud |
| `mtilt-library tidy` | after a move or a missing-drive spell: removes local copies that match the root byte for byte, and says what it removed |
| `mtilt-library reset` | removes the pointer, so the default folder is used again |

Because the library is add-only, a move is safe while a DAW is open: a
plugin that saves to the old folder during the move is caught by the second
pass, and after the pointer changes it saves to the new one.

It ships in the installers later (the Mac .pkg, the Linux and Windows
installers), and Alex gets it as paste-ready Terminal steps meanwhile. A
"Library location…" panel in a standalone app can come after, calling the
same functions.

### 2.5 What moves with the folder, and what doesn't

- **Moves:** `items/`, and (later) anything an item points to. Detached
  payloads (`payloadRef.path`) should be relative to the root, in `files/`;
  Vane's take folders and their `curation.json` belong under the root as
  `takes/<piece>/…`, which LIBRARY_SPEC §8 already anticipates for the iPad.
  That is a separate change per piece, after this one.
- **iPad:** the App Group stays the root, and the iPad keeps no pointer. An
  AUv3 can only reach the App Group, and a folder picked in Files (an
  external drive, another provider) is reachable only by the app that picked
  it. Storage on the iPad is handled by keeping takes' sound out of the
  shared items (they are local-only already).
- **Browser pages** reach a moved library the way they reach any folder:
  the musicker picks the root once (Chromium; Brave with its flag), and the
  page keeps the handle. Pages inside plugins need nothing.
- **The Mac's iCloud mirror** must follow the moved root. Today `mirrorDir()`
  only finds the iCloud folder when the library is in its default place
  (it checks that no folder was set in code or by the variable). With a
  pointer, the condition becomes "not set in code, not set by the variable";
  a pointed or portable root still mirrors. Items are small JSON files, so
  the iCloud copy on the internal disk costs little; large payloads would
  need their own rule (they are local-only today).

---

## 3. Sync between machines

### 3.1 What the library needs from a sync tool

- Carry many small files, add-only. No merging inside a file.
- Never make the library depend on the sync: a plugin reads a local folder,
  and the sync tool works beside it (the rule LIBRARY_SPEC §8 already set:
  option B was rejected because iCloud can evict items under a DAW).
- Keep local-only items home unless the musicker chooses otherwise.
- Work on the iPad, where only the App Group and the iCloud container are
  reachable without a per-app picker.

### 3.2 Options

| Option | Mac | iPad | Linux | Windows | Conflicts | Cost / catch |
|---|---|---|---|---|---|---|
| **iCloud Drive container** (built, §8) | yes | yes, the only one an iPad app reaches by itself | no official client; rclone's iCloud backend (v1.69, marked experimental, needs a new sign-in every 30 days) | iCloud for Windows | `name 2.json`, hidden by the name rule | none for Mac and iPad; Linux is the weak spot |
| **Syncthing** | yes | only through a third-party app (Möbius Sync), whose folder an App Group can't see | yes | yes | `name.sync-conflict-…json`, **passes the name rule**: needs the fix in §1 | free, peer to peer, no server, encrypted in transit; a machine has to be on for others to catch up |
| **Git-backed library** | yes | Working Copy app, folder not reachable by the App Group | yes | yes | none for add-only files | history and provenance for free; commits are a deliberate act, not sync; binaries bloat; good for publishing a curated public library, not for daily sync |
| **Nextcloud / WebDAV** | client | Nextcloud app (Files provider), not the App Group | client | client | `(conflicted copy …)`, hidden by the name rule | needs a server, self-hosted or rented |
| **rclone bisync** | yes | no | yes | yes | `.conflict1` suffix, hidden | command line and a schedule (launchd, systemd timer, Task Scheduler); can encrypt (`crypt` remote) and reach most clouds |
| Dropbox, Google Drive, OneDrive | yes | Files provider only | Dropbox only, officially | yes | own conflict names | another account and another company holding the files |

### 3.3 Recommendation

**Two legs, one rule.**

- **Mac ↔ iPad: the iCloud mirror, as Claude Code is building it.** Nothing
  else reaches the App Group, and it's already there.
- **Mac ↔ Linux ↔ Windows: Syncthing**, carrying a mirror folder that the
  suite feeds with the same add-only, local-only-skipping copy it uses for
  iCloud. Free, open source, peer to peer, nothing on a server, the same on
  all three desktops, and Ubuntu has it packaged.
- **The rule:** the suite only ever copies between its library folder and
  *mirror folders*; what carries a mirror folder between machines is the
  musicker's own choice. iCloud, Syncthing, Nextcloud or rclone can each sit
  under a mirror folder without code changes.

So, with a Mac on: iPad → iCloud → Mac library → Syncthing mirror → Linux and
Windows, and back. If the Mac is off, the iPad and the Linux machine catch up
later. Windows can also run iCloud for Windows and mirror with the iCloud
folder directly.

Why a mirror folder for Syncthing rather than syncing the library folder
itself: syncing the folder directly would carry local-only items (takes,
choice logs, learned styles) to every machine, which breaks the promise that
they stay on the device. The mirror copy already knows to leave them home.

### 3.4 What this needs in code

1. **More than one mirror.** Today there is one: set in code (iPad), the
   variable, or the Mac's iCloud folder. Add `mirrors` to the pointer file (a
   list of library-shaped folders), so a mirror can be set without an
   environment variable that a DAW won't see. The iCloud one stays automatic.
2. **Ignore conflict copies**, Syncthing's included: a name containing
   `.sync-conflict-` isn't an item (add it to `safeFileName()` and its
   TypeScript twin, with cases in `vectors.json`). `mtilt-library check`
   reports them.
3. **Deleting.** The mirror is add-only, so an item deleted on one machine
   comes back from the others. That is fine while nobody deletes. When
   deleting matters, use tombstones: a small item (`kind: "tombstone"`,
   naming the id) that every mirror carries and every list honours. Not now;
   noted so nobody builds deletes another way.
4. **Files that change.** The Take Player's `curation.json` is rewritten in
   place (LIBRARY_SPEC §8.2), so two machines can conflict on it. Its
   `updatedAt` rule settles which wins; a sync tool's conflict copy of it is
   harmless. A later version could keep ratings and tags as add-only records
   (like choice logs), which never conflict.

---

## 4. Encryption

### 4.1 Against what

| Risk | Example |
|---|---|
| A lost or stolen disk | the external SSD the library moved to |
| The cloud provider, or someone who gets into the account | iCloud with standard protection keeps keys Apple can use |
| Other people on the same computer | rare for Alex; matters for a shared studio or classroom machine |

### 4.2 Options

| Option | Protects | Cost to plugins and AUv3s | iPad | Linux / Windows |
|---|---|---|---|---|
| **Disk encryption**: FileVault (Mac), BitLocker (Windows Pro; Home has device encryption), LUKS (Ubuntu) | lost disk | none: transparent once unlocked | on by default with a passcode | yes |
| **Encrypted external volume**: APFS (Encrypted) on a Mac-only drive; VeraCrypt for a drive shared between systems | lost external drive | none once mounted | n/a | APFS: no; VeraCrypt: yes, but on a Mac it needs macFUSE, which needs reduced security on Apple Silicon |
| **iCloud Advanced Data Protection** | the iCloud leg, end to end | none | yes | iCloud for Windows keeps working |
| **Syncthing** (in transit; untrusted-device folders) | the Syncthing leg; a relay box that holds only ciphertext | none | n/a | yes |
| **Cryptomator vault** in a synced folder | the cloud leg | plugins see plain files only while the vault is unlocked and mounted | the vault is a Files provider: the App Group and AUv3s can't see it | yes (FUSE / WinFsp) |
| **age / rage per file** (command line) | anything copied by hand | no in-app use | no | yes |
| **Sealed mirror in the suite** (per-item encryption with libsodium, key in Keychain / libsecret / Windows Credential Manager) | every cloud or sync leg, whichever tool | the local library stays plain, so no cost to reading | yes: the key can be shared with AUv3s through a keychain access group | yes, once the key is brought over |

### 4.3 Recommendation

**Now (no code):**

- FileVault on the Mac, LUKS on the Ubuntu machine, BitLocker or device
  encryption on Windows.
- If the library moves to an external drive used only by the Mac: format it
  APFS (Encrypted). If the same drive goes between the Mac and Linux or
  Windows, say so first, because that choice is harder (VeraCrypt or no
  encryption on that drive).
- Turn on iCloud's Advanced Data Protection: the iCloud leg is then end to
  end encrypted, with no change to the suite.
- Syncthing is already encrypted in transit and keeps nothing on a server.

That covers the three risks for Alex's setup today, and none of it touches
plugins, AUv3s or the iPad.

**Later (code, opt-in): the sealed mirror.** Encrypt each item as it goes
into a mirror folder, and decrypt it as it comes back. The local library
stays plain, so plugins, pages, the Take Player and tests are unchanged.

- File names in a sealed mirror are opaque (the id, or a hash), because
  today's names carry the title's slug and would leak it.
- One key per musicker, kept by each OS's key store; brought to a new
  machine once (a passphrase or a QR code). Losing the key loses only the
  sealed copies; each machine's plain library is untouched.
- libsodium (`crypto_secretstream` for items, a passphrase-derived key with
  Argon2id) is small, audited and builds everywhere the suite builds,
  including iOS. age itself has no maintained C++ library.
- **This is also the honest way to let local-only items travel** between a
  musicker's own devices: takes, choice logs and learned styles could go into
  a *sealed* mirror only, as an explicit opt-in, and never into a plain one.
  The consent sheet's promise would then read: "stay on your devices, and
  leave them only encrypted, if you turn that on".

**Not recommended:** encrypting the library folder itself in the suite's
code. Every reader (plugins, the Take Player in the browser, the Chromium
folder picker, `git diff`, a musicker opening a file) would need the key, and
an AUv3 would need it before it can list anything. Disk encryption does that
job without the cost.

---

## 5. Order of work

| Step | What | Size | Depends on |
|---|---|---|---|
| 0 | Land Claude Code's current iCloud work (Mac side, fixes from Dec 13–14) | in progress | — |
| 1 | Ignore conflict copies (`.sync-conflict-`) in the name rule, both twins, with vectors | small | — |
| 2 | Marker, pointer, portable mode, the state in the list answer, never create a pointed root, catch-up after a missing drive | medium | 0 |
| 3 | `mtilt-library` command-line tool: `where`, `move`, `check`, `tidy`, `reset` | small–medium | 2 |
| 4 | `mirrors` in the pointer file; a Syncthing how-to with Terminal steps for Mac and Ubuntu | small | 2 |
| 5 | Pages show "library not connected" from the state | small | 2 |
| 6 | Payloads and take folders under the root (`files/`, `takes/<piece>/`), per piece | per piece | 2 |
| 7 | Tombstones for deleting | small | 4, when needed |
| 8 | Sealed mirror, then opt-in sealed sync of local-only items | large | 4, Alex's go |

## 6. Open questions for Alex

1. **After a missing drive comes back,** should the copies saved on the Mac
   meanwhile be removed automatically once they match, or only when you run
   `mtilt-library tidy`? (Suggested: only with `tidy`, at first.)
2. **The external drive:** Mac only (then APFS Encrypted), or shared with the
   Linux or Windows machine?
3. **Local-only items between your own devices:** keep them on each device
   (today's promise), or plan the sealed mirror so they can travel encrypted?
4. **A Linux or Windows machine that is on when the Mac is off:** worth
   running iCloud for Windows or rclone there, or is waiting for the Mac fine?

## Sources checked (2026-12-14)

- Syncthing's conflict and temporary file names: docs.syncthing.net,
  "Understanding Synchronization".
- rclone's iCloud Drive backend (v1.69, Tier 4, 30-day trust token, Advanced
  Data Protection supported with approval): rclone.org/iclouddrive.
- Brave blocks the File System Access API by default; `brave://flags/#file-system-access-api`:
  brave-browser issue 44411 (user reports).
- Möbius Sync: the iOS Syncthing client, App Store.
- Everything about the suite: `claude/suite-library-native` (`8a637ae`),
  `take-player/play-kept-takes` (LIBRARY_SPEC §8.2), and the handoff notes on
  this branch.
