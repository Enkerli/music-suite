/**
 * Melodies over a progression (docs/ARRANGE.md §15).
 *
 * What makes a line hang together is mostly its shape and how an idea comes
 * back, so generation works in two layers:
 *
 * 1. **Form and motive.** A phrase is cut into units (two bars each, one bar
 *    for short progressions) laid out by a form: AABA-like, ABAB, a sentence
 *    (idea, idea again, fragments, cadence) or ABAC. One short **cell** (a
 *    bar's rhythm and its contour in scale steps) is the idea; each unit
 *    states it, sequences it to the new chord, contrasts with a new cell,
 *    fragments it, or brings it back to land.
 * 2. **Notes over the chords.** The contour moves through each chord's
 *    chord-scale (theory's chordScaleFor); notes on strong beats settle on
 *    chord tones; a weak note before a strong one may become a chromatic
 *    approach; the last note lands on the root (or third) of the last chord.
 *
 * Many candidates are generated from a seed and **ranked by named features**
 * (leaps, gap fill, chord tones on strong beats, density, syncopation, span,
 * where the high point falls, the cadence, the form…). The weights are a
 * taste: defaults to start, then learned from your choices with the same
 * preference model the arranger uses.
 */

import { chordScaleFor, intervalsAbove, mod12, barlowIndispensabilityTable, barlowSyncopation } from "@enkerli/theory";
import { rng, jitter, recordChoice, type PreferenceModel, type Frame, type MelodyNote, type Chord } from "@enkerli/arrange";

export const FORMS = {
  aaba: ["a", "a2", "b", "cad"],
  abab: ["a", "b", "a2", "bcad"],
  sentence: ["a", "a2", "frag", "cad"],
  abac: ["a", "b", "a2", "ccad"],
} as const;
export type FormName = keyof typeof FORMS;
type Role = "a" | "a2" | "b" | "frag" | "cad" | "bcad" | "ccad";

export interface MelodyOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Concert MIDI range for the line (default D4-G5, an alto lead's upper half). */
  range?: [number, number];
  seed?: number;
  /** Candidates generated and ranked (default 64). */
  tries?: number;
  weights?: Record<string, number>;
  /** Fix the form instead of letting the ranking choose. */
  form?: FormName;
  /** Target notes per bar (default 3.5). */
  density?: number;
  /** Chance a weak note before a strong one becomes a chromatic approach (default 0.25). */
  chromatic?: number;
  /** How cells are made: "eighths" (eighth-note slots, the default: what it always did) or
   *  "figures" (each beat from a vocabulary of figures, triplets, dotted rhythms and
   *  syncopations among them; see FIGURES). */
  rhythm?: RhythmStyle;
  /** How much each candidate line gets habits of its own (how often it keeps going the same way,
   *  fills a leap, moves by step, and which part of the range it lives in), 0 to 1 (default 1).
   *  At 0 every line follows the one recipe the generator had before 2026-12-13: same seed, same line. */
  variety?: number;
}

/**
 * One line's own habits. Before these, every line reversed after four moves in five and lived in the
 * same middle of the range, so lines differed in notes but shared a shape (docs/MELODY_SAMENESS.md).
 */
export interface LineHabits {
  /** Chance that a move of a third or more is followed by a move the other way (gap fill). */
  fill: number;
  /** Chance that a step keeps going the same way (a run) rather than turning (a turn or zig-zag). */
  momentum: number;
  /** Chance that a move is a step (a second) rather than a third, fourth or fifth. */
  stepwise: number;
  /** The part of the range the line lives in, as MIDI notes: a move that would leave it turns around. */
  window: [number, number];
  /** Where the idea starts in the window, and where the contrast sits, 0 (bottom) to 1 (top). */
  start: number;
  contrast: number;
  /** Chance that a note repeats the one before (the old recipe never did; tunes do about one move in five). */
  repeat: number;
}

/** The habits the generator had before lines had their own (variety 0). */
const RECIPE = { fill: 0.8, momentum: 0.5, stepwise: 0.55, start: 0.4, contrast: 0.65, repeat: 0 };

/**
 * A line's habits, drawn from `rand`, `variety` (0 to 1) of the way from the old single recipe toward
 * the spread real tunes have: some lines run up and down scales, some turn often, some leap and
 * fill; some sit in a narrow band (6 to 8 semitones), some in the middle, some use the whole range.
 */
