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
