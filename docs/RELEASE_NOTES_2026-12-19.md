# MTILT Suite: release notes, 10 to 19 December 2026

*Written 2026-12-19 from what GitHub records: merged pull requests and commits
on the default branch of every repository in the project since 2026-12-10.
No release tags were made; these notes describe what is on `main` today.*

**How to read the "tried" lines.** Almost everything here was checked by tests
and CI builds (Linux, macOS and the iPad simulator). That says the code
compiles and behaves as its tests expect. It does not say anything sounds
right, or that a piece works in a host on a real Mac or iPad. Each section ends
with what is known about that. Judging by ear is Alex's.

All CI on `main` was green on 2026-12-19 in mtilt-suite, enkerli-juce, Vane,
rhythm_pattern_explorer, midicurator-plugin, progression-studio-plugin,
twirl-dpf, rnd-companion and mvane-yard.

---

## The big picture

Three threads ran through the week.

1. **Takes became the centre of the suite.** A take is a stretch of what was
   just played, kept after the fact with **Keep** rather than by pressing
   record beforehand. Twirl, Serpe, Vane (and Frankensax), Cushion and RND
   Companion can now keep takes in one shared format, and a new **Take
   Player**, as an app and as a plugin, plays them back, shows them, and lets a
   musicker rate, tag and share them.
2. **The shared library became real on every platform.** One library folder
   that every piece reads and writes, shared on iPad through the suite's App
   Group, mirrored between devices through iCloud Drive, movable to another
   drive on a computer, and now editable: rename, rate, tag and trash without
   ever overwriting what a piece wrote.
3. **The suite got its name and its installers.** `music-suite` became
   **MTILT Suite** (repository `Enkerli/mtilt-suite`), and every piece now has
   an installer on Mac, Linux and Windows, with an uninstaller on the Mac.

---

## By piece

### Take Player (new)

An app and a plugin (AU `aumu TkPl Enke`, an instrument, so its sound reaches
the host) for listening back to takes from any piece.

- Opens takes from the suite library, and shared takes as a single `.zip`.
  Shares a take as a `.zip` too, asking first if the take is marked private.
- Shows a take as lanes beside each other, in the order you choose: notes, a
  **grid** (hex in the Exquis layout, or square), a **TUBS** box-per-step view
  for drums, a **spectrogram** with a brightness line, a chord lane that names
  the chord now playing, and a marks lane for a gesture. Empty lanes hide.
  Lanes move by dragging or with the arrow keys.
- A **Hear** choice switches between the sounds a take carries (Cushion's dry
  and wet, for example). Serpe's takes show as drums with their patterns marked.
- **Ratings and tags** for takes, with filters, tag search and sorting by rating.
- **Through the host:** the plugin plays a take into the host and follows the
  host's song position while the host plays; otherwise it keeps its own clock.
  It sends the heard sound, the notes and breath (CC2, CC11).
- **Add a sound** you made to a take; it is kept beside the take, never in place
  of anything.
- **Manage the library…**: tick many items at once, then tag, rate, rename or
  trash them; view the trash, restore from it, or empty it (asked on the page).

Not done: bends and pressure aren't sent to the host; no time-stretch to the
host's tempo; a part's own recorded sound doesn't reach the host; the take list
still shows takes that were trashed; it isn't in the suite build script or
installers yet.

**Tried:** nobody has opened the Take Player in a host or on an iPad, or listened
through it. Mac and iPad builds come from CI only.

### Shared library

- **One folder, everywhere.** On a computer it is `MTILT/Library` (items from the
  older `Enkerli/Library` are copied in once). On iPad every suite app and its
  AUv3 share it through the App Group `group.com.enkerli.mtilt`.
- **Between devices:** an add-only mirror with the suite's iCloud Drive folder,
  both ways. Private items (takes, choice logs, styles) sync too, by Alex's
  decision of 14 December: *private* now guards sharing and export, not sync.
  Take folders don't sync yet, only library items.
- **Movable on a computer:** the library and the takes can live on another
  drive; a small pointer file beside the default folder says where.
- **Editable without overwriting:** every edit (title, rating 1 to 5, tags,
  facets, trash, removal) is a small change record kept beside the items. An
  item is what was written plus its changes. Emptying the trash is the only
  thing that removes anything, and a device that comes back online with old
  copies has them swept again. A command-line tool, `mtilt-library`, does the
  same from a Terminal.
