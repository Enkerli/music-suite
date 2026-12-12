import { describe, it, expect } from "vitest";
import { MODEL_TPB } from "./cells.js";
import { learn } from "./model.js";
import { spansFromBars } from "./ingest.js";
import { toStyleModel } from "./gloriarp.js";
import { playStyle, sampledSource, STYLE_SOURCE_BARS } from "./style.js";
import type { Clip, Note } from "./types.js";

const FOUR = { numerator: 4, denominator: 4 };
const S = MODEL_TPB / 4;
const n = (pitch: number, step: number, dur = S, vel = 90): Note => ({ pitch, start: step * S, dur, vel });

// Eight comping bars over B♭7, each a little different, folded into a style.
const B = (k: number): Note[] => [n(58, 0, 2 * S, 96), n(62, 0, 2 * S, 92), n(56 + (k % 3), 2 + (k % 4), S, 80), n(65, 6 + (k % 5), S, 70 + k)];
const perf: Clip = {
  source: "perf",
  notes: Array.from({ length: 8 }, (_, k) => B(k).map((x) => ({ ...x, start: x.start + k * 4 * MODEL_TPB }))).flat(),
  context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: spansFromBars("B♭7", MODEL_TPB, FOUR, 8), chordSource: "given" },
  lengthTicks: 8 * 4 * MODEL_TPB,
};
const style = toStyleModel(learn([perf], { id: "funk", mode: "comping" }), { id: "funk-style" });
const fixed = (draws: number[]) => { let i = 0; return () => draws[i++ % draws.length]!; };

describe("playing a GloriArp style", () => {
  it("plays over the chords given, for the rounds asked, on its channel", () => {
    const r = playStyle(style, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 3, rounds: 2, channel: 4 });
    expect(r.bars).toBe(8);
    expect(r.loop.lengthQ).toBe(32);
    expect(r.loop.notes.length).toBeGreaterThan(8);
    expect(r.loop.notes.every((x) => x.ch === 4)).toBe(true);
  });

  it("is the same take for the same seed and settings", () => {
    const o = { progression: "Dm7 | G7", seed: 5, variation: 0.4, wander: 0.6, rounds: 2 };
    expect(playStyle(style, o).loop).toEqual(playStyle(style, o).loop);
  });

  it("without Wander tiles one sample; with it, bars take fresh samples", () => {
    const still = sampledSource(style, 1, 0, fixed([0.5]));
    const len = still.lengthTicks / STYLE_SOURCE_BARS;
    const bar = (p: typeof still, k: number) => p.events.filter((e) => e.onset >= k * len && e.onset < (k + 1) * len).map((e) => [e.onset - k * len, e.note]);
    for (let k = 1; k < STYLE_SOURCE_BARS; k++) expect(bar(still, k)).toEqual(bar(still, 0));
    const moving = sampledSource(style, 1, 1, fixed([0, 0.1, 0, 0.4, 0, 0.7, 0, 0.95]));
    const distinct = new Set([0, 1, 2, 3].map((k) => JSON.stringify(bar(moving, k))));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it("needs chords", () => {
    expect(() => playStyle(style, { progression: " " })).toThrow(/chords/);
  });
});
