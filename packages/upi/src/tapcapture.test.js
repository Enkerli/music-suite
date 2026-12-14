import { describe, it, expect } from "vitest";
import { captureTaps, fitGrid, gridFit, tappedTempo, timingScales, euclid } from "./index.js";

// Seeded jitter so the "human" taps are reproducible.
function jitter(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 2 ** 32) * 2 - 1; };
}
/** Tap times for a step pattern over one cycle, plus the closing 1. */
function tapsFor(steps, cycleMs, { jitterMs = 0, seed = 1, offsets = {} } = {}) {
  const r = jitter(seed);
  const n = steps.length, out = [];
  steps.forEach((on, i) => {
    if (!on) return;
    const j = i === 0 ? 0 : r() * jitterMs;          // the first tap defines the 1
    out.push(1000 + (i / n) * cycleMs + j + (offsets[i] || 0));
  });
  out.push(1000 + cycleMs);
  return out;
}

describe("captureTaps", () => {
  it("asks for more when there are too few taps", () => {
    expect(captureTaps([0, 500]).ok).toBe(false);
    expect(captureTaps([]).ok).toBe(false);
  });

  it("rejects taps that go backwards", () => {
    expect(captureTaps([0, 600, 300, 1000]).ok).toBe(false);
  });

  it("reads exact tresillo taps as E(3,8)", () => {
    const r = captureTaps(tapsFor(euclid(3, 8), 2000));
    expect(r.ok).toBe(true);
    expect(r.n).toBe(8);
    expect(r.steps).toEqual(euclid(3, 8));
    expect(r.rmsMs).toBeCloseTo(0, 6);
    expect(r.fit.label).toBe("tight");
  });

  it("keeps the grid under ordinary human jitter (±20 ms)", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = captureTaps(tapsFor(euclid(5, 8), 2000, { jitterMs: 20, seed }));
      expect(r.n).toBe(8);
      expect(r.steps).toEqual(euclid(5, 8));
    }
  });

  it("finds a 16-step grid when the taps need it", () => {
    const son = [1,0,0,1,0,0,1,0,0,0,1,0,1,0,0,0];   // son clave
    const r = captureTaps(tapsFor(son, 2400, { jitterMs: 12, seed: 9 }));
    expect(r.n).toBe(16);
    expect(r.steps).toEqual(son);
  });

  it("finds a 12-step grid for a bell pattern in triplets", () => {
    const bell = [1,0,1,0,1,1,0,1,0,1,0,1];          // standard pattern
    const r = captureTaps(tapsFor(bell, 2400, { jitterMs: 10, seed: 4 }));
    expect(r.n).toBe(12);
    expect(r.steps).toEqual(bell);
  });

  it("finds an odd grid when the taps aim at one (aksak 2+2+3)", () => {
    const aksak = [1,0,1,0,1,0,0];
    for (const seed of [1, 2, 3]) {
      const r = captureTaps(tapsFor(aksak, 2100, { jitterMs: 15, seed }));
      expect(r.n).toBe(7);
      expect(r.steps).toEqual(aksak);
    }
  });

  it("does not subdivide for nothing: quarter notes stay on 4", () => {
    const r = captureTaps(tapsFor([1, 1, 1, 1], 2000, { jitterMs: 15, seed: 2 }));
    expect(r.n).toBe(4);
  });

  it("reports the feel: a late backbeat comes back as late, in ms", () => {
    const steps = [1,0,1,0, 1,0,1,0];                // quarters on an 8 grid, 2000 ms
    const r = captureTaps(tapsFor(steps, 2000, { offsets: { 2: 30, 6: 30 } }));
    expect(r.ok).toBe(true);
    // Quarters alone pick the 4-step grid; the 2nd and 4th taps sit late.
    expect(r.n).toBe(4);
    expect(r.feelMs[1]).toBeCloseTo(30, 6);
    expect(r.feelMs[3]).toBeCloseTo(30, 6);
    expect(r.feelMs[0]).toBe(0);
  });

  it("the first tap is the 1: its feel is always zero", () => {
    const r = captureTaps(tapsFor(euclid(3, 8), 2000, { jitterMs: 25, seed: 7 }));
    expect(r.feelMs[0]).toBe(0);
    expect(r.steps[0]).toBe(1);
  });

  it("the tapped feel plays back through timingScales without changing the cycle length", () => {
    const r = captureTaps(tapsFor(euclid(5, 8), 2000, { jitterMs: 20, seed: 3 }));
    const sc = timingScales(r.feelSteps);
    const total = sc.reduce((a, x) => a + x, 0);
    expect(total).toBeCloseTo(r.n, 6);
  });

  it("offers a triplet reading beside a swung straight one", () => {
    // Swung eighths: offbeats at 0.62 of each beat, between straight (0.5) and triplet (0.667).
    const beat = 500, times = [];
    for (let b = 0; b < 4; b++) { times.push(1000 + b * beat); times.push(1000 + b * beat + 0.62 * beat); }
    times.push(1000 + 4 * beat);
    const r = captureTaps(times);
    const grids = [r.n, ...r.alternatives.map((a) => a.n)];
    expect(grids).toContain(8);
    expect(grids).toContain(12);
  });

  it("works on an open cycle when the length is given", () => {
    const t = tapsFor(euclid(3, 8), 2000).slice(0, -1);
    const r = captureTaps(t, { closed: false, cycleMs: 2000 });
    expect(r.steps).toEqual(euclid(3, 8));
  });
});

describe("fitGrid / gridFit / tappedTempo", () => {
  it("rejects a grid where two taps share a step", () => {
    expect(fitGrid([0, 0.1, 0.5], 4, 2000)).toBe(null);
  });
  it("rejects a grid where a tap snaps onto the closing 1", () => {
    expect(fitGrid([0, 0.5, 0.95], 4, 2000)).toBe(null);
  });
  it("calls dead-on taps tight and half-step misses rough", () => {
    expect(gridFit(0, 250).label).toBe("tight");
    expect(gridFit(125, 250).label).toBe("rough");
  });
  it("gives the tempo that reproduces the tapped speed", () => {
    expect(tappedTempo(2000, 8, 2)).toBeCloseTo(120, 6);   // 8 eighths in 2 s
    expect(tappedTempo(2000, 16, 4)).toBeCloseTo(120, 6);
    expect(tappedTempo(20000, 4, 4)).toBe(null);            // 12 BPM: out of range
  });
});
