import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, type MelodyNote } from "@enkerli/arrange";
import { lineSignature, lineSimilarity, sameness, generateMelody } from "./index.js";

const line = (pitches: number[], step = 240, at = 0): MelodyNote[] =>
  pitches.map((pitch, i) => ({ pitch, startTick: at + i * step, durationTicks: step }));

describe("lineSimilarity", () => {
  it("is 1 for a line and itself, and for the same line transposed", () => {
    const a = lineSignature(line([60, 62, 64, 65, 67, 65, 64]));
    const b = lineSignature(line([67, 69, 71, 72, 74, 72, 71]));
    expect(lineSimilarity(a, a).overall).toBe(1);
    expect(lineSimilarity(a, b).overall).toBe(1);
  });
  it("separates intervals, rhythm and contour", () => {
    const a = lineSignature(line([60, 62, 64, 65, 67, 69, 71]));
    const b = lineSignature(line([60, 64, 67, 69, 72, 76, 79])); // same rhythm, all rising, other intervals
    const c = lineSignature(line([60, 62, 64, 65, 67, 69, 71], 160)); // same intervals, triplet eighths
    const ab = lineSimilarity(a, b), ac = lineSimilarity(a, c);
    expect(ab.intervals).toBe(0);
    expect(ab.rhythm).toBe(1);
    expect(ab.contour).toBe(1);
    expect(ac.intervals).toBe(1);
    expect(ac.rhythm).toBe(0);
  });
  it("is 0 for lines with nothing in common", () => {
    const a = lineSignature(line([60, 62, 64, 66, 68]));
    const b = lineSignature(line([72, 65, 70, 59, 66], 360));
    expect(lineSimilarity(a, b).overall).toBe(0);
  });
});

describe("sameness", () => {
  it("is higher for copies than for distinct lines", () => {
    const one = line([60, 62, 64, 62, 67, 65, 64, 62]);
    const copies = sameness([{ notes: one }, { notes: line([62, 64, 66, 64, 69, 67, 66, 64]) }, { notes: one }]);
    expect(copies.similarity.overall).toBe(1);
    expect(copies.nearTwins).toBe(1);
    expect(copies.commonMotif.share).toBe(1);
    const mixed = sameness([
      { notes: one },
      { notes: line([72, 67, 71, 64, 69, 62], 360) },
      { notes: line([60, 60, 65, 65, 70, 70, 75], 160) },
    ]);
    expect(mixed.similarity.overall).toBeLessThan(0.2);
    expect(mixed.commonMotif.share).toBeLessThan(1);
  });
  it("reports the spread of bucket features: 0 when every line shares a bucket", () => {
    const frames = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | Cmaj7");
    const m = generateMelody(frames, { seed: 4 });
    const same = sameness([m, m, m]);
    for (const g of ["contour", "climax", "density", "span", "cadence"]) expect(same.spread[g]).toBe(0);
    const many = sameness([1, 2, 3, 4, 5, 6].map((seed) => generateMelody(frames, { seed, tries: 1 })));
    const total = Object.values(many.spread).reduce((s, x) => s + x, 0);
    expect(total).toBeGreaterThan(0);
    for (const v of Object.values(many.spread)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
