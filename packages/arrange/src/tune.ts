/**
 * Adaptive tuning (docs/CONSORT_TUNING.md): voices that tune to one another, as singers do,
 * rather than to a fixed scale. A pure step on the written parts: cents per note, which the
 * performance rides on its pitch bends (per channel in a section, per note in MPE).
 *
 * Where @enkerli/theory's `tuneNotes` reads chord symbols and lets the pitch level drift from
 * chord to chord, this listens to what sounds: at each onset, the notes sounding together are read
 * as harmonics of one fundamental (theory's `readChord`), and the notes that start there move toward
 * that reading, by least squares, against three pulls:
 *
 * - the notes already sounding (held) don't move: the new ones tune to them;
 * - one voice, the reference (the lead or the bass), sings its own melodic pitch, so the tonic
 *   doesn't wander: it is re-anchored at every one of its notes, never inherited;
 * - every other voice is drawn very slightly to its melodic pitch, so a chord with nothing held
 *   and no reference in it keeps its level.
 *
 * The melodic pitch is equal temperament, or a learned scale (cents per degree above a tonic,
 * such as a singer's) blended in. Short notes off the strong beats are left at their melodic pitch:
 * passing notes aren't tuned, and nothing is tuned to them.
 */

import { readChord } from "@enkerli/theory";
import type { PerformNote } from "./perform.js";

/** A learned melodic tuning: cents above the tonic for each of the 12 semitones (index 0 the tonic). */
export interface TuningProfile {
  tonicPc: number;
  degreeCents: readonly number[];
}

export interface AdaptiveTuningOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  bpm?: number;
  /** The voice that holds its melodic pitch: the lead (default) or the bass (the lowest part). */
  reference?: "lead" | "bass";
  /** 0-1: how far notes move toward the just reading (default 1). */
  pull?: number;
  /** "harmonic": a dominant seventh's seventh is the root's 7th harmonic (7:4, barbershop). "free": the simplest reading. */
  sevenths?: "harmonic" | "free";
  /** Seconds: shorter notes off the strong beats are passing notes, left at their melodic pitch (default 0.2). */
  minSeconds?: number;
  /** Largest move from the melodic pitch, in cents (default 40). */
  maxCents?: number;
  /** A learned melodic tuning, blended in by `learned`. */
  profile?: TuningProfile | null;
  /** 0-1: how much of the profile (default 1 when there is one). */
  learned?: number;
}

export const DEFAULT_TUNING = Object.freeze({
  reference: "lead" as const, pull: 1, sevenths: "harmonic" as const, minSeconds: 0.2, maxCents: 40, glideMs: 90,
});

/** How strongly a free note is held to its melodic pitch (a vertical pair weighs 1): just enough to
 *  set the level of a chord with nothing held and no reference in it. */
const PIN = 0.001;

export interface TuningResult {
  /** Per part, per note (in each line's time order): cents from equal temperament where the note settles. */
  cents: number[][];
  /** Per part, per note: its melodic pitch (equal temperament, or the learned scale), where it starts. */
  melodic: number[][];
  /** The part held as the reference. */
  reference: number;
}

