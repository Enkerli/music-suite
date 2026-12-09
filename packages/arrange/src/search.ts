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
import { TECHNIQUES, chordRoles, leadingTonePc } from "./candidates.js";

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
  "satb-root": [0, 0, 0],
  "satb-inv1": [0.3, 0.3, 0.3],
  "satb-inv2": [1.2, 1.5, 1.8],
  "satb-inv3": [0.6, 0.6, 0.6],
  "satb-passing": [0.1, 0.5, 1.5],
  "soli-passing": [0.1, 0.5, 1.5],
  // Spices (spices.ts) set their own; these only matter if one is offered without its spice's weights.
  augmented: [1, 1, 1],
  fifths: [1, 1, 1],
  "upper-triad": [1, 1, 1],
  pedal: [1, 1, 1],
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
    clash: 1,        // a minor ninth against a melody note that passes over the chord
    omit5: 0.5,      // SATB: a chord without its fifth
    double3: 0.6,    // SATB: the third doubled
    topSecond: 1,    // SATB: the alto a half step under the soprano
    par58: 5,        // SATB: parallel fifths or octaves between any two voices
    hidden58: 1,     // SATB: the outer voices moving the same way into a fifth or octave, the soprano leaping
    overlap: 1.5,    // SATB: a voice moving past where the voice next to it just was
    leadingTone: 2,  // SATB: a leading tone not rising to the next root (half as much in an inner voice)
    seventhRes: 2,   // SATB: a chordal seventh not falling by step
    innerLeap: 0.5,  // SATB: an inner voice leaping more than a fourth
    awkward: 1,      // SATB: a tritone or augmented second leap in one voice
    bassMotion: 0.03,// SATB: per semitone the bass moves
    outerSimilar: 0.2, // SATB: soprano and bass moving the same way
    moveOnPassing: 0.4, // SATB: a lower voice moving under a soprano passing note (it moves with the chord tones)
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
  t.startsWith("approach-") || t === "bb-passing" || t === "bb-dominant" || t === "soli-passing" ? "approach" : t.startsWith("bb-") ? "bb" : t;

/**
 * The shape controls' features of a move (docs/ARRANGING_SPEC.md §2): for the parts under the lead,
 * `withLead` counts those moving the same way as the lead (homophony), `held` those staying on their
 * note (held, tied when the arrangement ties). Neither has a weight unless a control gives it one.
 */
export function shapeTransition(a: Candidate, b: Candidate, lead = 0): Record<string, number> {
  const f: Record<string, number> = {};
  const la = a.notes[lead], lb = b.notes[lead];
  const dl = la != null && lb != null ? Math.sign(lb - la) : 0;
  let withLead = 0, held = 0;
  for (let i = 0; i < a.notes.length; i++) {
    if (i === lead) continue;
    const x = a.notes[i], y = b.notes[i];
    if (x == null || y == null) continue;
    if (x === y) held++;
    else if (dl !== 0 && Math.sign(y - x) === dl) withLead++;
  }
  if (withLead) f.withLead = withLead;
  if (held) f.held = held;
  return f;
}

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
  const f: Record<string, number> = { motion, leap, divisi, parallel, switch: sw };
  // Plain harmony: a part that moves under a passing lead (it should hold the chord).
  if (b.technique === "soli-passing") {
    let moved = 0;
    for (let i = 0; i < n; i++) if (i !== lead && a.notes[i] !== b.notes[i]) moved++;
    if (moved) f.moveOnPassing = moved;
  }
  return f;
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