export function lineHabits(rand: () => number, range: [number, number], variety = 1): LineHabits {
  const v = Math.max(0, Math.min(1, variety));
  const [lo, hi] = range;
  const toward = (old: number, a: number, b: number) => old + v * (a + rand() * (b - a) - old);
  const fill = toward(RECIPE.fill, 0.55, 0.92);
  const momentum = toward(RECIPE.momentum, 0.55, 0.97);
  const stepwise = toward(RECIPE.stepwise, 0.35, 0.85);
  const full = hi - lo;
  const r = rand();
  // Notes stray a semitone or two past the window (chord tones on strong beats, approaches),
  // so a narrow window is drawn a little under the 8 semitones a narrow line stays within.
  const kind = r < 0.3 ? "narrow" : r < 0.7 ? "middle" : "wide";
  const band = kind === "narrow" ? 5 + rand() * 2 : kind === "middle" ? 9 + rand() * 4 : full;
  const width = Math.round(full + v * (Math.min(full, band) - full));
  const bottom = lo + Math.round(rand() * (full - width));
  // A wide line sets out low and puts its contrast near the top, so it uses the room it has.
  const start = kind === "wide" ? toward(RECIPE.start, 0.1, 0.3) : toward(RECIPE.start, 0.15, 0.6);
  const contrast = Math.min(0.95, Math.max(start + 0.1,
    kind === "wide" ? toward(RECIPE.contrast, 0.75, 0.95) : toward(RECIPE.contrast, 0.45, 0.9)));
  // Drawn last, so the habits above are the same draws as before it existed.
  const repeat = toward(RECIPE.repeat, 0, 0.4);
  return { fill, momentum, stepwise, window: [bottom, bottom + width], start, contrast, repeat };
}

/** How a line develops its idea: the old echo less often as variety grows. */
export function pickDevelopment(rand: () => number, variety = 1): Development {
  const v = Math.max(0, Math.min(1, variety));
  const echo = 1 - 0.8 * v; // at variety 1: echo 20%, answer 30%, invert 20%, retime 30%
  const r = rand(), rest = 1 - echo;
  return r < echo ? "echo" : r < echo + rest * 0.375 ? "answer" : r < echo + rest * 0.625 ? "invert" : "retime";
}

export type RhythmStyle = "eighths" | "figures";

/**
 * How a unit's second bar follows its first. "echo" restates the start of the idea (the old
 * recipe, and the only one at variety 0); the others bring a second idea into the line:
 * "answer" a new figure of its own, "invert" the start of the idea upside down, "retime" the
 * idea's contour on the second figure's rhythm.
 */
export type Development = "echo" | "answer" | "invert" | "retime";
export const DEVELOPMENTS: readonly Development[] = ["echo", "answer", "invert", "retime"];

/** One bar's idea: onset slots and the contour in scale steps between them. `grid` is the
 *  slots per beat (2: eighths, as makeCell writes them; GRID in a generated melody's cell). */
export interface Cell {
  onsets: number[];
  steps: number[];
  grid?: number;
}

/** Slots per beat inside the generator: twelve, so eighths, sixteenths and triplets all land on it. */
export const GRID = 12;

export interface GeneratedMelody {
  notes: MelodyNote[];
  form: FormName;
  cell: Cell;
  /** The line's own habits (absent at variety 0, where every line has the old recipe's). */
  habits?: LineHabits;
  roles: string[];
  features: Record<string, number>;
  cost: number;
  /** How each unit's second bar follows its first, and the second idea when there is one. */
  development?: Development;
  answer?: Cell;
}

// ─── Default taste ──────────────────────────────────────────────────────────

/** Starting weights (costs: lower is preferred). Bucketed features let a
 *  taste prefer the middle of a range, or an end, without a target number. */