- **Who writes it now:** Consort and GloriArp (each choice as a choice record),
  GloriArp (styles and takes), ProgGenie (saved progressions, likes and cuts),
  MIDIcurator (learned styles), Vane and Frankensax, Cushion, Twirl, Serpe and
  RND Companion (takes). MIDIcurator and ProgGenie read it, show edits, and hide
  the trash.
- One way of spelling chords in stored progressions, shared by ProgGenie and
  MIDIcurator; progressions carry their numerals, style, engine and seed.

**Tried:** Alex installed five iPad apps from the library branches on 13
December. A Vane take didn't show in MIDIcurator; the cause is understood
(MIDIcurator only read GloriArp takes, and Vane kept its takes in its own
sandbox). Since then the library work has merged to `main` everywhere, but
nobody has loaded the merged result in a host, looked at the files a real
session leaves, or checked iCloud sync across two devices.

### Consort

- **A workspace:** a Tune strip, a stage of versions (described in words, with
  Compare and A/B at the playhead, keys 1 to 6), and four layers (Harmony,
  Section, Texture, Feel). Seven built-in **profiles** (first guesses, to be
  tuned by ear), saved, imported and exported.
- **Modal trad harmony:** reads a tune's mode from its notes and uses that mode's
  chords, so a Mixolydian tune gets ♭VII rather than V. The **double tonic** (a
  chord trading bars with the one a whole step below) is a new chord colour.
- Fixes and polish from the UX test of 10 December: undo and redo for settings,
  a status line that says what changed, a tune keeps its key and name, long grids
  scroll with the playhead, plain words for tension, larger targets.
- **Clearer for newcomers**, and a prototype of **Listen and choose**, the first
  minute of the redesign.
- **Keep this bit / Not this bit** on a picked melody; melodies learn from the
  part you marked. Lines gain habits for direction, range and repeated notes,
  and a second idea per line.
- **Chord channel:** 16 (default) or 1, the suite's two.
- **Forward, Reverse and Ping-pong** playback, the suite's shared Play/Pause and
  playhead, and a **Mac app** beside the plugins, with a guard so it can't hear
  its own playback.

**Tried:** the UX test of 10 December was done by rendering the page, not by a
musicker. Nobody has listened to the modal harmony, the double tonic or the
profiles; the profiles are explicitly guesses waiting for Alex's ear.

### GloriArp (formerly Learner)

- **Renamed** from Learner, with a new icon, a page in the suite's look, and an
  **iPad app** (AUv3) beside the Mac and Linux plugins, plus a **Mac app**.
- **Three sources:** what it learned, the bars just heard (replay), or a saved
  GloriArp style played over chords. For the last two, **Pocket, Gate, Slides
  and Rhythm** are now on the page; a sliding note sends MIDI portamento.
- **Tap to play** memorized chords, with taps kept as choices.
- **Follow at once:** a chord on the chord channel switches the groove straight
  away. Drum takes play on channel 10.
- Runs its own clock when no host gives a transport; playback direction; "Hear
  the port it plays to" switch.

**Tried:** nobody has opened the merged plugin or app in a host yet.

### Twirl

- **Keep:** takes that reach back in time without pressing record, with marks
  showing which changes were yours, and the sound handed over off the audio thread.
- **Chords with the suite:** Twirl now spells chords the suite's way, can **send**
  its chord on the chord channel and **follow** chords arriving there, also
  between open pages with no MIDI at all (useful in Safari and on iPad).
- **Walk through chords** written in the suite's bar notation (`ii7 | V7 | Imaj7`),
  with six ready-made progressions and a field for your own.
- **The Music box plays abc tunes**: from the library, from abc files, or from a
  tune book of public-domain tunes from eleven places; big tune books open too.
- The Twirl plugin is built on **enkerli-dpf**, the DPF glue now shared with
  Consort and GloriArp.

**Tried:** nobody has opened the Twirl plugin in a host since the move to
enkerli-dpf. The abc playback has tests, not a listen.

### Serpe (Rhythm Pattern Explorer)

- **Tap it in:** play a rhythm in (taps or MIDI) instead of typing it. Serpe
  works out the pattern, grid and feel; taps can go on top of the playing loop
  or become a new lane.
