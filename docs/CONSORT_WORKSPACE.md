# Consort: the workspace (what was built from the design answers)

This is the record of what [CONSORT_DESIGN_ANSWERS.md](CONSORT_DESIGN_ANSWERS.md) became in the page
(`apps/arranger`, also built into the plugin as `plugins/consort-dpf/WebUI/index.html`). It follows the
answers' order of work (§12), says where each piece lives, and lists what waits.

## The shape of the page

| Region | What it holds | Where |
|---|---|---|
| Header | Consort, the **profile** menu (with its ⋯ actions), the transport (Play/Stop, tempo, Played/As written, Sound), **Keep**, the theme cluster; in the plugin, the **host chip** | `App.jsx` (`KeepMenu`, `HostChip`), `SettingsPanel.jsx` (`ProfileMenu`) |
| Tune strip | Title, key and mode, **Open…** (one picker for MusicXML, ABC, MIDI and SynthV), Make up chords, Write a melody, Suggest chords, Record (plugin), the bars, the **heard line** with each coloured chord marked (`alt`, `app`, `sub`…), the ABC list, Melody writing under a fold | `App.jsx` |
| Stage | The **lineage line** (Chords → Melody → Arrangement, each bringing its versions back), the views (Degrees, Voice leading, Compare), the version cards: headline, meters, grid, Play, This one, Edit, Why | `App.jsx`, `Stage.jsx`, `words.js` |
| Layers | **Harmony**, **Section**, **Texture**, **Feel**: each a title row with a one-line summary, a changed dot and ↺ when it differs from the profile, its controls, a "More" fold, and an effect line | `SettingsPanel.jsx`, `layers.js` |
| Status | One line saying what the last action did | `App.jsx` |

Widths (by the window, not the device):