export function defaultMelodyWeights(): Record<string, number> {
  const w: Record<string, number> = {
    leaps: 1.5,          // share of intervals larger than a major third
    bigLeaps: 0.8,       // count of leaps larger than a major sixth
    unfilled: 0.6,       // leaps not followed by a step back the other way
    strongNonChord: 0.7, // strong-beat notes that aren't chord tones
    strongTension: 0.1,  // strong-beat tensions (a learnable colour)
    chromatic: 0.3,      // notes outside the chord-scale
    surprise: 0.8,       // of those, ones on strong beats
    repeats: 0.05,       // immediately repeated pitches (light: tunes repeat about one move in five)
    outOfRange: 3,       // notes outside the range
    climaxRepeated: 0.4, // the highest note heard again
    perBar: 0,           // notes per bar: neutral until a taste pushes it either way
  };
  const buckets: Record<string, number> = {
    // Light on purpose for span, a share of steps and syncopation: tunes differ most on these,
    // and a heavy default pulled every line to the middle (docs/MELODY_SAMENESS.md). A taste
    // that cares learns its own.
    "steps@few": 1, "steps@some": 0, "steps@most": 0.1,
    "density@sparse": 0.4, "density@medium": 0, "density@busy": 0.5,
    "sync@none": 0.2, "sync@some": 0, "sync@lots": 0.6,
    "span@narrow": 0.25, "span@middle": 0, "span@wide": 0.15,
    "climax@early": 0.6, "climax@golden": 0, "climax@end": 0.4,
    "cadence@root": 0, "cadence@third": 0.1, "cadence@fifth": 0.4, "cadence@other": 1,
    "form@aaba": 0, "form@abab": 0, "form@sentence": 0, "form@abac": 0.1,
    "contour@arch": 0, "contour@rising": 0.2, "contour@falling": 0.2, "contour@valley": 0.3, "contour@flat": 0.6,
  };
  return { ...w, ...buckets };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function chordAt(frames: readonly Frame[], tick: number): Chord {
  const f = frames.find((x) => tick >= x.start && tick < x.end) ?? frames[frames.length - 1]!;
  return f.chord;
}

const scaleCache = new Map<string, number[]>();
function scaleOf(c: Chord): number[] {
  const k = `${c.rootPc}:${[...c.pcs].sort().join(",")}`;
  let s = scaleCache.get(k);
  if (!s) {
    s = chordScaleFor(c.rootPc, c.pcs)?.scalePcs ?? c.pcs.map(mod12);
    scaleCache.set(k, s);
  }
  return s;
}

const isChordTone = (p: number, c: Chord) => intervalsAbove(c.rootPc, c.pcs).includes(mod12(p - c.rootPc));

/** Move by `steps` scale steps through `scale` (a pitch off the scale first snaps in the move's direction). */
function moveSteps(p: number, steps: number, scale: readonly number[]): number {
  const dir = steps >= 0 ? 1 : -1;
  let x = p;
  if (!scale.includes(mod12(x))) do x += dir; while (!scale.includes(mod12(x)));
  for (let i = 0; i < Math.abs(steps); i++) do x += dir; while (!scale.includes(mod12(x)));
  return x;
}

/** Nearest chord tone, ties going in `prefer` direction. */
function nearestChordTone(p: number, c: Chord, prefer: number): number {
  for (let d = 0; d <= 6; d++) {
    const order = prefer >= 0 ? [p + d, p - d] : [p - d, p + d];
    for (const q of order) if (isChordTone(q, c)) return q;
  }
  return p;
}

function fold(p: number, lo: number, hi: number): number {
  let x = p;
  while (x > hi) x -= 12;
  while (x < lo) x += 12;
  return x > hi ? x - 12 : x;
}

function weightedPick(rand: () => number, weights: number[]): number {
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = rand() * sum;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]!; if (r <= 0) return i; }
  return weights.length - 1;
}

// ─── Generation ─────────────────────────────────────────────────────────────

/** A one-bar cell: onsets favour strong slots (Barlow indispensability), the contour mostly steps. */
export function makeCell(rand: () => number, slotsPerBar: number, density: number, habits?: LineHabits): Cell {
  const k = Math.max(2, Math.min(slotsPerBar - 1, Math.round(density + (rand() - 0.5) * 2)));
  const ind = barlowIndispensabilityTable(slotsPerBar);
  const max = Math.max(...ind);
  const pool = ind.map((v, i) => ({ i, w: 0.25 + v / max }));
  const onsets: number[] = [rand() < 0.8 ? 0 : 1];
  const rest = pool.filter((x) => x.i !== onsets[0]);
  while (onsets.length < k && rest.length) {
    const j = weightedPick(rand, rest.map((x) => x.w));
    onsets.push(rest[j]!.i);
    rest.splice(j, 1);
  }
  onsets.sort((a, b) => a - b);
  return { onsets, steps: cellSteps(rand, onsets.length - 1, habits) };
}

/**
 * The contour between a cell's notes, in scale steps. Without habits, the old recipe, draw for draw:
 * a step 55% of the time, and after a third or more, the other way four times in five, otherwise a
 * coin toss (which is what made so many lines zig-zag). With habits, a step keeps going the same way
 * as often as the line's momentum says.
 */
function cellSteps(rand: () => number, n: number, habits?: LineHabits): number[] {
  const steps: number[] = [];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const r = rand();
    if (!habits) {
      const size = r < 0.55 ? 1 : r < 0.8 ? 2 : r < 0.92 ? 3 : 4;
      const dir = Math.abs(prev) >= 2 && rand() < 0.8 ? -Math.sign(prev) : rand() < 0.5 ? 1 : -1;
      prev = size * dir;
    } else if (rand() < habits.repeat) {
      steps.push(0); // the same note again; the direction the line was going is kept for what follows
      continue;
    } else {
      const sw = habits.stepwise, rest = 1 - sw; // the rest in the old proportions: 25, 12 and 8
      const size = r < sw ? 1 : r < sw + rest * (25 / 45) ? 2 : r < sw + rest * (37 / 45) ? 3 : 4;
      const t = rand();
      // Only a real leap (a fourth or more) asks to be filled; a third keeps going like a step,
      // so arpeggios and scale runs can carry on instead of turning at every other note.
      const dir = prev === 0 ? (t < 0.5 ? 1 : -1)
        : Math.abs(prev) >= 3 ? (t < habits.fill ? -Math.sign(prev) : Math.sign(prev))
        : (t < habits.momentum ? Math.sign(prev) : -Math.sign(prev));
      prev = size * dir;
    }
    steps.push(prev);
  }
  return steps;
}

