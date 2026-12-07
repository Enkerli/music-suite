import { describe, expect, it } from "vitest";
import { svpLines, svpLine, singerMap, isSvpName } from "./svp-import.js";

const Q = 705_600_000;
/** A converted take, made up: 120 bpm in the file (as SynthV writes it), sung at 150, swung, in steps of 25 cents. */
function take() {
  const beat = 0.4, sw = 0.6, notes = [];
  const places = [0, 1, 1.5, 2, 2.5, 3, 4, 6, 6.5, 7, 8, 9, 9.5, 10, 10.5, 11, 12, 14, 14.5, 15];
  const lyr = ["la", ".iy d", "-", "di", "da", "dam", "la", "di", "dou", "da", "la", "di", "-", "da", "di", "dam", "la", "di", "da", "dam"];
  places.forEach((x, i) => {
    const k = Math.floor(x), f = x - k;
    const t = 0.3 + (k + (f ? sw : 0)) * beat;
    const next = places[i + 1] ?? x + 1;
    const len = (next - x) * beat * 0.9;
    // seconds to blicks at 120 bpm: a quarter is half a second
    notes.push({ onset: Math.round((t / 0.5) * Q), duration: Math.round((len / 0.5) * Q), pitch: 62 + (i % 3), detune: [0, 25, -25, 50][i % 4], lyrics: lyr[i] });
  });
  return JSON.stringify({
    version: 204, time: { meter: [{ index: 0, numerator: 4, denominator: 4 }], tempo: [{ position: 0, bpm: 120 }] },
    library: [{ name: "Take", uuid: "g1", notes }],
    tracks: [
      { name: "Converted", mainRef: {}, mainGroup: { notes: [] }, groups: [{ groupID: "g1", blickOffset: 0, pitchOffset: 0 }] },
      { name: "Original", mainRef: {}, mainGroup: { notes: [] }, groups: [] },
      { name: "Second", mainRef: {}, mainGroup: { notes: notes.slice(0, 4) }, groups: [] },
    ],
  }) + "\0";
}

describe("a SynthV project as a line", () => {
  it("lists the tracks that have notes", () => {
    expect(isSvpName("Take.SVP")).toBe(true);
    const { tracks } = svpLines(new TextEncoder().encode(take()));
    expect(tracks).toEqual([{ index: 0, name: "Converted", count: 20 }, { index: 2, name: "Second", count: 4 }]);
  });

  it("puts a track on a beat, keeping each note's detune, lyric and sung place", () => {
    const { project } = svpLines(new TextEncoder().encode(take()));
    const line = svpLine(project, 0, { grid: "eighths" });
    expect(Math.round(line.fit.bpm)).toBe(150);
    expect(line.fit.swing).toBeCloseTo(0.6, 1);
    expect(line.notes.map((n) => n.startTick / 480)).toEqual([0, 1, 1.5, 2, 2.5, 3, 4, 6, 6.5, 7, 8, 9, 9.5, 10, 10.5, 11, 12, 14, 14.5, 15]);
    expect(line.notes.slice(0, 4).map((n) => [n.detune, n.lyric])).toEqual([[0, "la"], [25, ".iy d"], [-25, "-"], [50, "di"]]);
    expect(line.notes[1].phonemes).toBe("iy d");
    // The offbeat (1.5) was sung at 0.6 of its beat: 0.1 beat after where it's written.
    expect((line.notes[2].sung.startTick - line.notes[2].startTick) / 480).toBeCloseTo(0.1, 1);
    expect(line.report).toMatch(/^a quarter at 150 bpm .* the offbeat at 0\.6\d of the beat .* snapped to eighths, the onsets are \d+ ms .* 15 of 20 notes are tuned/);
  });

  it("finds a melody's singer data by start, for a version's lead", () => {
    const m = singerMap([{ startTick: 0, detune: 25 }, { startTick: 240 }, { startTick: 480, sung: { startTick: 500, durationTicks: 200 } }]);
    expect([...m.keys()]).toEqual([0, 480]);
  });
});
