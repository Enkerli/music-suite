// The Take Player's chord lane: where a take's chords come from, and when they sound.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chordLane, chordFromMarker, chordsFromNotes, isSingleLine, chordAt, describeSource } from "./chord-lane.mjs";
import { bundleChords } from "../../tools/player-kit/chords-bundle.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const N = (t, end, n, ch = 0) => ({ t, end, n, ch });
const triad = (t, end, root, ch = 0, minor = false) => [N(t, end, root, ch), N(t, end, root + (minor ? 3 : 4), ch), N(t, end, root + 7, ch)];

describe("chord markers", () => {
  it("reads chord symbols and leaves other markers out", () => {
    expect(chordFromMarker("Bbmaj7#11")).toBe("B♭maj7♯11");
    expect(chordFromMarker("Dm7")).toBe("Dm7");
    expect(chordFromMarker("N.C.")).toBe("NC");
    expect(chordFromMarker("Vane take: Dio Smoothie (settings: take.vanepreset)")).toBeNull();
    expect(chordFromMarker("Chorus")).toBeNull();   // a C with a suffix no chord has
    expect(chordFromMarker("Bridge")).toBeNull();
  });
  it("comes first, each chord running to the next, the last to the end", () => {
    const lane = chordLane({
      notes: triad(0, 4, 60),
      markers: [{ t: 0, text: "Vane take: x" }, { t: 0, text: "Dm7" }, { t: 2, text: "G7" }, { t: 3, text: "G7" }],
      end: 4,
    });
    expect(lane.from).toBe("file");
    expect(lane.spans).toEqual([{ t: 0, end: 2, name: "Dm7" }, { t: 2, end: 4, name: "G7" }]);
  });
  it("leaves a no-chord stretch empty", () => {
    const lane = chordLane({ notes: [], markers: [{ t: 0, text: "C" }, { t: 1, text: "NC" }, { t: 2, text: "F" }], end: 3 });
    expect(lane.spans.map((s) => [s.name, s.t, s.end])).toEqual([["C", 0, 1], ["F", 2, 3]]);
  });
});

describe("the chord channel", () => {
  const take = (ch) => ({ notes: [N(0, 4, 74, 1), N(1, 2, 76, 1), ...triad(0, 2, 62, ch, true), ...triad(2, 4, 67, ch)], markers: [], end: 4 });
  it("names chords played on channel 16 under a line on another channel", () => {
    const lane = chordLane(take(15));
    expect(lane.from).toBe("channel");
    expect(lane.spans.map((s) => s.name)).toEqual(["Dm", "G"]);
    expect(describeSource(lane)).toBe("Chords played on the chord channel (16)");
  });
  it("follows channel 1 when asked, and nothing when set to none", () => {
    expect(chordLane(take(0), { chordChannel: 1 }).from).toBe("channel");
    expect(chordLane(take(15), { chordChannel: 0 }).from).toBe("notes");
  });
});

describe("chords read from the notes", () => {
  it("finds a chord wherever the notes sounding together change", () => {
    const spans = chordsFromNotes([...triad(0, 1.9, 60), ...triad(2, 4, 65)], 4);
    expect(spans.map((s) => s.name)).toEqual(["C", "F"]);
    expect(spans[0].t).toBe(0);
    expect(spans[0].end).toBeCloseTo(1.9);
  });
  it("takes a quick strum as one chord", () => {
    const strum = [N(0, 2, 48), N(0.06, 2, 55), N(0.12, 2, 64), N(0.18, 2, 67)];
    const spans = chordsFromNotes(strum, 2);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ t: 0, name: "C" });
  });
  it("keeps a held chord when a lone note is played over it", () => {
    const spans = chordsFromNotes([...triad(0, 4, 60), N(1, 1.5, 72), N(2, 2.5, 74)], 4);
    expect(spans.length).toBeGreaterThanOrEqual(1);
    expect(spans[0]).toMatchObject({ t: 0, name: "C" });
  });
  it("calls a legato line a single line, not chords", () => {
    const line = [N(0, 0.52, 62), N(0.5, 1.03, 64), N(1, 1.51, 65), N(1.5, 2, 67)];
    expect(isSingleLine(line)).toBe(true);
    const lane = chordLane({ notes: line, markers: [], end: 2 });
    expect(lane).toEqual({ from: "none", spans: [], single: true });
    expect(describeSource(lane)).toBe("No chords: the take is a single line");
  });
});

describe("chordAt", () => {
  it("finds the chord at a time, none in a gap or after the end", () => {
    const spans = [{ t: 0, end: 1, name: "C" }, { t: 2, end: 3, name: "F" }];
    expect(chordAt(spans, 0.5).name).toBe("C");
    expect(chordAt(spans, 1.5)).toBeNull();
    expect(chordAt(spans, 3)).toBeNull();
  });
});

describe("docs/excerpts/chords.js", () => {
  it("is this module, bundled with the theory core as it is now", async () => {
    expect(readFileSync(here("./chords.js"), "utf8")).toBe(await bundleChords());
  });
});
