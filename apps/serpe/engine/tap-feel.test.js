import { describe, it, expect } from "vitest";
import { parseUPI, euclid } from "@enkerli/upi";
import { tapNotation, feelKey, tapFeelScales } from "./tap-feel.js";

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
