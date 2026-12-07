import { describe, expect, it } from "vitest";
import { readSvp, parseSvp, svpTempoMap, blicksToSeconds } from "./index.js";

const Q = 705_600_000; // blicks to a quarter

/** A small project, shaped as SynthV Studio 2 writes it: notes in a library group, an empty audio track. */
function project(over: Record<string, unknown> = {}) {
  return {
    version: 204,
    time: { meter: [{ index: 0, numerator: 3, denominator: 4 }], tempo: [{ position: 0, bpm: 120 }] },
    library: [{
      name: "Take", uuid: "g1",
      notes: [
        { onset: Q, duration: Q / 2, pitch: 60, detune: -25, lyrics: ".iy d" },
        { onset: 0, duration: Q, pitch: 62, detune: 0, lyrics: "la" },
        { onset: 2 * Q, duration: Q, pitch: 64, detune: 50, lyrics: "-" },
      ],
    }],
    tracks: [
      { name: "Converted", mainRef: { groupID: "m1", blickOffset: 0, pitchOffset: 0 }, mainGroup: { notes: [] },
        groups: [{ groupID: "g1", blickOffset: 4 * Q, pitchOffset: 0 }] },
      { name: "Original", mainRef: { groupID: "m2" }, mainGroup: { notes: [] }, groups: [] },
    ],
    ...over,
  };
}

describe("readSvp", () => {
  it("reads a library group through the track's reference, with its blick offset", () => {
    const r = readSvp(JSON.stringify(project()));
    expect(r.tracks.map((t) => [t.name, t.notes.length])).toEqual([["Converted", 3], ["Original", 0]]);
    const n = r.tracks[0]!.notes;
    // In time order, 4 quarters later, at 120 bpm (half a second a quarter).
    expect(n.map((x) => x.onsetBlicks / Q)).toEqual([4, 5, 6]);
    expect(n.map((x) => x.startSeconds)).toEqual([2, 2.5, 3]);
    expect(n.map((x) => x.durationSeconds)).toEqual([0.5, 0.25, 0.5]);
    expect(r.meter).toEqual([{ bar: 0, beats: 3, beatType: 4 }]);
    expect(r.warnings).toEqual([]);
  });

  it("keeps each note's detune and lyric, and reads a phoneme lyric", () => {
    const n = readSvp(JSON.stringify(project())).tracks[0]!.notes;
    expect(n.map((x) => [x.pitch, x.detuneCents, x.lyric])).toEqual([[62, 0, "la"], [60, -25, ".iy d"], [64, 50, "-"]]);
    expect(n[1]!.phonemes).toBe("iy d");
    expect(n[0]!.phonemes).toBeUndefined();
  });

  it("reads the main group too, with the main reference's offsets, and a group's pitch offset", () => {
    const p = project();
    p.tracks[0]!.mainGroup = { notes: [{ onset: 0, duration: Q, pitch: 55, detune: 25, lyrics: "a" }] } as never;
    p.tracks[0]!.mainRef = { groupID: "m1", blickOffset: Q, pitchOffset: 0 } as never;
    p.tracks[0]!.groups[0]!.pitchOffset = -12;
    const n = readSvp(JSON.stringify(p)).tracks[0]!.notes;
    expect(n.map((x) => [x.onsetBlicks / Q, x.pitch, x.detuneCents])).toEqual([[1, 55, 25], [4, 50, 0], [5, 48, -25], [6, 52, 50]]);
  });

  it("converts blicks through a tempo map", () => {
    // 120 bpm for 2 quarters (1 s), then 60 bpm (a second a quarter).
    const map = svpTempoMap([{ position: 2 * Q, bpm: 60 }, { position: 0, bpm: 120 }]);
    expect(map.map((m) => m.seconds)).toEqual([0, 1]);
    expect(blicksToSeconds(Q, map)).toBe(0.5);
    expect(blicksToSeconds(3 * Q, map)).toBe(2);
    const r = readSvp(JSON.stringify(project({ time: { meter: [], tempo: [{ position: 0, bpm: 120 }, { position: 4.5 * Q, bpm: 60 }] } })));
    const n = r.tracks[0]!.notes;
    expect(n.map((x) => x.startSeconds)).toEqual([2, 2.75, 3.75]);
    // The note across the tempo change: half a quarter at 120 (0.25 s), half at 60 (0.5 s).
    expect(n[0]!.durationSeconds).toBe(0.75);
    expect(n[1]!.durationSeconds).toBe(0.5);
    expect(r.meter).toEqual([{ bar: 0, beats: 4, beatType: 4 }]);
  });

  it("drops a trailing NUL, takes bytes, and says what it can't read", () => {
    const bytes = new TextEncoder().encode(JSON.stringify(project()) + "\0");
    expect(readSvp(bytes).tracks[0]!.notes).toHaveLength(3);
    expect(() => parseSvp("{\"a\":1}")).toThrow(/no tracks/);
    const p = project();
    p.tracks[0]!.groups[0]!.groupID = "missing";
    expect(readSvp(JSON.stringify(p)).warnings).toEqual(["track 1 refers to a note group that isn't in the project"]);
  });
});
