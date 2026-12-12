import { describe, it, expect } from "vitest";
import { folderNameOf, takeEntry, takesFrom, searchTakes, describeTake, takeFiles, smfBytes } from "./take-library.mjs";

// The item Vane's Keep writes (Vane, Source/Takes/SuiteLibrary.h), as it came out of the plugin's code.
const vane = (over = {}) => JSON.stringify({
  envelope: "enkerli-library-item", envelopeVersion: 1, id: "67620ec6-6a99-4ba0-b5cb-bb62161ed2a5",
  kind: "clip", format: "vane-take", formatVersion: 1, title: "Frankensax Ténor, 2026-12-12 19:08",
  creator: "user", app: "vane", savedAt: "2026-12-12T19:08:32.192Z",
  provenance: { license: "NOASSERTION", generator: { app: "vane", version: "1.2.3" } },
  facets: { sound: "Frankensax Ténor", seconds: 12.3, bpm: 132, tempoFrom: "host", meter: "3/4", notes: 31, audio: true, localOnly: true },
  tags: ["take"],
  payload: { folder: "/Users/someone/Music/Vane/Takes/2026-12-12 14-08-20 Frankensax Ténor", take: { sound: "Frankensax Ténor", when: "2026-12-12T19:08:32.192Z", seconds: 12.345, bpm: 132, notes: 31 } },
  ...over,
});
// A tiny type-0 MIDI file, base64: header and an empty track.
const SMF = btoa(String.fromCharCode(0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0));
const gloriarp = JSON.stringify({
  envelope: "enkerli-library-item", envelopeVersion: 1, id: "g1234567", kind: "clip", format: "learner-take", formatVersion: 1,
  title: "Walking over a ii V", app: "gloriarp", savedAt: "2026-12-11T10:00:00Z",
  provenance: { license: "NOASSERTION", generator: { app: "gloriarp" } },
  facets: { chords: "Dm7 | G7 | Cmaj7", bars: 3 }, payload: { smf: SMF, chords: "Dm7 | G7 | Cmaj7", bars: 3, mode: "walking" },
});

describe("the Take Player reads the suite library", () => {
  it("names a take's folder whichever computer wrote the path", () => {
    expect(folderNameOf("/Users/a/Music/Vane/Takes/2026-12-12 14-08-20 Frankensax")).toBe("2026-12-12 14-08-20 Frankensax");
    expect(folderNameOf("C:\\Users\\a\\Music\\Vane\\Takes\\2026-12-12 14-08-20 Dio\\")).toBe("2026-12-12 14-08-20 Dio");
    expect(folderNameOf("")).toBe("");
  });

  it("reads a Vane take: its title, Sound, length, tempo, notes and folder", () => {
    const t = takeEntry("vane-take-1.json", vane());
    expect(t).toMatchObject({ source: "vane", title: "Frankensax Ténor, 2026-12-12 19:08", sound: "Frankensax Ténor", seconds: 12.3, bpm: 132, notes: 31, meter: "3/4", folderName: "2026-12-12 14-08-20 Frankensax Ténor" });
    expect(describeTake(t)).toBe("Vane, Frankensax Ténor, 12 s, 132 BPM, 31 notes");
  });

  it("reads a GloriArp take, which carries its own MIDI file", () => {
    const t = takeEntry("g.json", gloriarp);
    expect(t).toMatchObject({ source: "gloriarp", title: "Walking over a ii V", chords: "Dm7 | G7 | Cmaj7", bars: 3 });
    expect(describeTake(t)).toBe("GloriArp, 3 bars, over Dm7 | G7 | Cmaj7");
    expect([...smfBytes(t.smf).slice(0, 4)]).toEqual([0x4d, 0x54, 0x68, 0x64]);
  });

  it("leaves out what isn't a take it can play", () => {
    expect(takeEntry("x.json", "not json")).toBeNull();
    expect(takeEntry("x.json", JSON.stringify({ envelope: "enkerli-library-item", kind: "progression", format: "proggenie-leadsheet" }))).toBeNull();
    expect(takeEntry("x.json", vane({ payload: { take: {} } }))).toBeNull();   // no folder: nothing to play
    expect(() => smfBytes(btoa("nope"))).toThrow();
  });

  it("lists takes newest first and finds them by Sound, chords or date, with ♭ or b", () => {
    const list = takesFrom([{ name: "g.json", text: gloriarp }, { name: "v.json", text: vane() }, { name: "p.json", text: "{}" }]);
    expect(list.map((t) => t.source)).toEqual(["vane", "gloriarp"]);
    expect(searchTakes(list, "tenor").map((t) => t.source)).toEqual(["vane"]);
    expect(searchTakes(list, "g7 gloriarp").map((t) => t.source)).toEqual(["gloriarp"]);
    expect(searchTakes(list, "2026-12-11").map((t) => t.source)).toEqual(["gloriarp"]);
    expect(searchTakes(list, "")).toHaveLength(2);
    const flat = takesFrom([{ name: "b.json", text: vane({ facets: { sound: "Dio", chords: "B♭7 | E♭maj7" } }) }]);
    expect(searchTakes(flat, "bb7")).toHaveLength(1);
  });

  it("finds a Vane take's files in the takes folder the musicker opened", () => {
    const t = takeEntry("v.json", vane());
    const folders = new Map([
      ["2026-12-12 14-08-20 Frankensax Ténor", ["take.json", "take.mid", "take.wav", "take.vanepreset"]],
      ["2026-12-01 09-00-00 Dio", ["take.json", "take.mid"]],
    ]);
    expect(takeFiles(t, folders)).toEqual({ midi: "take.mid", audio: "take.wav" });
    expect(takeFiles({ ...t, folderName: "2026-12-01 09-00-00 Dio" }, folders)).toEqual({ midi: "take.mid", audio: null });
    expect(takeFiles({ ...t, folderName: "elsewhere" }, folders)).toBeNull();
  });
});
