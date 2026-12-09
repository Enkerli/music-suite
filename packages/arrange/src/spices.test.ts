import { describe, expect, it } from "vitest";
import {
  arrange, framesFromLeadsheet, defaultWeights, SAX_SOLI, SECTIONS, SPICES, spiceWeights, spiceCandidateOptions, spiceMetrics,
  type MelodyNote, type SpiceId,
} from "./index.js";

// Each spice moves its own measure towards its target, and nothing changes when none is on (docs/SPICES.md).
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
const run = (ids: SpiceId[], section = SAX_SOLI) =>
  arrange(TUNE, FRAMES, { section, weights: spiceWeights(defaultWeights(), ids), candidates: spiceCandidateOptions(ids) });
const measure = (ids: SpiceId[], section = SAX_SOLI) => spiceMetrics(run(ids, section));

describe("spices", () => {
  it("change nothing when none is on", () => {
    const a = arrange(TUNE, FRAMES, { section: SAX_SOLI });
    expect(run([]).trace.notes.map((t) => t.notes.join())).toEqual(a.trace.notes.map((t) => t.notes.join()));
  });
  it("each is data with a standard name, a target and weights", () => {
    for (const s of SPICES) {
      expect(s.name.length).toBeGreaterThan(3);
      expect(Object.keys(s.target).length).toBeGreaterThan(0);
      expect(Object.keys(s.weights).length).toBeGreaterThan(0);
    }
  });
  it.each([
    ["augmented", "augmented"], ["quartal", "adjFourths"], ["fifths", "adjFifths"],
    ["upper-triads", "top4th"], ["pedal", "pedal"],
  ] as const)("%s raises %s well above the plain soli", (id, key) => {
    const off = measure([])[key], on = measure([id])[key];
    expect(on).toBeGreaterThan(off + 0.15);
  });
  it("augmented triads are planed, as the references are", () => {
    expect(measure(["augmented"]).planed).toBeGreaterThan(measure([]).planed + 0.2);
  });
  it("leave barbershop and SATB alone", () => {
    for (const k of ["barbershop", "satb"] as const) {
      const s = SECTIONS[k]!;
      const a = arrange(TUNE, FRAMES, { section: s });
      const b = run(["augmented", "fifths"], s);
      expect(b.trace.notes.every((t) => !["augmented", "fifths"].includes(t.technique))).toBe(true);
      expect(a.trace.notes.length).toBe(b.trace.notes.length);
    }
  });
});

// For tuning: print each spice's measures next to its target (VITEST_SPICES=1).
if (process.env.VITEST_SPICES) {
  const r = (x: number) => Math.round(x * 100) / 100;
  console.log("none", JSON.stringify(Object.fromEntries(Object.entries(measure([])).map(([k, v]) => [k, r(v)]))));
  for (const s of SPICES) {
    const got = measure([s.id]);
    console.log(s.id, Object.entries(s.target).map(([k, v]) => `${k} ${r(got[k as keyof typeof got])} (target ${v})`).join(", "),
      "| techniques", JSON.stringify(run([s.id]).trace.summary.techniques));
  }
}
