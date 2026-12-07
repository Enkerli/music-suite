import { describe, expect, it } from "vitest";
import { adaptiveTuning, melodicCents, justOffsets, tuningCurve, perform, controlEvents, bendValue, type PerformNote } from "./index.js";

const TPB = 480;
const n = (pitch: number, startTick: number, durationTicks: number): PerformNote => ({ pitch, startTick, durationTicks, velocity: 96 });
/** Interval in cents between two tuned notes. */
const iv = (lo: number, loC: number, hi: number, hiC: number) => (hi - lo) * 100 + hiC - loC;
const NONE = { swing: 1, accents: 0, jazzAccents: 0, blend: 0, timing: 0, dynamics: 0, tremolo: 0, scoop: 0, vibrato: { depth: 0 } };

describe("justOffsets", () => {
  it("reads a major triad 4:5:6 and a dominant seventh 4:5:6:7", () => {
    const c = justOffsets([48, 52, 55], 48);
    expect(c[4]! - c[0]!).toBeCloseTo(-13.7, 1);
    expect(c[7]! - c[0]!).toBeCloseTo(2.0, 1);
    const g7 = justOffsets([43, 47, 50, 53], 43);
    expect(g7[5]! - g7[7]!).toBeCloseTo(-31.2, 1); // 7:4
    expect(g7[5]! - g7[11]!).toBeCloseTo(-17.5, 1); // 7:5 tritone
  });
  it("binds the seventh to the root's 7th harmonic only in \"harmonic\" mode", () => {
    // C9 without its fifth (C, B♭, E, D): free, the B♭ is read as 16:9 of C (996 c), the D's fourth below.
    const set = [36, 46, 52, 62];
    const bound = justOffsets(set, 36, "harmonic"), free = justOffsets(set, 36, "free");
    expect(bound[10]! - bound[0]!).toBeCloseTo(-31.2, 1);
    expect(free[10]! - free[0]!).not.toBeCloseTo(-31.2, 1);
  });
});

describe("adaptiveTuning", () => {
  it("tunes a struck triad to the lead: just thirds and fifths, the lead where it is", () => {
    // The lead on top (G4), E3 and C3 under it.
    const lines = [[n(67, 0, 960)], [n(52, 0, 960)], [n(48, 0, 960)]];
    const { cents } = adaptiveTuning(lines, 0);
    expect(cents[0]![0]).toBeCloseTo(0, 1);
    expect(iv(48, cents[2]![0]!, 52, cents[1]![0]!)).toBeCloseTo(1586.3 - 1200, 0); // 5:4
    expect(iv(48, cents[2]![0]!, 67, cents[0]![0]!)).toBeCloseTo(1902, 0); // 3:1
  });

  it("rings a barbershop seventh 4:5:6:7 and a minor triad 10:12:15", () => {
    // G7: bass G2, bari F3, lead B3, tenor D4.
    const { cents } = adaptiveTuning([[n(62, 0, 960)], [n(59, 0, 960)], [n(53, 0, 960)], [n(43, 0, 960)]], 1);
    const [ten, lead, bari, bass] = cents.map((c) => c[0]!);
    expect(lead).toBeCloseTo(0, 1);
    expect(iv(43, bass!, 53, bari!)).toBeCloseTo(968.8, 0);
    expect(iv(43, bass!, 59, lead!) - 1200).toBeCloseTo(386.3, 0);
    expect(iv(43, bass!, 62, ten!) - 1200).toBeCloseTo(702, 0);
    const am = adaptiveTuning([[n(69, 0, 960)], [n(60, 0, 960)], [n(52, 0, 960)]], 0).cents.map((c) => c[0]!);
    expect(iv(60, am[1]!, 69, am[0]!)).toBeCloseTo(884.4, 0); // C up to A 5:3, so A up to C 6:5
    expect(iv(52, am[2]!, 60, am[1]!)).toBeCloseTo(813.7, 0); // E up to C 8:5
  });

  it("leaves held notes alone: what starts tunes to what sounds", () => {
    // A held C (bass); the lead moves from E to G over it.
    const lines = [[n(64, 0, 480), n(67, 480, 480)], [n(48, 0, 960)]];
    const { cents } = adaptiveTuning(lines, 0, { reference: "lead" });
    // At 0 the lead is pinned, the bass tunes to it; at 480 the bass is held, the lead's G is pinned anyway.
    expect(cents[0]![0]).toBeCloseTo(0, 1);
    expect(cents[1]![0]).toBeCloseTo(13.7, 1);
    expect(cents[0]![1]).toBeCloseTo(0, 1);
    // With the bass as reference, the bass stays and the lead moves both times.
    const b = adaptiveTuning(lines, 0, { reference: "bass" }).cents;
    expect(b[1]![0]).toBeCloseTo(0, 1);
    expect(b[0]![0]).toBeCloseTo(-13.7, 1);
    expect(b[0]![1]).toBeCloseTo(2.0, 1);
  });

  it("leaves short off-beat notes at their melodic pitch, and tunes nothing to them", () => {
    const lines = [[n(64, 0, 240), n(65, 240, 60), n(67, 300, 660)], [n(48, 0, 960)]];
    const { cents } = adaptiveTuning(lines, 1, { bpm: 120 });
    expect(cents[0]![1]).toBe(0); // the 60-tick F, off the beat
    expect(cents[0]![0]).toBeCloseTo(-13.7, 1);
  });

  it("keeps the tonic where it is over many rounds of a progression (no comma pump)", () => {
    // Four parts, ii–V–I–vi in C, eight rounds, a whole note per chord, common tones held across.
    const chords = [[50, 57, 60, 65], [43, 59, 62, 65], [48, 55, 60, 64], [45, 57, 60, 64]];
    const parts: PerformNote[][] = [[], [], [], []];
    // A repeated pitch is held over (a common tone kept), not struck again.
    for (let r = 0; r < 8; r++) chords.forEach((ch, k) => ch.forEach((p, v) => {
      const last = parts[v]!.at(-1);
      if (last && last.pitch === p) last.durationTicks += 1920;
      else parts[v]!.push(n(p, (r * 4 + k) * 1920, 1920));
    }));
    const lead = 3;
    const { cents } = adaptiveTuning(parts, lead);
    for (const c of cents[lead]!) expect(Math.abs(c)).toBeLessThan(1e-3);
    // Every C, in any part, stays within a few cents of where it was in the first round.
    const cs = parts.flatMap((l, v) => l.map((x, i) => ({ pc: x.pitch % 12, c: cents[v]![i]! }))).filter((x) => x.pc === 0).map((x) => x.c);
    expect(Math.max(...cs) - Math.min(...cs)).toBeLessThan(35);
    expect(Math.max(...cents.flat().map(Math.abs))).toBeLessThanOrEqual(40);
  });

  it("blends a learned scale in, and pull 0 is the scale alone", () => {
    const profile = { tonicPc: 9, degreeCents: [24, 62, 200, 293, 396, 486, 575, 700, 775, 906, 996, 1072] };
    expect(melodicCents(69, profile)).toBeCloseTo(24);
    expect(melodicCents(72, profile)).toBeCloseTo(-7);
    expect(melodicCents(72, profile, 0.5)).toBeCloseTo(-3.5);
    expect(melodicCents(72, null)).toBe(0);
    const lines = [[n(69, 0, 960)], [n(60, 0, 960)]];
    const flat = adaptiveTuning(lines, 0, { profile, pull: 0 }).cents.map((c) => c[0]!);
    expect(flat[0]).toBeCloseTo(24);
    expect(flat[1]).toBeCloseTo(-7);
    // The learned A is 24 c sharp and its C 7 c flat: a 269 c minor third, which the just 6:5 widens
    // by 47 c (more than the default 40 allows).
    const pulled = adaptiveTuning(lines, 0, { profile, maxCents: 60 }).cents.map((c) => c[0]!);
    expect(pulled[0]).toBeCloseTo(24, 1); // the lead holds the learned A
    expect(iv(60, pulled[1]!, 69, pulled[0]!)).toBeCloseTo(884.4, 0); // the C below it a just major sixth (5:3)
  });

  it("never moves a note more than maxCents from its melodic pitch", () => {
    const lines = [[n(65, 0, 960)], [n(43, 0, 960)], [n(59, 0, 960)]]; // F over G (a seventh), lead B
    const { cents } = adaptiveTuning(lines, 2, { maxCents: 10 });
    for (const c of cents.flat()) expect(Math.abs(c)).toBeLessThanOrEqual(10 + 1e-9);
  });
});

