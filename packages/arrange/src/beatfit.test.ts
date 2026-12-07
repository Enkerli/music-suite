import { describe, expect, it } from "vitest";
import { fitBeat, quantizeLine, unswing, reswing, snapInBeat, periodCandidates, beatPosition, type TimedNote } from "./beatfit.js";
import { rng } from "./preference.js";

/**
 * A sung line, made up: written places in beats (eighths, quarters, a half at each phrase end),
 * sung at a tempo that drifts, the offbeat eighth late (swing), each onset a little off.
 */
const BAR = [
  [0, 1], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 1],
  [4, 2], [6, 0.5], [6.5, 0.5], [7, 1],
] as const; // two bars: a half note on the second bar's first beat
function sung(bpm: number, swing: number, phrases: number, jitterMs: number, seed = 3): { notes: TimedNote[]; written: number[] } {
  const r = rng(seed);
  const written: number[] = [], durs: number[] = [];
  for (let p = 0; p < phrases; p++) for (const [s, d] of BAR) { written.push(p * 8 + s); durs.push(d); }
  // Beat times: the period wanders ±3% (a slow sine), as a singer's tempo does.
  const beats = [0.4];
  for (let k = 1; k < phrases * 8 + 4; k++) beats.push(beats[k - 1]! + (60 / bpm) * (1 + 0.03 * Math.sin(k / 9)));
  const at = (x: number) => {
    const k = Math.floor(x), f = x - k;
    return beats[k]! + reswing(f, swing) * (beats[k + 1]! - beats[k]!);
  };
  const notes = written.map((x, i) => ({
    startSeconds: at(x) + ((r() * 2 - 1) * jitterMs) / 1000,
    durationSeconds: (at(x + durs[i]!) - at(x)) * 0.9,
    pitch: 60 + (i % 5),
  }));
  return { notes, written };
}

describe("unswing, reswing, snapping", () => {
  it("moves the offbeat to the half beat and back", () => {
    expect(unswing(0.58, 0.58)).toBeCloseTo(0.5);
    expect(unswing(0, 0.6)).toBe(0);
    expect(unswing(0.8, 0.6)).toBeCloseTo(0.75);
    expect(reswing(unswing(0.3, 0.62), 0.62)).toBeCloseTo(0.3);
  });
  it("snaps to eighths, sixteenths, or the nearer of a sixteenth and a triplet eighth", () => {
    expect(snapInBeat(0.3, "eighths")).toBe(0.5);
    expect(snapInBeat(0.3, "sixteenths")).toBe(0.25);
    expect(snapInBeat(0.33, "triplets")).toBeCloseTo(1 / 3);
    expect(snapInBeat(0.27, "triplets")).toBe(0.25);
  });
});

describe("fitBeat", () => {
  it("finds a fast swung beat, not half or twice it", () => {
    const { notes } = sung(205, 0.58, 12, 10);
    const f = fitBeat(notes.map((n) => n.startSeconds));
    expect(f.bpm).toBeGreaterThan(205 * 0.96);
    expect(f.bpm).toBeLessThan(205 * 1.04);
    expect(f.swing).toBeGreaterThanOrEqual(0.56);
    expect(f.swing).toBeLessThanOrEqual(0.6);
    expect(f.rmsMs).toBeLessThan(15);
    expect(f.tempoRange[0]).toBeLessThan(f.tempoRange[1]);
  });
  it("hears straight eighths at a moderate tempo as straight", () => {
    const { notes } = sung(96, 0.5, 6, 8);
    const f = fitBeat(notes.map((n) => n.startSeconds));
    expect(f.bpm).toBeGreaterThan(96 * 0.96);
    expect(f.bpm).toBeLessThan(96 * 1.04);
    expect(f.swing).toBeLessThanOrEqual(0.52);
  });
  it("offers the beat among the histogram's candidates", () => {
    const { notes } = sung(150, 0.6, 6, 5);
    const c = periodCandidates(notes.map((n) => n.startSeconds), 0.25, 1);
    expect(c.some((p) => Math.abs(p - 0.4) / 0.4 < 0.05)).toBe(true);
  });
  it("tracks a drifting tempo: the onsets stay near their beats", () => {
    const { notes, written } = sung(205, 0.58, 12, 0);
    const f = fitBeat(notes.map((n) => n.startSeconds));
    const first = beatPosition(notes[0]!.startSeconds, f.beats);
    const off = notes.map((n, i) => beatPosition(n.startSeconds, f.beats) - first - written[i]!);
    // On the beats, not drifting off them: within a sixth of a beat (swing included) at the end.
    expect(Math.abs(off[off.length - 1]!)).toBeLessThan(0.17);
  });
});

describe("quantizeLine", () => {
  it("writes a swung, drifting line back on its grid, with its bars and its sung places", () => {
    const { notes, written } = sung(205, 0.58, 12, 10);
    const q = quantizeLine(notes, { grid: "eighths", ticksPerBeat: 480 });
    expect(q.notes).toHaveLength(notes.length);
    const got = q.notes.map((n) => n.startTick / 480);
    expect(got).toEqual(written); // bar 1 where the line starts: its long notes and phrase ends say so
    expect(q.notes.map((n) => n.source)).toEqual(notes.map((_, i) => i));
    // A note lasts to the next one (small gaps close), at least an eighth.
    expect(q.notes[0]!.durationTicks).toBe(480);
    // The offbeats were sung late: their sung places keep it (0.58 of the beat is 0.08 beat late).
    const offbeats = q.notes.filter((n) => n.startTick % 480 === 240);
    const late = offbeats.map((n) => (n.sung.startTick - n.startTick) / 480);
    const mean = late.reduce((a, b) => a + b, 0) / late.length;
    expect(mean).toBeGreaterThan(0.04);
    expect(mean).toBeLessThan(0.12);
    expect(q.fit.rmsMs).toBeLessThan(15);
    expect(q.fit.over60).toBe(0);
    expect(q.fit.grid).toBe("eighths");
  });

  it("puts the first bar line where the strong notes say, a pickup before it", () => {
    const { notes, written } = sung(120, 0.5, 4, 5);
    // A pickup: an eighth before the line, half a beat early.
    const pickup = { startSeconds: notes[0]!.startSeconds - 0.25, durationSeconds: 0.2, pitch: 55 };
    const q = quantizeLine([pickup, ...notes], { grid: "sixteenths" });
    const starts = q.notes.map((n) => n.startTick / 480);
    expect(starts.slice(1).map((s) => s - starts[1]!)).toEqual(written);
    expect(starts[1]! % 4).toBe(0); // the line's first note on a bar line
    expect(starts[0]).toBe(3.5);   // the pickup at the end of the bar before
  });

  it("never puts two notes at once", () => {
    const notes: TimedNote[] = [0, 0.5, 0.51, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((t) => ({ startSeconds: t, durationSeconds: 0.4, pitch: 60 }));
    const q = quantizeLine(notes, { grid: "eighths" });
    for (let i = 1; i < q.notes.length; i++) {
      expect(q.notes[i]!.startTick).toBeGreaterThan(q.notes[i - 1]!.startTick);
      expect(q.notes[i - 1]!.startTick + q.notes[i - 1]!.durationTicks).toBeLessThanOrEqual(q.notes[i]!.startTick);
    }
  });
});
