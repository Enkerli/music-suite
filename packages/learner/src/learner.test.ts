import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { encodeTone, targetPc, intervalFor } from "./harmony.js";
import { clipToCells, detectGrid, MODEL_TPB } from "./cells.js";
import { learn, Learner, parseModel, serializeModel } from "./model.js";
import { generate } from "./generate.js";
import { chordFromSymbol, clipFromNotes, clipFromSmf, spansFromBars } from "./ingest.js";
import { takeToSmf } from "./smf.js";
import { readSmfNotes } from "@enkerli/midi";
import type { Clip, Note } from "./types.js";

const EB7 = chordFromSymbol("E♭7");
const DM7 = chordFromSymbol("Dm7");
const G7 = chordFromSymbol("G7");
const FOUR = { numerator: 4, denominator: 4 };
const S = MODEL_TPB / 4; // one sixteenth at the model's time base

/** A clip at the model time base over one given chord symbol per bar. */
function clip(notes: Note[], chords: string, source = "test", bars = 1): Clip {
  return {
    source, notes,
    context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: spansFromBars(chords, MODEL_TPB, FOUR, bars), chordSource: "given" },
    lengthTicks: bars * 4 * MODEL_TPB,
  };
}
const n = (pitch: number, step: number, dur = S, vel = 90, micro = 0): Note => ({ pitch, start: step * S + micro, dur, vel });

describe("harmony layer — a pitch remembered as a function", () => {
  it("the 3rd of E♭7 becomes the 3rd of Dm7 (quality follows the target)", () => {
    const t = encodeTone(55, EB7);                          // G3 over E♭7
    expect(t).toEqual({ role: "chord", fn: "3" });
    expect(targetPc(t, DM7)).toBe(5);                       // F
  });

  it("an 11 is ♯11 in a voicing over a dominant, but a natural 4th in a line", () => {
    const t = encodeTone(56, EB7);                          // A♭ over E♭7
    expect(t).toEqual({ role: "tension", fn: "11", alt: 0 });
    expect(targetPc(t, G7)).toBe(1);                        // C♯ when stacked
    expect(targetPc(t, G7, true)).toBe(0);                  // C when passing
  });

  it("the target chord's own extension wins (B♭7♯9 asks for a ♯9)", () => {
    expect(intervalFor("9", 0, chordFromSymbol("B♭7♯9"))).toBe(3);
    expect(intervalFor("9", 0, chordFromSymbol("Cmaj7"))).toBe(2);
  });
});

describe("gesture layer — bars become cells", () => {
  it("keeps the grid step and the micro-timing (a stab pushed 20 ticks early)", () => {
    const [cell] = clipToCells(clip([n(58, 6, S, 100, -20), n(61, 6, S, 100, -18)], "E♭7"), { mode: "comping", grid: 4 });
    expect(cell!.hits).toHaveLength(1);
    expect(cell!.hits[0]!.step).toBe(6);
    expect(cell!.hits[0]!.micro).toBe(-20);
    expect(cell!.hits[0]!.tones.map((t) => t.spread)).toEqual([0, 2]);
  });

  it("marks a short chromatic lean into a chord tone as an approach", () => {
    // D3 (the major 7th's neighbour, not in E♭7) a sixteenth before D♭3 (the ♭7).
    const [cell] = clipToCells(clip([n(50, 3), n(49, 4, 2 * S)], "E♭7"), { mode: "comping", grid: 4 });
    expect(cell!.hits[0]!.tones[0]!.tone).toEqual({ role: "approach", fn: "7", alt: 1 });
  });

  it("detects a triplet grid", () => {
    const T = MODEL_TPB / 3;
    const notes = Array.from({ length: 12 }, (_, i) => ({ pitch: 60, start: i * T, dur: T, vel: 90 }));
    expect(detectGrid([clip(notes, "C")])).toBe(3);
    const sixteenths = Array.from({ length: 16 }, (_, i) => n(60, i));
    expect(detectGrid([clip(sixteenths, "C")])).toBe(4);
  });

  it("folds identical bars into one weighted cell", () => {
    const bar = [n(51, 0), n(58, 6), n(61, 6)];
    const m = learn([clip(bar, "E♭7", "a"), clip(bar, "E♭7", "b")], { id: "t", mode: "comping" });
    expect(m.cells).toHaveLength(1);
    expect(m.cells[0]!.weight).toBe(2);
  });
});