describe("tuningCurve", () => {
  it("starts at the melodic pitch and settles over the glide", () => {
    const c = tuningCurve(0, -14, 0.5, 0.01, 0.1);
    expect(c[0]).toBe(0);
    expect(c[5]).toBeCloseTo(-7, 5);
    expect(c[10]).toBeCloseTo(-14, 5);
    expect(c.at(-1)).toBeCloseTo(-14, 5);
    expect(tuningCurve(3, -14, 0.5, 0.01, 0).every((x) => x === -14)).toBe(true);
  });
});

describe("perform with adaptive tuning", () => {
  const parts = [
    { notes: [n(67, 0, 1920)], lead: true, channel: 0 },
    { notes: [n(52, 0, 1920)], channel: 1 },
    { notes: [n(48, 0, 1920)], channel: 2 },
  ];
  it("is off unless asked: the bends are as before", () => {
    const a = perform(parts, NONE), b = perform(parts, { ...NONE, tuning: null });
    expect(b).toEqual(a);
    expect(a.every((x) => x.cents === undefined && x.curve.bend.every((v) => v === 0))).toBe(true);
  });
  it("rides the cents on each part's bend (section) and each note's (MPE)", () => {
    const p = perform(parts, { ...NONE, tuning: { glideMs: 0 } });
    const e = p.find((x) => x.pitch === 52)!;
    expect(e.cents).toBeCloseTo(-15.64, 1);
    expect(e.curve.bend.every((v) => Math.abs(v - e.cents!) < 1e-9)).toBe(true);
    const ev = controlEvents(p, { output: "section" });
    const bendOn1 = ev.find((x) => x.bytes[0] === 0xe1)!;
    expect(bendOn1.bytes[1]! | (bendOn1.bytes[2]! << 7)).toBe(bendValue(e.cents!, 2));
    const mpe = perform(parts, { ...NONE, output: "mpe", tuning: { glideMs: 0 } });
    const m = mpe.find((x) => x.pitch === 52)!;
    const evm = controlEvents(mpe, { output: "mpe" }).find((x) => x.bytes[0] === (0xe0 | m.channel))!;
    expect(evm.bytes[1]! | (evm.bytes[2]! << 7)).toBe(bendValue(m.cents!, 48));
  });
  it("glides from the melodic pitch into the chord", () => {
    const p = perform(parts, { ...NONE, tuning: { glideMs: 90 } });
    const e = p.find((x) => x.pitch === 52)!;
    expect(e.curve.bend[0]).toBe(0);
    expect(e.curve.bend.at(-1)).toBeCloseTo(e.cents!, 6);
  });
});
