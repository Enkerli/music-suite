/**
 * Learning from choices (docs/ARRANGE.md §9, §15): you hear two or three
 * versions, you pick one, and the weights move toward what you picked.
 *
 * Generic on purpose: anything whose cost is a weighted sum of named
 * features (the arranger, the melody generator) can use it. A choice of
 * version c over versions r1, r2… is a set of pairwise preferences; each is
 * one step of a logistic (Bradley–Terry) model:
 *
 *   P(c preferred over r) = σ(cost(r) − cost(c)),   cost = Σ w·F
 *
 * and gradient ascent on log P raises the weights of what r has more of
 * (making it costlier) and lowers those c has more of. Feature differences
 * are scaled to [−1, 1] per feature, so a feature counted in semitones
 * (motion) doesn't drown one counted in notes (a technique).
 *
 * Plain arithmetic, no network, no randomness: the model is a JSON file the
 * person keeps.
 */

export const PREFERENCE_MODEL_V = 1;

export interface PreferenceModel {
  v: number;
  /** What the weights steer ("arrange", "melody"…). */
  kind: string;
  /** Learned weights; missing keys fall back to the engine's defaults. */
  weights: Record<string, number>;
  /** How many choices it has learned from. */
  choices: number;
  /** The most recent choices (feature totals), newest last, for review or a re-fit. */
  history: { chosen: Record<string, number>; rejected: Record<string, number>[] }[];
}

const HISTORY_MAX = 200;
const W_MIN = -2;
const W_MAX = 20;

export function createPreferenceModel(kind: string, weights: Record<string, number> = {}): PreferenceModel {
  return { v: PREFERENCE_MODEL_V, kind, weights: { ...weights }, choices: 0, history: [] };
}

const sigma = (x: number) => 1 / (1 + Math.exp(-x));

function cost(w: Record<string, number>, base: Record<string, number>, f: Record<string, number>): number {
  let s = 0;
  for (const k in f) s += (w[k] ?? base[k] ?? 0) * f[k]!;
  return s;
}

/**
 * Learn from one choice: `chosen` was preferred over each of `rejected`
 * (feature totals of whole versions). `base` gives the starting weight of a
 * feature the model hasn't touched yet. Returns a new model.
 */
export function recordChoice(
  model: PreferenceModel,
  chosen: Record<string, number>,
  rejected: Record<string, number>[],
  opts: { base?: Record<string, number>; rate?: number } = {},
): PreferenceModel {
  const base = opts.base ?? {};
  const rate = opts.rate ?? 0.15;
  const w = { ...model.weights };
  for (const r of rejected) {
    const p = sigma(cost(w, base, r) - cost(w, base, chosen));
    const g = 1 - p; // how surprised the model was by this choice
    for (const k of new Set([...Object.keys(r), ...Object.keys(chosen)])) {
      const a = r[k] ?? 0, b = chosen[k] ?? 0;
      if (a === b) continue;
      const d = (a - b) / Math.max(1, Math.abs(a) + Math.abs(b));
      const cur = w[k] ?? base[k] ?? 0;
      w[k] = Math.min(W_MAX, Math.max(W_MIN, cur + rate * g * d));
    }
  }
  const history = [...model.history, { chosen, rejected }].slice(-HISTORY_MAX);
  return { ...model, weights: w, choices: model.choices + 1, history };
}

/** The weights to use: the engine's defaults, overridden by what was learned. */
export function effectiveWeights(model: PreferenceModel | undefined, base: Record<string, number>): Record<string, number> {
  return { ...base, ...(model?.weights ?? {}) };
}

export function serializePreferenceModel(m: PreferenceModel): string {
  return JSON.stringify(m, null, 1) + "\n";
}

export function parsePreferenceModel(json: string, kind?: string): PreferenceModel {
  const x = JSON.parse(json) as Partial<PreferenceModel>;
  if (typeof x !== "object" || x === null) throw new Error("preference model: not an object");
  if (x.v !== PREFERENCE_MODEL_V) throw new Error(`preference model: version ${String(x.v)}, expected ${PREFERENCE_MODEL_V}`);
  if (kind && x.kind !== kind) throw new Error(`preference model: made for "${String(x.kind)}", not "${kind}"`);
  if (typeof x.weights !== "object" || x.weights === null) throw new Error("preference model: no weights");
  for (const [k, v] of Object.entries(x.weights))
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`preference model: weight ${k} is not a number`);
  return {
    v: PREFERENCE_MODEL_V, kind: String(x.kind), weights: x.weights as Record<string, number>,
    choices: Number(x.choices ?? 0), history: Array.isArray(x.history) ? x.history : [],
  };
}

/** Small seeded generator (mulberry32), for versions that differ reproducibly. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A seed for one try of a batch: the batch's seed and the try's number mixed, so each version can be made
 * again on its own (the same jitter, whatever the other versions did, docs/CONSORT_DESIGN_ANSWERS.md §2).
 */
export function trySeed(seed: number, k: number): number {
  let h = (seed >>> 0) ^ Math.imul(k + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Weights jittered multiplicatively (log-normal, spread `amount`): a different but related taste. */
export function jitter(w: Record<string, number>, rand: () => number, amount = 0.6): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k in w) {
    // Box-Muller for a normal deviate.
    const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    out[k] = w[k]! * Math.exp(amount * z) + (w[k] === 0 ? amount * 0.5 * z : 0);
  }
  return out;
}
