import { describe, it, expect } from "vitest";
import {
  chordRoles, chordCore, degreeOf, degreePc, nearestPitch, framesFromLeadsheet, frameAt, resolveChords,
} from "./overChord.js";

const C7 = { rootPc: 0, pcs: [0, 4, 7, 10] };
const Cm = { rootPc: 0, pcs: [0, 3, 7] };
const C = { rootPc: 0, pcs: [0, 4, 7] };
const C6 = { rootPc: 0, pcs: [0, 4, 7, 9] };
const Csus4 = { rootPc: 0, pcs: [0, 5, 7] };
const Cdim7 = { rootPc: 0, pcs: [0, 3, 6, 9] };
const Bhd = { rootPc: 11, pcs: [11, 2, 5, 9] };

describe("chordRoles", () => {
  it("names a seventh chord's members", () => {
    expect(chordRoles(C7)).toEqual({ root: 0, third: 4, fifth: 7, seventh: 10 });
  });
  it("takes a sus4's 4 as its third and gives a triad no seventh", () => {
    expect(chordRoles(Csus4)).toEqual({ root: 0, third: 5, fifth: 7, seventh: null });
  });
  it("reads a diminished seventh's 6 as its seventh, but not a major sixth's", () => {
    expect(chordRoles(Cdim7).seventh).toBe(9);
    expect(chordRoles(C6).seventh).toBe(null);
  });
  it("fills a missing third and fifth", () => {
    expect(chordRoles({ rootPc: 2, pcs: [2] })).toEqual({ root: 2, third: 6, fifth: 9, seventh: null });
  });
});

describe("chordCore", () => {
  it("keeps the sixth as the core's fourth note and leaves the ninth out", () => {
    expect([...chordCore(C6)].sort((a, b) => a - b)).toEqual([0, 4, 7, 9]);
    expect([...chordCore({ rootPc: 0, pcs: [0, 4, 7, 10, 2] })].sort((a, b) => a - b)).toEqual([0, 4, 7, 10]);
  });
});

describe("degreeOf", () => {
  it("names chord tones by role", () => {
    expect(degreeOf(64, C7)).toEqual({ degree: "3", interval: 4, chordTone: true });
    expect(degreeOf(63, Cm).degree).toBe("♭3");
    expect(degreeOf(65, Csus4).degree).toBe("4");
    expect(degreeOf(57, Cdim7).degree).toBe("𝄫7");
    expect(degreeOf(5, Bhd).degree).toBe("♭5");
    expect(degreeOf(9, C6).degree).toBe("6");
  });
  it("names notes outside the chord as tensions over it", () => {
    expect(degreeOf(63, C7)).toEqual({ degree: "♯9", interval: 3, chordTone: false });
    expect(degreeOf(61, C7).degree).toBe("♭9");
    expect(degreeOf(65, C7).degree).toBe("11");
    expect(degreeOf(69, C7).degree).toBe("13");
    expect(degreeOf(69, C).degree).toBe("6");
    expect(degreeOf(68, C).degree).toBe("♭13");
  });
  it("names the root R by default, or 1", () => {
    expect(degreeOf(48, C).degree).toBe("R");
    expect(degreeOf(48, C, { root: "1" }).degree).toBe("1");
  });
});

describe("degreePc", () => {
  it("reads 3, 5 and 7 as the chord's own members", () => {
    expect(degreePc("3", Cm)).toBe(3);
    expect(degreePc("5", Bhd)).toBe(5);
    expect(degreePc("7", Cdim7)).toBe(9);
  });
  it("gives a triad the seventh a jazz player would", () => {
    expect(degreePc("7", C)).toBe(11);
    expect(degreePc("7", Cm)).toBe(10);
  });
  it("reads other degrees as intervals above the root", () => {
    expect(degreePc("♭9", C7)).toBe(1);
    expect(degreePc("♯11", { rootPc: 7, pcs: [7, 11, 2] })).toBe(1);
    expect(degreePc("8", C7)).toBe(0);
  });
  it("is the inverse of degreeOf over the chord's members", () => {
    for (const chord of [C7, Cm, Csus4, Cdim7, Bhd, C6]) {
      for (const pc of chord.pcs) expect(degreePc(degreeOf(pc, chord).degree, chord)).toBe(pc);
    }
  });
});

describe("nearestPitch", () => {
  it("finds the nearest pitch of a class, going down at a tritone", () => {
    expect(nearestPitch(7, 60)).toBe(55);
    expect(nearestPitch(2, 60)).toBe(62);
    expect(nearestPitch(6, 60)).toBe(54);
  });
  it("keeps inside a range when it can", () => {
    expect(nearestPitch(7, 60, [57, 72])).toBe(67);
    // no C between 52 and 56: as close below the range as it can get
    expect(nearestPitch(0, 40, [52, 56])).toBe(48);
  });
});

describe("framesFromLeadsheet", () => {
  it("makes one frame a bar, splitting a bar with two chords", () => {
    const f = framesFromLeadsheet("Dm7 | G7 C", { ticksPerBeat: 480 });
    expect(f.map((x) => [x.start, x.end, x.chord.symbol])).toEqual([[0, 1920, "Dm7"], [1920, 2880, "G7"], [2880, 3840, "C"]]);
    expect(f[1]!.chord.rootPc).toBe(7);
  });
  it("tiles bars out to a count", () => {
    const f = framesFromLeadsheet("C | F", { ticksPerBeat: 4, beatsPerBar: 3, bars: 3 });
    expect(f.map((x) => [x.start, x.chord.symbol])).toEqual([[0, "C"], [12, "F"], [24, "C"]]);
  });
  it("gives no frames when nothing parses", () => {
    expect(framesFromLeadsheet("")).toEqual([]);
  });
});

describe("frameAt", () => {
  it("finds the frame sounding at a tick", () => {
    const f = framesFromLeadsheet("C | F");
    expect(frameAt(f, 0)?.chord.symbol).toBe("C");
    expect(frameAt(f, 1920)?.chord.symbol).toBe("F");
    expect(frameAt(f, 3840)).toBe(null);
  });
});

describe("resolveChords", () => {
  it("lets a lead sheet over detection carry until its next chord; a no-chord holds one slot", () => {
    const detected = ["d0", "d1", "d2", "d3", "d4", "d5"];
    const leadsheet = [undefined, "A", undefined, null, undefined, "B"];
    expect(resolveChords([leadsheet, detected])).toEqual(["d0", "A", "A", null, "d4", "B"]);
  });
  it("without carry, falls through to the next layer wherever a layer says nothing", () => {
    expect(resolveChords([[undefined, "A", undefined], ["x", "y", "z"]], { carry: false })).toEqual(["x", "A", "z"]);
  });
  it("pads to a length", () => {
    expect(resolveChords([["A"]], { length: 3 })).toEqual(["A", "A", "A"]);
  });
});