describe("generation", () => {
  const funkBar = [n(39, 0, 4 * S, 98), n(51, 2, S / 2, 98), n(55, 4, S, 84), n(61, 4, S, 84), n(51, 6, S / 2, 112), n(58, 10, S, 70), n(61, 10, S, 70)];

  it("variation 0 over the source chord replays the source exactly (the negative control)", () => {
    const m = learn([clip(funkBar, "E♭7")], { id: "t", mode: "comping" });
    const take = generate(m, { progression: "E♭7", variation: 0 });
    const got = take.notes.map((x) => [x.pitch, x.start, x.vel]).sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!);
    const want = funkBar.map((x) => [x.pitch, x.start, x.vel]).sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!);
    expect(got).toEqual(want);
  });

  it("over a new chord, every note is that chord's version of the learned function", () => {
    const m = learn([clip(funkBar, "E♭7")], { id: "t", mode: "comping" });
    const take = generate(m, { progression: "G7", variation: 0 });
    // E♭7's root, 3rd, 5th and ♭7 → G7's G, B, D and F.
    expect(new Set(take.notes.map((x) => x.pitch % 12))).toEqual(new Set([7, 11, 2, 5]));
    // Layers survive: the low root stays low, the stabs stay in the middle.
    const sorted = take.notes.map((x) => x.pitch).sort((a, b) => a - b);
    expect(sorted[0]).toBeLessThan(48);
    expect(sorted[sorted.length - 1]).toBeGreaterThan(58);
  });

  it("is reproducible: same seed, same take; another seed, another take", () => {
    const m = learn([clip(funkBar, "E♭7", "a"), clip([n(51, 0), n(58, 7), n(61, 7), n(51, 12)], "E♭7", "b")], { id: "t", mode: "comping" });
    const a = generate(m, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 3, variation: 0.5 });
    const b = generate(m, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 3, variation: 0.5 });
    const c = generate(m, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 4, variation: 0.5 });
    expect(b.notes).toEqual(a.notes);
    expect(c.notes).not.toEqual(a.notes);
  });

  it("voice-leads stacked hits: a 3–7 dyad moves by step through a ii–V–I", () => {
    const guide = [n(53, 0, 2 * S), n(60, 0, 2 * S)];       // F3 + C4: Dm7's 3rd and 7th
    const m = learn([clip(guide, "Dm7")], { id: "t", mode: "comping" });
    const take = generate(m, { progression: "Dm7 | G7 | Cmaj7", variation: 0 });
    const hits = [0, 1, 2].map((b) => take.notes.filter((x) => x.start === b * 4 * MODEL_TPB).map((x) => x.pitch).sort((p, q) => p - q));
    for (let i = 1; i < hits.length; i++) {
      const moves = hits[i]!.map((p) => Math.min(...hits[i - 1]!.map((q) => Math.abs(p - q))));
      expect(Math.max(...moves)).toBeLessThanOrEqual(2);
    }
  });

  it("anticipates: a held hit on the last sixteenth takes the next chord", () => {
    const push = [n(58, 15, 3 * S), n(62, 15, 3 * S)];        // on the "a" of 4, held over the barline
    const m = learn([clip(push, "B♭7")], { id: "t", mode: "comping" });
    const on = generate(m, { progression: "B♭7 | E♭7", variation: 0, bars: 2 });
    const off = generate(m, { progression: "B♭7 | E♭7", variation: 0, bars: 2, anticipate: false });
    const firstPush = (t: typeof on) => t.notes.filter((x) => x.start === 15 * S).map((x) => x.pitch % 12).sort((a, b) => a - b);
    // B♭ and D were B♭7's root and 3rd…
    expect(firstPush(on)).toEqual([3, 7]);                  // …so E♭7's root and 3rd: E♭, G
    expect(firstPush(off)).toEqual([2, 10]);                // without anticipation, still B♭7
  });

  it("drums are replayed by instrument, on channel 10, with no progression needed", () => {
    const beat = [n(36, 0), n(42, 2), n(38, 4), n(42, 6)];
    const m = learn([{ source: "d", notes: beat, context: { ticksPerBeat: MODEL_TPB, meter: FOUR } }], { id: "d", mode: "drums" });
    const take = generate(m, { bars: 2, variation: 0 });
    expect(take.notes).toHaveLength(8);
    expect(new Set(take.notes.map((x) => x.pitch))).toEqual(new Set([36, 38, 42]));
    expect(take.notes.every((x) => x.channel === 9)).toBe(true);
  });

  it("raw input with no chords: the chord is detected per bar", () => {
    const c = clipFromNotes([n(46, 0, 4 * S), n(50, 0, 4 * S), n(53, 0, 4 * S), n(56, 0, 4 * S)], "live",
      { ticksPerBeat: MODEL_TPB, meter: FOUR }, { mode: "comping" });
    expect(c.context.chordSource).toBe("detected");
    expect(c.context.chords?.[0]?.chord.rootPc).toBe(10);   // B♭7
  });

  it("a model survives a round trip through JSON, and a take through a .mid", () => {
    const m = learn([clip(funkBar, "E♭7")], { id: "t", mode: "comping" });
    const back = parseModel(serializeModel(m));
    const take = generate(back, { progression: "Dm7 | G7", variation: 0 });
    const read = readSmfNotes(takeToSmf(take));
    expect(read.notes.map((x) => x.pitch)).toEqual(take.notes.map((x) => x.pitch));
  });
});

