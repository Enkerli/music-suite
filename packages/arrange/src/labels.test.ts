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

describe("spelling over a chord", () => {
  it("counts the letter up from the root by the degree", async () => {
    const { spellOver } = await import("./index.js");
    expect(spellOver(m("Db4"), chord("Dm7"))).toBe("C♯4");   // a major 7th over D
    expect(spellOver(m("Db4"), chord("A7"))).toBe("C♯4");    // A7's 3rd
    expect(spellOver(m("G3"), chord("Eb7"))).toBe("G3");
    expect(spellOver(m("Bb3"), chord("G7#9"))).toBe("A♯3");  // the ♯9 over a major 3rd
    expect(spellOver(m("Ab3"), chord("G7"))).toBe("A♭3");
    expect(spellOver(m("F#4"), chord("C"))).toBe("F♯4");     // ♯11
    expect(spellOver(m("C4"), chord("C#m"))).toBe("B♯3");    // C#m's 7, an octave lower by its letter
    expect(spellOver(m("Gb4"), chord("Gb"))).toBe("G♭4");
    expect(spellOver(m("Gb4"), undefined)).toBe("G♭4");
    expect(spellOver(m("Eb4"), chord("Cm"), undefined, false)).toBe("E♭");
  });
});

describe("spelling in a key", () => {
  it("spells the key's own notes by its letters, and chord tones by the chord", async () => {
    const { spellOver, keyScale } = await import("./index.js");
    const C = { tonicPc: 0, mode: "major" }, Am = { tonicPc: 9, mode: "minor" }, Eb = { tonicPc: 3, mode: "major" };
    expect(spellOver(m("D4"), chord("A7"), C)).toBe("D4");         // a passing note between C♯ and E
    expect(spellOver(m("Db4"), chord("A7"), C)).toBe("C♯4");       // A7's 3rd
    expect(spellOver(m("Ab3"), chord("E7"), Am)).toBe("G♯3");      // E7's 3rd in A minor
    expect(spellOver(m("F4"), chord("E7"), Am)).toBe("F4");        // the ♭9, in the key
    expect(spellOver(m("Ab3"), chord("Bb7"), Eb)).toBe("A♭3");
    expect(spellOver(m("Db4"), chord("Dm7"), C)).toBe("C♯4");      // in neither: from the chord
    expect(spellOver(m("Gb4"), undefined, { tonicPc: 7, mode: "major" })).toBe("F♯4");
    expect(spellOver(m("Gb4"), undefined, { tonicPc: 5, mode: "major" })).toBe("G♭4");
    expect(spellOver(m("Ab4"), undefined, { tonicPc: 2, mode: "dorian" })).toBe("G♯4"); // D dorian has no flats; a sharp
    expect(keyScale({ tonicPc: 1, mode: "minor" }).map((d) => "CDEFGAB"[d.letter]).join("")).toBe("CDEFGAB");
    expect(spellOver(m("Ab4"), undefined, { tonicPc: 1, mode: "minor" })).toBe("G♯4"); // C♯ minor, not D♭ minor
    expect(spellOver(m("Eb4"), undefined, { tonicPc: 3, mode: "major" })).toBe("E♭4");
  });
});

describe("spelling by direction", () => {
  it("a chromatic note takes a sharp going up and a flat going down", async () => {
    const { spellOver, lineDirection } = await import("./index.js");
    const C = { tonicPc: 0, mode: "major" }, Eb = { tonicPc: 3, mode: "major" };
    expect(lineDirection(m("C4"), m("Db4"), m("D4"))).toBe(1);
    expect(lineDirection(m("D4"), m("Db4"), m("C4"))).toBe(-1);
    expect(lineDirection(m("C4"), m("Db4"), m("Db4"))).toBe(1);    // held: the way it came in
    expect(lineDirection(undefined, m("Db4"), undefined)).toBe(0);
    expect(spellOver(m("Db4"), chord("C"), C, true, 1)).toBe("C♯4");  // C C♯ D
    expect(spellOver(m("Db4"), chord("C"), C, true, -1)).toBe("D♭4");  // D D♭ C
    expect(spellOver(m("Gb4"), chord("C"), C, true, -1)).toBe("G♭4");  // G G♭ F, not the ♯11
    expect(spellOver(m("Gb4"), chord("C"), C, true, 1)).toBe("F♯4");
    expect(spellOver(m("E4"), chord("Eb"), Eb, true, -1)).toBe("E4");   // a white key stays natural
    expect(spellOver(m("Gb4"), chord("Gm"), Eb, true, 1)).toBe("F♯4");  // Gm's own notes still win, but F♯ isn't one
    expect(spellOver(m("Db4"), chord("A7"), C, true, -1)).toBe("C♯4"); // a chord tone keeps the chord's name
    expect(spellOver(m("Ab3"), chord("Bb7"), Eb, true, 1)).toBe("A♭3"); // in the key: the key's name
    expect(spellOver(m("Db4"), undefined, undefined, true, 1)).toBe("C♯4");
  });
});
