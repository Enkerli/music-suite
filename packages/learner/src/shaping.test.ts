import { describe, it, expect } from "vitest";
import { heardPhrase, replay } from "./replay.js";
import { playStyle } from "./style.js";
import { learn } from "./model.js";
import { spansFromBars } from "./ingest.js";
import { toStyleModel } from "./gloriarp.js";
import { MODEL_TPB } from "./cells.js";
import { GLIDE_MS, rhythmProblem, shapingOptions } from "./shaping.js";
import type { CapturedBar, CapturedNote } from "./live.js";
import type { Clip, Note } from "./types.js";

const n = (start: number, pitch: number, len = 0.9, ch = 1): CapturedNote => ({ start, len, pitch, vel: 90, ch });
const held = (pitches: number[]): CapturedNote[] => pitches.map((p) => n(0, p, 4, 16));
const bar = (index: number, notes: CapturedNote[], chordNotes: CapturedNote[] = []): CapturedBar =>
  ({ index, num: 4, den: 4, notes, chordNotes });

// A connected, stepwise line in eighths over C7: the kind of line that slurs, and so can slide.
const C7 = held([48, 52, 55, 58]);
const line = [60, 62, 64, 65, 67, 65, 64, 62];
const melody = heardPhrase([bar(0, line.map((p, i) => n(i / 2, p, 0.5)), C7)], "melody")!;
// A struck chord on every beat: comping, with nothing to slide between.
const comping = heardPhrase([bar(0, [0, 1, 2, 3].flatMap((b) => [60, 64, 67, 70].map((p) => n(b, p, 0.5))), C7)], "comping")!;

const over = { progression: "F7", seed: 1 };

describe("GloriArp's shaping on a replay", () => {
  it("changes nothing until asked: the default take has no slides and the lengths heard", () => {
    const plain = replay(melody, "melody", over);
    const off = replay(melody, "melody", { ...over, rhythm: "  ", gate: "as-played", slide: 0 });
    expect(off.loop).toEqual(plain.loop);
    expect(plain.loop.notes.some((x) => "glide" in x)).toBe(false);
  });

  it("plays the notes on a rhythm typed in (UPI)", () => {
    const r = replay(melody, "melody", { ...over, rhythm: "E(3,8)" });
    // The pattern spans the phrase heard (one bar) once: E(3,8)'s eight steps are eighths, hits on 0, 3 and 6.
    expect(r.loop.notes.map((x) => x.start)).toEqual([0, 1.5, 3]);
  });

  it("says why a rhythm can't be read, and accepts the usual ones", () => {
    expect(rhythmProblem("")).toBeNull();
    expect(rhythmProblem("E(3,8)")).toBeNull();
    expect(rhythmProblem("10010010")).toBeNull();
    expect(rhythmProblem("x..x..x.")).toMatch(/E\(3,8\)/);
    expect(() => replay(melody, "melody", { ...over, rhythm: "x..x..x." })).toThrow(/UPI/);
  });

  it("gates the notes: staccato short, mixed note by note", () => {
    const plain = replay(melody, "melody", over).loop.notes;
    const staccato = replay(melody, "melody", { ...over, gate: "staccato" }).loop.notes;
    const mixed = replay(melody, "melody", { ...over, gate: "mixed" }).loop.notes;
    expect(staccato.map((x) => x.start)).toEqual(plain.map((x) => x.start));
    staccato.forEach((x, i) => expect(x.len).toBeLessThan(plain[i]!.len * 0.6));
    expect(new Set(mixed.map((x) => x.len.toFixed(3))).size).toBeGreaterThan(1);
  });

  it("puts the notes in a pocket of their own, apart from the variety", () => {
    const tight = replay(melody, "melody", { ...over, pocket: 0 }).loop.notes;
    const loose = replay(melody, "melody", { ...over, pocket: 1 }).loop.notes;
    expect(tight.every((x) => Number.isInteger(x.start * 2))).toBe(true);
    expect(loose.some((x) => !Number.isInteger(x.start * 2))).toBe(true);
    // The pitches stay: pocket moves time and loudness, not notes.
    expect(loose.map((x) => x.pitch)).toEqual(tight.map((x) => x.pitch));
  });

  it("slides into joined steps of a line, and marks every other note as not sliding", () => {
    const r = replay(melody, "melody", { ...over, slide: 1 });
    expect(r.loop.notes.every((x) => x.glide === 0 || x.glide === GLIDE_MS)).toBe(true);
    expect(r.loop.notes.some((x) => x.glide === GLIDE_MS)).toBe(true);
    // The first note has nothing to slide from.
    expect(r.loop.notes[0]!.glide).toBe(0);
    // The notes for the .mid carry the same slides.
    expect(r.notes.map((x) => x.glide)).toEqual(r.loop.notes.map((x) => x.glide));
  });

  it("never slides between notes of a chord struck together", () => {
    const r = replay(comping, "comping", { ...over, slide: 1 });
    expect(r.loop.notes.length).toBeGreaterThan(0);
    expect(r.loop.notes.every((x) => x.glide === 0)).toBe(true);
  });

  it("leaves a drum replay alone", () => {
    const kit = heardPhrase([bar(0, [n(0, 36, 0.1, 10), n(1, 38, 0.1, 10), n(2, 36, 0.1, 10), n(3, 38, 0.1, 10)])], "drums")!;
    const plain = replay(kit, "drums", { bars: 1 });
    expect(replay(kit, "drums", { bars: 1, rhythm: "E(3,8)", gate: "staccato", slide: 1, pocket: 1 }).loop).toEqual(plain.loop);
  });
});

