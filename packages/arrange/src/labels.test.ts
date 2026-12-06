import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, labelLine, degreeOf, type MelodyNote } from "./index.js";

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const m = (s: string) => {
  const r = /^([A-G](?:b|#)?)(-?\d)$/.exec(s)!;
  return NAMES[r[1]!]! + 12 * (Number(r[2]) + 1);
};
/** A line from [name, beats] pairs ("r" rests). */
const line = (notes: [string, number][], tpb = 480): MelodyNote[] => {
  let t = 0;
  const out: MelodyNote[] = [];
  for (const [p, beats] of notes) {
    if (p !== "r") out.push({ startTick: t, durationTicks: beats * tpb, pitch: m(p) });
    t += beats * tpb;
  }
  return out;
};
const chord = (sym: string) => framesFromLeadsheet(sym)[0]!.chord;
const labels = (sheet: string, notes: [string, number][]) =>
  labelLine(line(notes), framesFromLeadsheet(sheet)).map((l) => (l ? `${l.degree}${l.nct ? ` ${l.nct}` : ""}` : null));

describe("degrees", () => {
  it("names chord tones by their role in the chord", () => {
    expect(degreeOf(m("E3"), chord("C")).degree).toBe("3");
    expect(degreeOf(m("Eb3"), chord("Cm")).degree).toBe("♭3");
    expect(degreeOf(m("Bb2"), chord("C7")).degree).toBe("♭7");
    expect(degreeOf(m("B2"), chord("Cmaj7")).degree).toBe("7");
    expect(degreeOf(m("Gb2"), chord("Cm7b5")).degree).toBe("♭5");
    expect(degreeOf(m("F3"), chord("Csus4")).degree).toBe("4");
    expect(degreeOf(m("C3"), chord("C")).degree).toBe("R");
    expect(degreeOf(m("E3"), chord("C")).chordTone).toBe(true);
  });
  it("names tensions over the chord", () => {
    expect(degreeOf(m("D4"), chord("C7"))).toEqual({ degree: "9", chordTone: false });
    expect(degreeOf(m("Eb4"), chord("C7")).degree).toBe("♯9");
    expect(degreeOf(m("Db4"), chord("C7")).degree).toBe("♭9");
    expect(degreeOf(m("F#4"), chord("C")).degree).toBe("♯11");
    expect(degreeOf(m("A4"), chord("C7")).degree).toBe("13");
    expect(degreeOf(m("A4"), chord("C")).degree).toBe("6");
    expect(degreeOf(m("F4"), chord("C")).degree).toBe("11");
  });
});

describe("non-chord tones", () => {
  it("passing: in and out by step, the same way", () => {
    expect(labels("C", [["C4", 1], ["D4", 1], ["E4", 1], ["G4", 1]])).toEqual(["R", "9 passing", "3", "5"]);
  });
  it("neighbour: out by step and back", () => {
    expect(labels("C", [["E4", 1], ["F4", 1], ["E4", 2]])).toEqual(["3", "11 neighbour", "3"]);
  });
  it("suspension: held over from a chord it belonged to, resolved down by step", () => {
    // F in the F chord, held into C, down to E.
    expect(labels("F | C", [["F4", 4], ["F4", 2], ["E4", 2]])).toEqual(["R", "11 suspension", "3"]);
  });
  it("retardation: the same, resolved up", () => {
    expect(labels("G | C", [["B3", 4], ["B3", 2], ["C4", 2]])).toEqual(["3", "7 retardation", "R"]);
  });
  it("anticipation: the next chord's note, early", () => {
    expect(labels("G7 | C", [["B3", 2], ["D4", 1], ["C4", 1], ["C4", 4]])).toEqual(["3", "5", "11 anticipation", "R"]);
  });
  it("appoggiatura: in by leap, out by step", () => {
    expect(labels("C", [["C4", 1], ["F4", 1], ["E4", 2]])).toEqual(["R", "11 appoggiatura", "3"]);
  });
  it("escape: in by step, out by leap the other way", () => {
    expect(labels("C", [["E4", 1], ["F4", 1], ["C4", 2]])).toEqual(["3", "11 escape", "R"]);
  });
  it("a tension left hanging stays a tension", () => {
    expect(labels("C7", [["C4", 1], ["A4", 3]])).toEqual(["R", "13"]);
  });
  it("a long rest breaks the line", () => {
    expect(labels("C | C", [["E4", 1], ["r", 2], ["D4", 1], ["C4", 1]])).toEqual(["3", "9 appoggiatura", "R"]);
  });
  it("a walking bass's chromatic approach is a passing tone into the next chord", () => {
    expect(labels("C7 | F", [["C3", 1], ["D3", 1], ["E3", 1], ["Gb3", 1], ["F3", 4]]))
      .toEqual(["R", "9 passing", "3", "♯11 neighbour", "R"]);
  });
  it("follows each voice of a stacked part", () => {
    const pad = [...line([["C4", 1], ["D4", 1], ["E4", 2]]), ...line([["G3", 4]])];
    const l = labelLine(pad, framesFromLeadsheet("C"));
    expect(l.map((x) => x?.nct ?? x?.degree)).toEqual(["R", "passing", "3", "5"]);
  });
  it("nothing outside the frames", () => {
    expect(labelLine(line([["C4", 1]]), [])).toEqual([null]);
  });
});
