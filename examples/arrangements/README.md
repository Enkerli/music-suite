# Arrangements from lead sheets

Four public-domain lead sheets arranged by `msuite arrange`, as MusicXML scores, MIDI and traces. What they show,
and how the choir compares with Bach's chorales: [docs/ARRANGING_EXAMPLES.md](../../docs/ARRANGING_EXAMPLES.md).

| Files | Tune | Section |
|---|---|---|
| `sweet-georgia-brown.sax-soli.*` | Sweet Georgia Brown | five saxophones |
| `let-me-call-you-sweetheart.barbershop.*` | Let Me Call You Sweetheart | barbershop quartet |
| `o-sacred-head.satb.*` | O Sacred Head, Now Wounded | choir (SATB) |
| `shenandoah.satb.*` | Shenandoah | choir (SATB) |

- `leadsheets/`: the inputs, from [OpenEWLD](https://github.com/00sapo/OpenEWLD), a selection of public-domain
  lead sheets from the old Wikifonia archive. The tunes are in the public domain; OpenEWLD distributes these files
  as such.
- `make.sh` makes the examples again (from the repository root, after `npm install`).
- `compare-chorales.mjs` measures the arranger's choir against Bach's settings of the same melody. Bach's
  settings are not here; they come from music21's corpus (the script names them).

The arrangements themselves are CC0, like the rest of the repository.
