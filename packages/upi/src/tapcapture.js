/**
 * Tap capture — play a rhythm in, get a pattern and its feel back.
 *
 * A musicker taps one cycle of a rhythm and then taps the 1 again to close the
 * loop. The first tap IS the 1: whoever tapped decides where the cycle starts
 * (two people can tap the same ring from different places and both be right).
 * From those times this finds:
 *
 *  - **a grid** — how many steps the cycle most plausibly has, with the
 *    runner-up readings kept, because "straight or triplet?" is often a real
 *    ambiguity worth showing rather than hiding;
 *  - **the pattern** on that grid (a 0/1 step array, leftmost = step 0);
 *  - **the feel** — how far each tap sat from its grid position, in ms and in
 *    fractions of a step. That is the same shape `microtiming()` returns
 *    (+ = late, − = early, downbeat 0), so the tapped feel can be played back
 *    through `timingScales()` exactly like the generated push/pull walk.
 *
 * Pure and deterministic: no DOM, no clock. Callers pass `performance.now()`
 * times (or any ms timeline).
 *
 * How a grid is chosen: for each candidate step count n, every tap is snapped
 * to the nearest of n positions around the cycle. A grid is rejected if two
 * taps land on the same step, or if a tap snaps onto the closing 1. Among the
 * rest, the cost is the RMS distance from the grid in ms plus a small price per
 * step, so a finer grid has to EARN its extra resolution by fitting clearly
 * better. Common grids (2, 3, 4, 6, 8, 12, 16, 24) get a discount, the small
 * odd ones (5, 7, 9) are neutral, and the rest (11, 13, 20…) pay extra, since
 * that matches what most taps are aiming at. Tested against simulated taps
 * with ±15–45 ms of jitter (tapcapture.test.js); fast sixteenths with large
 * jitter are where it still misreads, and the alternatives are there for that.
 */
import { MAX_SHIFT } from "./microtiming.js";

/** ms of cost added per grid step: how much better a finer grid must fit. */
export const STEP_PRICE_MS = 2;
const COMMON = new Set([2, 3, 4, 6, 8, 12, 16, 24]);
/** Small odd grids a musicker aims at on purpose (aksak, 5- and 7-step bells). */
const SMALL_ODD = new Set([5, 7, 9]);
const COMMON_DISCOUNT_MS = 8;
/** Other grids (11, 13, 20…) have to fit clearly better to be believed. */
const RARE_PRICE_MS = 8;

/** The prior on a grid, in ms of cost: negative favours it. */
export function gridPrior(n) {
  if (COMMON.has(n)) return -COMMON_DISCOUNT_MS;
  if (SMALL_ODD.has(n)) return 0;
  return RARE_PRICE_MS;
}

/**
 * Snap the taps of one cycle onto an n-step grid.
 * @param {number[]} phases tap positions as fractions of the cycle, [0, 1)
 * @param {number} n
 * @param {number} cycleMs
 * @returns {null | {n:number, steps:number[], residualMs:number[], residualSteps:number[], rmsMs:number, onsetSteps:number[]}}
 */
export function fitGrid(phases, n, cycleMs) {
  const stepMs = cycleMs / n;
  const steps = new Array(n).fill(0);
  const onsetSteps = [], residualMs = [], residualSteps = [];
  for (const p of phases) {
    const k = Math.round(p * n);
    if (k >= n) return null;            // snapped onto the closing 1
    if (steps[k]) return null;          // two taps on one step: grid too coarse
    steps[k] = 1;
    const r = p * n - k;                // + = late, in fractions of a step
    onsetSteps.push(k);
    residualSteps.push(r);
    residualMs.push(r * stepMs);
  }
  const rmsMs = Math.sqrt(residualMs.reduce((a, x) => a + x * x, 0) / residualMs.length);
  return { n, steps, onsetSteps, residualMs, residualSteps, rmsMs };
}

/**
 * How tight the taps sit on a grid, as a word and a 0..1 number.
 * 1 = dead on; 0 = taps halfway between steps (no better than chance).
 */
export function gridFit(rmsMs, stepMs) {
  const value = Math.max(0, Math.min(1, 1 - rmsMs / (stepMs / 2)));
  const label = value >= 0.8 ? "tight" : value >= 0.6 ? "loose" : "rough";
  return { value, label };
}

