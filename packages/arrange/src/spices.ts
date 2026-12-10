/**
 * Spices (docs/SPICES.md): colour voicings and the motions that carry them, as data, for the soli.
 *
 * A spice offers voicing techniques the soli doesn't use by default (an augmented triad under the lead,
 * the lead doubled in fifths, a major triad on top, a pedal bass) and moves the search's weights towards
 * them, and towards moving them as blocks (planing). The chords stay the tune's: a spice colours them,
 * it doesn't reharmonize. Off, nothing changes: the techniques aren't offered and the weights stay.
 *
 * Each spice's `target` holds the numbers measured from reference examples of the technique (bar by bar,
 * kept locally), for the tests and for tuning: what a spiced arrangement should come near.
 */

import type { Candidate, Technique } from "./candidates.js";
import type { ArrangeResult } from "./arrange.js";

export type SpiceId = "augmented" | "quartal" | "fifths" | "upper-triads" | "pedal";

/** What `spiceMetrics` measures, each a share from 0 to 1. */
export interface SpiceMetrics {
  /** Notes whose sounding notes hold an augmented triad. */
  augmented: number;
  /** Adjacent intervals (lowest to highest) that are a perfect fourth, or a fifth. */
  adjFourths: number;
  adjFifths: number;
  /** Notes whose top two notes are a fourth apart. */
  top4th: number;
  /** Moves where every sounding part above the bass moves by the same interval (a planed block). */
  planed: number;
  /** Chord changes over which the bass holds. */
  pedal: number;
  /** Moves of lead and bass both, in contrary directions. */
  outerContrary: number;
}

export interface Spice {
  id: SpiceId;
  /** The technique's standard name. */
  name: string;
  /** One line for the page. */
  description: string;
  /** Voicing techniques it offers (besides the soli's own). */
  techniques: Technique[];
  /** Weights it sets. `tech:x` without a length bucket sets all three. */
  weights: Record<string, number>;
  /** Measured from reference examples: what a spiced arrangement should come near. */
  target: Partial<SpiceMetrics>;
}

export const SPICES: readonly Spice[] = [
  {
    id: "augmented", name: "Augmented triads, planed",
    description: "An augmented triad under the lead, moved as a block: weightless, floating colour.",
    techniques: ["augmented"],
    weights: { "tech:augmented": -0.8, planed: 0, outsideChord: 0 },
    target: { augmented: 0.91, planed: 0.48 },
  },
  {
    id: "quartal", name: "Quartal harmony",
    description: "Fourths stacked down from the lead, in the chord-scale.",
    techniques: [],
    weights: { "tech:quartal": -0.7, planed: -0.4 },
    target: { adjFourths: 0.45 },
  },
  {
    id: "fifths", name: "Parallel fifths",
    description: "The lead doubled a fifth and an octave below, moving with it: open and bare.",
    techniques: ["fifths"],
    weights: { "tech:fifths": -0.8, planed: -1, parallel: 0 },
    target: { adjFifths: 0.26 },
  },
  {
    id: "upper-triads", name: "Upper-structure triads",
    description: "A major triad with the lead on top, over the chord's root: bright, lifted.",
    techniques: ["upper-triad"],
    weights: { "tech:upper-triad": -0.7, notRootTop: 0.1 },
    target: { top4th: 0.59, planed: 0.25 },
  },
  {
    id: "pedal", name: "Modal pedal",
    description: "The bass holds the tonic under the changing chords; lead and bass move apart.",
    techniques: ["pedal"],
    weights: { "tech:pedal": 0, outerContrary: -0.3 },
    target: { pedal: 0.4, outerContrary: 0.48 },
  },
];

export const SPICE_IDS = SPICES.map((s) => s.id);
const BUCKETS = ["short", "mid", "long"] as const;

/** Spice amounts (0-1) from a list of ids (each at full strength, as before amounts) or a map. */
export function spiceAmounts(x: readonly string[] | Partial<Record<string, number>> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (Array.isArray(x)) { for (const id of x) if (SPICE_IDS.includes(id as SpiceId)) out[id] = 1; return out; }
  if (!x || typeof x !== "object") return out;
  for (const id of SPICE_IDS) {
    const v = Number((x as Record<string, number>)[id]);
    if (Number.isFinite(v) && v > 0) out[id] = Math.min(1, v);
  }
  return out;
}

const spicesOf = (x: Parameters<typeof spiceAmounts>[0]) => {
  const a = spiceAmounts(x);
  return SPICES.filter((s) => a[s.id]).map((s) => ({ spice: s, amount: a[s.id]! }));
};

/**
 * The weights with the spices' own laid over them, each by its amount: at full strength a spice's weight
 * replaces the base's, at a third it moves a third of the way there (later spices win a shared weight).
 * So several spices blend instead of the strongest taking over (docs/CONSORT_DESIGN_ANSWERS.md §3.4).
 */