- **Keep** in the web page and the plugin: the engine remembers what it played
  and writes takes; the Take Player shows them as drums.
- Listens on one MIDI channel by default and counts one hit per moment, with a
  guard against hearing its own output.

**Tried:** Alex was asked to try Keep in Serpe's plugin from a CI build; there
is no record yet that it was tried, and nobody has loaded the merged plugin in a
host.

### Vane, Cushion and Frankensax

- **Vane's Keep** announces each take to the suite library; takes say which build
  kept them, so a Frankensax take is findable as Frankensax.
- **Cushion** has a two-minute memory of its dry and wet sound, and answers Keep
  by adding both to the same take.
- A reopened project keeps 12-EDO instead of turning into just intonation; Vane
  presets keep 12-EDO too.
- Vane and Vane FX keep the library in the suite's App Group on iPad.
- The Frankensax build finds the renamed checkout and its guide has a Takes section.

**Tried:** the take code passes its own tests on Linux. Nobody has kept a take
in a Frankensax build or loaded the merged Vane in a host. Cushion's memory has
no on/off yet (about 46 MB, as of the 13 December notes).

### RND Companion

- **Keep:** takes of what the RND played, one notes lane per RND track, with seed
  markers and the device state, in the suite's take folder (which moves with the
  library).
- A reopened project brings the RND back to its saved seed.

**Tried:** nobody has kept a take from a real RND or listened to one.

### ProgGenie (progression-studio-plugin)

- Saved progressions, likes and cuts go to the suite library; a library listing
  shows edits and hides the trash.
- **Tap to play** panel; the two chord channels named (whole chord on 1 or 16).
- A reopened project plays its clip without opening the window.

### MIDIcurator (midicurator-plugin)

- A **Suite library panel**: styles go to GloriArp, takes to the clips; opens the
  folder in any desktop browser too. Learned styles are kept in the library, and a
  style kept twice lists once.
- Letter shortcuts can be turned off, and Backspace no longer deletes a clip.
- Chord resonance from the shared theory package.
- A reopened project plays its clip without opening the window.

### DrawnQurve, PitchFold, Flue, Workspace

- **DrawnQurve:** works fully by keyboard (sliders, dials, the scale wheel, the
  piano row, shaping a curve). Loading a project with fewer curves no longer keeps
  the old ones playing.
- **PitchFold:** a pad renamed after reopening a project keeps its new name; pads
  work by keyboard.
- **Flue:** the panel's newest setting always reaches the engine. Flue and
  Workspace build in CI on Mac, Linux and Windows.

### mvane-yard (FM-1 firmware)

- A failed take save is retried when the recording changes or on SAVE.
- Docs: SEQ follows the page; TUNING and CUSHN in 0.21; the arranger's channels
  per section.
- The release workflow stops if the shared builder's tag moves (a security pin).

### Across the suite

- **Accessibility:** a **Display and play** panel replaces the theme and Cozy
  buttons (text size, spacing, motion); single-key shortcuts can be turned off
  suite-wide; the keyboard focus ring shows; the pitch ring, pitch grid, Serpe
  step views, PickPCS wheel, Exquis grid and Chord Dictionary work by keyboard;
  the piano roll lists its notes as text.
- **Middle C is C4 (MIDI 60)** everywhere, through one helper.
- **Notes over chords** is one shared layer in the theory package, used by the
  arranger, the accompaniment and MIDIcurator.
- **Shared playback:** Free or Sync length, Forward/Reverse/Ping-pong, a playhead
  that glides between clock reports.
- **Six personas** replace the seven, suite-wide.

### Installers and builds (enkerli-juce)

- **An installer per piece** on Mac (beside `MTILT Suite.pkg`), Linux (.deb and
  tarball) and Windows (setup.exe), built by CI. `pkg-install` and `ci-builds`
  fetch the newest CI build of any piece.
- Every Mac package now also installs **Uninstall MTILT Suite** in
  `/Applications/MTILT Suite`, which moves the suite's pieces (and, if asked, the
  library) to the Trash.
- iPad apps and their AUv3s join the suite's App Group.
- **iPad builds in the cloud:** archives build on GitHub's macOS runners; upload
  to TestFlight is ready once an App Store Connect key is added.

**Tried:** CI installed and uninstalled Flue on a runner. Nobody has run the
uninstaller on a real Mac desktop. Mac packages are unsigned until Developer ID
secrets exist. Linux and Windows have no library component or uninstaller yet.