/**
 * Turn one cycle of taps into a pattern, a grid and a feel.
 *
 * @param {number[]} times tap times in ms, in order. With `closed` (default),
 *   the LAST tap is the 1 coming round again and only marks the cycle length.
 * @param {{closed?:boolean, cycleMs?:number, minSteps?:number, maxSteps?:number,
 *          alternatives?:number}} [opts]
 *   `cycleMs` is needed when `closed` is false. Step counts searched default
 *   to 2..32.
 * @returns {{ok:false, reason:string} | {
 *   ok:true, cycleMs:number, taps:number,
 *   n:number, steps:number[], stepMs:number,
 *   feelMs:number[], feelSteps:number[],   // per STEP, 0 where no onset
 *   onsets:{step:number, ms:number}[],
 *   fit:{value:number,label:string}, rmsMs:number,
 *   alternatives:{n:number, steps:number[], rmsMs:number, fit:{value:number,label:string}}[]
 * }}
 */
export function captureTaps(times, opts = {}) {
  const { closed = true, minSteps = 2, maxSteps = 32, alternatives = 3 } = opts;
  const t = (times || []).filter(Number.isFinite);
  const needed = closed ? 3 : 2;
  if (t.length < needed) {
    return { ok: false, reason: closed
      ? "Tap at least two onsets, then the 1 again to close the cycle."
      : "Tap at least two onsets." };
  }
  for (let i = 1; i < t.length; i++) {
    if (t[i] <= t[i - 1]) return { ok: false, reason: "Tap times must increase." };
  }
  const t0 = t[0];
  const cycleMs = closed ? t[t.length - 1] - t0 : opts.cycleMs;
  if (!(cycleMs > 0)) return { ok: false, reason: "No cycle length: close the loop by tapping the 1 again." };
  const onsetTimes = closed ? t.slice(0, -1) : t;
  const phases = onsetTimes.map((x) => (x - t0) / cycleMs);
  if (phases.some((p) => p >= 1)) {
    return { ok: false, reason: "A tap falls after the cycle's end." };
  }

  const fits = [];
  for (let n = Math.max(minSteps, onsetTimes.length); n <= maxSteps; n++) {
    const f = fitGrid(phases, n, cycleMs);
    if (!f) continue;
    const cost = f.rmsMs + STEP_PRICE_MS * n + gridPrior(n);
    fits.push({ ...f, cost });
  }
  if (!fits.length) {
    return { ok: false, reason: "Taps are too close together to tell apart on any grid up to " + maxSteps + " steps." };
  }
  fits.sort((a, b) => a.cost - b.cost);
  const best = fits[0];
  const stepMs = cycleMs / best.n;

  const feelSteps = new Array(best.n).fill(0);
  const feelMs = new Array(best.n).fill(0);
  best.onsetSteps.forEach((k, i) => {
    // Clamp to the range the playback engines can schedule (MAX_SHIFT), the
    // same ceiling the generated push/pull walk observes.
    const s = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, best.residualSteps[i]));
    feelSteps[k] = s;
    feelMs[k] = s * stepMs;
  });

  // Alternatives: the next best readings on DIFFERENT grids that are not just
  // the best one subdivided (16 is 8 with every other step empty, which tells
  // the musicker nothing new). Only grids a musicker would recognise are
  // offered — the common ones and the small odd ones (5, 7, 9) — so the choice
  // reads "straight or triplet?", not "20 or 28?".
  const alts = [];
  for (const f of fits.slice(1)) {
    if (alts.length >= alternatives) break;
    if (gridPrior(f.n) > 0) continue;
    const isMultiple = f.n % best.n === 0 && f.onsetSteps.every((k, i) => k === best.onsetSteps[i] * (f.n / best.n));
    if (isMultiple) continue;
    if (alts.some((a) => a.n % f.n === 0 || f.n % a.n === 0)) continue;
    const fit = gridFit(f.rmsMs, cycleMs / f.n);
    if (fit.label === "rough") continue;   // no better than guessing: not a reading
    alts.push({ n: f.n, steps: f.steps, rmsMs: f.rmsMs, fit });
  }

  return {
    ok: true,
    cycleMs,
    taps: onsetTimes.length,
    n: best.n,
    steps: best.steps,
    stepMs,
    feelMs,
    feelSteps,
    onsets: best.onsetSteps.map((k) => ({ step: k, ms: feelMs[k] })),
    fit: gridFit(best.rmsMs, stepMs),
    rmsMs: best.rmsMs,
    alternatives: alts,
  };
}

/**
 * The tempo at which a pattern of `n` steps, `group` steps to a beat, lasts
 * `cycleMs` — i.e. what to set so playback runs at the tapped speed.
 * Returns null when that falls outside `[min, max]` BPM.
 */
export function tappedTempo(cycleMs, n, group = 4, min = 40, max = 240) {
  const bpm = 60000 / ((cycleMs / n) * group);
  return bpm >= min && bpm <= max ? bpm : null;
}
