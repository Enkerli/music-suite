import { describe, it, expect } from "vitest";
import { heardPhrase, reorderBars, replay } from "./replay.js";
import { MODEL_TPB } from "./cells.js";
import type { CapturedBar, CapturedNote } from "./live.js";

const n = (start: number, pitch: number, len = 0.9, ch = 1): CapturedNote => ({ start, len, pitch, vel: 90, ch });
const held = (pitches: number[]): CapturedNote[] => pitches.map((p) => n(0, p, 4, 16));
const bar = (index: number, notes: CapturedNote[], chordNotes: CapturedNote[] = []): CapturedBar =>
  ({ index, num: 4, den: 4, notes, chordNotes });

// A root-fifth bass line on C, then on F, with C7 and F7 held on the chord channel.
const C7 = held([48, 52, 55, 58]);
const F7 = held([53, 57, 60, 63]);
const bassBars = [
  bar(0, [n(0, 36), n(1, 43), n(2, 36), n(3, 43)], C7),
  bar(1, [n(0, 41), n(1, 48), n(2, 41), n(3, 48)], F7),
];

describe("the heard phrase", () => {
  it("joins consecutive bars with the chords they were heard over", () => {
    const h = heardPhrase(bassBars, "bass")!;
    expect(h.bars).toBe(2);
    expect(h.lengthTicks).toBe(8 * MODEL_TPB);
    expect(h.notes.map((x) => x.pitch)).toEqual([36, 43, 36, 43, 41, 48, 41, 48]);
    expect(h.frames.map((f) => [f.start, f.end, f.chord.rootPc])).toEqual([[0, 4 * MODEL_TPB, 0], [4 * MODEL_TPB, 8 * MODEL_TPB, 5]]);
  });

  it("stops at a gap in the host's bar numbers, and keeps at most maxBars", () => {
    const gap = [bassBars[0]!, { ...bassBars[1]!, index: 5 }];
    expect(heardPhrase(gap, "bass")!.bars).toBe(1);
    expect(heardPhrase(bassBars, "bass", { maxBars: 1 })!.notes[0]!.pitch).toBe(41);
  });

  it("uses Learn over when given, and is null when nothing was played", () => {
    expect(heardPhrase(bassBars, "bass", { learnOver: "G7" })!.frames.map((f) => f.chord.rootPc)).toEqual([7, 7]);
    expect(heardPhrase([bar(0, [], C7)], "bass")).toBeNull();
  });
});

describe("a replay over new chords", () => {
  it("keeps the rhythm and moves the roots and fifths to the new chords", () => {
    const h = heardPhrase(bassBars, "bass")!;
    const r = replay(h, "bass", { progression: "D7 | G7", seed: 1, channel: 2 });
    expect(r.bars).toBe(2);
    expect(r.loop.lengthQ).toBe(8);
    expect(r.loop.notes.map((x) => x.start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(r.loop.notes.every((x) => x.ch === 2)).toBe(true);
    // Bar 1 over D7: D and A. Bar 2 over G7: G and D.
    expect(r.loop.notes.slice(0, 4).map((x) => x.pitch % 12)).toEqual([2, 9, 2, 9]);
    expect(r.loop.notes.slice(4).map((x) => x.pitch % 12)).toEqual([7, 2, 7, 2]);
  });

  it("is the same for the same seed, and stays in the register it was played in", () => {
    const h = heardPhrase(bassBars, "bass")!;
    const a = replay(h, "bass", { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 4, variety: 0.6 });
    const b = replay(h, "bass", { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 4, variety: 0.6 });
    expect(a.loop).toEqual(b.loop);
    expect(a.bars).toBe(4);
    for (const x of a.loop.notes) { expect(x.pitch).toBeGreaterThanOrEqual(34); expect(x.pitch).toBeLessThanOrEqual(50); }
  });

  it("plays drums back as heard, tiled to the bars asked for, on channel 10", () => {
    const drums = [bar(3, [n(0, 36, 0.25, 10), n(1, 38, 0.25, 10)])];
    const r = replay(heardPhrase(drums, "drums")!, "drums", { bars: 2 });
    expect(r.loop.notes.map((x) => [x.start, x.pitch, x.ch])).toEqual([[0, 36, 10], [1, 38, 10], [4, 36, 10], [5, 38, 10]]);
  });

  it("plays drums for as many rounds as asked", () => {
    const drums = [bar(3, [n(0, 36, 0.25, 10), n(1, 38, 0.25, 10)])];
    const r = replay(heardPhrase(drums, "drums")!, "drums", { bars: 1, rounds: 2 });
    expect(r.bars).toBe(2);
    expect(r.loop.notes.map((x) => x.start)).toEqual([0, 1, 4, 5]);
  });
});

describe("Variation and Wander on a replay", () => {
  const four = [0, 1, 2, 3].map((i) => bar(i, [n(0, 36 + i), n(2, 43 + i)], i % 2 ? F7 : C7));

  it("Wander plays the heard bars in another order, even in one round", () => {
    const h = heardPhrase(four, "bass")!;
    const firsts = (w: number, seed: number) =>
      replay(h, "bass", { progression: "C7 | F7 | C7 | F7", seed, wander: w }).loop.notes.filter((x) => x.start % 4 === 0).map((x) => x.pitch);
    expect(firsts(0, 3)).toEqual(firsts(0, 9));
    const moved = [1, 2, 3, 4, 5, 6].some((seed) => JSON.stringify(firsts(1, seed)) !== JSON.stringify(firsts(0, seed)));
    expect(moved).toBe(true);
  });

  it("reorders the chords with the bars, and leaves one bar alone", () => {
    const h = heardPhrase(four, "bass")!;
    let i = 0;
    const draws = [0, 0.99, 0.9, 0, 0.9, 0, 0.9, 0]; // bar 0 → bar 3, the rest stay
    const r = reorderBars(h, 1, () => draws[i++ % draws.length]!);
    expect(r.notes.slice(0, 2).map((x) => x.pitch)).toEqual([39, 46]);
    expect(r.frames[0]!.chord.rootPc).toBe(5);
    expect(reorderBars(heardPhrase([four[0]!], "bass")!, 1, Math.random).notes).toEqual(heardPhrase([four[0]!], "bass")!.notes);
  });

  it("Variation loosens a drum replay, and the same seed gives the same take", () => {
    const hits = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t, k) => ({ ...n(t, k % 2 ? 42 : 36, 0.1, 10), vel: k % 2 ? 60 : 100 }));
    const h = heardPhrase([bar(0, hits)], "drums")!;
    const plain = replay(h, "drums", { bars: 4, seed: 2 });
    const loose = replay(h, "drums", { bars: 4, seed: 2, variety: 1 });
    expect(loose.loop).not.toEqual(plain.loop);
    expect(replay(h, "drums", { bars: 4, seed: 2, variety: 1 }).loop).toEqual(loose.loop);
    expect(loose.notes.length).toBeLessThanOrEqual(plain.notes.length);
  });
});
