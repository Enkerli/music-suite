import { describe, expect, it } from "vitest";
import v from "../vectors/voicing.json";
import {
  fourPartMembers, blockMembers, closeBelow, drop, withBass, spread, quartal,
  minorNinths, isDominantFlat9, crowding, midiToHz,
} from "./voicing.js";

describe("voicing vectors", () => {
  it("fourPartMembers", () => {
    for (const c of v.fourPartMembers) expect(fourPartMembers(c.intervals), c.name).toEqual(c.members);
  });
  it("blockMembers", () => {
    for (const c of v.blockMembers) {
      const r = blockMembers(c.root, c.chord, c.lead);
      if (c.pcs === null) { expect(r, c.name).toBeNull(); continue; }
      expect(r, c.name).not.toBeNull();
      expect([...r!.pcs].sort((a, b) => a - b), c.name).toEqual([...c.pcs].sort((a, b) => a - b));
      expect(r!.substituted?.replaces, c.name).toBe((c as { replaces?: number }).replaces);
    }
  });
  it("closeBelow", () => {
    for (const c of v.closeBelow) expect(closeBelow(c.lead, c.pcs), c.name).toEqual(c.voicing);
  });
  it("drop", () => {
    for (const c of v.drop) expect(drop(c.voicing, c.positions), c.name).toEqual(c.result);
  });
  it("withBass", () => {
    for (const c of v.withBass) expect(withBass(c.voicing, c.pc), c.name).toEqual(c.result);
  });
  it("spread", () => {
    for (const c of v.spread) expect(spread(c.lead, c.root, c.pcs, c.guide), c.name).toEqual(c.voicing);
  });
  it("quartal", () => {
    for (const c of v.quartal)
      expect(quartal(c.lead, c.scale, c.n, { perfectOnly: (c as { perfectOnly?: boolean }).perfectOnly }), c.name).toEqual(c.voicing);
  });
  it("minorNinths and the dominant's own b9", () => {
    for (const c of v.minorNinths) {
      expect(minorNinths(c.voicing), c.name).toEqual(c.pairs);
      const d = (c as { dominantFlat9?: { root: number; chord: number[] } }).dominantFlat9;
      if (d) for (const [lo, hi] of c.pairs) expect(isDominantFlat9(d.root, d.chord, lo, hi)).toBe(true);
    }
  });
  it("crowding", () => {
    for (const c of v.crowding) {
      const r = crowding(c.notes, { minHz: c.minHz });
      expect(r.pairs.map((p) => [p.low, p.high]), c.name).toEqual(c.pairs.map((p) => [p.low, p.high]));
      r.pairs.forEach((p, i) => expect(p.hz).toBeCloseTo(c.pairs[i]!.hz, 5));
      expect(r.cost, c.name).toBeCloseTo(c.cost, 5);
    }
  });
});

describe("voicing behaviour", () => {
  it("midiToHz: A4 is 440, A3 220", () => {
    expect(midiToHz(69)).toBe(440);
    expect(midiToHz(57)).toBeCloseTo(220, 9);
  });
  it("accepts fractional notes in the checks (microtuning)", () => {
    expect(crowding([72, 72.5]).pairs.length).toBe(1);
    expect(minorNinths([60, 73.5])).toEqual([]);
  });
  it("a 30 Hz floor reproduces the usual low-interval limits", () => {
    const crowded = (lo: number, iv: number) => crowding([lo, lo + iv]).pairs.length > 0;
    expect(crowded(48, 3)).toBe(true);   // minor third on C3
    expect(crowded(51, 3)).toBe(true);   // minor third on Eb3 (29.4 Hz)
    expect(crowded(52, 3)).toBe(false);  // minor third on E3
    expect(crowded(46, 4)).toBe(false);  // major third on Bb2
    expect(crowded(45, 4)).toBe(true);   // major third on A2 (28.6 Hz)
    expect(crowded(34, 7)).toBe(true);   // fifth on Bb1 (29 Hz)
    expect(crowded(35, 7)).toBe(false);  // fifth on B1
  });
});
