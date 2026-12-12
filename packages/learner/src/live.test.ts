import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readSmfNotes } from "@enkerli/midi";
import { LiveSession, chordSpansFromNotes, followedProgression, type CapturedBar, type CapturedNote } from "./live.js";
import { MODEL_TPB } from "./cells.js";

const FUNKA = join(__dirname, "../../../funka");
const chordTones = (pitches: number[], start = 0, len = 4): CapturedNote[] =>
  pitches.map((p) => ({ start, len, pitch: p, vel: 80, ch: 16 }));

describe("chords from a chord channel", () => {
  it("splits a bar where new chord notes start", () => {
    const q = MODEL_TPB;   // 4/4: one quarter = one beat
    const notes = [60, 64, 67, 70].map((p) => ({ pitch: p, start: 0, dur: 2 * q, vel: 80 }))
      .concat([65, 69, 72, 75].map((p) => ({ pitch: p, start: 2 * q, dur: 2 * q, vel: 80 })));
    const spans = chordSpansFromNotes(notes, 4 * q);
    expect(spans.map((s) => [s.start, s.end, s.chord.rootPc])).toEqual([[0, 2 * q, 0], [2 * q, 4 * q, 5]]);
  });

  it("reads a followed progression across bars, carrying a chord through an empty bar", () => {
    const bars: CapturedBar[] = [
      { index: 0, num: 4, den: 4, notes: [], chordNotes: chordTones([62, 65, 69, 72]) },
      { index: 1, num: 4, den: 4, notes: [], chordNotes: chordTones([55, 59, 62, 65]) },
      { index: 2, num: 4, den: 4, notes: [], chordNotes: [] },
    ];
    const p = followedProgression(bars);
    expect(p.frames.map((f) => f.chord.rootPc)).toEqual([2, 7, 7]);
    expect(p.text.split(" | ")).toHaveLength(3);
  });
});

describe.skipIf(!existsSync(FUNKA))("a live session fed Funkastic bar by bar", () => {
  // As a plugin would capture it: quarters from the bar's start, E♭7 held on channel 16.
  const bars: CapturedBar[] = readdirSync(FUNKA).filter((f) => f.endsWith(".mid")).sort().map((f, i) => {
    const smf = readSmfNotes(new Uint8Array(readFileSync(join(FUNKA, f))));
    const tpq = smf.ticksPerBeat;
    return {
      index: i, num: 4, den: 4,
      notes: smf.notes.map((n) => ({ start: n.startTick / tpq, len: n.durationTicks / tpq, pitch: n.pitch, vel: n.velocity ?? 96, ch: 1 })),
      chordNotes: chordTones([51, 55, 58, 61]),
    };
  });

  it("learns each bar, linking them, and plays a loop over typed chords", () => {
    const s = new LiveSession();
    for (const b of bars) expect(s.learnBar(b)).toBe(true);
    expect(s.bars()).toBe(9);
    expect(s.model()!.sources).toEqual([expect.objectContaining({ source: "live", bars: 9, chordSource: "channel" })]);
    const out = s.take({ progression: "Dm7 | G7 | Cmaj7 | A7", seed: 3, channel: 2 })!;
    expect(out.loop.lengthQ).toBe(16);
    expect(out.loop.notes.length).toBeGreaterThan(30);
    expect(out.loop.notes.every((n) => n.ch === 2 && n.start >= 0 && n.start < 16)).toBe(true);
  });

  it("keeps a model per mode, and survives a save and reload", () => {
    const s = new LiveSession();
    s.learnBar(bars[0]!);
    s.mode = "bass";
    expect(s.bars()).toBe(0);
    s.learnBar(bars[1]!);
    const again = new LiveSession(JSON.parse(JSON.stringify(s.state())));
    expect(again.mode).toBe("bass");
    expect(again.bars("comping")).toBe(1);
    expect(again.bars("bass")).toBe(1);
  });

  it("follows the chords it hears: a take over the chord channel's progression", () => {
    const s = new LiveSession();
    for (const b of bars) s.learnBar(b);
    const played: CapturedBar[] = [[62, 65, 69, 72], [55, 59, 62, 65], [48, 52, 55, 59], [48, 52, 55, 59]]
      .map((c, i) => ({ index: 20 + i, num: 4, den: 4, notes: [], chordNotes: chordTones(c) }));
    const { frames } = followedProgression(played);
    const out = s.take({ frames, seed: 1 })!;
    expect(out.take.frames.map((f) => f.chord.rootPc)).toEqual([2, 7, 0, 0]);
    expect(out.loop.lengthQ).toBe(16);
  });
});