// Real Funkastic material, when the checkout has it (music-suite/funka: nine
// one-bar Funkastic clips played over E♭7).
const FUNKA = join(__dirname, "../../../funka");
describe.skipIf(!existsSync(FUNKA))("Funkastic (funka/, nine clips over E♭7)", () => {
  const clips = readdirSync(FUNKA).filter((f) => f.endsWith(".mid")).sort()
    .map((f) => clipFromSmf(new Uint8Array(readFileSync(join(FUNKA, f))), f, { mode: "comping", chords: "E♭7" }));
  const model = learn(clips, { id: "funkastic-eb7", mode: "comping" });

  it("learns nine sixteenth-grid cells", () => {
    expect(model.grid).toBe(4);
    expect(model.cells.reduce((s, c) => s + c.weight, 0)).toBe(9);
  });

  it("generates a ii–V–I–VI in which every stacked note is a chord tone or tension of its chord", () => {
    const take = generate(model, { progression: "Dm7 | G7 | Cmaj7 | A7", seed: 1 });
    expect(take.notes.length).toBeGreaterThan(30);
    for (const f of take.frames) {
      const inFrame = take.notes.filter((x) => x.start >= f.start - S && x.start < f.end - S);
      const stacked = inFrame.filter((x) => inFrame.some((y) => y !== x && Math.abs(y.start - x.start) < 30));
      const allowed = new Set(f.chord.pcs.concat([2, 5, 6, 9].map((i) => (f.chord.rootPc + i) % 12)));
      // A chromatic approach (Funkastic's leaning notes) is allowed when it
      // resolves by a step to a chord tone within two sixteenths (give or take its push).
      const resolves = (x: { pitch: number; start: number }) => take.notes.some((y) =>
        y.start > x.start && y.start <= x.start + 2 * S + S / 2 && // two sixteenths, plus microtiming
        Math.abs(y.pitch - x.pitch) <= 2 && allowed.has(y.pitch % 12));
      for (const x of stacked)
        expect(allowed.has(x.pitch % 12) || resolves(x), `${x.pitch} at ${x.start} over ${f.chord.symbol}`).toBe(true);
    }
  });
});

describe("live learning, bar by bar", () => {
  const FOUR = { numerator: 4, denominator: 4 };
  const S = MODEL_TPB / 4;
  const bar = (pitches: number[]) => ({
    source: "live",
    notes: pitches.map((p, i) => ({ pitch: p, start: i * 4 * S, dur: S, vel: 90 })),
    context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: [{ start: 0, end: 16 * S, chord: chordFromSymbol("C7") }], chordSource: "given" as const },
  });

  it("links consecutive bars, keeps one source, and resumes from a saved model", () => {
    const l = new Learner({ id: "live", mode: "bass" });
    l.observe(bar([36, 40, 43, 46]), { continues: true });
    l.observe(bar([36, 36, 43, 43]), { continues: true });
    const m = l.model();
    expect(m.transitions["0"]).toEqual({ "1": 1 });
    expect(m.sources).toHaveLength(1);
    expect(m.sources[0]!.bars).toBe(2);

    const again = Learner.fromModel(parseModel(serializeModel(m)));
    again.observe(bar([36, 40, 43, 46]));            // the first gesture again: weight, not a new cell
    expect(again.model().cells).toHaveLength(2);
    expect(again.bars).toBe(3);
  });
});
