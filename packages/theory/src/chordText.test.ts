import { describe, expect, it } from "vitest";
import {
  canonicalChordSymbol, canonicalChordText, parseLeadsheet,
  progressionChordText, progressionNumeralText,
} from "./index.js";

describe("the stored chord spelling", () => {
  it("one spelling, however the chord was typed", () => {
    for (const s of ["Dm7", "D-7", "Dmin7", "Dmi7"]) expect(canonicalChordSymbol(s)).toBe("Dm7");
    for (const s of ["Cmaj7", "C∆", "CΔ7", "C∆7"]) expect(canonicalChordSymbol(s)).toBe("Cmaj7");
    expect(canonicalChordSymbol("Bb7")).toBe("B♭7");
    expect(canonicalChordSymbol("Aø")).toBe("Am7♭5");
    expect(canonicalChordSymbol("E7#9")).toBe("E7♯9");
    expect(canonicalChordSymbol("C/E")).toBe("C/E");
    expect(canonicalChordSymbol("Cm")).toBe("Cm");
  });
  it("keeps the root's spelling, and what it can't read", () => {
    expect(canonicalChordSymbol("A#7")).toBe("A♯7");
    expect(canonicalChordSymbol("NC")).toBe("NC");
    expect(canonicalChordSymbol("  ")).toBe("");
  });
  it("bar notation, bar by bar", () => {
    expect(canonicalChordText("C∆ | A-7  D-7 | G7alt |%"))
      .toBe("Cmaj7 | Am7 Dm7 | G7alt | %");
  });
});

describe("a progression as library text", () => {
  const C = { tonic: "C", mode: "major" as const };
  it("chords as heard, repeats written out", () => {
    expect(progressionChordText(parseLeadsheet("D-7 | G7 | C∆ | %", C)))
      .toBe("Dm7 | G7 | Cmaj7 | Cmaj7");
  });
  it("degree chords realize in the key", () => {
    const p = parseLeadsheet("IIm7 | V7 | Imaj7", { tonic: "B♭", mode: "major" });
    expect(progressionChordText(p)).toBe("Cm7 | F7 | B♭maj7");
    expect(progressionNumeralText(p)).toBe("IIm7 | V7 | Imaj7");
  });
  it("numerals only when every chord was written as one", () => {
    expect(progressionNumeralText(parseLeadsheet("IIm7 | G7", C))).toBeUndefined();
  });
});
