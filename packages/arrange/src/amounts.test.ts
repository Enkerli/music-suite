import { describe, expect, it } from "vitest";
import {
  colourFrames, colourAmounts, colourReach, colourChance, framesFromLeadsheet, spiceWeights, spiceAmounts, spiceCandidateOptions,
  planingWeights, arrangeVersions, counterVersions, tensionZone, tensionPlain, shapeHeadline, voiceLeadingSummary, smoothnessWords,
  type MelodyNote,
} from "./index.js";

// Amounts instead of switches (docs/CONSORT_DESIGN_ANSWERS.md §3.2, §3.4), and versions made again by recipe (§2).
const F = (s: string) => framesFromLeadsheet(s);
const LONG = "C | C | C | C | F | F | F | F | G7 | G7 | G7 | G7 | C | C | Am | Am | C | C | C | C | F | F | G | G";

describe("chord colours by amount", () => {
  it("read a list of ids as everywhere, and drop unknowns and zeros", () => {
    expect(colourAmounts(["approach", "nope"])).toEqual({ approach: 1 });
    expect(colourAmounts({ approach: 0.33, alternate: 0, x: 1 })).toEqual({ approach: 0.33 });
  });
  it("everywhere is what the switch did", () => {
    expect(colourFrames(F(LONG), { alternate: 1 }).edits).toEqual(colourFrames(F(LONG), ["alternate"]).edits);
  });
  it("are seeded: the same seed gives the same chords, and a touch takes fewer chances than everywhere", () => {
    const touch = colourFrames(F(LONG), { approach: 1 / 3, substitute: 1 / 3 }, { seed: 4 });
    expect(colourFrames(F(LONG), { approach: 1 / 3, substitute: 1 / 3 }, { seed: 4 }).edits).toEqual(touch.edits);
    const all = colourFrames(F(LONG), { approach: 1, substitute: 1 }, { seed: 4 });
    expect(touch.edits.length).toBeLessThanOrEqual(all.edits.length);
  });
  it("more of a colour keeps what less of it changed (the same chances, a higher bar)", () => {
    for (const seed of [1, 2, 3, 5, 8]) {
      const places = (a: number) => new Set(colourFrames(F(LONG), { approach: a }, { seed }).edits.map((e) => e.index));
      const few = places(1 / 3), more = places(2 / 3);
      for (const i of few) expect(more.has(i)).toBe(true);
    }
  });
  it("say when the amount let nothing through", () => {
    // Find a seed where a touch skips the only chance.
    const seed = [...Array(50).keys()].find((s) => colourChance(s, "modal", 1) >= 1 / 3)!;
    const r = colourFrames(F("C | F | G | C"), { modal: 1 / 3 }, { seed });
    expect(r.edits).toEqual([]);
    expect(r.notes[0]).toMatchObject({ colour: "modal", skipped: 1 });
  });
  it("tell which colours find something in a tune", () => {
    const reach = colourReach(F("C | F | G | C"));
    expect(reach.modal).toBeGreaterThan(0);
    expect(reach.octatonic).toBe(0);
  });
});

describe("spices by amount", () => {
  const base = { "tech:quartal@short": 0.4, "tech:quartal@mid": 0.4, "tech:quartal@long": 0.4, planed: 0 };
  it("full strength replaces the base's weight; a third moves a third of the way", () => {
    expect(spiceWeights(base, ["quartal"])["tech:quartal@mid"]).toBeCloseTo(-0.7);
    expect(spiceWeights(base, { quartal: 1 / 3 })["tech:quartal@mid"]).toBeCloseTo(0.4 + (-0.7 - 0.4) / 3);
    expect(spiceWeights(base, {})).toEqual(base);
  });
  it("offer their techniques at any amount above off", () => {
    expect(spiceCandidateOptions({ augmented: 0.2 })).toEqual({ spices: ["augmented"] });
    expect(spiceCandidateOptions({ augmented: 0 })).toEqual({});
    expect(spiceAmounts(["pedal"])).toEqual({ pedal: 1 });
  });
  it("planing is a motion of its own", () => {
    expect(planingWeights(base, 0)).toBe(base);
    expect(planingWeights(base, 1).planed).toBeLessThan(planingWeights(base, 0.5).planed!);
  });
});

