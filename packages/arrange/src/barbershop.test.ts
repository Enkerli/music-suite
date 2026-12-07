import { describe, expect, it } from "vitest";
import {
  arrange, arrangeVersions, framesFromLeadsheet, barbershopMembers, ringCost, octaveFit,
  BARBERSHOP, SAX_SOLI, type MelodyNote,
} from "./index.js";

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const m = (s: string) => {
  const r = /^([A-G]b?)(-?\d)$/.exec(s)!;
  return NAMES[r[1]!]! + 12 * (Number(r[2]) + 1);
};
const line = (notes: [string, number][], tpb = 480): MelodyNote[] => {
  let t = 0;
  return notes.map(([p, beats]) => {
    const n = { pitch: m(p), startTick: t, durationTicks: beats * tpb };
    t += beats * tpb;
    return n;
  });
};

// The barbershop "around the circle": I, VI7, II7, V7, I. The melody sits in the lead's range.
const CIRCLE = "C | A7 | D7 | G7 | C";
const MEL = line([
  ["G3", 2], ["E3", 2], ["A3", 2], ["G3", 2], ["Gb3", 3], ["E3", 1],
  ["Gb3", 2], ["A3", 2], ["G3", 2], ["F3", 1], ["E3", 1], ["D3", 2], ["E3", 2],
]);
const pcs = (ns: readonly (number | null)[]) => new Set(ns.filter((n): n is number => n !== null).map((n) => n % 12));

describe("ring: closeness to one fundamental's harmonics", () => {
  it("is 0 for octaves and fifths, small for a major triad, larger for minor", () => {
    expect(ringCost([48, 60, 72])).toBe(0);
    expect(ringCost([48, 55])).toBeCloseTo(0.04, 2);
    const major = ringCost([48, 52, 55]), dom7 = ringCost([48, 52, 55, 58]), minor = ringCost([48, 51, 55]);
    expect(major).toBeCloseTo(0.31, 1);
    expect(dom7).toBeGreaterThan(major);
    expect(dom7).toBeLessThan(1);
    expect(minor).toBeGreaterThan(dom7);
  });
  it("hears the root even with the fifth in the bass", () => {
    expect(ringCost([43, 52, 55, 60])).toBeCloseTo(ringCost([48, 52, 55, 60]), 6);
  });
});

describe("barbershopMembers", () => {
  it("a seventh chord needs all four; a triad three; a tension replaces the fifth", () => {
    expect(barbershopMembers({ symbol: "G7", rootPc: 7, pcs: [7, 11, 2, 5] }, 67)).toMatchObject({ pcs: [7, 11, 2, 5], triad: false });
    expect(barbershopMembers({ symbol: "C", rootPc: 0, pcs: [0, 4, 7] }, 64)).toMatchObject({ pcs: [0, 4, 7], triad: true });
    expect(barbershopMembers({ symbol: "C", rootPc: 0, pcs: [0, 4, 7] }, 62)?.pcs).toEqual([0, 4, 2]);
    expect(barbershopMembers({ symbol: "C", rootPc: 0, pcs: [0, 4, 7] }, 61)).toBeNull();
  });
});

describe("arrange: barbershop", () => {
  const frames = framesFromLeadsheet(CIRCLE);
  const r = arrange(MEL, frames, { section: BARBERSHOP });

  it("keeps the melody in the lead (second part), not on top", () => {
    expect(r.trace.notes.map((t) => t.notes[1])).toEqual(MEL.map((n) => n.pitch));
    expect(r.parts.map((p) => p.part.id)).toEqual(["tenor", "lead", "bari", "bass"]);
  });

  it("every chord tone is voiced as a complete chord, tenor over lead, bass at the bottom", () => {
    for (const t of r.trace.notes) {
      if (!t.technique.startsWith("bb-") || t.technique === "bb-passing") continue;
      const [tenor, lead, bari, bass] = t.notes as number[];
      expect(tenor).toBeGreaterThan(lead!);
      expect(bass).toBeLessThan(Math.min(lead!, bari!));
      const f = frames.find((x) => x.chord.symbol === t.chord)!.chord;
      const want = barbershopMembers(t.technique === "bb-dominant" ? { symbol: "", rootPc: 0, pcs: [] } : f, lead!);
      if (t.technique !== "bb-dominant" && want) for (const pc of want.pcs) expect(pcs(t.notes).has(pc)).toBe(true);
      t.notes.forEach((n, i) => {
        if (i === 1 || n === null) return;
        expect(n).toBeGreaterThanOrEqual(BARBERSHOP[i]!.range[0]);
        expect(n).toBeLessThanOrEqual(BARBERSHOP[i]!.range[1]);
      });
    }
  });

  it("the bass sings roots and fifths", () => {
    for (const t of r.trace.notes) {
      if (t.technique !== "bb-root" && t.technique !== "bb-fifth") continue;
      const f = frames.find((x) => x.chord.symbol === t.chord)!.chord;
      const iv = ((t.notes[3]! - f.rootPc) % 12 + 12) % 12;
      expect([0, 7]).toContain(iv);
    }
  });

  it("a lead on the root of a seventh chord puts the fifth in the bass (no room to double)", () => {
    const a7 = r.trace.notes.find((t) => t.chord === "A7" && t.lead % 12 === 9)!;
    expect(a7.technique).toBe("bb-fifth");
    expect(a7.notes[3]! % 12).toBe(4);
  });

  it("uses chords rather than unison for nearly every note, and the baritone crosses the lead", () => {
    const blocks = r.trace.notes.filter((t) => t.technique !== "unison").length;
    expect(blocks).toBeGreaterThanOrEqual(MEL.length - 1);
    expect(r.trace.notes.some((t) => t.notes[2]! > t.notes[1]!)).toBe(true);
    expect(r.trace.notes.some((t) => t.notes[2]! < t.notes[1]!)).toBe(true);
  });

  it("moves a line that doesn't fit down by octaves into the lead's range", () => {
    const high = MEL.map((n) => ({ ...n, pitch: n.pitch + 24 }));
    expect(octaveFit(high, BARBERSHOP[1]!)).toBe(-24);
    const h = arrange(high, frames, { section: BARBERSHOP });
    expect(h.trace.header.options.leadShift).toBe(-24);
    expect(h.trace.notes.map((t) => t.notes[1])).toEqual(MEL.map((n) => n.pitch));
  });

  it("leaves a sax line where it is", () => {
    expect(octaveFit(line([["Eb5", 1], ["F5", 1], ["G5", 1]]), SAX_SOLI[0]!)).toBe(0);
  });

  it("versions lean only toward barbershop techniques", () => {
    const vs = arrangeVersions(MEL, frames, { section: BARBERSHOP, count: 3, seed: 3 });
    for (const v of vs) {
      if (v.index === 0) continue;
      expect(v.lean).toMatch(/bb-/);
    }
  });
});
