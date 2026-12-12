# Notes over chords: the shared layer

*2026-12-11. `packages/theory/src/overChord.ts`. The "missing middle" from the
December suite analysis: what a note is over the chord sounding under it, and
which chord is sounding when. Every engine that puts notes over chords had
its own copy; this is the one they move onto.*

## What it holds

| Function | What it does | Came from |
|---|---|---|
| `chordRoles(chord)` | root, third (or sus 4/2), fifth (♭5, ♯5), seventh (𝄫7 in a dim7) | arrange |
| `chordCore(chord)` | the roles plus a sixth as the fourth note: what a tension is measured against | harmonize `coreOf` |
| `degreeOf(pitch, chord, { root })` | `{ degree, interval, chordTone }`, by the chord's roles first (a sus4's 4, Bø's ♭5) | arrange |
| `degreePc(degree, chord)` | back from a degree to a pitch class; 3, 5, 7 are the chord's own | arrange roles |
| `nearestPitch(pc, near, range?)` | the nearest pitch of a class, kept in a range when it can be | arrange roles |
| `framesFromLeadsheet(text, opts)` | bar notation (or numerals) to frames, with bar tiling; `[]` when nothing parses | arrange + accompaniment (two copies) |
| `frameAt(frames, tick)` | the frame sounding at a tick | arrange `labelLine` |
| `resolveChords(layers, { carry })` | chords per slot from layers in precedence (edit over lead sheet over detection); a chord carries until the next, a no-chord holds one slot | MIDIcurator `getEffectiveBarChords` |

## Who uses it now

- **arrange:** `chordRoles`, `degreeOf`, `degreePc`, nearest pitch, frame lookup, `framesFromLeadsheet` (thin wrappers keep arrange's own names and shapes).
- **accompaniment (GloriArp):** `framesFromProgression` wraps `framesFromLeadsheet`.
- **harmonize:** `coreOf` wraps `chordCore`.
- **MIDIcurator:** `getEffectiveBarChords` uses `resolveChords` (new tests pin the old behaviour).

## Not moved yet, on purpose

Each of these would change some output, so each waits for a decision or an ear:

- **harmonize `degreeOf`** names by interval alone ("1", "11" over a sus4); the shared one names by role ("R", "4"). Moving it changes harmonize's labels.
- **accompaniment** counts a chord-tone degree as an index into `pcs` (bass.ts) and its nearest pitch goes *up* at a tritone, where the shared one goes down. Moving either changes GloriArp's committed acceptance vectors.
- **MIDIcurator `describeSegmentDegrees`** takes its labels from the chord dictionary's interval names, not from roles.
- **arrange `framesFromChordTimes`** holds the chord before through a no-chord (every note needs a frame to be voiced in): a different rule from `resolveChords`, kept.
- **Learner** (`packages/learner/src/harmony.ts`) has its own Tone-by-interval scheme, stored in saved models. Moving it onto `degreeOf`/`degreePc` changes what a model holds, so it waits for a model version bump.
- About a dozen private `mod12` helpers across arrange and accompaniment; theory exports `mod12`.

## Next

GloriArp and Learner now share one device: the Learner plugin takes a take
either from what it learned or from the bars just heard, replayed over the
chords through GloriArp's engine (`packages/learner/src/replay.ts`). What
remains is GloriArp's own controls there (rhythm, pocket, gate, slides) and,
later, the Learner harmony module on `degreeOf`.