const line = (pitches: number[], beats: number[]): MelodyNote[] => {
  let t = 0;
  return pitches.map((p, i) => { const n = { pitch: p, startTick: t, durationTicks: beats[i]! * 480 }; t += beats[i]! * 480; return n; });
};
const M = line([75, 74, 72, 70, 69, 72, 75, 76, 77, 79, 77, 75], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
const FR = F("Cm7 | F7 | Bbmaj7");

describe("versions made again by recipe", () => {
  const key = (r: { trace: { notes: { notes: (number | null)[] }[] } }) => r.trace.notes.map((t) => t.notes.join()).join("|");
  it("each version carries its recipe, and the recipes make the same versions", () => {
    const vs = arrangeVersions(M, FR, { count: 3, seed: 9 });
    expect(vs[0]!.recipe).toEqual({ k: 0, lean: null });
    const again = arrangeVersions(M, FR, { count: 3, seed: 9, recipes: vs.map((v) => v.recipe) });
    expect(again.map((v) => key(v.result))).toEqual(vs.map((v) => key(v.result)));
    expect(again.map((v) => v.lean)).toEqual(vs.map((v) => v.lean));
  });
  it("with other weights, version 2 keeps its lean (it stays version 2)", () => {
    const vs = arrangeVersions(M, FR, { count: 3, seed: 9 });
    const again = arrangeVersions(M, FR, { count: 3, seed: 9, weights: { outsideChord: 3 }, recipes: vs.map((v) => v.recipe) });
    expect(again.map((v) => v.lean)).toEqual(vs.map((v) => v.lean));
  });
  it("counterlines too", () => {
    const vs = counterVersions(M, FR, { count: 3, seed: 2 });
    const again = counterVersions(M, FR, { count: 3, seed: 2, recipes: vs.map((v) => v.recipe) });
    expect(again.map((v) => v.lean)).toEqual(vs.map((v) => v.lean));
  });
});

describe("tension's zones, a version's headline, smoothness", () => {
  it("zones: consonant, jazz, out", () => {
    expect([0, 0.2, 0.25, 0.5, 0.75, 0.8].map(tensionZone)).toEqual(["consonant", "consonant", "jazz", "jazz", "jazz", "out"]);
    expect(tensionPlain(0.2)).toBe(true);
    expect(tensionPlain(0.5)).toBe(false);
  });
  it("a headline in words, no numbers", () => {
    const h = shapeHeadline({ outsideChord: 0.01, resting: 0, withLead: 0.8, held: 0.1, herd: 0.6 }, { techniques: { close: 9, drop2: 2 } });
    expect(h).toBe("Calm and close: the parts moving with the tune.");
    const h2 = shapeHeadline({ outsideChord: 0.1, resting: 0.33, withLead: 0.3, held: 0.1, herd: 0.2 }, { roles: ["the bari walks"] });
    expect(h2).toMatch(/^Coloured: lines of their own.*parts rest often; the bari walks\.$/);
    expect(h2).not.toMatch(/\d/);
  });
  it("smoothness: semitones a move", () => {
    const change = (semis: number[]) => ({ tick: 0, from: "C", to: "F", warnings: [],
      moves: semis.map((s, i) => ({ part: i, name: `p${i}`, from: { pitch: 60, tick: 0, end: 0, degree: "R" }, to: { pitch: 60 + s, tick: 0, degree: "R" }, semis: s, kind: Math.abs(s) > 2 ? "leap" : s ? "step" : "common" })) });
    const ch = [change([1, -2, 0]), change([5, 0, 0])] as never;
    expect(voiceLeadingSummary(ch).meanSemis).toBeCloseTo(8 / 6);
    expect(smoothnessWords(ch)).toBe("smooth: 1.3 semitones a move, 1 leap");
  });
});
