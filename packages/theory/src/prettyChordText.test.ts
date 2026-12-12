import { describe, expect, it } from "vitest";
import { prettyChordText } from "./chordSymbol.js";

describe("prettyChordText", () => {
  it("turns ASCII accidentals on roots, basses and degrees into Unicode", () => {
    expect(prettyChordText("Bb7 | Ebm7b5 | F#maj7#11")).toBe("B♭7 | E♭m7♭5 | F♯maj7♯11");
    expect(prettyChordText("C7b9/Bb")).toBe("C7♭9/B♭");
    expect(prettyChordText("Cdimbb7")).toBe("Cdim𝄫7");
    expect(prettyChordText("Gb")).toBe("G♭");
  });

  it("leaves words that contain a b alone", () => {
    expect(prettyChordText("Absus4 | Dbdim | Gadd9 | Bm")).toBe("A♭sus4 | D♭dim | Gadd9 | Bm");
  });

  it("passes Unicode and plain text through", () => {
    expect(prettyChordText("B♭7♯9 | Dm7 | G7 | Cmaj7")).toBe("B♭7♯9 | Dm7 | G7 | Cmaj7");
    expect(prettyChordText("")).toBe("");
  });
});