export function spiceWeights(base: Record<string, number>, ids: Parameters<typeof spiceAmounts>[0]): Record<string, number> {
  const w = { ...base };
  const set = (k: string, v: number, a: number) => { const b = w[k] ?? 0; w[k] = b + (v - b) * a; };
  for (const { spice, amount } of spicesOf(ids)) {
    for (const [k, v] of Object.entries(spice.weights)) {
      if (k.startsWith("tech:") && !k.includes("@")) for (const b of BUCKETS) set(`${k}@${b}`, v, amount);
      else set(k, v, amount);
    }
  }
  return w;
}

/** Planing, as a motion of its own (0-1): parts moved as a block are sought, from not at all to strongly. */
export function planingWeights(base: Record<string, number>, amount = 0): Record<string, number> {
  if (!(amount > 0)) return base;
  return { ...base, planed: (base.planed ?? 0) - 1.2 * Math.min(1, amount) };
}

/** The candidate options the spices need: the techniques they offer (any amount above off). */
export function spiceCandidateOptions(ids: Parameters<typeof spiceAmounts>[0]): { spices?: Technique[] } {
  const t = [...new Set(spicesOf(ids).flatMap((s) => s.spice.techniques))];
  return t.length ? { spices: t } : {};
}

/** Every sounding part above the bass moves by the same interval, not zero: a planed block (the bass may hold). */
export function isPlaned(a: Candidate, b: Candidate): boolean {
  if (a.technique === "unison" && b.technique === "unison") return false;
  let d: number | null = null, count = 0;
  for (let i = 0; i < a.notes.length - 1; i++) {
    const x = a.notes[i], y = b.notes[i];
    if ((x == null) !== (y == null)) return false;
    if (x == null || y == null) continue;
    if (d === null) d = y - x;
    else if (y - x !== d) return false;
    count++;
  }
  return count >= 2 && d !== null && d !== 0;
}

/** The spices' move features: `planed` (a block moved whole) and `outerContrary` (lead and bass apart). */
export function spiceTransition(a: Candidate, b: Candidate, lead = 0): Record<string, number> {
  const f: Record<string, number> = {};
  if (isPlaned(a, b)) f.planed = 1;
  const bi = a.notes.length - 1;
  const la = a.notes[lead], lb = b.notes[lead], ba = a.notes[bi], bb = b.notes[bi];
  if (bi !== lead && la != null && lb != null && ba != null && bb != null) {
    const dl = Math.sign(lb - la), db = Math.sign(bb - ba);
    if (dl && db && dl !== db) f.outerContrary = 1;
  }
  return f;
}

const pcsOf = (notes: readonly (number | null)[]) =>
  new Set(notes.filter((n): n is number => n != null).map((n) => ((n % 12) + 12) % 12));
const hasShape = (pcs: Set<number>, shape: readonly number[]) =>
  [...Array(12).keys()].some((r) => shape.every((i) => pcs.has((r + i) % 12)));

/** The spice measures of an arrangement's chosen voicings. */
export function spiceMetrics(r: Pick<ArrangeResult, "candidates" | "path" | "trace">, lead = 0): SpiceMetrics {
  const chosen = r.path.map((ci, i) => r.candidates[i]![ci]!);
  let aug = 0, top4 = 0, adj = 0, adj4 = 0, adj5 = 0;
  for (const c of chosen) {
    if (hasShape(pcsOf(c.notes), [0, 4, 8])) aug++;
    const s = [...new Set(c.notes.filter((n): n is number => n != null))].sort((x, y) => x - y);
    for (let i = 1; i < s.length; i++) {
      adj++;
      if (s[i]! - s[i - 1]! === 5) adj4++;
      if (s[i]! - s[i - 1]! === 7) adj5++;
    }
    if (s.length >= 2 && s[s.length - 1]! - s[s.length - 2]! === 5) top4++;
  }
  let planed = 0, pedal = 0, moves = 0, changes = 0, both = 0, contrary = 0;
  for (let i = 1; i < chosen.length; i++) {
    const a = chosen[i - 1]!, b = chosen[i]!;
    moves++;
    if (isPlaned(a, b)) planed++;
    const bi = a.notes.length - 1;
    if (r.trace.notes[i - 1]?.chord !== r.trace.notes[i]?.chord) {
      changes++;
      if (a.notes[bi] != null && a.notes[bi] === b.notes[bi]) pedal++;
    }
    const la = a.notes[lead], lb = b.notes[lead], ba = a.notes[bi], bb = b.notes[bi];
    if (la != null && lb != null && ba != null && bb != null && la !== lb && ba !== bb) {
      both++;
      if (Math.sign(lb - la) !== Math.sign(bb - ba)) contrary++;
    }
  }
  const n = chosen.length || 1;
  return {
    augmented: aug / n, adjFourths: adj4 / (adj || 1), adjFifths: adj5 / (adj || 1), top4th: top4 / n,
    planed: planed / (moves || 1), pedal: pedal / (changes || 1), outerContrary: contrary / (both || 1),
  };
}
