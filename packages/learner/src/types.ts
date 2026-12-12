/**
 * The learner's vocabulary — every other module speaks in these types.
 *
 * Time is always integer MIDI ticks against an explicit `ticksPerBeat`, and a
 * "beat" is one denominator unit of the meter (a quarter in 4/4, an eighth in
 * 7/8), the same convention as the rest of the suite.
 */

/** What the learner is listening for. The mode decides the harmony layer
 *  (how a pitch is remembered) and the defaults (range, polyphony). */
export type Mode = "comping" | "bass" | "drums" | "melody";

export const MODES: readonly Mode[] = ["comping", "bass", "drums", "melody"];

/** One note, as read from a file or a live stream. */
export interface Note {
  pitch: number;
  /** Absolute onset, ticks. */
  start: number;
  /** Length, ticks (> 0). */
  dur: number;
  /** 1–127. */
  vel: number;
  /** 0–15. Kept so drums on channel 10 survive the round trip. */
  channel?: number;
}

/** A chord as the engine needs it: a root and its pitch classes, root first. */
export interface Chord {
  /** Display symbol, e.g. "B♭7". Informational only. */
  symbol: string;
  rootPc: number;
  /** Pitch classes 0–11, root first, stacked in thirds (the theory package's order). */
  pcs: number[];
}

/** A chord in effect over [start, end) ticks. */
export interface ChordSpan {
  start: number;
  end: number;
  chord: Chord;
}

export interface Meter {
  numerator: number;
  denominator: number;
}

/**
 * What we know about a clip besides its notes. Everything is optional except
 * the time base: a "raw" clip has no chords, and the learner detects them per
 * bar (or, in drum mode, never needs them).
 */
export interface ClipContext {
  ticksPerBeat: number;
  meter: Meter;
  /** Chords played against, when known (a manifest, embedded markers, --chord). */
  chords?: ChordSpan[];
  /** Key, when known — used by melody mode later; carried through now. */
  key?: { tonic: string; mode: "major" | "minor" };
  /** Where this context came from, for the model's provenance. */
  chordSource?: "manifest" | "given" | "embedded" | "markers" | "channel" | "detected" | "none";
}

/** One piece of incoming material: a file, one bar of a live stream, a corpus entry. */
export interface Clip {
  /** A label for provenance (a filename, "live", a corpus id). */
  source: string;
  notes: Note[];
  context: ClipContext;
  /** Clip length in ticks. Defaults to whole bars covering the last note. */
  lengthTicks?: number;
}
