/**
 * The whole-phrase search (docs/ARRANGE.md §7): every melody note has its
 * candidates; the cost of a path is the weighted sum of the candidates'
 * features plus the features of each transition; a Viterbi pass finds the
 * cheapest path. A backward pass gives, for every candidate, the cost of the
 * best path through it, which is what the trace's "runner-up" is.
 *
 * Costs are linear in the features (cost = Σ weight × feature) so a model
 * can learn the weights from your choices (§9, model.ts).
 */

import type { Candidate, Technique } from "./candidates.js";
import { TECHNIQUES } from "./candidates.js";

export type Weights = Record<string, number>;

/** Default technique costs by note length: [short, mid, long]. Lower is preferred. */
const TECH_COST: Record<Technique, [number, number, number]> = {
  close: [0.3, 0.6, 1.2],
  drop2: [0.2, 0, 0.4],
  drop3: [0.6, 0.4, 0.6],
  drop24: [1.0, 0.5, 0.3],
  five: [1.0, 0.6, 0.1],
  spread: [2.0, 1.0, 0],
  quartal: [1.0, 0.8, 0.6],
  four: [0.9, 1.0, 1.5],
  trio: [0.8, 1.0, 1.4],
  unison: [1.2, 2.0, 3.0],
  "approach-chromatic": [0.2, 0.4, 1.0],
  "approach-diatonic": [0.3, 0.4, 1.0],
  "approach-dominant": [0.5, 0.4, 0.6],
  "approach-diminished": [0.4, 0.5, 0.8],
  "bb-root": [0, 0, 0],
  "bb-fifth": [0.3, 0.3, 0.4],
  "bb-passing": [0.1, 0.5, 1.5],
  "bb-dominant": [0.4, 0.4, 0.5],
};

/** The starting weights: a plain, sensible soli. Your choices move them (model.ts). */
export function defaultWeights(): Weights {
  const w: Weights = {
    range: 0.5,      // per semitone outside a part's comfortable range
    crowd: 3,        // spectral crowding (theory's crowding cost)
    rests: 0.6,      // per resting part
    flat9: 0.3,      // a dominant's own b9 against the root
    motion: 0.08,    // per semitone of movement in the parts under the lead
    leap: 0.5,       // per part under the lead leaping more than a fifth
    switch: 0.6,     // changing block technique from one note to the next
    divisi: 0.4,     // per part entering or leaving
    parallel: 0.5,   // per pair of upper parts in moving parallel octaves
    ring: 1.2,       // barbershop: distance of the upper notes from the bass's harmonics
    double5: 0.4,    // barbershop: a triad doubling its fifth instead of its root
    bariAbove: 0.1,  // barbershop: the baritone over the lead
    gap: 0.3,        // barbershop: semitones of spacing wider than the style's usual
  };
  for (const t of TECHNIQUES) {
    const [s, m, l] = TECH_COST[t];
    w[`tech:${t}@short`] = s;
    w[`tech:${t}@mid`] = m;
    w[`tech:${t}@long`] = l;
  }
  return w;
}

const family = (t: Technique) =>
  t.startsWith("approach-") || t === "bb-passing" || t === "bb-dominant" ? "approach" : t.startsWith("bb-") ? "bb" : t;

/** Features of moving from one candidate to the next. `lead` is the melody part's index. */
export function transitionFeatures(a: Candidate, b: Candidate, lead = 0): Record<string, number> {
  let motion = 0, leap = 0, divisi = 0, parallel = 0;
  const n = a.notes.length;
  for (let i = 0; i < n; i++) {
    if (i === lead) continue;
    const x = a.notes[i], y = b.notes[i];
    if ((x === null) !== (y === null)) divisi++;
    if (x != null && y != null) {
      const d = Math.abs(y - x);
      motion += d;
      if (d > 7) leap++;
    }
  }
  // Parallel octaves between two upper parts (the bass, last, is left out:
  // a root bass doubling an upper root is the normal soli sound).
  if (!(a.technique === "unison" && b.technique === "unison")) {
    for (let i = 0; i < n - 1; i++)
      for (let j = i + 1; j < n - 1; j++) {
        const a1 = a.notes[i], a2 = a.notes[j], b1 = b.notes[i], b2 = b.notes[j];
        if (a1 == null || a2 == null || b1 == null || b2 == null) continue;
        if (a1 === b1) continue;
        if ((a1 - a2) % 12 === 0 && (b1 - b2) % 12 === 0 && a1 !== a2) parallel++;
      }
  }
  const fa = family(a.technique), fb = family(b.technique);
  const sw = fa !== "approach" && fb !== "approach" && fa !== fb ? 1 : 0;
  return { motion, leap, divisi, parallel, switch: sw };
}

export function dot(w: Weights, f: Record<string, number>): number {
  let s = 0;
  for (const k in f) s += (w[k] ?? 0) * f[k]!;
  return s;
}

export function addInto(acc: Record<string, number>, f: Record<string, number>, scale = 1): void {
  for (const k in f) acc[k] = (acc[k] ?? 0) + f[k]! * scale;
}

export interface SearchResult {
  /** Index of the chosen candidate per note. */
  path: number[];
  cost: number;
  /** Best total cost through each candidate (forward + backward). */
  through: number[][];
}

/** Viterbi over the candidates of every note. */
export function search(cands: Candidate[][], w: Weights, lead = 0): SearchResult {
  const N = cands.length;
  if (!N) return { path: [], cost: 0, through: [] };
  const node = cands.map((cs) => cs.map((c) => dot(w, c.features)));
  const alpha: number[][] = [node[0]!.slice()];
  const back: number[][] = [node[0]!.map(() => -1)];
  for (let i = 1; i < N; i++) {
    const row: number[] = [], bk: number[] = [];
    cands[i]!.forEach((b, bi) => {
      let best = Infinity, arg = 0;
      cands[i - 1]!.forEach((a, ai) => {
        const v = alpha[i - 1]![ai]! + dot(w, transitionFeatures(a, b, lead));
        if (v < best) { best = v; arg = ai; }
      });
      row.push(best + node[i]![bi]!);
      bk.push(arg);
    });
    alpha.push(row);
    back.push(bk);
  }
  const beta: number[][] = new Array(N);
  beta[N - 1] = cands[N - 1]!.map(() => 0);
  for (let i = N - 2; i >= 0; i--) {
    beta[i] = cands[i]!.map((a) => {
      let best = Infinity;
      cands[i + 1]!.forEach((b, bi) => {
        const v = dot(w, transitionFeatures(a, b, lead)) + node[i + 1]![bi]! + beta[i + 1]![bi]!;
        if (v < best) best = v;
      });
      return best;
    });
  }
  const last = alpha[N - 1]!;
  let end = 0;
  last.forEach((v, i) => { if (v < last[end]!) end = i; });
  const path = new Array<number>(N);
  path[N - 1] = end;
  for (let i = N - 1; i > 0; i--) path[i - 1] = back[i]![path[i]!]!;
  const through = alpha.map((row, i) => row.map((v, ci) => v + beta[i]![ci]!));
  return { path, cost: last[end]!, through };
}

/** Feature totals of a whole path: what a learner compares between versions. */
export function pathFeatures(cands: Candidate[][], path: number[], lead = 0): Record<string, number> {
  const acc: Record<string, number> = {};
  path.forEach((ci, i) => {
    const c = cands[i]![ci]!;
    addInto(acc, c.features);
    if (i > 0) addInto(acc, transitionFeatures(cands[i - 1]![path[i - 1]!]!, c, lead));
  });
  return acc;
}