/** Features of moving from one SATB chord to the next: chorale voice leading. */
export function satbTransition(a: Candidate, b: Candidate): Record<string, number> {
  const f: Record<string, number> = { motion: 0, par58: 0, hidden58: 0, overlap: 0, leadingTone: 0, seventhRes: 0, innerLeap: 0, awkward: 0, bassMotion: 0, outerSimilar: 0 };
  const n = a.notes.length;
  const x = a.notes as number[], y = b.notes as number[];
  if (x.some((v) => v == null) || y.some((v) => v == null)) return f;
  for (let i = 0; i < n; i++) {
    const d = y[i]! - x[i]!;
    if (i === n - 1) f.bassMotion! += Math.abs(d);
    else if (i > 0) f.motion! += Math.abs(d);
    if (i > 0 && i < n - 1 && Math.abs(d) > 5) f.innerLeap!++;
    if (i > 0 && (Math.abs(d) === 6 || (Math.abs(d) === 3 && augmentedSecond(x[i]!, y[i]!, a, b)))) f.awkward!++;
    // Overlap: moving above where the voice above just was, or below the voice below.
    if (i > 0 && y[i]! > x[i - 1]!) f.overlap!++;
    if (i < n - 1 && y[i]! < x[i + 1]!) f.overlap!++;
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const di = y[i]! - x[i]!, dj = y[j]! - x[j]!;
      if (di === 0 || dj === 0 || Math.sign(di) !== Math.sign(dj)) continue;
      const before = (((x[i]! - x[j]!) % 12) + 12) % 12, after = (((y[i]! - y[j]!) % 12) + 12) % 12;
      if ((after === 0 || after === 7) && before === after) f.par58!++;
      else if (i === 0 && j === n - 1 && (after === 0 || after === 7) && Math.abs(di) > 2) f.hidden58!++;
    }
  }
  if (b.technique === "satb-passing") for (let i = 1; i < n; i++) if (y[i] !== x[i]) f.moveOnPassing = (f.moveOnPassing ?? 0) + 1;
  const ds = y[0]! - x[0]!, db = y[n - 1]! - x[n - 1]!;
  if (ds !== 0 && db !== 0 && Math.sign(ds) === Math.sign(db)) f.outerSimilar!++;
  // Resolutions, when the chord changes.
  if (a.chord && b.chord && (a.chord.rootPc !== b.chord.rootPc || a.chord.symbol !== b.chord.symbol)) {
    const lt = leadingTonePc(a.chord, b.chord);
    const sev = chordRoles(a.chord).seventh;
    const nextPcs = b.chord.pcs.map((p) => ((p % 12) + 12) % 12);
    for (let i = 1; i < n; i++) { // the soprano is the melody: it goes where it goes
      const pc = ((x[i]! % 12) + 12) % 12, d = y[i]! - x[i]!;
      if (lt !== null && pc === lt && (((b.chord.rootPc - lt) % 12) + 12) % 12 === 1 && d !== 1) {
        f.leadingTone! += i === n - 1 ? 1 : 0.5;
      }
      if (sev !== null && pc === sev && !(d === -1 || d === -2) && !(d === 0 && nextPcs.includes(pc))) f.seventhRes!++;
    }
  }
  return f;
}

/** A three-semitone move between two scale steps a second apart (an augmented second), judged by note names' letters. */
function augmentedSecond(from: number, to: number, a: Candidate, b: Candidate): boolean {
  // Without spelled notes, flag the classic case: the raised leading tone and the sixth below it in minor.
  const chordsMinorish = [a.chord, b.chord].some((c) => c && (((chordRoles(c).third - chordRoles(c).root) % 12) + 12) % 12 === 3);
  const lo = Math.min(from, to), hi = Math.max(from, to);
  return chordsMinorish && [a.chord, b.chord].some((c) => {
    if (!c) return false;
    const lt = leadingTonePc(c);
    return lt !== null && ((hi % 12) + 12) % 12 === lt && hi - lo === 3;
  });
}

export type Transition = (a: Candidate, b: Candidate, lead: number) => Record<string, number>;

/** Viterbi over the candidates of every note. */
export function search(cands: Candidate[][], w: Weights, lead = 0, trans: Transition = transitionFeatures): SearchResult {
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
        const v = alpha[i - 1]![ai]! + dot(w, trans(a, b, lead));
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
        const v = dot(w, trans(a, b, lead)) + node[i + 1]![bi]! + beta[i + 1]![bi]!;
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
export function pathFeatures(cands: Candidate[][], path: number[], lead = 0, trans: Transition = transitionFeatures): Record<string, number> {
  const acc: Record<string, number> = {};
  path.forEach((ci, i) => {
    const c = cands[i]![ci]!;
    addInto(acc, c.features);
    if (i > 0) addInto(acc, trans(cands[i - 1]![path[i - 1]!]!, c, lead));
  });
  return acc;
}
