/**
 * Tap it in — the pure parts Serpe's Tap panel and its scheduler share.
 *
 * `@enkerli/upi`'s captureTaps() reads the taps; this decides how the result
 * is WRITTEN into the UPI field and how its feel is PLAYED.
 *
 *  - The field gets the shortest notation that parses back to exactly the
 *    tapped steps: a generator formula when identify() finds one that
 *    round-trips (E(3,8), E(7,12,7)…), else the hex form Serpe already uses.
 *  - The feel is per step, in fractions of a step (microtiming()'s shape), and
 *    plays only while the pattern on stage is still the one that was tapped:
 *    edit the pattern and the feel steps aside instead of landing on the
 *    wrong onsets.
 */
import { identify, parseUPI, analyse, timingScales, splitLanes } from "@enkerli/upi";

/** Notation for a tapped pattern that parses back to exactly these steps. */
export function tapNotation(steps) {
  const same = (a, b) => a.length === b.length && a.every((x, i) => (x ? 1 : 0) === (b[i] ? 1 : 0));
  const best = identify(steps).best;
  if (best && best.terms.length === 1) {
    try {
      const back = parseUPI(best.formula, { n: steps.length }).steps;
      if (same(back, steps)) return best.formula;
    } catch { /* fall through to hex */ }
  }
  return steps.length > 64
    ? "b" + steps.map((x) => (x ? 1 : 0)).join("")
    : `${analyse(steps).hex}:${steps.length}`;
}

/** The key a feel is tied to: the exact step pattern it was tapped on. */
export function feelKey(steps) {
  return (steps || []).map((x) => (x ? 1 : 0)).join("");
}

/**
 * Length multipliers for playing the tapped feel, or null when it should not
 * play (feel off, no capture, or the pattern on stage has changed since).
 */
export function tapFeelScales(tapFeel, steps) {
  if (!tapFeel || !tapFeel.on || !tapFeel.feelSteps) return null;
  if (tapFeel.key !== feelKey(steps)) return null;
  return timingScales(tapFeel.feelSteps);
}

/**
 * Add a tapped pattern as a NEW poly lane on whatever is in the UPI field.
 *
 *  - An empty field just takes the pattern (one lane is mono, no label).
 *  - A mono field becomes lane 1 and the tap becomes lane 2.
 *  - A poly field gets one more lane at the end.
 *
 * The new lane is labelled `tap=`, or `tap2=`, `tap3=`… when that name is
 * taken, so the musicker can tell it apart in the lanes panel and rename it in
 * the field. Lanes keep their own text (labels, `@` offsets, scenes) as typed.
 */
export function appendLane(text, body, base = "tap") {
  const src = String(text || "").trim();
  if (!src) return body;
  const lanes = splitLanes(src);
  const used = new Set(lanes.map((l, i) => {
    const m = /^([A-Za-z][\w-]*)\s*=/.exec(l);
    return m ? m[1] : `lane${i + 1}`;
  }));
  let name = base;
  for (let k = 2; used.has(name); k++) name = `${base}${k}`;
  return `${lanes.join(" / ")} / ${name}=${body}`;
}

/**
 * Tapping along with the playing loop: where in the cycle a tap landed.
 *
 * `clock` is what the scheduler knows at the most recent start of a cycle:
 * `{ start, cycleMs }`, with `start` on the performance.now() timeline. The
 * answer is a phase in [0, 1): 0 is Serpe's 1, not the musicker's first tap.
 * A tap a hair before the 1 comes out just under 1 and folds back onto step 0
 * in foldOnLoop(), early.
 */
export function loopPhase(t, clock) {
  if (!clock || !(clock.cycleMs > 0)) return null;
  const p = ((t - clock.start) / clock.cycleMs) % 1;
  return p < 0 ? p + 1 : p;
}

/**
 * Many taps over one or more passes of the loop, folded onto an n-step grid.
 * Returns { n, steps, counts, feelMs }:
 *  - steps: which steps got at least one tap (what "Keep as lane" writes);
 *  - counts: how many taps landed on each step, across passes;
 *  - feelMs: the mean distance from the grid for each tapped step, in ms
 *    (+ late, − early), 0 where nothing landed.
 */
export function foldOnLoop(phases, n, cycleMs) {
  const steps = Array(n).fill(0), counts = Array(n).fill(0), sum = Array(n).fill(0);
  for (const p of phases) {
    if (!Number.isFinite(p)) continue;
    const x = p * n;
    const k = Math.round(x) % n;
    counts[k]++;
    sum[k] += (x - Math.round(x)) * (cycleMs / n);
    steps[k] = 1;
  }
  const feelMs = sum.map((s, k) => (counts[k] ? s / counts[k] : 0));
  return { n, steps, counts, feelMs };
}
