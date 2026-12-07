import { describe, expect, it } from "vitest";
import {
  arrange, arrangeVersions, learnFromChoice, framesFromLeadsheet, defaultWeights,
  createPreferenceModel, recordChoice, effectiveWeights, serializePreferenceModel, parsePreferenceModel,
  type MelodyNote,
} from "./index.js";

const line = (pitches: number[], beats: number[]): MelodyNote[] => {
  let t = 0;
  return pitches.map((p, i) => {
    const n = { pitch: p, startTick: t, durationTicks: beats[i]! * 480 };
    t += beats[i]! * 480;
    return n;
  });
};
const A = { f: framesFromLeadsheet("Cm7 | F7 | Bbmaj7"), m: line([75, 74, 72, 70, 69, 72, 75, 76, 77], [1, 1, 1, 1, 1, 1, 1, 1, 4]) };
const C = { f: framesFromLeadsheet("Bb6 | Eb7"), m: line([70, 72, 74, 73, 74, 77, 79, 78, 79, 75], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 2, 2]) };

describe("recordChoice (Bradley-Terry step)", () => {
  it("makes the chosen version cheaper than the rejected one", () => {
    const base = { a: 1, b: 1 };
    const chosen = { a: 3, b: 0 }, rejected = { a: 0, b: 3 };
    let m = createPreferenceModel("test");
    const before = (w: Record<string, number>) => (w.a ?? 1) * 3 - (w.b ?? 1) * 3; // cost(chosen) - cost(rejected)
    const d0 = before(effectiveWeights(m, base));
    for (let i = 0; i < 5; i++) m = recordChoice(m, chosen, [rejected], { base });
    expect(before(effectiveWeights(m, base))).toBeLessThan(d0);
    expect(m.choices).toBe(5);
    expect(m.history.length).toBe(5);
  });
  it("round-trips as JSON and refuses a model for something else", () => {
    const m = recordChoice(createPreferenceModel("arrange"), { x: 1 }, [{ x: 2 }]);
    expect(parsePreferenceModel(serializePreferenceModel(m), "arrange")).toEqual(m);
    expect(() => parsePreferenceModel(serializePreferenceModel(m), "melody")).toThrow();
  });
});

describe("arrangeVersions", () => {
  it("gives distinct versions, the first being what the weights choose now", () => {
    const vs = arrangeVersions(A.m, A.f, { count: 3, seed: 7 });
    expect(vs.length).toBe(3);
    expect(vs[0]!.result.trace).toEqual(arrange(A.m, A.f).trace);
    const keys = vs.map((v) => v.result.trace.notes.map((t) => t.notes.join()).join("|"));
    expect(new Set(keys).size).toBe(3);
  });
  it("is reproducible from its seed", () => {
    const a = arrangeVersions(C.m, C.f, { count: 3, seed: 3 }).map((v) => v.lean);
    expect(arrangeVersions(C.m, C.f, { count: 3, seed: 3 }).map((v) => v.lean)).toEqual(a);
  });
});

describe("learning a taste from choices", () => {
  it("a listener who always picks the most quartal version gets more quartal voicings", () => {
    const count = (r: ReturnType<typeof arrange>) => r.trace.notes.filter((t) => t.technique === "quartal").length;
    let model = createPreferenceModel("arrange");
    const start = count(arrange(A.m, A.f)) + count(arrange(C.m, C.f));
    for (let round = 0; round < 12; round++) {
      for (const ph of [A, C]) {
        const vs = arrangeVersions(ph.m, ph.f, { count: 3, seed: round + 1, weights: effectiveWeights(model, defaultWeights()) });
        let pick = vs[0]!;
        for (const v of vs) if (count(v.result) > count(pick.result)) pick = v;
        model = learnFromChoice(model, vs, pick.index);
      }
    }
    const w = effectiveWeights(model, defaultWeights());
    const end = count(arrange(A.m, A.f, { weights: w })) + count(arrange(C.m, C.f, { weights: w }));
    expect(end).toBeGreaterThan(start);
  });
});
