import { describe, expect, it } from "vitest";
import {
  harmonicTable, pairComplexity, readChord, offsetInContext, scaleInContext, tuneProgression, tuneNotes, quantizeToPcs,
  type Reading,
} from "./intonation.js";

// Pitch classes: C=0, C#=1, D=2, E=4, F=5, G=7, A=9, Bb=10, B=11.
const C = 0, D = 2, E = 4, F = 5, G = 7, A = 9, B = 11;
const chord = (root: number, ivs: number[]) => ({ rootPc: root, pcs: ivs.map((i) => (root + i) % 12) });
const MAJ = [0, 4, 7], MIN = [0, 3, 7], DOM7 = [0, 4, 7, 10], MIN7 = [0, 3, 7, 10], MAJ7 = [0, 4, 7, 11];
const harmonicsOf = (r: Reading) => r.pcs.map((pc) => r.harmonics[pc]);
const cents = (r: Reading, pc: number) => Math.round(r.offsets[pc]! * 10) / 10;
const JUST_FIFTH = 1200 * Math.log2(3 / 2) - 700; // +1.955

describe("harmonics", () => {
  it("the simplest odd harmonic for each interval, within 35 cents of equal temperament", () => {
    expect(harmonicTable().map((l) => l[0]!.h)).toEqual([1, 17, 9, 19, 5, 21, 23, 3, 25, 27, 7, 15]);
    expect(harmonicTable()[10]!.map((x) => x.h)).toEqual([7, 29, 57]); // the minor seventh: 7/4 first
  });
  it("pair complexity is octave-blind: log2 of the two odd harmonics in lowest terms", () => {
    expect(pairComplexity(1, 3)).toBeCloseTo(Math.log2(3)); // a fifth (or a fourth)
    expect(pairComplexity(3, 9)).toBeCloseTo(Math.log2(3)); // 3:9 is 1:3 again
    expect(pairComplexity(5, 3)).toBeCloseTo(Math.log2(15));
  });
});

describe("rule 1: a chord alone is read as one harmonic series", () => {
  it("major triad 4:5:6 over its root, the root at equal temperament", () => {
    const r = readChord(C, [C, E, G]);
    expect(r.fundamentalPc).toBe(C);
    expect(harmonicsOf(r)).toEqual([1, 5, 3]);
    expect([cents(r, C), cents(r, E), cents(r, G)]).toEqual([0, -13.7, 2.0]);
  });
  it("minor triad 10:12:15 (a just 6/5 over a fundamental a major third below), never a wolf fifth", () => {
    const r = readChord(A, chord(A, MIN).pcs);
    expect(r.fundamentalPc).toBe(F);
    expect([r.harmonics[A], r.harmonics[C], r.harmonics[E]]).toEqual([5, 3, 15]);
  });
  it("major seventh 8:10:12:15 and dominant seventh 4:5:6:7", () => {
    expect(harmonicsOf(readChord(C, chord(C, MAJ7).pcs))).toEqual([1, 5, 3, 15]); // C E G B
    const g7 = readChord(G, chord(G, DOM7).pcs);
    expect([g7.harmonics[G], g7.harmonics[B], g7.harmonics[D], g7.harmonics[F]]).toEqual([1, 5, 3, 7]);
    expect(cents(g7, F)).toBe(-31.2); // 7/4
  });
  it("a sus4 chord and a quartal stack keep pure fourths (no third: rule 2 does not bind them)", () => {
    const q = readChord(C, [C, F, 10]); // C F Bb
    expect([q.harmonics[C], q.harmonics[F], q.harmonics[10]]).toEqual([9, 3, 1]); // 9:12:16 over Bb
    expect(q.offsets[F]! - q.offsets[C]!).toBeCloseTo(-JUST_FIFTH); // C–F a just fourth
  });
});

describe("rule 2: the minor seventh is the root's 7th harmonic", () => {
  it("all (default): a minor seventh chord is 12:14:18:21, its third 7/6", () => {
    const r = readChord(D, chord(D, MIN7).pcs);
    expect([r.harmonics[D], r.harmonics[F], r.harmonics[A], r.harmonics[C]]).toEqual([3, 7, 9, 21]);
    expect(r.offsets[C]! - r.offsets[D]!).toBeCloseTo(1200 * Math.log2(7 / 4) - 1000);
  });
  it("dominant: only over a major third; m7 is then 10:12:15:18 (9/5), as rule 1 alone prefers", () => {
    const r = readChord(D, chord(D, MIN7).pcs, null, { harmonicSeventh: "dominant" });
    expect([r.harmonics[D], r.harmonics[F], r.harmonics[A], r.harmonics[C]]).toEqual([5, 3, 15, 9]);
    const g7 = readChord(G, chord(G, DOM7).pcs, null, { harmonicSeventh: "dominant" });
    expect(g7.harmonics[F]).toBe(7 * g7.harmonics[G]!);
  });
  it("none: the same m7 as dominant", () => {
    expect(harmonicsOf(readChord(D, chord(D, MIN7).pcs, null, { harmonicSeventh: "none" })))
      .toEqual(harmonicsOf(readChord(D, chord(D, MIN7).pcs, null, { harmonicSeventh: "dominant" })));
  });
});

