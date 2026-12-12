import { describe, it, expect } from "vitest";
import { validateModel, samplePhrase, groove, serializeModel as serializeStyle, looksLikeModel } from "@enkerli/accompaniment";
import { MODEL_TPB } from "./cells.js";
import { learn, Learner } from "./model.js";
import { generate } from "./generate.js";
import { spansFromBars } from "./ingest.js";
import { toStyleModel, mostHeardChord } from "./gloriarp.js";
import { LiveSession } from "./live.js";
import { replay } from "./replay.js";
import type { Clip, Note } from "./types.js";

const FOUR = { numerator: 4, denominator: 4 };
const S = MODEL_TPB / 4;
const n = (pitch: number, step: number, dur = S, vel = 90): Note => ({ pitch, start: step * S, dur, vel });

function clip(notes: Note[], chords: string, bars = 1, source = "t"): Clip {
  return {
    source, notes,
    context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: spansFromBars(chords, MODEL_TPB, FOUR, bars), chordSource: "given" },
    lengthTicks: bars * 4 * MODEL_TPB,
  };
}

// Eight different bars over B♭7, played as one performance: each bar has one
// successor, the shape that made Play replay Alex's Funkastic take in order.
const B = (k: number): Note[] => [n(46, 0, 4 * S, 96), n(56 + (k % 3), 2 + (k % 4), S, 80), n(62, 6 + (k % 5), S, 70 + k)];
const performance = (): Clip => {
  const notes = Array.from({ length: 8 }, (_, k) => B(k).map((x) => ({ ...x, start: x.start + k * 4 * MODEL_TPB }))).flat();
  return clip(notes, "B♭7", 8, "perf");
};

describe("a Learner model as a GloriArp style model", () => {
  it("folds every bar into one bar of statistics over the chord heard most", () => {
    const m = learn([performance(), clip(B(1), "E♭7", 1, "other")], { id: "funk", mode: "comping" });
    expect(mostHeardChord(m)).toBe("B♭7");
    const style = toStyleModel(m, { id: "funk-style" });
    expect(validateModel(style)).toEqual({ ok: true, errors: [] });
    expect(looksLikeModel(JSON.parse(serializeStyle(style)))).toBe(true);
    expect(style).toMatchObject({ id: "funk-style", role: "comping", bars: 1, grid: 4, frame: { symbol: "B♭7" } });
    expect(style.takes).toBe(9);
    // The downbeat bass note was in every bar.
    expect(style.slots[0]!.notes["46"]).toBe(8);
    // The E♭7 bar, moved onto B♭7: its B♭ was the fifth, so it becomes F (the
    // fifth of B♭7), the nearest one to where it was played.
    expect(style.slots[0]!.notes["41"]).toBe(1);
  });

  it("samples different bars on different passes, and plays over any progression", () => {
    const style = toStyleModel(learn([performance()], { id: "funk", mode: "comping" }));
    const a = samplePhrase(style, { seed: 3, pass: 0 }), b = samplePhrase(style, { seed: 3, pass: 1 });
    expect(JSON.stringify(a.events)).not.toBe(JSON.stringify(b.events));
    const out = groove(a, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 3, pass: 0 });
    expect(out.phrase.events.length).toBeGreaterThan(0);
  });

  it("keeps bass and melody as lines, and leaves drums in Learner", () => {
    const bass = learn([clip([n(34, 0), n(41, 8)], "B♭7")], { id: "b", mode: "bass" });
    expect(toStyleModel(bass).role).toBe("bass");
    const drums = learn([{ source: "d", notes: [n(36, 0), n(38, 4)], context: { ticksPerBeat: MODEL_TPB, meter: FOUR } }], { id: "d", mode: "drums" });
    expect(() => toStyleModel(drums)).toThrow(/drum model stays in Learner/);
  });

  it("learns against another chord when asked", () => {
    const style = toStyleModel(learn([performance()], { id: "funk", mode: "comping" }), { chord: "C7" });
    expect(style.frame.symbol).toBe("C7");
    expect(Object.keys(style.slots[0]!.notes).map(Number).every((p) => p % 12 === 0)).toBe(true);
  });
});

describe("Play that wanders", () => {
  const cellsOf = (trace: string[]) => trace.filter((t) => /^bar \d+: cell/.test(t)).map((t) => Number(/cell (\d+)/.exec(t)![1]));

  it("follows the performance at wander 0, and leaves it more as wander rises", () => {
    const m = learn([performance()], { id: "p", mode: "comping" });
    const inOrder = (cells: number[]) => cells.slice(1).filter((c, i) => c === cells[i]! + 1).length;
    let tight = 0, loose = 0;
    for (let seed = 1; seed <= 20; seed++) {
      tight += inOrder(cellsOf(generate(m, { progression: "B♭7", bars: 8, seed, wander: 0 }).trace));
      loose += inOrder(cellsOf(generate(m, { progression: "B♭7", bars: 8, seed, wander: 0.9 }).trace));
    }
    expect(tight).toBeGreaterThan(loose * 2);
  });

  it("keeps the default take as it was (wander 0.25)", () => {
    const m = learn([performance()], { id: "p", mode: "comping" });
    expect(generate(m, { progression: "B♭7", bars: 8, seed: 5 }).notes).toEqual(generate(m, { progression: "B♭7", bars: 8, seed: 5, wander: 0.25 }).notes);
  });

  it("makes a loop of several rounds, each the next pass, so it repeats later", () => {
    const s = new LiveSession({ mode: "comping", models: { comping: learn([performance()], { id: "p", mode: "comping" }) } });
    const one = s.take({ progression: "Dm7 | G7 | Cmaj7 | A7", bars: 4, seed: 2 })!;
    const four = s.take({ progression: "Dm7 | G7 | Cmaj7 | A7", bars: 4, seed: 2, rounds: 4, morph: 0.6, wander: 0.6 })!;
    expect(one.loop.lengthQ).toBe(16);
    expect(four.loop.lengthQ).toBe(64);
    expect(four.take.bars).toBe(16);
    expect(four.take.frames).toHaveLength(16);
    const round = (r: number) => four.loop.notes.filter((x) => x.start >= r * 16 && x.start < (r + 1) * 16).map((x) => [x.pitch, x.start - r * 16]);
    expect(JSON.stringify(round(0))).not.toBe(JSON.stringify(round(1)));
    expect(four.take.trace.filter((t) => t.startsWith("round "))).toHaveLength(4);
  });

  it("replays the bars heard over several rounds too", () => {
    const heard = { notes: B(0), frames: spansFromBars("B♭7", MODEL_TPB, FOUR, 1), meter: FOUR, ticksPerBeat: MODEL_TPB, lengthTicks: 4 * MODEL_TPB, bars: 1 };
    const r = replay(heard, "comping", { progression: "Dm7 | G7", bars: 2, rounds: 3, variety: 0.6, morph: 0.8 });
    expect(r.bars).toBe(6);
    expect(r.loop.lengthQ).toBe(24);
    expect(Math.max(...r.notes.map((x) => x.start))).toBeGreaterThan(4 * 4 * MODEL_TPB);
  });

  it("a learner restored from its model still exports", () => {
    const m = learn([performance()], { id: "p", mode: "comping" });
    expect(toStyleModel(Learner.fromModel(m).model()).takes).toBe(8);
  });
});