### Docs and planning

- **The landscape:** the whole project in one page (repos, roadmaps, what next),
  a **status ledger** (`STATUS.md`) held to the code by a check, a page for the
  parked Swift line, and a **backlog** of Alex's ideas (`BACKLOG.md`).
- **The MTILT small local model plan** (`MTILT_MODEL_PLAN.md`): a small model that
  answers a take with a take, learned from an open music model, with personal
  layers per profile, all offline. Nothing in it has been built or heard.
- **Handoff notes** for sessions on Alex's Mac (`docs/handoff/`), with briefs for
  group takes, take sharing, library reads, library location and installers.

### Repositories retired

Archived on GitHub on 13 December, each with a status line in its README first
where possible: the whole Swift line (enkerli-swift, MelGen, ProgGenie and the
eight Swift twins), and MIDIcurator, PickPCS, exquisite-fingerings,
iPad-AUv3-MIDI-Template, tama-synth, musicking-experiments, MIDIsplaining and
circular-rhythm-composer. JazzPatterns and MIDIsplainer got status notes and
stay open. Their work lives on in mtilt-suite and the plugin repos.

---

## Where the suite stands

### Rebuilt on Alex's Mac, 19 December

All 13 public pieces built for Mac and iPad from `main`, with no build failure
caused by this week's merges. Three build-side problems came up and were fixed:
stale link-time-optimisation folders broke the Vane, Cushion and Frankensax
links (a clean rebuild fixed them); a Frankensax take test expected a plain Vane
title (Vane PR 36); and `mac-install` looked for Consort.app and GloriArp.app in
the old `music-suite` folder (enkerli-juce PR 17). Installing on the iPad waits
on Alex unlocking it. Nothing has been listened to yet.

A few branches still hold commits that aren't on `main`: mtilt-suite
`claude/choices-to-library` (6, choice records for Consort, GloriArp, MIDIcurator
and ProgGenie) and `claude/peaceful-noether-8ox1xv` (2, Consort as a workspace),
and twirl-dpf `claude/project-thread-x0niq9` (1, Twirl's Apple glue). The first
two may be earlier copies of work that merged as PRs 148 and 137; worth checking
before deleting or merging them.

### Solid

- **Everything is on `main`.** The library, playback and Keep branches that had
  drifted apart (the cause of the mixed iPad installs on 13 December) were merged
  on 14 December, and every `main` is green in CI.
- **One take format and one library**, with tests on both the web and the native
  side held to the same vectors, so pieces agree on what they write.
- **Installers exist for every piece on three platforms**, built by CI.
- **Nothing a piece writes is ever overwritten**, by design: edits and trash are
  records beside the items.

### Open gaps

- **Hardly anything has met a host, a device or an ear since the merges.** The
  Take Player, the merged GloriArp, Consort, Twirl, Serpe, Vane and the JUCE
  plugins' library code have all been compiled and tested, not played.
- Take Player: trashed takes still listed; no bends, pressure or tempo-follow to
  the host; not in the build script or installers.
- **Group takes** (one take across several tracks, with Cushion as the end point)
  are designed but not started. Until then every Cushion adds its sound to every
  take, even ones it didn't hear.
- Take folders don't sync through iCloud; Cushion's memory has no off switch.
- Linux and Windows installer choices and portable builds wait on the enkerli-juce
  branch `installers/options-portable` (green in CI, not merged).
- Security list: the bridge's open CORS, scripts loaded without integrity hashes.
  Performance list: Vane on the Pi, Vane's take memory.
- The MTILT small local model is a plan, with its first phase (recording
  self-dialogues) needing no model at all.

### Waiting on Alex

- **Listening and trying on devices:** the rebuild happening on Alex's Mac now is
  the first chance to hear the Take Player, Consort's profiles and modal harmony,
  Twirl's abc tunes, and Keep in each piece.
- **A real-device check of the library:** keep something in one piece, see it in
  another, on iPad and Mac, and across iCloud.
- **Signing and TestFlight:** Developer ID secrets for signed Mac packages, and an
  App Store Connect key, app records and a TestFlight group for cloud iPad builds.
- **Trying the uninstaller** on a real Mac.
- Whether to merge the Linux/Windows installer options branch.
- Whether to tag a release. No tags have been made.
