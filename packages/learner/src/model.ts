/**
 * The model: everything the learner keeps from what it heard.
 *
 *   cells        the bar-long gestures themselves (cells.ts), weighted
 *   transitions  which cell followed which, inside multi-bar clips
 *   steps        per-step averages (how often a step sounds, how loud, how
 *                early or late): the material VARIATION recombines from
 *   register     where the playing sat, so replays sit there too
 *
 * Learning is a fold: `observe()` one clip at a time, in any order, from any
 * source (a file, a corpus, the next bar of a live stream). That is what lets
 * a plugin keep listening and keep learning without a second code path.
 *
 * PRIVACY — read before sharing a model. Cells are the source's gestures with
 * the harmony abstracted out: close enough to the clips that a model learned
 * from a commercial pack should stay on your machine, like the corpus itself
 * (INTENT D7). `localOnly` says so in the file.
 */

import { clipToCells, cellRhythm, detectGrid, MODEL_TPB, type Cell, type Grid } from "./cells.js";
import type { Clip, Meter, Mode } from "./types.js";

export const MODEL_KIND = "enkerli.learner";
export const MODEL_V = 1;

export interface StepStats {
  /** Fraction of observed bars with a hit on this step. */
  onset: number;
  velMean: number;
  velSd: number;
  microMean: number;
  microSd: number;
  /** Mean number of tones in a hit on this step. */
  size: number;
}

export interface LearnerModel {
  kind: typeof MODEL_KIND;
  v: typeof MODEL_V;
  id: string;
  mode: Mode;
  ticksPerBeat: number;
  meter: Meter;
  grid: Grid;
  stepsPerBar: number;
  cells: (Cell & { weight: number })[];
  /** transitions[from][to] = count, cell indices. */
  transitions: Record<string, Record<string, number>>;
  steps: StepStats[];
  register: { low: number; high: number; center: number; span: number };
  sources: { source: string; bars: number; chords: string; chordSource: string }[];
  localOnly: true;
  note: string;
}

export interface LearnOptions {
  id: string;
  mode: Mode;
  /** Force a grid instead of detecting it. */
  grid?: Grid;
}

/** Incremental learner. `observe` clips, then `model()` for a snapshot. */
export class Learner {
  private cells: (Cell & { weight: number })[] = [];
  private index = new Map<string, number>();
  private transitions: Record<string, Record<string, number>> = {};
  private sources: LearnerModel["sources"] = [];
  private meter: Meter | null = null;
  private grid: Grid | null;

  /** The last cell observed, so a live stream links bar to bar (`observe(clip, { continues: true })`). */
  private last: number | null = null;

  constructor(private readonly opts: LearnOptions) {
    this.grid = opts.grid ?? null;
  }

  /**
   * Carry on learning into a saved model (a plugin reopening its session).
   * Everything observe() needs is in the model itself.
   */
  static fromModel(m: LearnerModel): Learner {
    const l = new Learner({ id: m.id, mode: m.mode, grid: m.grid });
    l.meter = m.meter;
    l.cells = m.cells.map((c) => ({ ...c }));
    l.cells.forEach((c, i) => l.index.set(cellKey(c, m.stepsPerBar), i));
    l.transitions = JSON.parse(JSON.stringify(m.transitions)) as Learner["transitions"];
    l.sources = [...m.sources];
    return l;
  }

  /** Bars observed so far (cell weights). */
  get bars(): number {
    return this.cells.reduce((s, c) => s + c.weight, 0);
  }

  /**
   * Take in one clip. The first clip fixes the meter (and, unless forced, the
   * grid); a clip in another meter is refused by name rather than folded in
   * wrong — the same rule GloriArp applies to chords.
   */
  observe(clip: Clip, opts: { continues?: boolean } = {}): this {
    if (!this.meter) this.meter = clip.context.meter;
    else if (clip.context.meter.numerator !== this.meter.numerator || clip.context.meter.denominator !== this.meter.denominator)
      throw new Error(`learner: "${clip.source}" is in ${clip.context.meter.numerator}/${clip.context.meter.denominator}, `
        + `the model in ${this.meter.numerator}/${this.meter.denominator} — learn it into its own model`);
    if (!this.grid) this.grid = detectGrid([clip]);
    const cells = clipToCells(clip, { mode: this.opts.mode, grid: this.grid });
    const stepsPerBar = this.stepsPerBar();
    // A live stream arrives bar by bar: the bar that follows the last one
    // heard continues its phrase, so the transition between them counts.
    let prev: number | null = opts.continues ? this.last : null;
    for (const c of cells) {
      // Identical gestures (same rhythm, same functions, same velocities) are
      // one cell with more weight, not two copies. Funkastic repeats itself.
      const key = cellKey(c, stepsPerBar);
      let idx = this.index.get(key);
      if (idx === undefined) {
        idx = this.cells.length;
        this.cells.push({ ...c, weight: 0 });
        this.index.set(key, idx);
      }
      this.cells[idx]!.weight++;
      if (prev !== null) {
        const row = (this.transitions[prev] ??= {});
        row[idx] = (row[idx] ?? 0) + 1;
      }
      prev = idx;
    }
    this.last = prev;
    const chordNames = [...new Set(cells.flatMap((c) => c.chords))];
    // A live stream is one source, however many bars it brings.
    const tail = this.sources[this.sources.length - 1];
    if (opts.continues && tail && tail.source === clip.source) {
      tail.bars += cells.length;
      const names = new Set(tail.chords === "—" ? [] : tail.chords.split(" "));
      for (const c of chordNames) if (names.size < 24) names.add(c);
      tail.chords = [...names].join(" ") || "—";
      return this;
    }
    this.sources.push({
      source: clip.source, bars: cells.length,
      chords: chordNames.join(" ") || "—",
      chordSource: clip.context.chordSource ?? "none",
    });
    return this;
  }

