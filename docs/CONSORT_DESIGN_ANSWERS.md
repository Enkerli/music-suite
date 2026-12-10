# Consort: design answers (2026-12-09)

*Replies to [CONSORT_DESIGN_BRIEF.md](CONSORT_DESIGN_BRIEF.md), for the coding agent. Scope, as asked:
information architecture, playflow, and the overall experience. Each section ends in something buildable.
Calls marked **Alex** are his to confirm before the code moves. Read against the page as of commit
`636c08a` (`apps/arranger/src/App.jsx`, `SettingsPanel.jsx`, `settings.js`).*

*What was built from it, and what is left: [CONSORT_WORKSPACE.md](CONSORT_WORKSPACE.md).*

Contents:
0. The answer on one screen
1. Layers: the map (brief Q1)
2. The one rule for when things change
3. Harmony: from seven places to two (the sharpest problem, §4)
4. Profiles (Q2)
5. The flow: a workspace, entered from anywhere (Q3)
6. Versions: one stage, comparable, with the taste in sight (Q4)
7. The why in words (Q5)
8. The plugin window (Q6)
9. Editing on the grid (Q7)
10. One suite-wide model for what is saved (Q8)
11. The three sessions, walked through
12. Order of work, and checks
13. Questions for Alex

---

## 0. The answer on one screen

