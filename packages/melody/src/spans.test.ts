import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, createPreferenceModel, effectiveWeights, type MelodyNote } from "@enkerli/arrange";
import { barSpan, spanFeatures, learnSpan, defaultMelodyWeights, generateMelody, melodyVersions } from "./index.js";

const EIGHT = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
const BAR = 1920;

/** Bars 1-2 leap around a chord; bars 3-8 walk by step. Eighth-note-ish quarters. */
const LEAPY_THEN_STEPS: MelodyNote[] = [
  ...[62, 69, 65, 74, 67, 77, 71, 79].map((pitch, i) => ({ pitch, startTick: i * 480, durationTicks: 480 })),
  ...[72, 71, 69, 67, 65, 64, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60, 62, 64, 65, 67]
    .map((pitch, i) => ({ pitch, startTick: 2 * BAR + i * 480, durationTicks: 480 })),
];

describe("barSpan", () => {
  it("counts bars from 1, either way round, after a pickup", () => {
    expect(barSpan(3, 4)).toEqual({ start: 2 * BAR, end: 4 * BAR });
    expect(barSpan(4, 3)).toEqual({ start: 2 * BAR, end: 4 * BAR });
    expect(barSpan(1, 1, { pickup: 480, beatsPerBar: 3 })).toEqual({ start: 480, end: 480 + 1440 });
  });
});

describe("spanFeatures", () => {
  it("keeps only local features, as rates", () => {
    const f = spanFeatures(LEAPY_THEN_STEPS, EIGHT, barSpan(1, 2))!;
    for (const side of [f.span, f.rest]) {
      for (const k of Object.keys(side)) expect(k).not.toMatch(/^(form|cadence|climax)@|^climaxRepeated$|^outOfRange$/);
      for (const k of ["leaps", "bigLeaps", "unfilled", "repeats", "chromatic"]) {
        expect(side[k]).toBeGreaterThanOrEqual(0);
        expect(side[k]).toBeLessThanOrEqual(1);
      }
    }
    expect(f.span.leaps).toBeGreaterThan(0.8);
    expect(f.rest.leaps).toBeLessThan(0.1);
    expect(f.span.perBar).toBe(4);
    expect(f.rest.perBar).toBe(4);
  });
  it("has nothing to compare when a side has fewer than two notes", () => {
    expect(spanFeatures(LEAPY_THEN_STEPS, EIGHT, { start: 100 * BAR, end: 101 * BAR })).toBeUndefined();
    expect(spanFeatures(LEAPY_THEN_STEPS, EIGHT, { start: 0, end: 100 * BAR })).toBeUndefined();
    expect(() => spanFeatures(LEAPY_THEN_STEPS, EIGHT, { start: BAR, end: BAR })).toThrow();
  });
});

describe("learnSpan", () => {
  const leapCost = (m: ReturnType<typeof createPreferenceModel>) => effectiveWeights(m, defaultMelodyWeights()).leaps!;
  it("keeping the leaping bars makes leaps cheaper; cutting them makes leaps dearer", () => {
    const m0 = createPreferenceModel("melody");
    const kept = learnSpan(m0, LEAPY_THEN_STEPS, EIGHT, barSpan(1, 2), "keep");
    const cut = learnSpan(m0, LEAPY_THEN_STEPS, EIGHT, barSpan(1, 2), "cut");
    expect(leapCost(kept)).toBeLessThan(leapCost(m0));
    expect(leapCost(cut)).toBeGreaterThan(leapCost(m0));
    expect(kept.choices).toBe(1);
  });
  it("leaves the model alone when there is nothing to compare", () => {
    const m0 = createPreferenceModel("melody");
    expect(learnSpan(m0, LEAPY_THEN_STEPS, EIGHT, { start: 0, end: 100 * BAR }, "keep")).toBe(m0);
  });
  it("a listener who keeps leaping spans gets leapier lines", () => {
    let m = createPreferenceModel("melody");
    for (let i = 0; i < 12; i++) m = learnSpan(m, LEAPY_THEN_STEPS, EIGHT, barSpan(1, 2), "keep");
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const mean = (w?: Record<string, number>) =>
      seeds.reduce((s, seed) => s + generateMelody(EIGHT, { seed, ...(w && { weights: w }) }).features.leaps!, 0) / seeds.length;
    expect(mean(effectiveWeights(m, defaultMelodyWeights()))).toBeGreaterThan(mean());
  });
  it("works on a generated version", () => {
    const [v] = melodyVersions(EIGHT, { count: 1, seed: 3 });
    const m = learnSpan(createPreferenceModel("melody"), v!.melody.notes, EIGHT, barSpan(3, 4), "cut");
    expect(m.choices).toBe(1);
  });
});
