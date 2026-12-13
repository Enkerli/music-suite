import { describe, it, expect } from "vitest";
import { parseUPI, parsePolyUPI, euclid } from "@enkerli/upi";
import { tapNotation, feelKey, tapFeelScales, appendLane } from "./tap-feel.js";

const parses = (u, steps) => parseUPI(u, { n: steps.length }).steps.map(Number);

describe("tapNotation", () => {
  it("names a Euclidean pattern by its formula", () => {
    expect(tapNotation(euclid(3, 8))).toBe("E(3,8)");
  });
  it("keeps a rotation, and the result parses back exactly", () => {
    const s = [0, 1, 0, 0, 1, 0, 0, 1];
    expect(parses(tapNotation(s), s)).toEqual(s);
  });
  it("falls back to hex when no single generator fits (son clave)", () => {
    const son = [1,0,0,1,0,0,1,0,0,0,1,0,1,0,0,0];
    const u = tapNotation(son);
    expect(u).toMatch(/^0x[0-9A-F]+:16$/);
    expect(parses(u, son)).toEqual(son);
  });
});

describe("tapFeelScales", () => {
  const steps = euclid(3, 8);
  const feel = { on: true, key: feelKey(steps), feelSteps: [0, 0, 0, 0.2, 0, 0, -0.1, 0] };
  it("plays the feel on the pattern it was tapped on", () => {
    const sc = tapFeelScales(feel, steps);
    expect(sc).not.toBe(null);
    expect(sc.reduce((a, x) => a + x, 0)).toBeCloseTo(8, 9);   // cycle length kept
  });
  it("steps aside when the pattern has changed", () => {
    expect(tapFeelScales(feel, euclid(5, 8))).toBe(null);
  });
  it("steps aside when switched off", () => {
    expect(tapFeelScales({ ...feel, on: false }, steps)).toBe(null);
  });
});

describe("appendLane", () => {
  it("an empty field just takes the tapped pattern", () => {
    expect(appendLane("  ", "E(3,8)")).toBe("E(3,8)");
  });
  it("a mono field becomes lane 1 and the tap lane 2", () => {
    const t = appendLane("{101}E(3,8)", "0x9441:16");
    expect(t).toBe("{101}E(3,8) / tap=0x9441:16");
    const p = parsePolyUPI(t, { n: 16 });
    expect(p.ok).toBe(true);
    expect(p.lanes.map((l) => l.label)).toEqual(["lane1", "tap"]);
    expect(p.lanes[1].steps.map(Number).join("")).toBe("1001001000101000");
  });
  it("adds to a poly field and keeps labels and offsets as typed", () => {
    const t = appendLane("kick=E(4,16) / snare=E(2,4)@+12ms", "E(3,8)");
    expect(t).toBe("kick=E(4,16) / snare=E(2,4)@+12ms / tap=E(3,8)");
    expect(parsePolyUPI(t, { n: 16 }).ok).toBe(true);
  });
  it("numbers the label when tap is taken", () => {
    expect(appendLane("kick=E(4,16) / tap=E(3,8)", "E(5,8)"))
      .toBe("kick=E(4,16) / tap=E(3,8) / tap2=E(5,8)");
    expect(appendLane("a=E(4,16) / tap=E(3,8) / tap2=E(5,8)", "E(2,8)"))
      .toBe("a=E(4,16) / tap=E(3,8) / tap2=E(5,8) / tap3=E(2,8)");
  });
  it("leaves scene chains inside a lane alone", () => {
    const t = appendLane("E(3,8)|E(5,8)", "E(2,4)");
    expect(t).toBe("E(3,8)|E(5,8) / tap=E(2,4)");
    expect(parsePolyUPI(t, { n: 16 }).ok).toBe(true);
  });
});
