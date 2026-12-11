/**
 * Pitch-class fundamentals.
 *
 * A pitch class (PC) is an integer 0–11 (C = 0). Spelling policy is explicit:
 * conversions to names take an `Accidentals` preference rather than assuming
 * flats or sharps, because enharmonic policy was a recurring source of drift
 * across the suite's earlier implementations.
 */

export type PitchClass = number;

export type Accidentals = "flat" | "sharp";

const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

const LETTER_PCS: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

/** Normalize any integer (including negatives) to 0–11. */
export function mod12(n: number): PitchClass {
  return ((n % 12) + 12) % 12;
}

/**
 * Parse a note name (e.g. "C", "Eb", "F#", "Cb", "B##") to a pitch class.
 * Returns undefined for unparseable input.
 */
export function nameToPc(name: string): PitchClass | undefined {
  const m = /^([A-Ga-g])([#b]*)$/.exec(name.trim());
  if (!m) return undefined;
  const letter = m[1]!.toUpperCase();
  const base = LETTER_PCS[letter];
  if (base === undefined) return undefined;
  let pc = base;
  for (const acc of m[2]!) pc += acc === "#" ? 1 : -1;
  return mod12(pc);
}

/** Render a pitch class as a note name under the given spelling preference. */
export function pcToName(pc: PitchClass, accidentals: Accidentals = "flat"): string {
  const names = accidentals === "flat" ? FLAT_NAMES : SHARP_NAMES;
  return names[mod12(pc)]!;
}

// ── Middle C and octave numbers ────────────────────────────────────────────
// The suite names octaves in scientific pitch notation: MIDI note 60 is C4
// (middle C), 69 is A4 (440 Hz), 0 is C-1. This is the convention of music
// theory and education, MusicXML, MTILT and most music software. Yamaha and a
// few DAWs (Ableton Live, FL Studio, Bitwig) call 60 "C3" instead; when the
// suite quotes their labels it says so. Every place that turns a MIDI number
// into a name with an octave, or back, goes through these helpers (see
// CONVENTIONS.md, "Middle C").

/** MIDI note number of middle C, named C4. */
export const MIDDLE_C = 60;

/** Octave number of a MIDI note under C4 = 60: 60 → 4, 59 → 3, 0 → -1. */
export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

/**
 * MIDI note number → name with octave, e.g. 60 → "C4", 61 → "Db4" (or "C#4"
 * with "sharp"). The octave follows the MIDI number, so a spelling that
 * crosses the octave line (B#3, Cb4) is the job of structural spelling, not
 * of this helper.
 */
export function midiToNoteName(midi: number, accidentals: Accidentals = "flat"): string {
  return pcToName(mod12(midi), accidentals) + octaveOf(midi);
}

/**
 * Note name with octave → MIDI note number under C4 = 60. Takes "C4",
 * "F#1", "Bb3", "C♯-1", "D♭5" and "e4"; returns undefined for anything else.
 */
export function noteNameToMidi(name: string): number | undefined {
  const m = /^([A-Ga-g])([#♯b♭]*)(-?\d+)$/.exec(name.trim());
  if (!m) return undefined;
  let pc = LETTER_PCS[m[1]!.toUpperCase()]!;
  for (const acc of m[2]!) pc += acc === "#" || acc === "♯" ? 1 : -1;
  return 12 * (Number(m[3]) + 1) + pc;
}

/**
 * Interval class: the smaller of the two circular distances between two PCs.
 * Always in 0–6.
 */
export function intervalClass(a: PitchClass, b: PitchClass): number {
  const d = mod12(b - a);
  return Math.min(d, 12 - d);
}

/**
 * Directed interval from `a` to `b`, expressed as the smallest move:
 * a value in -5…6 (ties at the tritone resolve to +6).
 */
export function directedInterval(a: PitchClass, b: PitchClass): number {
  const d = mod12(b - a);
  return d > 6 ? d - 12 : d;
}

/** Sorted, deduplicated pitch-class set. */
export function pcSet(pcs: Iterable<number>): PitchClass[] {
  return [...new Set([...pcs].map(mod12))].sort((x, y) => x - y);
}