- **wide, ≥ 1100 px**: Tune and stage on the left, the layers in a sticky column on the right, any of them open;
- **medium, 700–1099 px**: one column, the layers as an accordion (one open at a time) under the stage;
- **narrow, < 700 px** (the plugin's 480 × 600 included): a tab bar at the bottom opens one layer in a
  sheet; the stage shows one version at a time with ◀ ▶; menus open across the window.

The page's `index.html` root is now a plain `div`: the app renders its own `header` (with the `h1`),
`main` and `aside`, so landmarks don't nest.

## The rule of time (§2)

- Every control that changes what versions are made from (section, busier lines, counterpoint, the
  Texture sliders, spices, spelling and techniques, ranges, who plays, the chords as heard) **remakes the
  versions on screen** with the same seed and the same recipe per version, so version 2 stays version 2.
  Sliders settle for 150 ms first; counterpoint, slower, for 400 ms with "Remaking…".
- What is only heard (roles, mute/solo, the Feel layer, tuning, chords under it) changes the sound at
  once without remaking; a playing version is heard with the change at the same spot.
- A version with **edits is held**, dashed, with a badge: "Made before your last change, kept for its 3
  edits. Remake (keeps the edits that still fit)". The remake keeps each edit whose note is still there
  and whose chord didn't change, and names the ones it drops.
- A change of section makes new versions (the old recipes belong to other parts); edits made for the old
  section go with it, and the status line says so.
- Only **More versions**, **Write a melody** and **Suggest chords** make new ones.

Engine: `arrangeVersions` and `counterVersions` take `recipes` (`{ k, lean }` per version, from
`trySeed(seed, k)`), and return them on each version.

## Harmony (§3)

- **Language**: plain · modal trad · functional · contemporary (modal: [CONSORT_IRISH.md](CONSORT_IRISH.md)). It applies to Make up chords (`languageTable`) and to
  Suggest chords (`chordVersions`' style). *Plain* is new in `packages/harmonize`: triads and diatonic
  sevenths, V/V, strong cadences. When chords were suggested in another language, the layer offers to
  suggest them again in this one.
- **Colours as amounts**: off · a touch · often · everywhere. Each chance a colour has is seeded, so the
  same amount changes the same chords every time (`colourChance`). The colours that find something in
  these chords are listed first with "could change N"; the rest are under More colours with what each
  needs. The effect line names each change (`A7 → C7 (substitutes)`) and why a colour changed nothing
  (no place for it, the melody's long notes, or chances that didn't come up at this amount).
- **Mixes**: Moving, Cinematic, Jazz turnaround, and No colours.
- An **ABC tune opened with no profile chosen** starts in the modal trad language, with Tension consonant, and says so.

## Texture (§4)

- **Tension** has three zones, consonant (< 0.25), jazz, out (> 0.75), and takes over "Harmony in the
  parts": the depth keeps **Chord spelling: follow tension · always triads · always rich** for anyone who
  wants to pin it. Older sessions' plain/auto/jazz map onto it.
- **Spices** (sax soli) are amounts too, and **planing** (with pedal) sits under Motion.
- **Smooth lines** (×0 to ×3) is on the surface.
- The effect line measures what the controls did to the version in view: "Tension at jazz: 18% of notes
  outside the chord (was 13%) · 87% moving with the melody (was 98%)".

## Profiles (§4 of the answers' profile section)

- A profile is `{ schemaVersion, id, name, about, source, layers }`, any subset of the four layers.
- Seven built in: Trad reel for saxes, Barbershop tag, Cinematic choir, Plain hymn, Soli, jazz, A line
  against it, Turlutte feel (Feel only). Their values are first guesses, to be tuned by ear.
- Choosing one sets its layers; a layer that then moves away gets a dot and ↺ (back to the profile, that
  layer alone); the ⋯ menu sets them all back, saves the current layers as a profile (choose which),
  exports and imports `.consort-profile.json`, deletes your own (with an undo toast), or starts from
  defaults.
- Setups saved before this migrate once into profiles; a session carries its profiles with it.

## The stage (§6)

- **Headlines** in words from what the version does ("Coloured and drop 2: the parts moving with the
  tune."), **meters** in the same order on every card (tension, moving with the melody, rests,
  smoothness) with their values in words and the Texture slider's target as a tick.
- **A/B at the same spot**: playing another version of the same kind while one plays switches at the
  playhead; in the plugin the clip is swapped without a seek.
- **Compare**: pick two, see them alone with their differences in a sentence.
- **Keys**: 1–6 play a version, Space plays or stops, Enter picks the focused card, C toggles Compare
  (never while typing in a field).
- **This one** says the taste it teaches as you pick: "This one · teaches your voicing taste (14 → 15)".
- **Why** groups the trace by four bars, a sentence first ("Mostly close, with drop 2 once"), the rows
  on demand.

## Keep

The chosen version (MIDI, MusicXML, SynthV), the tune (lead sheet, melody, chords), Download all, and in
a browser **Save session… / Open session…** (`.consort.json`, the same state the plugin keeps in the
host's project). Tastes (export, import, learn from a tune, reset with a second tap) and the one
preference, **versions each time**, are here too. Preferences (versions, Degrees, Voice leading) are the
person's, kept apart from the session's settings.

## Checks run

- `npx vitest run apps/arranger packages`: 94 files, 2021 tests pass.
- `node plugins/consort-dpf/WebUI/build.mjs`: built, smoke render OK.
- Chromium at 1400, 900, 400 and 480 × 600: no horizontal scroll at any width, no page errors; remake on
  Tension keeps three versions and reports it; key 2 plays version 2; choosing Plain hymn changes the
  section and remakes; the Keep and profile menus fit the plugin window.
- Controls, counted with a melody and three versions on screen and the layers closed: header 7 of its
  own (plus the theme cluster), Tune 6 buttons and the bars, each card 4 buttons. Opened, Harmony adds
  13, Section about 40 (five part rows), Texture about 33, Feel about 29: the depth is in the layers, not
  on the surface.

## Waiting

- **Note edits as in §9** (the chord editor is unchanged), and **host parameters** (§10) carried to Vane.
- **Taste lean in words** (§6.3, question 7).
- The built-in profiles' values, by ear (question 5).
- Medium width keeps one layer open at a time; a person who wants two open side by side has the wide
  view only.

## The questions, with the defaults taken

| Question (answers §13) | Taken for now |
|---|---|
| 1. Five layers, roles in Section | Yes: roles are a select in each part row |
| 2. Language: plain · functional · contemporary | Those three, those names |
| 3. Tension absorbs "Harmony in the parts" | Yes; the pin lives on as Chord spelling in Texture's depth |
| 4. Colour amounts: four stops or a slider | Four stops (a menu each) |
| 5. Built-in profiles | Seven first guesses, marked for tuning |
| 6. Parameters for hosts | Not yet |
| 7. Taste lean in words | Later |

## The UX test of 2026-12-10, and what changed

A walk through the page with two public-domain reels (Drowsy Maggie, K:Edor, and The Kesh, K:G), wide
and at the plug-in's 480 × 600, found these, now changed:

- **Pressed buttons look pressed** (P1.1): a pressed or checked `.es-btn` takes the accent colour
  everywhere, and the stage's view toggles carry a ✓. Disabled buttons fade and say so with the cursor.
  Sliders and checkboxes take the accent colour.
- **The status line stays current** (P1.3): mute and solo, Compare, the Degrees and Voice leading views
  and the lineage's stages each say what they did, and the line clears after 12 s rather than go stale.
  A remake says what changed: "Tension 0.20 → 0.60. Remade versions 1–3: the same three, so you can
  compare."
- **Undo and redo for settings** (P1.4): ⌘Z / Ctrl+Z, ⇧⌘Z / Ctrl+Y (not while typing in a field), and
  Undo and Redo buttons by the status line whose tooltips say what they undo. At most 50 steps; a burst of
  moves (a slider dragged) is one step. Note edits keep their own undo; a session opened clears the history.
- **The key a tune is in stays its key** (P1.5): a key given in the file (K:Edor) keeps its tonic; only
  the mode is read from the notes. When the melody also fits another centre (Drowsy Maggie ends on D), the
  chord stage offers it: "The notes also fit D mixolydian, centred on D. [Use D mixolydian]". Dorian, Mixolydian, Lydian and
  Phrygian are in the Mode menu, and the key reads "E dorian" everywhere.
- **The tune keeps its name** (P1.6): picking chords no longer turns Drowsy Maggie into "Your chords";
  the title, the lineage and a saved session keep it.
- **The Bars field says what to do** (P1.7): "Type bars (Dm7 | G7 | C), or make up chords", or, when
  chord versions wait, "No chords yet: pick a set in Versions below".
- **After a pick, the stage** (P1.8): the ABC list folds to one line ("Drowsy Maggie · from reels.abc ·
  Change tune ▾") and the stage scrolls into view. Narrow, the header is one row (tempo, Played, sound,
  Keep and theme behind ⋯), the Tune strip folds to its title once there are versions ("Edit tune ▾"),
  and the first version's Play and This one sit above the fold (they were two screens down).
- **One set of tension words** (P2.1): plain, jazzy, tense, on the slider, its zones, the headlines and
  the effect line ("Coloured" is gone). Smooth lines says "freer leaps", "as taught" or "smoother".
- **Card buttons** (P2.4): Play · This one · Why · Edit, with This one the primary button.
- **The narrow sheet** (P2.6): at most 45% of the height; Escape closes it; its tabs carry `aria-expanded`.
- **Muted parts look muted** (P2.7): their notes at 35% on every grid, and dimmed in the stage's legend.
- The modal language's label in the Language menu is shorter: "the tune's own mode, its triads only, the
  double tonic".

- **Amounts in four stops, all in view** (P2.2): every colour, spice, planing and pedal is a row of four
  buttons (– ◔ ◑ ●, the words at wide width and in their names and tooltips), a radio group the arrow
  keys move. The mixes show which is in force, or "custom".
- **The effect line by its cause** (P2.3): it shows under the control just changed for 6 s, then goes back
  to the layer's foot; the layer's summary flashes as it changes.
- **The layers follow the stage** (P2.4): choosing chords opens Harmony, an arrangement Texture, melodies
  the melody writing fold; the others show their summary. A layer the person opens or closes stays as they
  left it for the session. One This one per stage is the primary button: the card playing, else the one
  focused, else the first not chosen.
- **Headlines that tell a batch apart** (P2.5): each version leads with the measure where it is furthest
  from the rest ("The most independent, 60% of moves with the tune. Jazzy: …"), each lead used once; when
  two still match, the main voicing is added. A version in the middle on every measure keeps its plain
  headline.

The polish (P3):

- **Long grids scroll**: past 8 bars a grid keeps 8 bars in view at the same size per bar and scrolls
  sideways, following the playhead while it plays (24 bars of Drowsy Maggie: three screens of readable
  notes and degrees, not dots). The note names at the left edge scroll with it.
- **The heard line has bar lines**: `|` where the Bars field has them, one per bar line a held chord
  crosses.
- **Preferences** (versions each time) moved out of Keep to a Preferences menu beside the global
  controls; Keep is about files and tastes only.
- **"Profile ⋯"** in words at wide width; ⋯ alone, a square, narrower.
- **The "plays" checkboxes**: the whole cell is the target, the box 16 px.
- **"Close"** for every close (the tune list, the narrow sheet, whose tooltip names Escape).

Earlier with #139: the sliders' and checkboxes' accent colour, Keep's centred label.

Still open from the test: the checks of §5 (a Playwright smoke test), and §4's five moves. Its questions, with
the defaults taken: keys named "E dorian", church modes in the Mode menu; undo covers settings only;
Before/After is Alex's call; the grids stay as they are for now.

## The experience review of 2026-12-11: newcomers

The review's three fixes, for the web page and the plugin alike (the plugin's WebUI is the same page).

1. **A first look that says where to start.** Until anything is made, a start strip above the Tune strip
   offers three ways in: *Bring a tune* (Open…, or drop a file), *Type or make up chords* (the Bars field's
   ii–V–I, Make up chords, Write a melody) and *Start from a profile* (opens the picker), with one line on
   what comes next. It goes once chords, melodies or arrangements are made, or a tune is opened; Hide puts
   it away on this device (`consort.start-hidden`). The layers start closed and stay closed until there is
   something to choose, with a line in the aside saying so (any can still be opened). The melody writing
   fold opens while melodies are being chosen and folds again after the pick, unless the person opened it.
   Play with nothing to play stays focusable and says why, on hover and in the status line.
   (`Start.jsx`; the layer effect in `App.jsx`.)
2. **Profiles say what they'll change before they do.** The picker is a list, not a menu of names: each
   profile with its about line, a *first guess* tag on the built-ins, and what choosing it would change
   here, now, in words ("Changes Section to Barbershop quartet · Harmony to functional chords, approach
   dominants often. Leaves Feel as it is."). A profile still applies at once, like every other control,
   and Undo takes it back in one step: the preview does the work a confirm step would, without the extra
   press. The status line says what it set in the same words, not the settings' ids; Undo's tooltip and
   message name the profile ("Profile Barbershop tag → your own settings"). "No profile" is *Your own
   settings*, and a profile changed since it was chosen reads *Barbershop tag, changed*. Layers are named
   by their titles everywhere in the profile menu. (`profile-words.js` and its tests; `ProfileMenu` in
   `SettingsPanel.jsx`; `settingsChange`'s `profileName`.)
3. **The version stays in view while a layer is open.** At narrow width (the sheet over the stage) and
   medium width (the aside below the cards), the open layer starts with an *In view* strip: the version's
   number and headline, its meters against the layers' targets, Play, and at narrow width ◀ ▶. It is sticky,
   so it stays while the layer scrolls. Which version: narrow, the one the stage shows; medium, the one
   playing, else the one focused, else the one chosen, else the first. Wide width shows the cards beside
   the layers already, so it has none. (`InView` in `Stage.jsx`.) The narrow sheet is 55% of the height
   now, not 45%, to make room for it.
