import { describe, expect, it } from "vitest";
import { getAllQualities } from "@enkerli/theory";
import { forteName, setClass } from "./forte.js";

describe("forteName", () => {
  it("names familiar chords and scales", () => {
    expect(forteName([0, 4, 7])).toBe("3-11B"); // major triad
    expect(forteName([0, 3, 7])).toBe("3-11A"); // minor triad
    expect(forteName([0, 4, 7, 10])).toBe("4-27B"); // dominant seventh
    expect(forteName([0, 3, 6, 10])).toBe("4-27A"); // half-diminished seventh
    expect(forteName([0, 4, 7, 11])).toBe("4-20"); // major seventh
    expect(forteName([0, 3, 7, 10])).toBe("4-26"); // minor seventh
    expect(forteName([0, 3, 6, 9])).toBe("4-28"); // diminished seventh
    expect(forteName([0, 4, 8])).toBe("3-12"); // augmented triad
    expect(forteName([0, 2, 4, 7, 9])).toBe("5-35"); // major pentatonic
    expect(forteName([0, 2, 4, 6, 8, 10])).toBe("6-35"); // whole tone
    expect(forteName([0, 2, 4, 5, 7, 9, 11])).toBe("7-35"); // major scale
    expect(forteName([0, 1, 4, 6])).toBe("4-Z15A");
  });

  it("is the same for every transposition and flips A/B under inversion", () => {
    const minor = [0, 3, 7];
    for (let t = 0; t < 12; t++) expect(forteName(minor.map((pc) => pc + t))).toBe("3-11A");
    expect(forteName(minor.map((pc) => -pc))).toBe("3-11B");
  });

  it("leaves sets Forte does not name unnamed", () => {
    expect(forteName([])).toBeNull();
    expect(forteName([0])).toBeNull();
    expect(forteName([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBeNull();
  });

  it("names every quality in the dictionary", () => {
    for (const q of getAllQualities()) {
      const name = forteName(q.pcs);
      expect(name, q.key).toMatch(new RegExp(`^${new Set(q.pcs).size}-Z?\\d+[AB]?$`));
    }
  });

  it("marks a set that is its own inversion with no letter", () => {
    expect(setClass([0, 3, 6, 9]).letter).toBe("");
    expect(setClass([0, 4, 7]).letter).toBe("B");
  });
});
