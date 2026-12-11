/**
 * Realization: remembered tones + a new chord → actual pitches.
 *
 * The harmony layer says WHICH pitch classes (the 3rd, the ♯9…); this module
 * decides WHERE they go:
 *
 *   comping  every tone starts from its source pitch moved by the root motion
 *            (−5…+6 semitones), so a texture keeps its layers: Funkastic's clav
 *            puts a low root, mid-register thumps and upper dyads in one bar,
 *            and they stay where they were. A stacked hit (two or more tones)
 *            also considers every inversion of the same functions in close
 *            position near that register, and takes the cheapest: closest to
 *            the source register and span, plus least motion from the
 *            previous stacked hit (voice leading, so 3rds and 7ths trade
 *            places through a ii–V instead of jumping in parallel).
 *   bass /   a line: follow the source's contour (octave pops included) while
 *   melody   the chord stays, and jump back to the source register, moved by
 *            the root motion, whenever the chord changes.
 *   drums    the pitch is the instrument; nothing to realize.
 *
 * Every choice is deterministic: the same inputs give the same voicing, so the
 * seed alone decides a take.
 */

import { mod12, rootShift, targetPc } from "./harmony.js";
import type { CellTone } from "./cells.js";
import type { LearnerModel } from "./model.js";
import type { Chord } from "./types.js";

/** The pitch with class `pc` nearest to `near` (ties go down). */
export function nearestWithPc(pc: number, near: number): number {
  const base = near - mod12(near - pc);          // at or below `near`
  return near - base <= base + 12 - near ? base : base + 12;
}

/** Fold a pitch into [lo, hi] by octaves (as close to the band as possible). */
export function fold(p: number, lo: number, hi: number): number {
  while (p < lo && p + 12 <= hi + 6) p += 12;
  while (p > hi && p - 12 >= lo - 6) p -= 12;
  return p;
}

export interface CompState {
  /** The last realized STACKED hit (two or more tones), for voice leading. */
  prev: number[] | null;
}

/** Voice-leading distance between two voicings: each note to its nearest partner, both ways. */
function motion(a: number[], b: number[]): number {
  const one = (x: number[], y: number[]) => x.reduce((s, p) => s + Math.min(...y.map((q) => Math.abs(p - q))), 0);
  return (one(a, b) + one(b, a)) / 2;
}

/** Voice one comping hit over `chord`. */
export function voiceCompHit(
  tones: CellTone[], srcRootPc: number, chord: Chord, model: LearnerModel, st: CompState,
): number[] {
  const n = tones.length;
  const line = n === 1;
  const pcs = tones.map((t) => targetPc(t.tone, chord, line));
  const shift = srcRootPc < 0 ? 0 : rootShift(srcRootPc, chord.rootPc);
  const moved = tones.map((t) => t.pitch + shift);          // the source, moved with the root

  // A. The source shape on the new chord, each tone to its nearest pitch class.
  const shape = moved.map((p, j) => nearestWithPc(pcs[j]!, p));
  if (line) return shape;

  const candidates: number[][] = [shape];
  // B. Every inversion of the same functions in close position, around the moved register.
  const lo = Math.min(...moved) - 7, hi = Math.max(...moved) + 7;
  for (let r = 0; r < n; r++) {
    const order = Array.from({ length: n }, (_, i) => (i + r) % n);
    for (let bottom = lo; bottom <= hi; bottom++) {
      if (mod12(bottom) !== pcs[order[0]!]) continue;
      const out = new Array<number>(n);
      let p = bottom;
      out[order[0]!] = p;
      for (let i = 1; i < n; i++) {
        p = p + 1 + mod12(pcs[order[i]!]! - (p + 1));        // next pitch above with that class
        out[order[i]!] = p;
      }
      candidates.push(out);
    }
  }

  // Register: a comping hand stays in its zone and voice-leads inside it, so
  // stacked hits are pulled toward the SOURCE register (not moved with the
  // root, which would make every chord change a parallel jump) and toward the
  // previous stacked hit. Single notes above already took the moved register,
  // which is what keeps a low root low and a thump a thump.
  const srcMid = tones.reduce((s, t) => s + t.pitch, 0) / n;
  const srcSpan = Math.max(...moved) - Math.min(...moved);
  const { low, high } = model.register;
  const cost = (c: number[]): number => {
    const sorted = [...c].sort((x, y) => x - y);
    if (new Set(sorted).size < n) return Infinity;            // two tones on one key
    const mid = c.reduce((s, x) => s + x, 0) / n;
    const drift = Math.abs(mid - srcMid);
    let k = 0.5 * drift + (drift > 7 ? 10 : 0);
    k += 0.4 * Math.abs((sorted[n - 1]! - sorted[0]!) - srcSpan);
    if (st.prev) k += motion(c, st.prev);
    if (sorted[0]! < low - 5 || sorted[n - 1]! > high + 5) k += 40;   // outside the hand's reach
    for (let i = 1; i < n; i++)                                       // mud: close intervals down low
      if (sorted[i - 1]! < 52 && sorted[i]! - sorted[i - 1]! < 3) k += 6;
    return k;
  };
  let best = shape, bestCost = cost(shape);
  for (const c of candidates.slice(1)) {
    const k = cost(c);
    if (k < bestCost) { best = c; bestCost = k; }
  }
  st.prev = [...best].sort((a, b) => a - b);
  return best;
}

export interface LineState {
  lastSrc: number | null;
  lastOut: number | null;
  frame: number;
}

/** Voice one note of a line (bass, melody) over `chord`. */
export function voiceLineNote(
  t: CellTone, srcRootPc: number, chord: Chord, frame: number,
  model: LearnerModel, st: LineState,
): number {
  const pc = targetPc(t.tone, chord, true);
  const shift = srcRootPc < 0 ? 0 : rootShift(srcRootPc, chord.rootPc);
  const anchored = t.pitch + shift;                    // the source register, moved with the root
  let desired = anchored;
  if (st.lastOut !== null && st.lastSrc !== null && st.frame === frame) {
    const contour = st.lastOut + (t.pitch - st.lastSrc);
    // Follow the contour unless it has wandered far from the source register.
    desired = Math.abs(contour - anchored) <= 9 ? contour : anchored;
  }
  const out = fold(nearestWithPc(pc, desired), model.register.low - 2, model.register.high + 2);
  st.lastSrc = t.pitch; st.lastOut = out; st.frame = frame;
  return out;
}
