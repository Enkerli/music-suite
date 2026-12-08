# Consort: tunes from ABC tune books

ABC is the plain-text notation most folk tune collections are kept in: a header (title, metre, key),
then the notes as letters. Whole printed books from the 18th and 19th centuries have been transcribed
to it, many from IMSLP scans. Consort reads ABC files as lead sheets, the same way it reads MusicXML.

**On the page:** step 1's *Open ABC tunes* takes one `.abc` file or several (a browser picks several at
once; the plugin's dialog takes one at a time, and each adds to the list). ABC files can also be dropped
on the page.
- Every tune with music goes into a list. A search box matches every word typed against the titles, key,
  metre, rhythm, composer, origin, book and file name ("jig dor", "strathspey Am", "Mackintosh").
- *A random tune* (or *A random one of these*, while searching) picks one, never the same twice in a row.
- A picked tune becomes the lead sheet, as a MusicXML file would:
  - its melody becomes step 2's line;
  - its key, metre, tempo and pickup are set;
  - its chord symbols, if it has any, become step 1's bars;
  - without chord symbols, chords are suggested for its melody (the step 1 versions).
- The list shows 60 tunes at a time, with the picked one kept in sight at the top. *Close the list*
  empties it.

**From the command line:** `msuite arrange` and `msuite chords` take `--leadsheet tunes.abc`. In a file
of several tunes, `--tune` picks one by its `X:` number or by words from its title (the first tune
otherwise):

```
msuite chords --leadsheet mackintosh.abc --tune "Ridley" --style functional
```

## Reading (`packages/abc`)

- `listAbcTunes(text)` lists a file's tunes from their headers alone, so a book of hundreds is listed at
  once. A tune runs from its `X:` line to the first empty line (ABC 2.1). The file's own header (fields
  before the first tune) applies to every tune. Title pages and tunes with no notes are left out.
- `readAbcTune(text, { ticksPerBeat })` reads one tune into the lead-sheet shape `@enkerli/musicxml`'s
  reader gives: `{ title, composer, key, time, tempo, measures, pickup, notes, harmonies, warnings }`.
  It adds `voices` (every voice with notes, played out), `modeName`, `rhythm` and `book`.

What is read:
- the header (`T C O R M L Q K B`), with ABC's accents (`\'e`, `` \`a ``, `\cc`, `&eacute;`) made
  plain;
- notes, accidentals (bar-long, in their octave), lengths, broken rhythm (`>` `<`), tuplets, ties, rests and
  multi-bar rests;
- chords in the melody (their top note), and inline fields (`[K:]`, `[M:]`, `[L:]`, `[V:]`);
- keys with modes (`Ador`, `Emix`, `HP`), explicit accidentals and clef settings (`clef=bass middle=d`,
  `octave=`, `transpose=`).

The page's modes are major and minor, so a dorian tune is read as minor and a mixolydian one as major,
with its mode named in the warnings and on the sheet line.

**Repeats and endings are played out:**
- A repeat goes back to its start, or to the tune's start, or to just after the last repeat played out.
- First and second endings are taken by pass.
- A pickup written just outside a repeat sign is played again when the repeat's last bar is short.
- A pickup at the repeat's start is skipped when that bar is full.
- Either way, the downbeats stay where they belong.

**Chord symbols** are the quoted ones that read as chords (`"G"`, `"Am7"`, `"D/F#"`). Older files put
words in quotes the same way (`"Fin."`, `"D.C."`, `"Allegro"`); those are set aside, as are annotations
(`"^text"`). When the melody's voice has no chord symbols, another voice's are used.

**Set aside, and said once in the warnings:** grace notes, decorations, lyrics, slurs, voice overlays
(`&`) and parts (`P:`, read in the order written).

## Checked on real books

John Chambers' transcriptions were used as the test set (PLAN_2027 §3.1.1):
- Mackintosh (c. 1797), melody and bass;
- Hamilton's *Universal Tune-Book* vol. 1 (1844);
- Dabney (c. 1760);
- Barsanti (1742), with figured bass.

The results:
- All 703 tunes read, none failed, and no melody left a sensible range.
- 129 have a second voice, kept in `voices` for later (a bass to compare Consort's chords with a period
  arranger's).
- 72 tunes drift off the downbeat somewhere. In the cases looked at, the source's pickup and the bar that
  should complete it don't add up, so it was left as written.
