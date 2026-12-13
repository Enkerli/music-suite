/**
 * How alike lines are (docs/MELODY_SAMENESS.md).
 *
 * A musicker who hears ten generated melodies and says "they all sound the
 * same" is reporting something real, but the ranking can't see it: every
 * feature in `melodyFeatures` describes one line on its own. This module
 * compares lines with each other, so "sameness" becomes a number we can
 * watch go down as the generator changes.
 *
 * Three views of a line, each as a set of short n-grams, compared by Jaccard
 * overlap (shared / all, 0 to 1):
 *   - intervals: trigrams of successive pitch intervals in semitones, so a
 *     motif transposed elsewhere still counts as the same motif;
 *   - rhythm: trigrams of inter-onset times on a twelve-per-beat grid, so
 *     eighths, sixteenths and triplets are all distinct;
 *   - contour: 4-grams of up / down / repeat (Parsons code), the coarsest view.
 *
 * Plus, across a set of lines: how evenly the bucket features (contour@,
 * climax@, density@...) are spread, as normalised entropy (0: every line in
 * the same bucket; 1: spread evenly over the buckets that exist).
 *
 * Headless and pure. Works on any line: generated, played or from a tune.
 */
import type { MelodyNote } from "@enkerli/arrange";
import { defaultMelodyWeights } from "./generate.js";

export interface LineSignature {
  intervals: Set<string>;
  rhythm: Set<string>;
  contour: Set<string>;
}

export interface LineSimilarity {
  intervals: number;
  rhythm: number;
  contour: number;
  /** Mean of the three. */
  overall: number;
}

const ngrams = (xs: readonly (string | number)[], n: number): Set<string> => {
  const out = new Set<string>();
  for (let i = 0; i + n <= xs.length; i++) out.add(xs.slice(i, i + n).join(","));
  return out;
};

const jaccard = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => {
  if (!a.size && !b.size) return 1;
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  return shared / (a.size + b.size - shared);
};

/** The n-gram sets of one line. Notes must be in time order. */
export function lineSignature(notes: readonly MelodyNote[], opts: { ticksPerBeat?: number } = {}): LineSignature {
  const unit = (opts.ticksPerBeat ?? 480) / 12;
  const iv: number[] = [], ioi: number[] = [], pc: string[] = [];
  for (let i = 1; i < notes.length; i++) {
    const d = notes[i]!.pitch - notes[i - 1]!.pitch;
    iv.push(d);
    pc.push(d > 0 ? "u" : d < 0 ? "d" : "r");
    ioi.push(Math.round((notes[i]!.startTick - notes[i - 1]!.startTick) / unit));
  }
  return { intervals: ngrams(iv, 3), rhythm: ngrams(ioi, 3), contour: ngrams(pc, 4) };
}

/** How alike two lines are, 0 (nothing shared) to 1 (the same n-grams). */
export function lineSimilarity(a: LineSignature, b: LineSignature): LineSimilarity {
  const intervals = jaccard(a.intervals, b.intervals);
  const rhythm = jaccard(a.rhythm, b.rhythm);
  const contour = jaccard(a.contour, b.contour);
  return { intervals, rhythm, contour, overall: (intervals + rhythm + contour) / 3 };
}

/** Bucket groups whose spread `sameness` reports (the prefix before "@"). */
export const BUCKET_GROUPS = ["contour", "climax", "density", "sync", "span", "steps", "cadence", "form"] as const;

export interface SamenessReport {
  lines: number;
  /** Mean similarity over every pair of lines. */
  similarity: LineSimilarity;
  /** Share of pairs whose overall similarity is at least 0.5: near-twins. */
  nearTwins: number;
  /** The interval trigram found in the most lines, and the share of lines that have it. */
  commonMotif: { gram: string; share: number };
  /** The rhythm trigram found in the most lines, and the share of lines that have it. */
  commonRhythm: { gram: string; share: number };
  /** Per bucket group, normalised entropy over the lines that carry features (0: all alike). */
  spread: Record<string, number>;
  /** Per bucket group, the bucket most lines fall in and the share that do. */
  dominant: Record<string, { bucket: string; share: number }>;
  /** The contour 4-gram found in the most lines, and the share of lines that have it. */
  commonContour: { gram: string; share: number };
}

const mostShared = (sets: readonly ReadonlySet<string>[]): { gram: string; share: number } => {
  const count = new Map<string, number>();
  for (const s of sets) for (const g of s) count.set(g, (count.get(g) ?? 0) + 1);
  let gram = "", n = 0;
  for (const [g, c] of count) if (c > n || (c === n && g < gram)) { gram = g; n = c; }
  return { gram, share: sets.length ? n / sets.length : 0 };
};

/** Spread of one bucket group: the observed distribution's entropy over the log of
 *  how many buckets the group has (the default taste's, plus any others seen). */
function spreadOf(group: string, features: readonly Record<string, number>[]):
  { spread: number; bucket: string; share: number } | undefined {
  const names = new Set(Object.keys(defaultMelodyWeights()).filter((k) => k.startsWith(`${group}@`)));
  for (const f of features) for (const k in f) if (k.startsWith(`${group}@`)) names.add(k);
  if (names.size < 2) return undefined;
  const count = new Map<string, number>();
  let total = 0;
  for (const f of features) for (const k of names) if (f[k]) { count.set(k, (count.get(k) ?? 0) + 1); total++; }
  if (!total) return undefined;
  let h = 0, bucket = "", most = 0;
  for (const [k, c] of count) {
    const p = c / total;
    h -= p * Math.log(p);
    if (c > most) { most = c; bucket = k.slice(group.length + 1); }
  }
  return { spread: h / Math.log(names.size), bucket, share: most / total };
}

/** How alike a set of lines is. Pass `features` (from melodyFeatures or a
 *  GeneratedMelody) to get the bucket spread too; without them, `spread` is empty. */
export function sameness(
  lines: readonly { notes: readonly MelodyNote[]; features?: Record<string, number> }[],
  opts: { ticksPerBeat?: number } = {},
): SamenessReport {
  const sigs = lines.map((l) => lineSignature(l.notes, opts));
  const sum = { intervals: 0, rhythm: 0, contour: 0, overall: 0 };
  let pairs = 0, twins = 0;
  for (let i = 0; i < sigs.length; i++) {
    for (let j = i + 1; j < sigs.length; j++) {
      const s = lineSimilarity(sigs[i]!, sigs[j]!);
      sum.intervals += s.intervals; sum.rhythm += s.rhythm; sum.contour += s.contour; sum.overall += s.overall;
      if (s.overall >= 0.5) twins++;
      pairs++;
    }
  }
  const mean = (x: number) => (pairs ? x / pairs : 0);
  const feats = lines.flatMap((l) => (l.features ? [l.features] : []));
  const spread: Record<string, number> = {};
  const dominant: Record<string, { bucket: string; share: number }> = {};
  for (const g of BUCKET_GROUPS) {
    const s = spreadOf(g, feats);
    if (s === undefined) continue;
    spread[g] = s.spread;
    dominant[g] = { bucket: s.bucket, share: s.share };
  }
  return {
    lines: lines.length,
    similarity: { intervals: mean(sum.intervals), rhythm: mean(sum.rhythm), contour: mean(sum.contour), overall: mean(sum.overall) },
    nearTwins: mean(twins),
    commonMotif: mostShared(sigs.map((s) => s.intervals)),
    commonRhythm: mostShared(sigs.map((s) => s.rhythm)),
    commonContour: mostShared(sigs.map((s) => s.contour)),
    spread,
    dominant,
  };
}