/**
 * Figures a beat (or two) can be filled with, as onsets in GRID slots from the figure's start.
 * `weight` is how common it is before the density pulls it toward busier or sparser ones.
 */
export const FIGURES: readonly { id: string; beats: number; onsets: number[]; weight: number }[] = [
  { id: "quarter", beats: 1, onsets: [0], weight: 1 },
  { id: "eighths", beats: 1, onsets: [0, 6], weight: 1.2 },
  { id: "offbeat", beats: 1, onsets: [6], weight: 0.45 },
  { id: "triplet", beats: 1, onsets: [0, 4, 8], weight: 0.6 },
  { id: "triplet-long-short", beats: 1, onsets: [0, 8], weight: 0.45 },
  { id: "dotted", beats: 1, onsets: [0, 9], weight: 0.4 },
  { id: "sixteenths-eighth", beats: 1, onsets: [0, 3, 6], weight: 0.35 },
  { id: "eighth-sixteenths", beats: 1, onsets: [0, 6, 9], weight: 0.35 },
  { id: "quarter-triplet", beats: 2, onsets: [0, 8, 16], weight: 0.35 },
  { id: "charleston", beats: 2, onsets: [0, 18], weight: 0.4 },
];

/**
 * A one-bar cell from figures, beat by beat: figures near the density (notes per bar) are
 * likelier. Sometimes the bar anticipates the next one: its last note is the last beat's
 * offbeat and it leaves its own downbeat empty, so a cell heard twice ties across the bar line.
 */
export function makeFigureCell(rand: () => number, beatsPerBar: number, density: number, habits?: LineHabits): Cell {
  const perBeat = Math.max(0.25, density / beatsPerBar);
  const anticipate = beatsPerBar >= 2 && rand() < 0.25;
  const onsets: number[] = [];
  let beat = 0;
  if (anticipate) { if (rand() < 0.5) onsets.push(6); beat = 1; }
  const last = anticipate ? beatsPerBar - 1 : beatsPerBar;
  while (beat < last) {
    const fits = FIGURES.filter((f) => beat + f.beats <= last && (f.beats === 1 || beat % 2 === 0));
    const w = fits.map((f) => f.weight * Math.exp(-1.6 * Math.abs(f.onsets.length / f.beats - perBeat)));
    const f = fits[weightedPick(rand, w)]!;
    for (const o of f.onsets) onsets.push(beat * GRID + o);
    beat += f.beats;
  }
  if (anticipate) onsets.push((beatsPerBar - 1) * GRID + 6);
  if (onsets.length < 2) onsets.push(Math.floor(beatsPerBar / 2) * GRID); // at least two notes: add the half bar
  const sorted = [...new Set(onsets)].sort((a, b) => a - b);
  return { onsets: sorted, steps: cellSteps(rand, sorted.length - 1, habits), grid: GRID };
}

/** A cell (eighths or figures) on the generator's GRID. */
function onGrid(cell: Cell): Cell {
  const k = GRID / (cell.grid ?? 2);
  return k === 1 ? cell : { ...cell, onsets: cell.onsets.map((o) => o * k), grid: GRID };
}

function rolesFor(form: FormName, units: number): Role[] {
  const pat = FORMS[form] as readonly Role[];
  if (units <= 1) return ["cad"];
  if (units === 2) return ["a", pat[3]!];
  if (units === 3) return ["a", pat[1]!, pat[3]!];
  const body = (r: Role): Role => (r === "cad" ? "a2" : r === "bcad" || r === "ccad" ? "b" : r);
  const out: Role[] = [];
  for (let i = 0; i < units - 1; i++) out.push(i < 3 ? pat[i]! : body(pat[i % 4]!));
  out.push(pat[3]!);
  return out;
}

interface Ctx {
  frames: readonly Frame[];
  tpb: number;
  slotTicks: number;
  slotsPerBar: number;
  unitBars: number;
  lo: number;
  hi: number;
  chromatic: number;
  rand: () => number;
  /** Slots per half bar's strong beat: beats 1 and 3 in 4/4. */
  strongEvery: number;
  /** Figures: a weak note just before a bar line, held across it, takes the next bar's chord. */
  anticipate: boolean;
  /** The line's soft register (habits.window): a move that would leave it turns around. */
  window?: [number, number];
  /** The line's habits.momentum: where the idea is joined to its own echo, keep going or turn. */
  momentum?: number;
  /** The line's second idea and how a unit's second bar uses it (absent: the old echo). */
  second?: { cell: Cell; how: Development };
}