describe("rule 3: common tones stay (the maintainer's examples)", () => {
  it("A7 -> Em7: E and G stay where A7 put them; B and D are tuned in their context", () => {
    const [a7, em7] = tuneProgression([chord(A, DOM7), chord(E, MIN7)]);
    expect([cents(a7!, A), cents(a7!, E), cents(a7!, 7)]).toEqual([0, 2.0, -31.2]);
    expect([cents(em7!, E), cents(em7!, 7)]).toEqual([2.0, -31.2]);
    expect([cents(em7!, B), cents(em7!, D)]).toEqual([3.9, -29.2]); // 9 and 21 over A
    expect(em7!.offsets[B]! - em7!.offsets[E]!).toBeCloseTo(JUST_FIFTH); // E–B a just fifth
  });
  it("A7 -> Dm7: A stays, and D is a just fifth below it, whatever the seventh rule", () => {
    for (const harmonicSeventh of ["all", "dominant", "none"] as const) {
      const [, dm7] = tuneProgression([chord(A, DOM7), chord(D, MIN7)], { harmonicSeventh });
      expect(cents(dm7!, A)).toBe(0);
      expect(dm7!.offsets[A]! - dm7!.offsets[D]!).toBeCloseTo(JUST_FIFTH);
    }
  });
  it("C -> Am: C and E stay; A comes in a just major sixth above C", () => {
    const [, am] = tuneProgression([chord(C, MAJ), chord(A, MIN)]);
    expect([cents(am!, C), cents(am!, E), cents(am!, A)]).toEqual([0, -13.7, -15.6]);
  });
  it("a held note never moves: C -> Am7 with E held keeps E where C put it", () => {
    const free = tuneProgression([chord(C, MAJ), chord(A, MIN7)]);
    expect(cents(free[1]!, E)).toBe(35.1); // free: C and G stay, E (struck again) moves 48.8 cents (36/35)
    const held = tuneProgression([chord(C, MAJ), { ...chord(A, MIN7), held: [E] }]);
    expect(cents(held[1]!, E)).toBe(-13.7);
  });
});

describe("drift is free (the pitch level wanders with the harmony)", () => {
  const loop = [chord(D, MIN7), chord(G, DOM7), chord(C, MAJ7), chord(A, MIN7)];
  const passes = [...loop, ...loop, ...loop];
  const levelOf = (rs: Reading[], i: number) => rs[i]!.offsets[rs[i]!.rootPc]!;
  it("all: ii-V-I-vi rises by the septimal comma 64/63 (27.3 cents) each pass", () => {
    const rs = tuneProgression(passes);
    const comma = 1200 * Math.log2(64 / 63);
    expect(levelOf(rs, 4) - levelOf(rs, 0)).toBeCloseTo(comma, 1);
    expect(levelOf(rs, 8) - levelOf(rs, 4)).toBeCloseTo(comma, 1);
  });
  it("dominant: it falls by 2048/2025 (19.6 cents) each pass", () => {
    const rs = tuneProgression(passes, { harmonicSeventh: "dominant" });
    const diaschisma = 1200 * Math.log2(2048 / 2025);
    expect(levelOf(rs, 8) - levelOf(rs, 4)).toBeCloseTo(-diaschisma, 1);
  });
});

describe("the implied scale in context", () => {
  it("G mixolydian over G7: each degree a harmonic of the same fundamental", () => {
    const g7 = readChord(G, chord(G, DOM7).pcs);
    const s = scaleInContext(g7, [G, A, B, C, D, E, F]);
    expect(Math.round(s[A]! * 10) / 10).toBe(3.9); // 9/8
    expect(Math.round(s[E]! * 10) / 10).toBe(5.9); // 27/16
    expect(Math.round(s[C]! * 10) / 10).toBe(-29.2); // 21/16, the avoid note, flat
    expect(offsetInContext(g7, F)).toBeCloseTo(g7.offsets[F]!); // a chord tone as read
  });
  it("quantizes to the scale, ties going the way asked", () => {
    const cMajor = [0, 2, 4, 5, 7, 9, 11];
    expect(quantizeToPcs(61, cMajor)).toBe(60); // C# -> C
    expect(quantizeToPcs(61, cMajor, "up")).toBe(62);
    expect(quantizeToPcs(66, [0, 4, 7])).toBe(67); // F# -> G (one away), not E (two)
    expect(quantizeToPcs(64, cMajor)).toBe(64);
  });
});

describe("timed notes over chords", () => {
  const TPB = 480;
  const spans = [
    { start: 0, end: 4 * TPB, ...chord(A, DOM7) },
    { start: 4 * TPB, end: 8 * TPB, ...chord(E, MIN7) },
  ];
  it("a note takes its pitch where it starts; one held through a change keeps it, and the next chord tunes to it", () => {
    const notes = [
      { pitch: 57, startTick: 0, durationTicks: 4 * TPB },          // A, the first chord only
      { pitch: 67, startTick: 0, durationTicks: 8 * TPB },          // G, held through the change
      { pitch: 59, startTick: 4 * TPB, durationTicks: 4 * TPB },    // B, in Em7
      { pitch: 62, startTick: 5 * TPB, durationTicks: 2 * TPB },    // D, in Em7
    ];
    const { cents, readings } = tuneNotes(notes, spans);
    expect(cents.map((c) => Math.round(c * 10) / 10)).toEqual([0, -31.2, 3.9, -29.2]);
    expect(readings[1]!.offsets[7]).toBeCloseTo(cents[1]!);
  });
  it("no chords: equal temperament", () => {
    expect(tuneNotes([{ pitch: 60, startTick: 0, durationTicks: 1 }], []).cents).toEqual([0]);
  });
});