describe("GloriArp's shaping on a style take", () => {
  const FOUR = { numerator: 4, denominator: 4 };
  const S = MODEL_TPB / 4;
  const note = (pitch: number, step: number, dur = S, vel = 90): Note => ({ pitch, start: step * S, dur, vel });
  const perf: Clip = {
    source: "perf",
    notes: Array.from({ length: 4 }, (_, k) =>
      [note(58, 0, 2 * S, 96), note(62, 0, 2 * S, 92), note(56 + (k % 3), 2 + k, S, 80)].map((x) => ({ ...x, start: x.start + k * 4 * MODEL_TPB }))).flat(),
    context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: spansFromBars("B♭7", MODEL_TPB, FOUR, 4), chordSource: "given" },
    lengthTicks: 4 * 4 * MODEL_TPB,
  };
  const style = toStyleModel(learn([perf], { id: "funk", mode: "comping" }), { id: "funk-style" });
  const o = { progression: "Dm7 | G7", seed: 2, variation: 0.4 };

  it("keeps half the variety as its pocket unless a pocket is given", () => {
    expect(playStyle(style, { ...o, pocket: 0.2 }).loop).toEqual(playStyle(style, o).loop);
    expect(playStyle(style, { ...o, pocket: 0 }).loop).not.toEqual(playStyle(style, o).loop);
  });

  it("takes the gate and the rhythm", () => {
    const plain = playStyle(style, o).loop.notes;
    const staccato = playStyle(style, { ...o, gate: "staccato" }).loop.notes;
    expect(Math.max(...staccato.map((x) => x.len))).toBeLessThan(Math.max(...plain.map((x) => x.len)));
    const onRhythm = playStyle(style, { ...o, rhythm: "E(3,8)" }).loop.notes;
    expect(onRhythm.map((x) => x.start)).not.toEqual(plain.map((x) => x.start));
  });
});

describe("shapingOptions", () => {
  it("turns on the inflect stage only for slides, and passes nothing it wasn't given", () => {
    expect(shapingOptions(undefined, {})).toEqual({});
    expect(shapingOptions(0.4, {}, 0.2)).toEqual({ variety: 0.4, pocket: 0.2 });
    const s = shapingOptions(0, { slide: 0.5, gate: "legato", rhythm: " E(3,8) " });
    expect(s).toMatchObject({ slide: 0.5, glideMs: GLIDE_MS, gate: "legato", rhythm: "E(3,8)" });
    expect(s.inflect).toBeGreaterThan(0);
    expect(shapingOptions(0, { gate: "as-played", slide: 0 })).toEqual({ variety: 0 });
  });
});