/** Rhythm (absolute slots) and steps for one unit, from a cell and a role. */
function unitPlan(cell: Cell, role: Role, u: number, c: Ctx, contrast: Cell): { slots: number[]; steps: number[] } {
  const base = u * c.unitBars * c.slotsPerBar;
  const src = role === "b" || role === "bcad" || role === "ccad" ? contrast : cell;
  if (c.unitBars === 1) return { slots: src.onsets.map((s) => base + s), steps: [...src.steps] };
  // The second idea develops the main one; a contrast section keeps its own echo.
  const second = src === cell ? c.second : undefined;
  if (role === "frag") {
    const h = Math.max(2, Math.ceil(src.onsets.length / 2));
    const on = src.onsets.slice(0, h), st = src.steps.slice(0, h - 1);
    if (second && second.how !== "echo") {
      // A sentence's fragments: the first half of each idea, one after the other.
      const a = second.cell, h2 = Math.max(2, Math.ceil(a.onsets.length / 2));
      return {
        slots: [...on.map((s) => base + s), ...a.onsets.slice(0, h2).map((s) => base + c.slotsPerBar + s)],
        steps: [...st, 1, ...a.steps.slice(0, h2 - 1)],
      };
    }
    return {
      slots: [...on.map((s) => base + s), ...on.map((s) => base + c.slotsPerBar + s)],
      steps: [...st, 1, ...st],
    };
  }
  const m = Math.max(1, Math.ceil(src.onsets.length / 2));
  let ending = src.onsets.slice(0, m);
  let tail = src.steps.slice(0, m - 1);
  if (second && second.how !== "echo") {
    if (second.how === "invert") tail = tail.map((x) => -x);
    else {
      // The second figure's rhythm, leaving the bar's last beat for a breath.
      const room = second.cell.onsets.filter((o) => o < c.slotsPerBar - c.slotsPerBar / 4);
      ending = room.length >= 2 ? room : second.cell.onsets.slice(0, 2);
      tail = second.how === "answer"
        ? second.cell.steps.slice(0, ending.length - 1)
        : Array.from({ length: ending.length - 1 }, (_, i) => src.steps.length ? src.steps[i % src.steps.length]! : second.cell.steps[i] ?? 1);
    }
  }
  const t = c.rand(), lastDir = Math.sign(src.steps[src.steps.length - 1] ?? 1) || 1;
  const join = c.momentum === undefined ? (t < 0.5 ? 1 : -1) : t < c.momentum ? lastDir : -lastDir;
  const steps = [...src.steps, join, ...tail];
  if (role === "a2" && steps.length) steps[steps.length - 1] = -steps[steps.length - 1]!; // the answer turns the ending around
  return { slots: [...src.onsets.map((s) => base + s), ...ending.map((s) => base + c.slotsPerBar + s)], steps };
}

function realizeUnit(
  plan: { slots: number[]; steps: number[] }, start: number, c: Ctx,
): number[] {
  const pitches: number[] = [];
  let mirror = 1; // after the line meets an edge of its window, the rest of the idea runs upside down
  plan.slots.forEach((slot, j) => {
    let tick = slot * c.slotTicks;
    let strong = slot % c.strongEvery === 0;
    if (c.anticipate && !strong) {
      const bar = c.slotsPerBar, next = plan.slots[j + 1];
      const line = (Math.floor(slot / bar) + 1) * bar; // the next bar line
      if ((line - slot) * c.slotTicks <= c.tpb / 2 && (next === undefined || next > line)) { tick = line * c.slotTicks; strong = true; }
    }
    const chord = chordAt(c.frames, tick);
    let p: number;
    const win = c.window;
    if (j === 0) {
      // Begin inside the window, leaning toward its middle when the start sits at an edge.
      const s0 = win ? Math.max(win[0], Math.min(win[1], start)) : start;
      p = nearestChordTone(s0, chord, win ? Math.sign((win[0] + win[1]) / 2 - s0) : 0);
    } else {
      let s = (plan.steps[j - 1] ?? 0) * mirror;
      p = moveSteps(pitches[j - 1]!, s, scaleOf(chord));
      if (c.window && ((s > 0 && p > c.window[1]) || (s < 0 && p < c.window[0]))) {
        // Turn at the edge and stay turned, so a run comes back down as a run instead of
        // bouncing off the edge note by note.
        mirror = -mirror; s = -s;
        p = moveSteps(pitches[j - 1]!, s, scaleOf(chord));
      }
      if (strong) {
        const q = nearestChordTone(p, chord, Math.sign(s));
        // A chord tone past the window's edge gives way to the nearest one back inside it.
        p = win && (q > win[1] || q < win[0]) ? nearestChordTone(p, chord, -Math.sign(s)) : q;
      }
    }
    pitches.push(fold(p, c.lo, c.hi));
  });
  // Chromatic approaches: a weak note a step from a strong next note slides to a half step from it.
  for (let j = 0; j < pitches.length - 1; j++) {
    const weak = plan.slots[j]! % c.strongEvery !== 0, nextStrong = plan.slots[j + 1]! % c.strongEvery === 0;
    const d = pitches[j + 1]! - pitches[j]!;
    if (weak && nextStrong && Math.abs(d) <= 2 && d !== 0 && c.rand() < c.chromatic) pitches[j] = pitches[j + 1]! - Math.sign(d);
  }
  return pitches;
}

