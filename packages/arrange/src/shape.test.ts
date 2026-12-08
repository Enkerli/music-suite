import { describe, expect, it } from "vitest";
import { arrange, framesFromLeadsheet, defaultWeights, shapeOf, shapeWeights, shapeWords, shapeCandidateOptions, shapeTies, SAX_SOLI, SECTIONS, type MelodyNote } from "./index.js";

// The shape controls move what they say they move (docs/ARRANGING_SPEC.md §2.5, §3.2; brief T11).
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const m = (s: string) => NAMES[s[0]!]! + 12 * (Number(s.slice(1)) + 1);
const line = (ps: [string, number][], tpb = 480): MelodyNote[] => {
  let t = 0;
  return ps.map(([p, b]) => { const n = { pitch: m(p), startTick: t, durationTicks: b * tpb }; t += b * tpb; return n; });
};
const TUNE = line([
  ["E5", 1], ["D5", 0.5], ["C5", 0.5], ["D5", 1], ["E5", 1], ["G5", 1], ["F5", 0.5], ["E5", 0.5], ["D5", 2],
  ["C5", 1], ["D5", 0.5], ["E5", 0.5], ["F5", 1], ["A5", 1], ["G5", 1.5], ["F5", 0.5], ["E5", 1], ["D5", 1],
  ["E5", 1], ["F5", 0.5], ["G5", 0.5], ["A5", 1], ["G5", 1], ["F5", 1], ["E5", 1], ["D5", 1], ["C5", 1],
]);
const FRAMES = framesFromLeadsheet("C | G | F | C | Dm | G | F G | C");
const run = (c: Parameters<typeof shapeWeights>[1], section = SAX_SOLI) =>
  shapeOf(arrange(TUNE, FRAMES, { section, weights: shapeWeights(defaultWeights(), c), tie: shapeTies(c), candidates: shapeCandidateOptions(c) }), FRAMES);

describe("shape controls", () => {
  it("leave the arrangement as it was at their defaults", () => {
    const a = arrange(TUNE, FRAMES, { section: SAX_SOLI });
    const b = arrange(TUNE, FRAMES, { section: SAX_SOLI, weights: shapeWeights(defaultWeights(), { tension: 0.5, space: 0, independence: 0, holds: 0 }) });
    expect(b.trace.notes.map((t) => t.notes.join())).toEqual(a.trace.notes.map((t) => t.notes.join()));
  });
  it("tension: lower puts fewer notes outside the chord, higher more", () => {
    const lo = run({ tension: 0 }), mid = run({}), hi = run({ tension: 1 });
    expect(lo.outsideChord).toBeLessThan(mid.outsideChord);
    expect(hi.outsideChord).toBeGreaterThan(mid.outsideChord);
  });
  it("tension: turned all the way down, keeps most parts on chord notes", () => {
    expect(run({ tension: 0 }).outsideChord).toBeLessThan(run({}).outsideChord / 2);
  });
  it("space: rests more parts", () => {
    expect(run({ space: 1 }).resting).toBeGreaterThan(run({}).resting + 0.2);
  });
  it("independence: fewer parts move the melody's way", () => {
    expect(run({ independence: 1 }).withLead).toBeLessThan(run({}).withLead);
  });
  it("holds: more parts stay on their note", () => {
    expect(run({ holds: 1 }).held).toBeGreaterThan(run({}).held);
  });
  it("work on SATB too", () => {
    const satb = SECTIONS.satb!;
    expect(run({ independence: 1, holds: 1 }, satb).held).toBeGreaterThanOrEqual(run({}, satb).held);
  });
  it("says the shape in words", () => {
    expect(shapeWords({ outsideChord: 0.04, resting: 0.1, withLead: 0.62, held: 0.3, herd: 0.5 }))
      .toBe("4% outside the chord · 10% resting · 62% moving with the melody · 30% held");
  });
});
