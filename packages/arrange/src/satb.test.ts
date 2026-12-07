import { describe, expect, it } from "vitest";
import {
  arrange, arrangeVersions, framesFromLeadsheet, chordRoles, leadingTonePc, satbTransition,
  SATB, sectionStyle, SAX_SOLI, BARBERSHOP, type MelodyNote, type Candidate,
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

// A chorale phrase in C, two chords a bar, ending V7-I.
const CHORDS = "C F | C G | Am D7 | G G7 | C Am | Dm G7 | C";
const MEL = line([["E5", 2], ["F5", 2], ["E5", 2], ["D5", 2], ["C5", 2], ["D5", 1], ["C5", 1], ["B4", 4],
  ["C5", 2], ["C5", 2], ["A4", 2], ["B4", 2], ["C5", 4]]);
const frames = framesFromLeadsheet(CHORDS);
const r = arrange(MEL, frames, { section: SATB });

describe("chord roles and leading tones", () => {
  it("names the members", () => {
    expect(chordRoles({ symbol: "G7", rootPc: 7, pcs: [7, 11, 2, 5] })).toEqual({ root: 7, third: 11, fifth: 2, seventh: 5 });
    expect(chordRoles({ symbol: "Am", rootPc: 9, pcs: [9, 0, 4] }).seventh).toBeNull();
  });
  it("a dominant seventh, or a major triad going up a fourth, has a leading tone", () => {
    expect(leadingTonePc({ symbol: "G7", rootPc: 7, pcs: [7, 11, 2, 5] })).toBe(11);
    expect(leadingTonePc({ symbol: "G", rootPc: 7, pcs: [7, 11, 2] }, { symbol: "C", rootPc: 0, pcs: [0, 4, 7] })).toBe(11);
    expect(leadingTonePc({ symbol: "G", rootPc: 7, pcs: [7, 11, 2] }, { symbol: "Am", rootPc: 9, pcs: [9, 0, 4] })).toBeNull();
    expect(leadingTonePc({ symbol: "Am", rootPc: 9, pcs: [9, 0, 4] })).toBeNull();
  });
});

describe("arrange: SATB", () => {
  it("is the style of the SATB section, and only of it", () => {
    expect(sectionStyle(SATB)).toBe("satb");
    expect(sectionStyle(SAX_SOLI)).toBe("soli");
    expect(sectionStyle(BARBERSHOP)).toBe("barbershop");
  });

  it("keeps the melody in the soprano, the voices in range, in order and spaced", () => {
    expect(r.trace.notes.map((t) => t.notes[0])).toEqual(MEL.map((n) => n.pitch));
    for (const t of r.trace.notes) {
      const [s, a, te, b] = t.notes as number[];
      expect(s).toBeGreaterThan(a!);
      expect(a).toBeGreaterThan(te!);
      expect(te).toBeGreaterThan(b!);
      expect(s! - a!).toBeLessThanOrEqual(12);
      expect(a! - te!).toBeLessThanOrEqual(12);
      expect(te! - b!).toBeLessThanOrEqual(19);
      [a, te, b].forEach((n, k) => {
        expect(n!).toBeGreaterThanOrEqual(SATB[k + 1]!.range[0]);
        expect(n!).toBeLessThanOrEqual(SATB[k + 1]!.range[1]);
      });
    }
  });

  it("voices complete chords: root, third, and the seventh when there is one", () => {
    for (const t of r.trace.notes) {
      const f = frames.find((x) => x.chord.symbol === t.chord)!.chord;
      const roles = chordRoles(f);
      const pcs = new Set((t.notes as number[]).map((n) => n % 12));
      expect(pcs.has(roles.root)).toBe(true);
      expect(pcs.has(roles.third)).toBe(true);
      if (roles.seventh !== null) expect(pcs.has(roles.seventh)).toBe(true);
    }
  });

  it("no parallel fifths or octaves; the leading tone rises and the seventh falls", () => {
    expect(r.features.par58 ?? 0).toBe(0);
    expect(r.features.leadingTone ?? 0).toBe(0);
    expect(r.features.seventhRes ?? 0).toBe(0);
    const g7 = r.trace.notes.findIndex((t) => t.chord === "G7");
    const [x, y] = [r.trace.notes[g7]!.notes as number[], r.trace.notes[g7 + 1]!.notes as number[]];
    x.forEach((n, i) => {
      if (n % 12 === 5) expect(y[i]! - n).toBeLessThan(0); // F falls
      if (n % 12 === 11) expect(y[i]! - n).toBe(1);        // B rises
    });
  });

  it("ties a voice that stays put instead of striking it again", () => {
    const alto = r.parts[1]!.notes;
    expect(alto.length).toBeLessThan(MEL.length);
    for (let i = 1; i < alto.length; i++) {
      const p = alto[i - 1]!, n = alto[i]!;
      if (p.startTick + p.durationTicks === n.startTick) expect(n.pitch).not.toBe(p.pitch);
    }
  });

  it("a soprano passing tone passes over held voices", () => {
    const pass = arrange(line([["C5", 1], ["D5", 1], ["E5", 2]]), framesFromLeadsheet("C"), { section: SATB });
    const [a, b] = pass.trace.notes;
    expect(b!.technique).toBe("satb-passing");
    expect(b!.notes.slice(1)).toEqual(a!.notes.slice(1)); // they move with the chord tones, if at all
  });

  it("in minor: the raised leading tone resolves, no augmented seconds", () => {
    const minor = arrange(line([["E5", 2], ["D5", 2], ["C5", 2], ["B4", 2], ["A4", 4]]),
      framesFromLeadsheet("Am Dm | E7 E7 | Am"), { section: SATB });
    expect(minor.features.awkward ?? 0).toBe(0);
    expect(minor.features.leadingTone ?? 0).toBe(0);
    expect(minor.features.par58 ?? 0).toBe(0);
  });

  it("satbTransition finds parallel fifths, hidden octaves, and an unresolved seventh", () => {
    const C = { symbol: "C", rootPc: 0, pcs: [0, 4, 7] }, G7 = { symbol: "G7", rootPc: 7, pcs: [7, 11, 2, 5] }, D = { symbol: "Dm", rootPc: 2, pcs: [2, 5, 9] };
    const cand = (notes: number[], chord: typeof C): Candidate => ({ technique: "satb-root", notes, features: {}, why: "", chord });
    // C (G4 E4 C4 C3) to Dm (A4 F4 D4 D3): soprano/bass parallel fifths over octaves? G-C is a fifth; A-D too.
    expect(satbTransition(cand([67, 64, 60, 48], C), cand([69, 65, 62, 50], D)).par58).toBeGreaterThan(0);
    // G7 to C with the seventh (F4) going up: unresolved.
    expect(satbTransition(cand([71, 65, 62, 43], G7), cand([72, 67, 64, 48], C)).seventhRes).toBe(1);
  });

  it("versions lean only toward SATB techniques", () => {
    for (const v of arrangeVersions(MEL, frames, { section: SATB, count: 3, seed: 5 }).slice(1)) expect(v.lean).toMatch(/satb-/);
  });
});