/** One candidate melody from a seed. */
export function generateOne(frames: readonly Frame[], opts: MelodyOptions, seed: number): GeneratedMelody {
  const tpb = opts.ticksPerBeat ?? 480;
  const bpb = opts.beatsPerBar ?? 4;
  const rand = rng(seed);
  const [lo, hi] = opts.range ?? [62, 79];
  const slotTicks = tpb / GRID, slotsPerBar = bpb * GRID, barTicks = bpb * tpb;
  const figures = opts.rhythm === "figures";
  const totalBars = Math.max(1, Math.round(frames[frames.length - 1]!.end / barTicks));
  const unitBars = totalBars >= 4 ? 2 : 1;
  const units = Math.ceil(totalBars / unitBars);
  const forms = Object.keys(FORMS) as FormName[];
  const form = opts.form ?? forms[Math.floor(rand() * forms.length)]!;
  const density = opts.density ?? 3.5;
  // A line's habits come from a stream of their own, so at variety 0 the main draws are as they
  // always were: the same seed, the same line.
  const variety = opts.variety ?? 1;
  const habits = variety > 0 ? lineHabits(rng((seed ^ 0x5bd1e995) >>> 0), [lo, hi], variety) : undefined;
  const c: Ctx = {
    frames, tpb, slotTicks, slotsPerBar, unitBars, lo, hi, chromatic: opts.chromatic ?? 0.25, rand,
    strongEvery: 2 * GRID, anticipate: figures, ...(habits && { window: habits.window, momentum: habits.momentum }),
  };
  const make = (d: number) => onGrid(figures ? makeFigureCell(rand, bpb, d, habits) : makeCell(rand, bpb * 2, d, habits));
  const cell = make(density + (rand() - 0.5));
  const contrast = make(density + (rand() < 0.5 ? -1.2 : 1.2));
  // The second idea comes from a stream of its own too, for the same reason as the habits.
  if (habits) {
    const r2 = rng((seed ^ 0x27d4eb2f) >>> 0);
    const how = pickDevelopment(r2, variety);
    const answer = onGrid(figures ? makeFigureCell(r2, bpb, density + (r2() - 0.5), habits) : makeCell(r2, bpb * 2, density + (r2() - 0.5), habits));
    c.second = { cell: answer, how };
  }
  const roles = rolesFor(form, units);

  const notes: MelodyNote[] = [];
  const [wLo, wHi] = habits?.window ?? [lo, hi];
  let aStart = Math.round(wLo + (wHi - wLo) * (habits?.start ?? RECIPE.start));
  let aRoot = chordAt(frames, 0).rootPc;
  let last = aStart;
  roles.forEach((role, u) => {
    const plan = unitPlan(cell, role, u, c, contrast);
    if (!plan.slots.length) return;
    const firstChord = chordAt(frames, plan.slots[0]! * slotTicks);
    let start: number;
    if (role === "a") { start = aStart; aRoot = firstChord.rootPc; }
    else if (role === "a2" || role === "cad") {
      const d = mod12(firstChord.rootPc - aRoot);
      start = aStart + (d > 6 ? d - 12 : d); // sequence: the idea moved with the harmony
    } else if (role === "frag") start = last + (rand() < 0.5 ? 2 : -2);
    else start = Math.round(wLo + (wHi - wLo) * (habits?.contrast ?? RECIPE.contrast)); // contrast sits higher: the climax region
    const pitches = realizeUnit(plan, start, c);
    if (u === 0) aStart = pitches[0]!;
    const unitEnd = ((u + 1) * unitBars * slotsPerBar) * slotTicks;
    const final = u === roles.length - 1;
    plan.slots.forEach((slot, j) => {
      const startTick = slot * slotTicks;
      const nextTick = j + 1 < plan.slots.length ? plan.slots[j + 1]! * slotTicks : final ? unitEnd : unitEnd - tpb / 2;
      let pitch = pitches[j]!;
      if (final && j === plan.slots.length - 1) {
        // Land: the root (sometimes the third) of the last chord, near the line.
        const ch = chordAt(frames, startTick);
        const iv = intervalsAbove(ch.rootPc, ch.pcs);
        const tpc = mod12(ch.rootPc + (rand() < 0.3 && iv.includes(4) ? 4 : rand() < 0.3 && iv.includes(3) ? 3 : 0));
        let best = pitch, bd = 99;
        for (let q = lo; q <= hi; q++) if (mod12(q) === tpc && Math.abs(q - pitch) < bd) { bd = Math.abs(q - pitch); best = q; }
        pitch = best;
      }
      // To the next note; a unit's last note leaves a breath, but keeps at least an eighth (or what's left).
      const durationTicks = j + 1 < plan.slots.length ? nextTick - startTick
        : Math.max(Math.min(tpb / 2, unitEnd - startTick), nextTick - startTick);
      notes.push({ pitch, startTick, durationTicks, velocity: slot % c.strongEvery === 0 ? 100 : 88 });
    });
    last = pitches[pitches.length - 1]!;
  });
  const features = melodyFeatures(notes, frames, { ticksPerBeat: tpb, beatsPerBar: bpb, range: [lo, hi] });
  features[`form@${form}`] = 1;
  return {
    notes, form, cell, ...(habits && { habits }),
    ...(c.second && { development: c.second.how, ...(c.second.how !== "echo" && { answer: c.second.cell }) }),
    roles, features, cost: 0,
  };
}