  private stepsPerBar(): number {
    const m = this.meter ?? { numerator: 4, denominator: 4 };
    return Math.round(((m.numerator * 4) / m.denominator) * (this.grid ?? 4));
  }

  model(): LearnerModel {
    if (!this.cells.length) throw new Error("learner: nothing observed yet");
    const stepsPerBar = this.stepsPerBar();
    return {
      kind: MODEL_KIND,
      v: MODEL_V,
      id: this.opts.id,
      mode: this.opts.mode,
      ticksPerBeat: MODEL_TPB,
      meter: this.meter!,
      grid: this.grid!,
      stepsPerBar,
      cells: this.cells,
      transitions: this.transitions,
      steps: stepStats(this.cells, stepsPerBar),
      register: register(this.cells, this.opts.mode),
      sources: this.sources,
      localOnly: true,
      note: "Cells are the source's gestures with the harmony abstracted out. Keep this model with its corpus; do not publish it (INTENT D7).",
    };
  }
}

/** Learn a model from clips in one call. */
export function learn(clips: Clip[], opts: LearnOptions): LearnerModel {
  const l = new Learner({ ...opts, ...(opts.grid ? {} : { grid: detectGrid(clips) }) });
  for (const c of clips) l.observe(c);
  return l.model();
}

function cellKey(c: Cell, stepsPerBar: number): string {
  return cellRhythm(c, stepsPerBar) + "|" + c.hits.map((h) =>
    h.step + ":" + h.tones.map((t) => JSON.stringify(t.tone) + "@" + t.vel + "/" + Math.round(t.dur / 30)).join(",")).join(";");
}

function stepStats(cells: (Cell & { weight: number })[], stepsPerBar: number): StepStats[] {
  const totalBars = cells.reduce((s, c) => s + c.weight, 0);
  return Array.from({ length: stepsPerBar }, (_, step) => {
    let w = 0, vs = 0, vss = 0, ms = 0, mss = 0, sz = 0, n = 0;
    for (const c of cells) for (const h of c.hits) {
      if (h.step !== step) continue;
      const v = Math.max(...h.tones.map((t) => t.vel));
      w += c.weight; n += c.weight;
      vs += v * c.weight; vss += v * v * c.weight;
      ms += h.micro * c.weight; mss += h.micro * h.micro * c.weight;
      sz += h.tones.length * c.weight;
    }
    const mean = (s: number) => (n ? s / n : 0);
    const sd = (s: number, ss: number) => (n ? Math.sqrt(Math.max(0, ss / n - (s / n) ** 2)) : 0);
    return {
      onset: totalBars ? Math.min(1, w / totalBars) : 0,
      velMean: mean(vs), velSd: sd(vs, vss),
      microMean: mean(ms), microSd: sd(ms, mss),
      size: mean(sz),
    };
  });
}

function register(cells: Cell[], mode: Mode): LearnerModel["register"] {
  const pitches = cells.flatMap((c) => c.hits.flatMap((h) => h.tones.map((t) => t.pitch)));
  if (!pitches.length || mode === "drums") return { low: 0, high: 127, center: 60, span: 0 };
  const sorted = [...pitches].sort((a, b) => a - b);
  // Center of each hit, averaged: where the HAND sits, not where the notes do.
  const centers = cells.flatMap((c) => c.hits.map((h) => h.tones.reduce((s, t) => s + t.pitch, 0) / h.tones.length));
  const spans = cells.flatMap((c) => c.hits.filter((h) => h.tones.length > 1)
    .map((h) => h.tones[h.tones.length - 1]!.pitch - h.tones[0]!.pitch));
  return {
    low: sorted[0]!, high: sorted[sorted.length - 1]!,
    center: Math.round(centers.reduce((s, x) => s + x, 0) / centers.length * 10) / 10,
    span: spans.length ? Math.round(spans.reduce((s, x) => s + x, 0) / spans.length * 10) / 10 : 0,
  };
}

export function serializeModel(m: LearnerModel): string {
  return JSON.stringify(m, null, 1);
}

export function parseModel(json: string): LearnerModel {
  const m = JSON.parse(json) as LearnerModel;
  if (m?.kind !== MODEL_KIND) throw new Error(`not a learner model (kind ${String((m as { kind?: unknown })?.kind)})`);
  if (m.v !== MODEL_V) throw new Error(`learner model v${m.v}; this build reads v${MODEL_V}`);
  if (!Array.isArray(m.cells) || !m.cells.length) throw new Error("learner model has no cells");
  return m;
}
