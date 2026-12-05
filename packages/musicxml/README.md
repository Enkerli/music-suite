# @enkerli/musicxml

MusicXML in and out, for the arranger ([docs/ARRANGE.md](../../docs/ARRANGE.md)), with no dependencies.

- **In: lead sheets.** `readLeadsheet(xml)` returns the melody (one voice of the first part, tied notes joined,
  grace notes left out), the chord symbols at their exact positions (as the suite's symbols: `Bbmaj7`, `G7b9`,
  `Cm7/Bb`, `D7sus4`), the key, the time, the tempo and the bars (a pickup kept as it is). Repeats and first and
  second endings are played out. `readScoreParts(xml)` reads every part, for four-part scores.
- **Compressed files.** `unzipMxl(bytes, inflateRaw)` finds the score in a `.mxl` (through `META-INF/container.xml`,
  or the first score in the archive when that file can't be read). The deflate is passed in, so the package
  needs nothing else; in Node it's `zlib.inflateRawSync`.
- **Out: scores.** `writeScore(spec)` writes partwise MusicXML 4.0, one staff per part:
  - transposing parts in their written key, with a `<transpose>` element;
  - voices at sounding pitch, a tenor in the treble clef with an 8 below;
  - rhythm that shows the beat, ties over barlines, beams by the beat;
  - notes spelled by the chord under them, then moved with the instrument;
  - chord symbols over one part, transposed with it;
  - a pickup bar marked as implicit.

  The output passes the MusicXML 4.1 schema.

`msuite arrange --leadsheet song.mxl --musicxml out.musicxml` uses both ends. Four examples, and the arranger's
choir measured against Bach's chorales: [docs/ARRANGING_EXAMPLES.md](../../docs/ARRANGING_EXAMPLES.md).

Not read: `score-timewise`, da capo and dal segno jumps (read straight through, with a warning), endings written as
words, lyrics. Not written: repeat signs, lyrics (the field exists, nothing fills it yet), more than one staff per
part. Tests: `src/musicxml.test.ts`.
