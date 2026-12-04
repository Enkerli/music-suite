/**
 * A section is data: the parts, top to bottom, each with its transposition
 * and ranges (docs/ARRANGE.md §4). The engine voices any section of this
 * shape; sax soli is the first.
 */

export interface Part {
  id: string;
  name: string;
  /** Semitones the instrument sounds below its written pitch (alto 9, tenor 14, bari 21). */
  transposition: number;
  /** Full concert range, MIDI [low, high]: outside it a candidate is rejected. */
  range: [number, number];
  /** Comfortable concert range: outside it, a cost per semitone. */
  comfortable: [number, number];
  /** MIDI channel (0-15) in the output. */
  channel: number;
}

/** Every saxophone fingers the same, so one written range serves them all:
 *  written low C to the C two octaves above (C4-C6), moved by transposition. */
const WRITTEN_COMFORT: [number, number] = [60, 84];

function sax(id: string, name: string, transposition: number, writtenFull: [number, number], channel: number): Part {
  return {
    id, name, transposition, channel,
    range: [writtenFull[0] - transposition, writtenFull[1] - transposition],
    comfortable: [WRITTEN_COMFORT[0] - transposition, WRITTEN_COMFORT[1] - transposition],
  };
}

/** Five saxophones, lead first: two altos, two tenors, baritone (with low A). */
export const SAX_SOLI: readonly Part[] = [
  sax("alto1", "Alto 1", 9, [58, 89], 0),
  sax("alto2", "Alto 2", 9, [58, 89], 1),
  sax("tenor1", "Tenor 1", 14, [58, 89], 2),
  sax("tenor2", "Tenor 2", 14, [58, 89], 3),
  sax("bari", "Baritone", 21, [57, 89], 4),
];

export const SECTIONS: Record<string, readonly Part[]> = {
  "sax-soli": SAX_SOLI,
};
