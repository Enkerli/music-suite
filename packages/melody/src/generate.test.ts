import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, createPreferenceModel, effectiveWeights, lineAndChords, arrange } from "@enkerli/arrange";
import { intervalsAbove, mod12 } from "@enkerli/theory";
import {
  generateMelody, melodyVersions, learnMelodyChoice, learnFromExample, melodyFeatures, defaultMelodyWeights,
} from "./index.js";

const EIGHT = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
const FOUR = framesFromLeadsheet("Cm7 | F7 | Bbmaj7 | Bbmaj7");

describe("generateMelody", () => {
  for (const [name, f] of [["eight bars", EIGHT], ["four bars", FOUR]] as const) {
    it(`${name}: in range, in order, filling the progression, landing on the last chord's root or third`, () => {
      const m = generateMelody(f, { seed: 3 });
      expect(m.notes.length).toBeGreaterThan(4);
      for (const n of m.notes) {
        expect(n.pitch).toBeGreaterThanOrEqual(62);
        expect(n.pitch).toBeLessThanOrEqual(79);
      }
      for (let i = 1; i < m.notes.length; i++) {
        const a = m.notes[i - 1]!, b = m.notes[i]!;
        expect(b.startTick).toBeGreaterThan(a.startTick);
        expect(a.startTick + a.durationTicks).toBeLessThanOrEqual(b.startTick);
      }
      const last = m.notes[m.notes.length - 1]!;
      expect(last.startTick + last.durationTicks).toBe(f[f.length - 1]!.end);
      const c = f[f.length - 1]!.chord;
      expect([0, 3, 4]).toContain(mod12(last.pitch - c.rootPc));
    });
  }
  it("puts mostly chord tones on downbeats", () => {
    const m = generateMelody(EIGHT, { seed: 5 });
    const down = m.notes.filter((n) => n.startTick % 1920 === 0);
    const ok = down.filter((n) => {
      const c = EIGHT.find((x) => n.startTick >= x.start && n.startTick < x.end)!.chord;
      return intervalsAbove(c.rootPc, c.pcs).includes(mod12(n.pitch - c.rootPc));
    });
    expect(ok.length / down.length).toBeGreaterThanOrEqual(0.75);
  });
  it("is deterministic for a seed, and another seed gives another line", () => {
    const a = generateMelody(EIGHT, { seed: 9 }).notes;
    expect(generateMelody(EIGHT, { seed: 9 }).notes).toEqual(a);
    expect(generateMelody(EIGHT, { seed: 10 }).notes).not.toEqual(a);
  });
  it("feeds the arranger directly", () => {
    const m = generateMelody(EIGHT, { seed: 2 });
    const r = arrange(m.notes, EIGHT);
    expect(r.trace.notes.map((t) => t.lead)).toEqual(m.notes.map((n) => n.pitch));
  });
});

describe("versions and learning", () => {
  it("gives distinct versions", () => {
    const vs = melodyVersions(EIGHT, { count: 3, seed: 2 });
    expect(vs.length).toBe(3);
    expect(new Set(vs.map((v) => JSON.stringify(v.melody.notes))).size).toBe(3);
  });
  it("a listener who always picks the busiest version gets busier lines", () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const mean = (w?: Record<string, number>) =>
      seeds.reduce((s, seed) => s + generateMelody(EIGHT, { seed, ...(w && { weights: w }) }).notes.length, 0) / seeds.length;
    let model = createPreferenceModel("melody");
    const start = mean();
    for (let round = 0; round < 15; round++) {
      const vs = melodyVersions(EIGHT, { count: 3, seed: round + 1, weights: effectiveWeights(model, defaultMelodyWeights()) });
      let pick = vs[0]!;
      for (const v of vs) if (v.melody.notes.length > pick.melody.notes.length) pick = v;
      model = learnMelodyChoice(model, vs, pick.index);
    }
    const end = mean(effectiveWeights(model, defaultMelodyWeights()));
    expect(end).toBeGreaterThan(start);
  });
  it("learns from an example line: its features get cheaper", () => {
    // A line that leaps a lot (fourths and fifths, no gap fill).
    const ex = [62, 67, 72, 65, 70, 74, 67, 72].map((p, i) => ({ pitch: p, startTick: i * 960, durationTicks: 960 }));
    const f = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | Cmaj7");
    let model = createPreferenceModel("melody");
    const before = effectiveWeights(model, defaultMelodyWeights()).leaps!;
    for (let i = 0; i < 5; i++) model = learnFromExample(model, ex, f, { seed: i + 1 });
    expect(effectiveWeights(model, defaultMelodyWeights()).leaps!).toBeLessThan(before);
  });
});

describe("reading material from elsewhere", () => {
  it("splits a tune from its accompaniment and detects the chords", () => {
    const notes = [
      // melody
      { pitch: 76, startTick: 0, durationTicks: 960 }, { pitch: 77, startTick: 960, durationTicks: 960 },
      { pitch: 79, startTick: 1920, durationTicks: 1920 },
      // C major then F major under it
      ...[48, 52, 55].map((p) => ({ pitch: p, startTick: 0, durationTicks: 1920 })),
      ...[53, 57, 60].map((p) => ({ pitch: p, startTick: 1920, durationTicks: 1920 })),
    ];
    const { line, frames } = lineAndChords(notes);
    expect(line.map((n) => n.pitch)).toEqual([76, 77, 79]);
    expect(frames!.map((f) => f.chord.rootPc)).toEqual([0, 5]);
    expect(Object.keys(melodyFeatures(line, frames!)).some((k) => k.startsWith("cadence@"))).toBe(true);
  });
});