// ─── Features (of any line: generated, played or downloaded) ────────────────

/** Named features of a melody over its chords. Works on any line, so a line
 *  you play or one from elsewhere can be compared with generated ones. */
export function melodyFeatures(
  notes: readonly MelodyNote[], frames: readonly Frame[],
  opts: { ticksPerBeat?: number; beatsPerBar?: number; range?: [number, number] } = {},
): Record<string, number> {
  const tpb = opts.ticksPerBeat ?? 480;
  const bpb = opts.beatsPerBar ?? 4;
  const [lo, hi] = opts.range ?? [0, 127];
  const f: Record<string, number> = {
    leaps: 0, bigLeaps: 0, unfilled: 0, strongNonChord: 0, strongTension: 0,
    chromatic: 0, surprise: 0, repeats: 0, outOfRange: 0, climaxRepeated: 0,
  };
  if (!notes.length) return f;
  const n = notes.length;
  let steps = 0, leaps = 0;
  for (let i = 0; i < n; i++) {
    const nt = notes[i]!;
    const chord = chordAt(frames, nt.startTick);
    const strong = nt.startTick % (2 * tpb) === 0 || (nt.startTick % tpb === 0 && nt.durationTicks >= tpb);
    const inScale = scaleOf(chord).includes(mod12(nt.pitch));
    if (strong && !isChordTone(nt.pitch, chord)) {
      f.strongNonChord!++;
      if (inScale) f.strongTension!++;
    }
    if (!inScale) { f.chromatic!++; if (strong) f.surprise!++; }
    if (nt.pitch < lo || nt.pitch > hi) f.outOfRange!++;
    if (i > 0) {
      const d = nt.pitch - notes[i - 1]!.pitch;
      if (d === 0) f.repeats!++;
      if (Math.abs(d) <= 2) steps++;
      if (Math.abs(d) > 4) {
        leaps++;
        if (Math.abs(d) > 9) f.bigLeaps!++;
        const nx = notes[i + 1];
        if (nx) {
          const e = nx.pitch - nt.pitch;
          if (!(Math.sign(e) === -Math.sign(d) && Math.abs(e) <= 2)) f.unfilled!++;
        }
      }
    }
  }
  f.leaps = leaps / Math.max(1, n - 1);
  const stepShare = steps / Math.max(1, n - 1);
  f[stepShare < 0.5 ? "steps@few" : stepShare <= 0.8 ? "steps@some" : "steps@most"] = 1;
  const bars = Math.max(1, Math.round((notes[n - 1]!.startTick + notes[n - 1]!.durationTicks) / (bpb * tpb)));
  const perBar = n / bars;
  f.perBar = perBar;
  f[perBar < 2.5 ? "density@sparse" : perBar <= 4.5 ? "density@medium" : "density@busy"] = 1;
  const slots = bpb * 2;
  const sync = barlowSyncopation(notes.map((x) => Math.round(x.startTick / (tpb / 2)) % slots), slots);
  f[sync < 0.25 ? "sync@none" : sync < 0.5 ? "sync@some" : "sync@lots"] = 1;
  const ps = notes.map((x) => x.pitch);
  const top = Math.max(...ps), span = top - Math.min(...ps);
  f[span < 8 ? "span@narrow" : span <= 14 ? "span@middle" : "span@wide"] = 1;
  f.climaxRepeated = ps.filter((p) => p === top).length - 1;
  const at = ps.indexOf(top) / Math.max(1, n - 1);
  f[at < 0.4 ? "climax@early" : at <= 0.85 ? "climax@golden" : "climax@end"] = 1;
  const lastN = notes[n - 1]!, lastC = chordAt(frames, lastN.startTick);
  const li = mod12(lastN.pitch - lastC.rootPc);
  f[li === 0 ? "cadence@root" : li === 3 || li === 4 ? "cadence@third" : li === 7 ? "cadence@fifth" : "cadence@other"] = 1;
  const third = Math.max(1, Math.floor(n / 3));
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const [m1, m2, m3] = [mean(ps.slice(0, third)), mean(ps.slice(third, n - third)), mean(ps.slice(n - third))];
  const contour = Math.abs(m3 - m1) < 2 && Math.abs(m2 - m1) < 2 ? "flat"
    : m2 > m1 + 1 && m2 > m3 + 1 ? "arch" : m2 < m1 - 1 && m2 < m3 - 1 ? "valley" : m3 > m1 ? "rising" : "falling";
  f[`contour@${contour}`] = 1;
  return f;
}

