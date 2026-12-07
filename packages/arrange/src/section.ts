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
  /** This part sings or plays the melody (default: the first part). */
  lead?: boolean;
  /** This part may cross the parts next to it (a barbershop baritone). */
  crossing?: boolean;
}

/** Which part carries the melody. */
export function leadIndex(parts: readonly Part[]): number {
  const i = parts.findIndex((p) => p.lead);
  return i < 0 ? 0 : i;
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

/** A men's barbershop quartet, sounding pitch, top to bottom: tenor above
 *  the lead, the lead on the melody, the baritone filling in (above or
 *  below the lead), the bass on roots and fifths. */
export const BARBERSHOP: readonly Part[] = [
  { id: "tenor", name: "Tenor", transposition: 0, range: [53, 77], comfortable: [57, 72], channel: 0 },
  { id: "lead", name: "Lead", transposition: 0, range: [48, 69], comfortable: [48, 62], channel: 1, lead: true },
  { id: "bari", name: "Baritone", transposition: 0, range: [45, 65], comfortable: [48, 62], channel: 2, crossing: true },
  { id: "bass", name: "Bass", transposition: 0, range: [36, 57], comfortable: [40, 55], channel: 3 },
];

/** A mixed choir, sounding pitch: soprano (the melody), alto, tenor, bass.
 *  The ranges are the usual chorale ones; outside the comfortable part costs. */
export const SATB: readonly Part[] = [
  { id: "soprano", name: "Soprano", transposition: 0, range: [60, 81], comfortable: [62, 77], channel: 0, lead: true },
  { id: "alto", name: "Alto", transposition: 0, range: [53, 74], comfortable: [55, 72], channel: 1 },
  { id: "tenor", name: "Tenor", transposition: 0, range: [47, 69], comfortable: [48, 65], channel: 2 },
  { id: "bass", name: "Bass", transposition: 0, range: [38, 62], comfortable: [40, 60], channel: 3 },
];

export const SECTIONS: Record<string, readonly Part[]> = {
  "sax-soli": SAX_SOLI,
  barbershop: BARBERSHOP,
  satb: SATB,
};

/** Which voicing style a section takes, from its parts' ids. */
export function sectionStyle(parts: readonly Part[]): "soli" | "barbershop" | "satb" {
  const ids = parts.map((p) => p.id).join(",");
  if (ids === "tenor,lead,bari,bass") return "barbershop";
  if (ids === "soprano,alto,tenor,bass") return "satb";
  return leadIndex(parts) > 0 ? "barbershop" : "soli";
}