- **Not steps but a workspace.** A tune strip on top (what you brought, and the chords as heard), the
  versions in the middle (where you listen and choose), five layers at the side (how it's made). The
  steps 1-2-3-4 go away as structure; the *order* survives as a reading order and as the sessions' path.
- **Five layers, not six.** Tune · Harmony · Section · Texture · Feel. Roles join Section (a role is
  something a part does, so it lives beside the part); voicing and motion merge into Texture (they act
  on the same thing, the parts against each other). Each layer has a **surface** (3–6 controls, in
  words) and a **depth** (the expert ones, closed by default).
- **"Harmony" names one place.** The chord language (base vocabulary + colours) is the Harmony layer,
  and applies to every source of chords. "Harmony in the parts" goes: it becomes the low end of the
  **Tension** slider in Texture (consonant · jazz · out, as ARRANGING_SPEC §3.2 already proposes).
- **One rule for time:** every control changes the versions on screen at once, same seeds. "More
  versions" is the only thing that makes new ones. No more "on the next versions".
- **Profiles set layers, not the tune.** A profile is a named setting of Harmony, Section, Texture and
  Feel. Each layer shows whether it still matches the profile (a dot) and can go back alone. Setups
  become the person's own profiles.
- **One version stage**, which picks whatever is waiting for a choice (chords, melody, arrangement),
  with a lineage line ("Chords B → Melody A → Version 2") and the taste each pick teaches shown at the
  pick, not at the bottom of the page.
- **Words first, data on demand.** Every version gets a one-line headline; every control that is on
  says what it did *in this tune*, or why it did nothing; the trace stays, grouped by phrase.

---

## 1. Layers: the map (brief Q1)

### 1.1 The layers, and why five

The brief's six are right as engine layers. On the page, two pairs act on the same object and confuse
when split:

| Brief's layer | Page layer | Why |
|---|---|---|
| 1 material | **Tune** | as is |
| 2 harmonic language | **Harmony** | as is; the only place the word "harmony" appears |
| 3 voicing | **Texture** | voicing and motion both answer "how do the parts sit and move against each other"; Tension already spans both |
| 4 motion and texture | **Texture** | (merged with 3) |
| 5 roles | **Section** | a role is chosen per part; it belongs beside the part's name, mute and solo, range |
| 6 performance | **Feel** | as is, and it gains tuning and tempo, which today sit under the melody |

Names in the UI: **Tune, Harmony, Section, Texture, Feel**. Each is a panel with an eyebrow
(`es-eyebrow`), a one-line summary when closed ("Harmony: functional · alternation often · approach
dominants a touch"), a surface and a `<details>` depth ("More").

Two things are not layers and get their own place: **Versions** (the stage, §6) and **Keep** (profiles,
files, tastes; §4 and §10).

### 1.2 Every control, mapped

`S` = surface, `D` = depth. "Now" = changes the versions on screen at once (after §2, all of them
except those marked).

| Today (where) | Goes to | S/D | New label or form |
|---|---|---|---|
| **Tune** |||
| Bars (text), Key, Mode (1) | Tune | S | unchanged; the chords-as-heard line sits right under the bars |
| New progression (1) | Tune | S | "Make up chords" (uses the Harmony layer, see §3) |
| Open a lead sheet / Open ABC tunes / Chords for a line / Bring your own line (1, 2) | Tune | S | one **Open…** button with one file picker (MusicXML, ABC, MIDI, SVP); the page decides by type. ABC list opens inline as today |
| Write melodies (2) | Tune | S | "Write a melody" (gives melody versions on the stage) |
| Record from MIDI in (2, plugin) | Tune | S | "Record" (plugin only) |
| Suggest other chords for it (2) | Tune | S | "Suggest chords" (works for any melody present) |
| Save chords (MIDI) (1) | Keep | — | goes to the Keep menu |
| Melody settings: form, rhythm, notes per bar, chromatic, lowest, highest (2) | Tune | D | "Melody writing" depth, shown only when writing melodies |
| Snap to (recordGrid) (2) | Tune | D | next to Record / Open |
| Keep the singer's tuning, Play it as sung (2) | Feel | S (only with a sung take) | unchanged words |
| chords under it (2) | Feel | S | "Chords heard under it" (a pad; also affects MIDI out ch.16) |
| **Harmony** |||
| Harmony: contemporary/functional (1) | Harmony | S | **Language**: plain · functional · contemporary (see §3) |
| Chord colours ×8 (1) | Harmony | S | **Colours**, each an amount (off · a touch · often · everywhere) |
| Why these chords (1) | Stage | — | the chord versions' "Why" (§7) |
| **Section** |||
| With the melody (section / lines) (3) | Section | S | **Section** picker: Five saxes · Barbershop · Choir · Lines against it |
| Lines move in (3, lines) | Section | S | unchanged |
| Line settings (3, lines) | Section | D | unchanged |
| Legend: mute, solo (3) | Section | S | **one row per part**: name · role · M · S |
| Roles per part (3) | Section | S | in that row, as a menu |
| Role scale (3) | Section | D | "Scale for moving roles" |
| Who plays (leaveOut) (3, voicing settings) | Section | S | a "plays" switch in the part row (saxes) |
| Comfortable ranges (3, voicing settings) | Section | D | note names, not MIDI numbers (`noteName` already exists); MIDI number in the mono tooltip |
| The section as it comes (3) | Section | D | "Back to the section's defaults" |
| move the melody into the lead's range (3) | Section | D | unchanged |
| **Texture** |||
| Tension (3, Shape) | Texture | S | **Tension**: consonant · jazz · out (§3.3) |
| Harmony in the parts: auto/plain/jazz (3) | Texture | D | "Chord spelling: follow tension · always triads · always rich" |
| Independence (3, Shape) | Texture | S | "Move against the melody" |
| Space (3, Shape) | Texture | S | "Rests" (saxes only; hidden, not disabled, for quartet and choir, with a one-line why) |
| Held notes (3, Shape) | Texture | S | "Held notes" |
| Spices: augmented, quartal, fifths, upper triads (3) | Texture | S | **Colour voicings**, amounts like the chord colours |
| Spices: modal pedal (3) | Texture | S | under a **Motion** row with planing: "Pedal", "Planing" (see §3.4) |
| Smooth lower parts (3, weights) | Texture | S | promoted: **Smooth lines** (×0…×3), since smooth vs leaps is one of Alex's named wants |
| Voicings it may use (3) | Texture | D | "Techniques" |
| Stay in comfortable ranges, Avoid low crowding, Keep low notes apart (Hz) (3) | Texture | D | grouped as "Spacing"; Hz stays, with the word "Hz" in the label |
| fourths may include augmented ones (3) | Texture | D | unchanged |
| Ring (3) | Texture | D | unchanged |
| a note just before a chord change takes the new chord (3) | Texture | D | "Anticipations" |
| **Feel** |||
| Played / As written (2) | Feel | S | unchanged; also mirrored as a small switch on the stage's transport (§6) |
| Swing presets, Feel (turlutte), Another take (2) | Feel | S | unchanged |
| Tuning (2) | Feel | S | moved here |
| Tempo (2) | Feel | S | moved here (and in the transport) |
| Expression settings, 15 sliders (2) | Feel | D | in three groups: Time (swing, lilt, drift, humanize timing) · Weight (accents, jazz accents, blend, dynamics) · Voice (vibrato ×5, scoops, tremolo) |
| MIDI out mode, bend range (2) | Feel | D | "MIDI out" group (plugin / WebMIDI only) |
| Sound (WebMIDI output) (2) | Transport | — | next to Play |
| **Stage and views** |||
| Versions each time (Setup) | Preferences | — | §10 |
| degrees / voice leading checkboxes (3) | Stage | S | two view toggles on the stage toolbar ("Degrees", "Voice leading") |
| Why each chord sounds the way it does (3) | Stage | — | per version, §7 |
| **Keep** |||
| Setups (Setup) | Keep → Profiles | — | §4 |
| Default settings (Setup) | Keep | — | "Back to the profile" (per layer) and "Start from defaults" (all) |
| Take it with you (4) | Keep | — | one **Keep** menu: Download all · this version as MIDI / MusicXML / SynthV · lead sheet · chords |
| SynthV voices (4) | Section | D | per part row's depth, since it's per part |
| Your taste, export/import/learn/reset (4) | Keep | — | "Tastes" sub-panel; the lesson counts also appear at the picks (§6) |

**Target, on the surface, with a section on screen:** about 22 controls across the five layers
(Tune 5, Harmony 2 + colours, Section 1 + one row per part, Texture 6 + colour voicings, Feel 6), down
from 70 buttons + 25 sliders + 18 menus + 37 checkboxes all in view. Count it again after the change,
the way the brief did.

### 1.3 What a layer looks like (one component)

```
┌ TEXTURE ───────────────────────── ● changed  ↺ ┐   ← eyebrow · dot when it differs from the profile · revert this layer
│ Tension      consonant ──●────── jazz ────── out│
│ Move against the melody   ─────●──────  40%     │
│ Rests                     ●─────────── off      │
│ Held notes                ──●────────  20%      │
│ Smooth lines              ─────●─────  ×1.5     │
│ Colour voicings   augmented ▢ off  quartal ▣ often …│
│ Motion            planing ▢ off   pedal ▢ off   │
│ ▸ More (techniques, spacing, ring, anticipations)│
│ What it did: 9% outside the chord · parts rest 0% │  ← §7, the layer's own effect line
└──────────────────────────────────────────────────┘
```

Build it once as `<Layer id title summary changed onRevert depth>` in `SettingsPanel.jsx`, and render
the five through it. Collapsed, a layer shows only its title row and summary (PitchFold's 28 px header
grammar, DESIGN.md principle 4).

---

## 2. The one rule for when things change

Today some controls remake the versions at once (Shape, Spices, Roles, colours) and others wait for
"more versions" (voicing settings, melody settings, line settings), and nothing says which (brief §5.4).

**Rule: a control changes the versions on screen, at once, with the same seeds.** "More versions" (and
"Write a melody", "Suggest chords") are the only actions that make *new* ones.

How:
- `voice()` already takes one seed per batch and makes `count` versions from it. On any settings
  change, re-run `voice(melody, seed, …)` with the batch's seed and count, debounced (~150 ms after a
  slider stops), so a version keeps its identity ("Version 2") and an A/B before/after is fair. Check
  that the engine derives each version from (seed, index) and not from what the earlier versions chose;
  if it does the latter, a change can reshuffle every version, and the seed per version should become
  explicit.
- If a remake takes long (counterlines with a wide beam), show the versions dimmed with a small
  "Remaking…" status (`role="status"`), never blank them.
- **Edited versions.** Edits go when versions are remade (ARRANGING_SPEC §4). Don't lose them silently:
  a version with edits is **held** (not remade) and gets a badge "Made before your last change · Remake
  (keeps the edits that still fit)". Re-apply edits by frame and part; drop and list those whose chord
  changed. This matches CONSORT_NEXT_BRIEF §7: stale versions labelled stale, never auditioned as
  current without saying so.
- **Melody settings** are the one honest exception: they only matter when writing melodies, so they
  live with "Write a melody" and say "for the next melodies".
- The chosen version stays chosen across remakes (keep `aPick` by index, which is stable with seeds).

---

## 3. Harmony: from seven places to two (brief §4)

The seven controls fold into two layers, by what they act on:

| Acts on | Layer | Controls |
|---|---|---|
| **which chords, and how they move** | Harmony | Language · Colours (amounts) |
| **how the parts spell and move through those chords** | Texture | Tension · Colour voicings (amounts) · Motion · (depth: chord spelling, techniques, weights) |
| **what each part does with its notes** | Section | Roles (per part) |

### 3.1 Language: one setting for every source of chords

Today "Harmony" only shapes chords suggested for a line; New progression ignores it (brief §4). Make
**Language** the vocabulary for every chord the page makes:
- **plain** (trad: I IV V, ii, vi; no added notes; the ABC default),
- **functional** (the corpus's chords and moves, today's `functional`),
- **contemporary** (today's: colour chords, Lydian, roots moving freely).

It applies to *Suggest chords* and *Make up chords*. Typed bars and a lead sheet's chords are never
replaced (brief §7: the bars as typed stay the bars); Language changes them only through Colours.

**Engine:** `newProgression()` in `App.jsx` calls `generateLabels(table[mode], …)` (a Markov table,
`markov-cadence`), with no style. Give it a table (or a filter on the table) per language, and route
`hStyle` into it as it is into `suggestChordsFor`. If plain doesn't exist as a style in
`packages/harmonize`, add it as a filter on the functional vocabulary (triads, diatonic, plus V/V). **Alex** to confirm a third value is wanted; it answers his
"the two options don't match the options we have".

When Language changes and the chords came from a suggestion, offer, don't impose: "The chords came from
*functional*. Suggest them again in *contemporary*?" (one button). Typed chords: nothing to offer.

### 3.2 Colours as amounts

Checkboxes give all or nothing, and with several on, one takes over (brief §6). Each colour gets an
amount with four stops: **off · a touch · often · everywhere** (0, ⅓, ⅔, 1).

**Engine** (`colours.ts`): at each opportunity a colour finds, apply it if
`hash(seed, colourId, frameIndex) < amount`. Seeded, so deterministic; the existing order of
application stays. `settings.chordColours` changes from an id list to `{ [id]: amount }`;
`sanitizeSettings` reads an old list as `{ id: 1 }`.

**Surface:** show the three or four colours that *found something in this tune* first, the others
under "More colours", each with its "needs" line. That turns "Nothing to change in these chords" from
eight dead switches into a list sorted by what can act.

**Named mixes** (surface shortcuts that set amounts, then stay editable): "Moving" (alternation often,
approach a touch) · "Cinematic" (mediants often, augmented a touch, octatonic often) · "Jazz turnaround"
(approach often, substitutes a touch). **Alex** to name and tune them by ear.

### 3.3 Tension absorbs "Harmony in the parts"

ARRANGING_SPEC §3.2 already describes Tension as a level from consonant, through jazz, to out. Make the
slider that, and retire the separate plain/jazz menu from the surface:
- **0 to 0.25: consonant** → `plain: true` (triads stay triads, parts hold under passing notes) and the
  `outsideChord` weight up;
- **0.25 to 0.75: jazz** → today's behaviour, 0.5 = "as the taste has it";
- **0.75 to 1: out** → `outsideChord` down; later, the playing-out-together of §3.3 of the spec.

Where it starts: the source sets it, as `plain: "auto"` does now: ABC tunes start at 0.2, everything
else at 0.5. The depth keeps an override, "Chord spelling: follow tension · always triads · always
rich", for the rare case.

Labels on the track (not only at the thumb): `consonant | jazz | out`, so a person sees the zones.

### 3.4 Colour voicings and Motion

Split the spices by what they are:
- **Colour voicings** (augmented triads, quartal, parallel fifths, upper-structure triads): amounts, the
  same four stops, mapped to their weights in `spices.ts` × amount. This also solves "the strongest
  weights take over".
- **Motion**: planing (today folded into augmented and fifths) and pedal. Two amounts in a Motion row,
  with Held notes and Smooth lines nearby. SPICES.md already suggests they may move to Shape.

Saxes only, as today; for quartet and choir the rows are hidden with one line: "Barbershop and choir keep
their own voicing rules."

### 3.5 Make the layers visible where the music is

Under the bars, the chords-as-heard line marks each changed chord with the colour that changed it, as
a small superscript letter or dot with a tooltip: `G  C°ᵃ  G  E7ᵖ  Am`. Reading direction stays bars →
heard. That one line is the best explainer of the Harmony layer.

---

## 4. Profiles (brief Q2)

### 4.1 What a profile is

A **profile** is a named setting of the four how-layers: Harmony, Section, Texture, Feel. It never
holds the tune, the picks or the edits (those are the session, §10). A profile may leave a layer out:
a "Turlutte feel" profile only sets Feel, and applies on top of whatever is there. So profiles can stack:
choose "Barbershop tag", then "Turlutte feel".

```json
{
  "schemaVersion": 1,
  "id": "trad-reel-saxes",
  "name": "Trad reel for saxes",
  "about": "Plain chords that move every bar or two; the saxes in close and drop 2, calm, with the lower parts walking a little.",
  "source": "built in",
  "layers": {
    "harmony": { "language": "plain", "colours": { "alternate": 0.66, "approach": 0.33 } },
    "section": { "section": "sax-soli", "roles": { "bari": "root-fifth" } },
    "texture": { "tension": 0.2, "independence": 0.4, "holds": 0.2, "smooth": 1.5 },
    "feel":    { "on": true, "swing": 1.5, "tuning": "equal" }
  }
}
```

Missing keys in a layer mean "the defaults", not "leave as is": a layer is set whole, so a profile
always sounds the same. A missing *layer* means "leave as is".

This is the surface of the recipe language of CONSORT_NEXT_BRIEF §5. Keep the JSON close enough that
a profile can later be compiled into an ARL recipe (`base`, `id`, `schemaVersion`), but don't block on
ARL.

### 4.2 How it's chosen, tweaked, saved

- **Chosen** from one menu at the top of the layers column: built-ins first ("Trad reel for saxes",
  "Barbershop tag", "Cinematic choir", "Plain hymn", "Soli, jazz", "A line against it"), then "Yours".
  Each item shows its `about` line. Choosing one remakes the versions (rule of §2).
- **Tweaked** in place. A layer that no longer matches the profile shows a dot and "↺" (revert this
  layer). The menu shows "Trad reel for saxes · changed".
- **Saved**: "Save as a profile…" (name, and which layers to include: all four checked). Replace and
  rename work on the person's own. Delete uses the **undo toast** (DESIGN.md D1: recoverable deletes use
  optimistic delete + undo; today's Setups delete uses the two-tap armed confirm, which DESIGN.md
  reserves for unrecoverable acts).
- **Files**: export and import a profile as `.consort-profile.json`, so profiles can be shared and kept
  in the repo (`packages/arrange/profiles/`), with their sources named, as brief §1 asks of styles.

### 4.3 Setups and tastes

- **Setups → profiles.** On first load, each stored setup becomes a person's profile with all four
  layers. A setup also holds `versions`, `tuning` and the section; tuning moves to Feel, versions to
  preferences (§10). `loadSetups` stays one release, read-only, for the migration.
- **Tastes stay separate.** A taste is learned, not chosen: it weighs the search under any profile.
  Show it where picks happen (§6.3), keep export/import/reset under Keep → Tastes. **Alex**: should a
  profile be able to carry a taste (a "learned from my Chambers picks" profile)? Recommended: not yet;
  revisit with learning from arrangements (ARRANGING_SPEC §6).

---

## 5. The flow: a workspace, entered from anywhere (brief Q3)

### 5.1 Tune first or chords first: both, as one Tune layer

A session starts from whatever the person has. The Tune layer has one row of entries, and fills in
what's missing:

| You bring | Tune shows | The stage offers |
|---|---|---|
| nothing | empty bars, key, "Open…", "Make up chords", "Write a melody" (disabled until chords) | — |
| chords (typed or made up) | the bars, the heard line | **Write a melody** → melody versions |
| a melody (MIDI, SVP, recorded) | the melody, no bars | **Suggest chords** → chord versions |
| a lead sheet / ABC tune | both | **arrangement versions**, at once, with the profile's settings |

The page decides the next useful action and makes it the one primary button (`es-primary`): one
primary at a time. An ABC tune or a lead sheet goes straight to versions, since that's the common case
(brief §5.1): no step to walk through.

### 5.2 Layout: a workspace, not a scroll

Wide window (≥ 1100 px):

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ CONSORT  Profile: [Trad reel for saxes · changed ▾]     ▶ Play  ■  ⟲ 132 bpm  [Keep ▾] ◐ │
├───────────────────────────────────────────────────────────────────────────────┤
│ TUNE  The Mason's Apron · A major · 4/4      [Open…] [Suggest chords] [Write a melody]   │
│ bars:  A | A | D | E7 | …                                                              │
│ heard: A | Eᵖ | D | E7 | …     Harmony: plain · alternation often · approach a touch    │
├──────────────────────────────────────────────┬────────────────────────────────┤
│ VERSIONS  choosing: Arrangement              │ HARMONY ▸ (summary)            │
│ Chords B → Melody (the tune) → ▣ 1 2 3       │ SECTION ▾                      │
│ [Degrees] [Voice leading] [Compare]          │   Five saxes                   │
│ ┌ 1 ─ calm, lines move against the tune ┐   │   Alto 1  melody      M S      │
│ │ piano roll + degree lanes              │   │   Alto 2  voiced ▾    M S      │
│ │ ▶  This one  Edit  Why                 │   │   …                            │
│ └────────────────────────────────────────┘   │ TEXTURE ▾ (surface)            │
│ ┌ 2 ─ …                                   ┐   │ FEEL ▸ (summary)               │
│ [3 more versions]                            │                                │
├──────────────────────────────────────────────┴────────────────────────────────┤
│ status line (role=status): "Remade 3 versions: tension down. Version 2 is held (your edits)." │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Medium (700–1100 px): the layers column narrows to summaries; one layer opens at a time
  (accordion), others stay as one-line summaries.
- Narrow (< 700 px, and the plugin's small window, §8): one column; the layers become a tab bar at the
  bottom (Harmony · Section · Texture · Feel), opening as a sheet over the stage's lower half, so a
  version stays visible while a control moves.

The reading order (and the DOM order, for screen readers and Tab) stays the musician's: Tune, Versions,
then the layers in Harmony → Section → Texture → Feel order. Landmarks: `<header>` for the profile and
transport, `<main>` for Tune + Versions, `<aside aria-label="How it's made">` for layers.

### 5.3 Later: the playflow

CONSORT_NEXT_BRIEF §7 asks for a playflow as a graph, with "a linear overview with branching via
variants" as the MVP surface. The lineage line on the stage (§6.1) *is* that overview: each pick is a
node, and choosing an earlier node (e.g. "Chords A" instead of "B") branches. Build the lineage as data
now (`{ chords: id, melody: id, arrangement: id }` with each candidate's inputs), so the graph can be
shown later without a redesign.

---

## 6. Versions: one stage, comparable, with the taste in sight (brief Q4)

### 6.1 One stage for three kinds of pick

The stage shows the versions *waiting for a choice*: chord versions after "Suggest chords", melody
versions after "Write a melody", otherwise arrangement versions. A lineage line above it:

`Chords: B (contemporary) → Melody: A (AABA) → Arrangement: ▣ 1 · 2 · 3`

Each segment is a button that brings that kind back on the stage (to pick again; the later picks become
stale and say so, §2). Chord and melody versions keep their small grids (height 110); arrangements
keep 200.

### 6.2 Comparing three to six

- **Card per version**: number, a **headline** (§7.1), small meters for its shape, Play, This one, Edit,
  Why. Downloads leave the card for the Keep menu (they're seven buttons per card today).
- **Shape meters**: four short bars per card, same order on every card: Tension · Moving with the
  melody · Rests · Smoothness (new: mean semitones moved per part per change, from `voiceleading.ts`).
  Text value beside each bar (no colour-only coding). A faint tick on each bar shows the Texture
  slider's target, so you see whether the version did what you asked.
- **A/B at the same spot**: playing a version and pressing another's Play (or keys `1`–`6`) switches at
  the same tick, the transport keeps running. That's the listening test the brief cares about.
- **Compare (two)**: a toolbar toggle; select two cards, they show one above the other with the
  differences in words above them: "2 moves less with the melody (40% vs 57%), uses drop 2 where 1 uses
  close, rests more in bars 5–8." Differences from `shapeOf` and `trace.summary.techniques`.
- **Voice leading** as a stage-wide view toggle, with the summary line per card ("smooth: 1.4 semitones
  a move, 3 leaps, 1 crossing"). Crossings for barbershop are labelled "baritone over lead (style)", not
  red, when the section's style allows them (brief §2: crossing is part of a style). Red stays for
  parallel fifths and octaves.

Keyboard: `1`–`6` play a version, `Space` play/stop, `Enter` "This one" on the focused card, `C`
compare. All also as buttons; 44 px on touch.

### 6.3 The taste, where it's taught

At the moment of choosing: the "This one" button's caption reads "This one · teaches your voicing taste
(14 → 15)". After a pick, the status line says what the taste learned in words when it can ("leaning
toward drop 2 and fewer leaps"). The taste's lean shows as a line under the stage's title: "Your voicing
taste: 15 picks · leans to drop 2, calm". Export/import/reset stay under Keep → Tastes.

**Engine**: `preference.ts` would need a short "lean" read-out (top two weights moved from neutral,
named). **Alex** to judge whether that's worth it now or later.

---

## 7. The why in words (brief Q5)

Three registers, each a click deeper than the last.

### 7.1 A headline per version (always visible)

One sentence, from the measures, in a fixed order: texture, then motion, then a notable fact.
Templates:
- "Calm and close: mostly triads, the parts moving with the tune." (tension < .25, withLead > 60%)
- "Lines of their own: the lower parts move against the tune half the time."
- "Spacious: parts rest a third of the time; the bari walks."
- "Bright and planed: augmented triads moving as a block in bars 3–6."

Write it in `shapeWords` (already exists) from `shapeOf` + spice measures + roles. Numbers stay in the
meters; the headline has none.

### 7.2 What each control did (in its layer)

Each layer ends with an effect line for this tune, generalising what Chord colours already does:
- Harmony: "Alternation: G → C in 4 bars. Approach dominants: E7 before Am (bar 3), B7 before Em (bar
  11). Octatonic cycle: nothing to change — it needs a dominant held three bars."
- Texture: "Tension at *consonant*: 2% of notes outside the chord (was 9%)." "Rests: off — a quartet
  always sings in four."
- Section: "Bari: root and fifth, on the beat."

Rule for "why nothing": name what it looks for, and, if the tune had it but something kept it out, name
what (the melody's long notes, the section's rules). Never just "no effect".

The changed chords in the heard line link to their line here (§3.5).

### 7.3 The trace (on demand, per version)

"Why" on a card opens its trace beside it (not at the bottom of the page). Grouped by phrase (by 4 bars
when no phrase info), each group with one sentence first, then the rows as today:

> **Bars 1–4.** Close voicings while the tune steps; drop 2 at the long note in bar 4 to open up.
> ▸ 16 chords, one by one

Rows keep their mono data, and the runner-up line reads "chosen over drop 3: smoother in the tenor".
Clicking a row seeks and highlights the note, as today.

---

## 8. The plugin window (brief Q6)

What a small window shows first, in this order:
1. **Host chip** in the header: "Host 132 bpm · playing" (replaces the status paragraph); the
   audition mode (with host / own clock / waits for Play) as a three-way segmented control in the
   chip's popover, not a checkbox sentence.
2. **Profile menu**.
3. **The chosen version** (or the first), full width, with ◀ ▶ to step through versions, Play, This one.
4. **Tune strip**, one line: title or first bars, key, "Record", "Open…".
5. The layers as a bottom tab bar (§5.2), surface only; "More" opens the depth in the sheet.
6. **MIDI out** status in the Feel tab: "Section: Alto 1 ch 1 … · or MPE".

Breakpoints by window width, not device: < 520 px compact as above; 520–1100 px stage + accordion
layers; ≥ 1100 px full workspace. The density toggle (global cluster) also forces compact.

The FM-1 (brief §8) later takes the compact view's items 3 and 4 alone: one version, its piano roll,
step, play, pick. Designing the compact view around them now leaves room for it.

---

## 9. Editing on the grid (brief Q7)

Keep today's chord-by-chord editor (it works, and is reachable by keyboard), and add note-level
selection on top of it, as ARRANGING_SPEC §4 describes. One selection model:

- **Select**: click or tap a note, or its degree label. Keyboard: with the grid focused, `←/→` move by
  note in time, `↑/↓` move between parts (top to bottom), `Escape` lets go. Selecting a chord name
  selects the chord (today's behaviour).
- **Act** from an action strip under the grid (not a floating popover, which the small WebView clips):

  | Action | Key | Strip button |
  |---|---|---|
  | degree up / down (3 → 5) | `Alt+↑ / Alt+↓` | ▲ degree ▼ |
  | step up / down | `Shift+↑ / Shift+↓` | ▲ step ▼ |
  | take the runner-up (with its reason) | `R` | "Runner-up: 6 (smoother)" |
  | hold the note before | `H` | Hold |
  | rest | `0` / `Delete` | Rest |
  | lock, and redo around it | `L` | Lock |
  | type a degree | `D` then type | a small text field |

- **Touch**: tap selects, the strip buttons are 44 px; no drag in the first version (moving in time is
  not wanted yet, per the spec).
- **Showing edits**: an edited note gets an outline in `--es-border-strong`, a locked one a small
  padlock glyph next to its degree label (shape, not only colour). The undo list stays under the grid;
  edits also appear in the trace ("edited: tenor, bar 3, 5 → 6").
- The melody isn't editable here, as today; the strip says why when it's selected.

---

## 10. One suite-wide model for what is saved (brief Q8)

Five nouns, defined once in `@enkerli/ui` docs, tried on Consort first:

| Noun | What it is | Who owns it | Where it lives | Consort today → |
|---|---|---|---|---|
| **Preset** | a named starting point you choose: a sound (Vane), an arrangement profile (Consort), a pattern (Serpe) | person or built-in | device library + files; shareable | profiles (§4); setups migrate |
| **Session** | this piece: the tune, picks, edits, current layer settings, mutes | the project | host state (DPF state), or a `.consort.json` file in the browser | chords, melody, picks, edits, settings |
| **Preference** | how this person likes the app: theme, density, versions per batch, degrees on, voice leading on | the person | device (`localStorage`), never in the session | `versions`, `degrees`, `voiceLeading`, theme |
| **Parameter** | what a host can automate and map to a controller | the host | DPF parameters | see below |
| **Taste** | what the machine learned from the person's picks | the person | device; exportable | the four tastes |

UI that every app shares:
- The **preset menu** sits at the top left of the app, always (Vane: move the patch selector from the
  bottom to here, and start on a named preset, never "unsaved"). It shows "· changed" and offers Save,
  Save as…, Revert, Export, Import. Delete with undo toast.
- **Preferences** live in the global cluster's popover (theme, density already do).
- **Session** is never a menu: it saves itself (host state), and in the browser offers "Save session…"
  / "Open session…" under Keep.

**Parameters for Consort** (first set; few, musical, continuous): Tension, Move against the melody,
Rests, Held notes, Smooth lines, Swing, Played on/off, Version (1–6, stepped), and Mute per part slot
(5 slots). Changing a parameter from the host follows §2 (remakes at once, same seeds), debounced
harder (~400 ms) since automation can be continuous. **Alex** to confirm, since parameters are hard to
remove once a project depends on them.

---

## 11. The three sessions, walked through

### 11.1 A reel from an ABC book
1. **Open…** → the Chambers ABC file; the tune list opens in Tune; search "reel", pick one.
2. No chords in the file: Tune shows the melody; the primary button is **Suggest chords**; chord
   versions A–C appear on the stage; play each with the tune; pick B.
3. The profile is "Trad reel for saxes": arrangement versions appear at once. Harmony is *plain*.
4. Harmony → apply the mix "Moving" (alternation often, approach a touch); the heard line marks the
   changes; the versions remake.
5. Texture → Tension toward *consonant*, Move against the melody up; the meters on each card move; the
   headlines change ("Lines of their own…").
6. Section → bari row: M. Status: "Bari muted: heard and sent, not removed from the score."
7. Pick version 2 (teaches the voicing taste) → Keep → "This version for SynthV".

### 11.2 A progression, coloured
1. Tune: type bars, or **Make up chords** (Language: contemporary).
2. Harmony → colours: mediants often, augmented a touch, octatonic often (or the "Cinematic" mix).
3. **Write a melody** → melody versions; pick A.
4. Profile "Cinematic choir" → choir versions. Then profile "Barbershop tag" → barbershop versions;
   the lineage line keeps the same chords and melody.
5. **Compare** two versions; read the differences; Voice leading on to see smooth lines against leaps.

### 11.3 In the DAW
1. Consort in Bitwig, compact window: host chip "132 bpm · stopped".
2. Tune → **Record**; play a line from the controller with chords heard under it; stop.
3. **Suggest chords** → pick; profile "Soli, jazz" → versions; ◀ ▶ through them with the host playing
   (A/B at the same spot).
4. Feel tab → MIDI out: MPE (to Frankensax).
5. Save the Bitwig project; reopen: the session (tune, picks, edits, settings) comes back from DPF
   state; the version on screen is the same one, by seed.

---

## 12. Order of work, and checks

Small steps, each shippable and heard. The engine changes are marked; the rest is the page.

1. **Regroup without new behaviour.** Build `<Layer>`; move today's controls into Tune, Harmony,
   Section, Texture, Feel per §1.2; move Tuning and Tempo to Feel; roles and mutes into part rows;
   downloads into a Keep menu; ranges as note names. Steps' headings go. *No engine change.*
2. **The rule of §2.** Remake on any change with the same seeds; held versions with edits; stale
   badges; status line. *No engine change.*
3. **Harmony.** Language applies to Make up chords; a `plain` language *(engine: harmonize)*; colours
   as amounts *(engine: colours.ts)*; the heard line's marks; the sorted colour list.
4. **Texture.** Tension zones absorb chord spelling *(engine: shape.ts / candidates)*; spices as
   amounts, planing and pedal under Motion *(engine: spices.ts)*; Smooth lines on the surface.
5. **Profiles.** Format, six built-ins (**Alex** to tune by ear), migration of setups, changed dots,
   per-layer revert, undo-toast delete.
6. **Stage.** One stage with lineage; headlines; meters with targets; A/B at the same tick; Compare.
7. **Layout.** Workspace breakpoints, the compact plugin view, host chip.
8. **Note edits** (§9), then the suite-wide model (§10) carried to Vane.

Checks for each step (no guessing tokens: use `tokens.css` / `components.css` names verbatim):
- surface control count per §1.2, counted with a melody and versions on screen;
- every control's effect line says something in the three sessions (§11), or why not;
- keyboard only, then touch only, through §11.1;
- both themes, `tools/contrast-audit.mjs` after any token change; 24 px floor, 44 px on touch;
- the plugin WebView at 480 × 600: no horizontal scroll, the chosen version and Play visible without
  scrolling;
- no `window.confirm`; one destructive idiom (undo toast for recoverable deletes);
- the built WebUI (`plugins/consort-dpf/WebUI/index.html`) rebuilt by `build.mjs`, never by hand.

---

## 13. Questions for Alex

1. **Five layers** (Tune · Harmony · Section · Texture · Feel), with roles in Section: does that match
   how you think about an arrangement, or do roles deserve their own layer (as styles grow)?
2. **Language with three values** (plain · functional · contemporary): right set, right names?
3. **Tension absorbing "Harmony in the parts"**: OK to retire the plain/jazz menu from the surface?
4. **Colour amounts in four stops** (off · a touch · often · everywhere) or a continuous slider?
5. **The six built-in profiles**: which first, and which recordings or arrangements set each by ear?
6. **Parameters** (§10): the first set to expose to hosts.
7. **Taste lean in words** (§6.3): now, or with learning from arrangements?
