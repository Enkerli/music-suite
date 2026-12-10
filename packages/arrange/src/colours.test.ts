import { describe, expect, it } from "vitest";
import { colourFrames, framesFromLeadsheet, CHORD_COLOURS, type MelodyNote } from "./index.js";

// Chord colours rewrite the step 1 chords; each says what it changed (docs/SPICES.md, "Chords").
const F = (s: string) => framesFromLeadsheet(s);
const syms = (r: { frames: { chord: { symbol: string } }[] }) => r.frames.map((f) => f.chord.symbol).join(" ");
const C = (bars: string, ids: string[], o = {}) => colourFrames(F(bars), ids, o);

describe("chord colours", () => {
  it("change nothing when none is on", () => {
    const f = F("Dm7 | G7 | Cmaj7 | A7");
    expect(colourFrames(f, []).frames).toEqual(f);
    expect(colourFrames(f, []).edits).toEqual([]);
  });
  it("each has a standard name and a description", () => {
    for (const c of CHORD_COLOURS) expect(c.name.length + c.description.length).toBeGreaterThan(20);
  });
  it("substitute: a dominant falling a fifth takes a dominant a tritone or minor third away", () => {
    const r = C("Dm7 | G7 | Cmaj7 | Cmaj7", ["substitute"]);
    expect(r.edits).toHaveLength(1);
    expect(["Db7", "Bb7", "E7"]).toContain(r.edits[0]!.to);
    expect(r.edits[0]).toMatchObject({ index: 1, from: "G7", colour: "substitute" });
  });
  it("substitute: a dominant that doesn't fall a fifth stays", () => {
    expect(C("C | G7 | Am | F", ["substitute"]).edits).toEqual([]);
  });
  it("modal: IV becomes II in major (Lydian), iv becomes IV in minor (Dorian)", () => {
    expect(syms(C("C | F | G | C", ["modal"]))).toBe("C D G C");
    expect(syms(C("Am | Dm | Em | Am", ["modal"], { tonicPc: 9, mode: "minor" }))).toBe("Am D Em Am");
  });
  it("mediant: a minor chord a third from a major one turns major", () => {
    expect(syms(C("C | Am | F | G", ["mediant"]))).toBe("C A F G");
    expect(syms(C("C | Em | F | G", ["mediant"]))).toBe("C E F G");
    expect(C("C | Dm | G | C", ["mediant"]).edits).toEqual([]);
  });
  it("constant: every chord a major triad on its own root", () => {
    expect(syms(C("Dm7 | G7 | Cmaj7 | Am", ["constant"]))).toBe("D G C A");
  });
  it("augmented: a major chord rising a fourth passes through its augmented triad", () => {
    const r = C("C | F | G7 | C", ["augmented"]);
    expect(syms(r)).toBe("C C+ F G7 C");
    expect(r.frames[1]).toMatchObject({ start: 960, end: 1920 });
    expect(r.edits).toEqual([{ index: 1, colour: "augmented", from: "C", to: "C+" }]);
  });
  it("keep the melody's long notes fitting: a change that would clash stays out", () => {
    // The Lydian II (D major) under a held Eb: a half step above its root, so F stays. Under F#, its third: D.
    const mel: MelodyNote[] = [{ pitch: 63, startTick: 1920, durationTicks: 1920 }];   // Eb over bar 2
    expect(syms(C("C | F | G | C", ["modal"], { melody: mel }))).toBe("C F G C");
    expect(syms(C("C | F | G | C", ["modal"], { melody: [{ pitch: 66, startTick: 1920, durationTicks: 1920 }] }))).toBe("C D G C");
  });
  it("apply together, and are the same for the same seed", () => {
    const a = C("C | Am | Dm7 | G7 | C", ["mediant", "substitute", "augmented"], { seed: 3 });
    const b = C("C | Am | Dm7 | G7 | C", ["mediant", "substitute", "augmented"], { seed: 3 });
    expect(syms(a)).toBe(syms(b));
    expect(a.edits.length).toBeGreaterThanOrEqual(2);
  });
});

describe("chord colours on held chords", () => {
  // A trad tune's functional chords, as Alex got them: long runs of one chord.
  const HELD = "Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7 | Am7 | Am7 | D7 | D7 | D7 | D7 | Am7 | Am7 | D7 | D7 | D7 | D7 | D7 | G";
  const G = { tonicPc: 7 };
  it("alternation: a held chord alternates with a second one, every other bar", () => {
    const r = C(HELD, ["alternate"], G);
    expect(syms(r).split(" ").slice(0, 6)).toEqual(["Gmaj7", "Cmaj7", "Gmaj7", "Cmaj7", "Gmaj7", "Cmaj7"]);
    expect(syms(r).split(" ").slice(12, 16)).toEqual(["D7", "Am7", "D7", "Am7"]);   // the dominant with its ii
  });
  it("alternation: picks the second chord the melody fits", () => {
    // A C# held in every bar: a half step above C, so Cmaj7 is out and another chord comes in.
    const mel = Array.from({ length: 4 }, (_, b) => ({ pitch: 73, startTick: b * 1920, durationTicks: 1920 }));
    const r = C("Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7", ["alternate"], { ...G, melody: mel });
    expect(syms(r)).not.toContain("Cmaj7");
  });
  it("approach dominants: the last bar of a held chord leads into the next", () => {
    const r = C(HELD, ["approach"], G);
    expect(r.frames[9]!.chord.symbol).toBe("E7");    // V of Am7
    expect(r.frames[11]!.chord.symbol).toBe("A7");   // V of D7
  });
  it("octatonic cycle: a held dominant moves by minor thirds", () => {
    const r = C(HELD, ["octatonic"], G);
    expect(syms(r).split(" ").slice(12, 16)).toEqual(["D7", "F7", "Ab7", "B7"]);
  });
  it("together, a static tune moves; and a colour that changes nothing says why", () => {
    const r = C(HELD, ["approach", "alternate", "mediant"], G);
    expect(new Set(r.frames.map((f) => f.chord.symbol)).size).toBeGreaterThan(5);
    expect(r.notes).toEqual([{ colour: "mediant", applies: 0, leftOut: 0, skipped: 0 }]);
  });
});