// ─── Choosing ───────────────────────────────────────────────────────────────

/** Learning rate for melody picks: a line's features shift by small amounts
 *  between versions (a few notes, a bucket), so each pick moves further than
 *  in the arranger, where whole techniques flip. */
export const MELODY_RATE = 0.4;

function score(w: Record<string, number>, f: Record<string, number>): number {
  let s = 0;
  for (const k in f) s += (w[k] ?? 0) * f[k]!;
  return s;
}

function candidates(frames: readonly Frame[], opts: MelodyOptions): GeneratedMelody[] {
  const tries = Math.max(1, opts.tries ?? 64);
  const seed = opts.seed ?? 1;
  const out: GeneratedMelody[] = [];
  for (let i = 0; i < tries; i++) out.push(generateOne(frames, opts, seed * 1000 + i));
  return out;
}

/** The best melody under the weights, from `tries` seeded candidates. */
export function generateMelody(frames: readonly Frame[], opts: MelodyOptions = {}): GeneratedMelody {
  const w = { ...defaultMelodyWeights(), ...(opts.weights ?? {}) };
  let best: GeneratedMelody | undefined;
  for (const m of candidates(frames, opts)) {
    m.cost = score(w, m.features);
    if (!best || m.cost < best.cost) best = m;
  }
  return best!;
}

export interface MelodyVersion { index: number; lean: string; melody: GeneratedMelody }

const shape = (m: GeneratedMelody) => m.notes.map((n) => `${n.startTick}:${n.pitch}`);

/** Distinct melodies to choose from: the best under the weights, then the best
 *  under jittered weights, each differing from the earlier ones in at least a
 *  third of its notes. */
export function melodyVersions(frames: readonly Frame[], opts: MelodyOptions & { count?: number } = {}): MelodyVersion[] {
  const count = Math.max(1, opts.count ?? 3);
  const w = { ...defaultMelodyWeights(), ...(opts.weights ?? {}) };
  const pool = candidates(frames, opts);
  const rand = rng((opts.seed ?? 1) + 7919);
  const versions: MelodyVersion[] = [];
  const differs = (m: GeneratedMelody) => versions.every((v) => {
    const a = shape(v.melody), b = new Set(shape(m));
    const same = a.filter((x) => b.has(x)).length;
    return same <= Math.max(a.length, b.size) * (2 / 3);
  });
  for (let k = 0; versions.length < count && k < 30; k++) {
    const wk = k === 0 ? w : jitter(w, rand, 0.8);
    const ranked = pool.map((m) => ({ m, c: score(wk, m.features) })).sort((a, b) => a.c - b.c);
    const pick = ranked.find((r) => differs(r.m));
    if (!pick) continue;
    const melody = { ...pick.m, cost: score(w, pick.m.features) };
    versions.push({ index: versions.length, lean: k === 0 ? "the current taste" : `${melody.form}, a different taste`, melody });
  }
  return versions;
}

/** Learn from a pick among melody versions. */
export function learnMelodyChoice(model: PreferenceModel, versions: readonly MelodyVersion[], chosen: number): PreferenceModel {
  const c = versions.find((v) => v.index === chosen);
  if (!c) throw new Error(`melody: no version ${chosen}`);
  return recordChoice(model, c.melody.features, versions.filter((v) => v !== c).map((v) => v.melody.features),
    { base: defaultMelodyWeights(), rate: MELODY_RATE });
}

/** Learn from an example line (yours, or one from elsewhere): it is preferred over
 *  what the generator makes on the same chords. Only its features are kept. */
export function learnFromExample(
  model: PreferenceModel, example: readonly MelodyNote[], frames: readonly Frame[], opts: MelodyOptions = {},
): PreferenceModel {
  const ex = melodyFeatures(example, frames, { ...(opts.ticksPerBeat !== undefined && { ticksPerBeat: opts.ticksPerBeat }), ...(opts.beatsPerBar !== undefined && { beatsPerBar: opts.beatsPerBar }) });
  const ours = melodyVersions(frames, { ...opts, count: 3, weights: { ...defaultMelodyWeights(), ...model.weights } });
  return recordChoice(model, ex, ours.map((v) => {
    const f = { ...v.melody.features };
    for (const k of Object.keys(f)) if (k.startsWith("form@")) delete f[k]; // an example has no known form
    return f;
  }), { base: defaultMelodyWeights(), rate: MELODY_RATE });
}