const mod12 = (x: number) => ((x % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** A note's melodic pitch: its degree's learned cents (less equal temperament's), blended in. */
export function melodicCents(pitch: number, profile: TuningProfile | null | undefined, learned = 1): number {
  if (!profile || !(learned > 0)) return 0;
  const d = mod12(pitch - profile.tonicPc);
  return learned * ((profile.degreeCents[d] ?? d * 100) - d * 100);
}

/**
 * The just reading of what sounds: each pitch class's offset from equal temperament, its level
 * arbitrary (only differences matter). A dominant seventh (a root with its major third and minor
 * seventh) is 4:5:6:7 when `sevenths` is "harmonic"; anything else is read the simplest way.
 */
export function justOffsets(pcs: readonly number[], bassPc: number, sevenths: "harmonic" | "free" = "harmonic"): Record<number, number> {
  const set = [...new Set(pcs.map(mod12))];
  if (sevenths === "harmonic") {
    const dom = set.find((r) => set.includes(mod12(r + 4)) && set.includes(mod12(r + 10)));
    if (dom !== undefined) return readChord(dom, set, null, { harmonicSeventh: "dominant" }).offsets;
  }
  return readChord(mod12(bassPc), set, null, { harmonicSeventh: "none" }).offsets;
}

/** Solve a small symmetric system A x = b (Gaussian elimination with partial pivoting). */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const d = M[c]![c]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / d;
      if (f) for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

/** Is a tick on a beat (the bar's downbeat or any other)? */
const onBeat = (tick: number, tpb: number) => ((tick % tpb) + tpb) % tpb === 0;

/**
 * Cents for every note of the parts (lines: no two notes at once in a part), each from equal
 * temperament. `leadIndex` names the part with the melody.
 */
export function adaptiveTuning(
  lines: readonly (readonly PerformNote[])[], leadIndex: number, options: AdaptiveTuningOptions = {},
): TuningResult {
  const tpb = options.ticksPerBeat ?? 480;
  const bpm = options.bpm ?? 120;
  const o = { ...DEFAULT_TUNING, ...options };
  const learned = options.learned ?? 1;
  const secPerTick = 60 / bpm / tpb;
  const sorted = lines.map((l) => [...l].sort((a, b) => a.startTick - b.startTick));
  const melodic = sorted.map((l) => l.map((n) => melodicCents(n.pitch, o.profile, learned)));
  const cents: (number | undefined)[][] = sorted.map((l) => l.map(() => undefined));

  const meanPitch = (l: readonly PerformNote[]) => (l.length ? l.reduce((s, n) => s + n.pitch, 0) / l.length : Infinity);
  const reference = o.reference === "bass"
    ? sorted.reduce((lo, l, i) => (meanPitch(l) < meanPitch(sorted[lo]!) ? i : lo), 0)
    : clamp(leadIndex, 0, Math.max(0, sorted.length - 1));

  // A passing note: short and off the beat. It keeps its melodic pitch and nothing tunes to it.
  const strong = sorted.map((l) => l.map((n) => n.durationTicks * secPerTick >= o.minSeconds || onBeat(n.startTick, tpb)));

  const onsets = [...new Set(sorted.flat().map((n) => n.startTick))].sort((a, b) => a - b);
  const cursor = sorted.map(() => 0);
  for (const t of onsets) {
    // What sounds at t: per part, the note covering t (a line has at most one).
    const sounding: { p: number; i: number; n: PerformNote; fresh: boolean }[] = [];
    sorted.forEach((l, p) => {
      while (cursor[p]! < l.length && l[cursor[p]!]!.startTick + l[cursor[p]!]!.durationTicks <= t) cursor[p]!++;
      const i = cursor[p]!;
      const n = l[i];
      if (n && n.startTick <= t) sounding.push({ p, i, n, fresh: n.startTick === t });
    });
    const fresh = sounding.filter((s) => s.fresh);
    if (!fresh.length) continue;
    const voices = sounding.filter((s) => strong[s.p]![s.i]!);
    for (const s of fresh) if (!strong[s.p]![s.i]!) cents[s.p]![s.i] = melodic[s.p]![s.i]!;
    // The reference sings its melodic pitch: from here it counts as held.
    for (const s of voices) if (s.fresh && s.p === reference) cents[s.p]![s.i] = melodic[s.p]![s.i]!;
    const free = voices.filter((s) => s.fresh && s.p !== reference);
    if (!free.length) continue;
    if (new Set(voices.map((s) => mod12(s.n.pitch))).size < 2) {
      for (const s of free) cents[s.p]![s.i] = melodic[s.p]![s.i]!;
      continue;
    }
    const bass = voices.reduce((lo, s) => (s.n.pitch < lo.n.pitch ? s : lo));
    const just = justOffsets(voices.map((s) => s.n.pitch), bass.n.pitch, o.sevenths);
    const off = (s: { n: PerformNote }) => just[mod12(s.n.pitch)]!;

    // Least squares over the fresh notes: each pair's difference toward the just one (weight 1),
    // the held notes fixed, each fresh note pinned to its melodic pitch.
    const k = free.length;
    const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const b = new Array<number>(k).fill(0);
    free.forEach((s, a) => {
      const pin = PIN;
      A[a]![a]! += pin;
      b[a]! += pin * melodic[s.p]![s.i]!;
      for (const u of voices) {
        if (u === s) continue;
        const want = off(s) - off(u); // x_s - x_u should be this
        A[a]![a]! += 1;
        const j = free.indexOf(u);
        if (j >= 0) { A[a]![j]! -= 1; b[a]! += want; }
        else b[a]! += want + cents[u.p]![u.i]!;
      }
    });
    const x = solve(A, b);
    free.forEach((s, a) => {
      const m = melodic[s.p]![s.i]!;
      cents[s.p]![s.i] = m + clamp(o.pull * (x[a]! - m), -o.maxCents, o.maxCents);
    });
  }
  return { cents: cents.map((l, p) => l.map((c, i) => c ?? melodic[p]![i]!)), melodic, reference };
}

/**
 * A note's tuning as a curve, sampled every `stepSeconds` from its start: it starts at its melodic
 * pitch and settles where the chord wants it over `glideSeconds` (a smooth step), as a singer
 * lands a note and then leans into the chord. 0 glide: at once.
 */
export function tuningCurve(from: number, to: number, seconds: number, stepSeconds: number, glideSeconds: number): number[] {
  const steps = Math.max(1, Math.ceil(seconds / stepSeconds));
  return Array.from({ length: steps + 1 }, (_, k) => {
    if (!(glideSeconds > 0)) return to;
    const x = clamp(Math.min(seconds, k * stepSeconds) / glideSeconds, 0, 1);
    return from + (to - from) * x * x * (3 - 2 * x);
  });
}
