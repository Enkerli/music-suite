import { describe, expect, it } from "vitest";
import { pulseLine, pitchSpans, type MelodyNote } from "./index.js";

const T = 480, BAR = 3 * T;
const n = (beat: number, beats: number, pitch: number): MelodyNote => ({ startTick: beat * T, durationTicks: beats * T, pitch, velocity: 90 });
const at = (line: MelodyNote[]) => line.map((x) => `${+(x.startTick / T).toFixed(3)}:${x.pitch}`);

describe("pitch spans", () => {
  it("joins repeats of one pitch", () => {
    expect(pitchSpans([n(0, 1, 45), n(1, 1, 45), n(2, 1, 45), n(3, 3, 43)])).toEqual([
      { pitch: 45, start: 0, end: BAR, velocity: 90 }, { pitch: 43, start: BAR, end: 2 * BAR, velocity: 90 },
    ]);
  });
});

describe("pulse, answering the lead", () => {
  it("fills a held lead note with a swung dm-dm, leaves room where the lead moves", () => {
    // Bar 1: the lead holds two beats then moves on 3; bar 2: the lead moves every beat.
    const lead = [n(0, 2, 62), n(2, 1, 60), n(3, 1, 57), n(4, 1, 59), n(5, 1, 55)];
    const bass = [n(0, 6, 45)];
    const p = pulseLine(bass, lead, { beatsPerBar: 3, push: false });
    expect(at(p)).toEqual(["0:45", "1:45", "1.667:45", "3:45"]);
  });
  it("the downbeat holds under a moving lead; a dm is short", () => {
    const lead = [n(0, 1, 62), n(1, 1, 60), n(2, 1, 57)];
    const p = pulseLine([n(0, 3, 45)], lead, { beatsPerBar: 3 });
    expect(p).toHaveLength(1);
    expect(p[0]!.durationTicks).toBeGreaterThan(2.8 * T);
  });
  it("pushes into a new pitch on the last swung eighth, tied over", () => {
    const lead = [n(0, 3, 62), n(3, 3, 60)];
    const p = pulseLine([n(0, 3, 45), n(3, 3, 43)], lead, { beatsPerBar: 3 });
    const pushed = p.find((x) => x.pitch === 43)!;
    expect(pushed.startTick).toBe(2 * T + Math.round((2 / 3) * T));
    expect(pushed.startTick + pushed.durationTicks).toBeGreaterThan(3.5 * T); // held into the new bar, up to the next dm
    expect(p.filter((x) => x.pitch === 43 && x.startTick === BAR)).toHaveLength(0);
  });
  it("no push where the lead itself lands on that offbeat", () => {
    const lead = [n(0, 2 + 2 / 3, 62), n(2 + 2 / 3, 1 / 3 + 3, 60)];
    const p = pulseLine([n(0, 3, 45), n(3, 3, 43)], lead, { beatsPerBar: 3 });
    expect(p.find((x) => x.pitch === 43)!.startTick).toBe(BAR);
  });
  it("straight eighths when asked; the lead's own attack beat is left to it", () => {
    const p = pulseLine([n(0, 3, 45)], [n(0, 3, 62)], { beatsPerBar: 3, swing: 0.5, push: false });
    expect(at(p)).toEqual(["0:45", "1:45", "1.5:45", "2:45", "2.5:45"]);
  });
  it("keeps the line's pitches, only its rhythm changes", () => {
    const bass = [n(0, 3, 45), n(3, 3, 43), n(6, 3, 41)];
    const pcs = new Set(pulseLine(bass, [n(0, 9, 62)], { beatsPerBar: 3 }).map((x) => x.pitch));
    expect([...pcs].sort()).toEqual([41, 43, 45]);
  });
  it("notes never overlap", () => {
    const lead = [n(0, 2, 62), n(2, 1, 60), n(3, 3, 57)];
    const p = pulseLine([n(0, 3, 45), n(3, 3, 43)], lead, { beatsPerBar: 3 });
    for (let i = 1; i < p.length; i++) expect(p[i]!.startTick).toBeGreaterThanOrEqual(p[i - 1]!.startTick + p[i - 1]!.durationTicks);
  });
});

describe("pulse, steady", () => {
  it("every beat, whatever the lead does", () => {
    const p = pulseLine([n(0, 6, 45)], [n(0, 1, 62), n(1, 5, 60)], { beatsPerBar: 3, mode: "steady" });
    expect(at(p)).toEqual(["0:45", "1:45", "2:45", "3:45", "4:45", "5:45"]);
  });
});
