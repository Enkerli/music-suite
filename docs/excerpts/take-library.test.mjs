import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { folderNameOf, takeEntry, takesFrom, searchTakes, describeTake, takeFiles, smfBytes, pieceName, flowMarks, addonSounds, patternMarks,
  takeKey, tidyTags, splitTags, curation, newerCuration, readCuration, curationText, isCurated, filterTakes, tagCounts, stars } from "./take-library.mjs";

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
    expect(takeFiles(t, folders)).toEqual({ midi: "take.mid", audio: "take.wav", addons: [] });
    expect(takeFiles({ ...t, folderName: "2026-12-01 09-00-00 Dio" }, folders)).toEqual({ midi: "take.mid", audio: null, addons: [] });
    expect(takeFiles({ ...t, folderName: "elsewhere" }, folders)).toBeNull();
  });

  // ── mtilt-take: every piece's takes in one format (LIBRARY_SPEC §8) ──
  const sample = readFileSync(fileURLToPath(new URL("./samples/Library/items/twirl-two-rings.json", import.meta.url)), "utf8");
  const mtilt = (over = {}) => JSON.stringify({ ...JSON.parse(sample), ...over });
  const withTake = (take) => mtilt({ payload: { folder: "/Users/someone/Music/MTILT/Takes/RND Companion/2026-12-13 20-00-00 Pad", take } });

  it("reads an mtilt-take: the piece, its lanes, its folder", () => {
    const t = takeEntry("twirl-two-rings.json", sample);
    expect(t).toMatchObject({ source: "mtilt", piece: "twirl", title: "Twirl, Two rings", seconds: 8, bpm: 120, notes: 20, meter: "4/4",
      folderName: "2026-12-13 18-30-00 Two rings", midiFile: "take.mid" });
    expect(t.lanes.map((l) => [l.kind, l.name, l.track])).toEqual([["notes", "Ring 1", 1], ["notes", "Ring 2", 2]]);
    expect(describeTake(t)).toBe("Twirl, 8 s, 120 BPM, 20 notes, lanes: notes ×2");
    expect(pieceName("rnd-companion")).toBe("RND Companion");
  });

  it("names an untitled mtilt-take after its piece and its own title, and skips lanes it doesn't know", () => {
    const u = takeEntry("r.json", JSON.stringify({ ...JSON.parse(withTake({ format: "mtilt-take", piece: "rnd-companion", title: "Pad", seconds: 4,
      lanes: [{ id: "out", kind: "audio", file: "out.wav", role: "main" }, { id: "cam", kind: "video", file: "screen.mp4" }, { id: "x", kind: "smell" }, null] })), title: "", app: "rnd-companion", facets: {} }));
    expect(u).toMatchObject({ source: "mtilt", piece: "rnd-companion", title: "RND Companion, Pad", seconds: 4 });
    expect(u.lanes.map((l) => l.kind)).toEqual(["audio", "video"]);
    expect(describeTake(u)).toBe("RND Companion, 4 s, lanes: audio + video");
  });

  it("leaves out an mtilt-take with no folder or no lanes", () => {
    expect(takeEntry("x.json", mtilt({ payload: { take: JSON.parse(sample).payload.take } }))).toBeNull();
    expect(takeEntry("x.json", withTake({ format: "mtilt-take", lanes: [] }))).toBeNull();
  });

  it("finds mtilt-takes by piece or lane", () => {
    const list = takesFrom([{ name: "t.json", text: sample }, { name: "v.json", text: vane() }]);
    expect(searchTakes(list, "twirl").map((t) => t.source)).toEqual(["mtilt"]);
    expect(searchTakes(list, "ring 2").map((t) => t.source)).toEqual(["mtilt"]);
  });

  it("finds an mtilt-take's MIDI, its main sound and its video in its folder", () => {
    const t = { ...takeEntry("t.json", sample), lanes: [
      { id: "in", kind: "audio", file: "input.wav", role: "input" }, { id: "out", kind: "audio", file: "out.wav", role: "main" },
      { id: "screen", kind: "video", file: "screen.mp4" }, { id: "n", kind: "notes", track: 1 }] };
    const folders = new Map([["2026-12-13 18-30-00 Two rings", ["take.json", "take.mid", "input.wav", "out.wav", "screen.mp4"]]]);
    expect(takeFiles(t, folders)).toEqual({ midi: "take.mid", audio: "out.wav", screen: "screen.mp4", gesture: null, seeds: [], addons: [] });
    // a take of sound alone: found, with no MIDI; files the manifest names but the folder lacks are left out
    folders.set("2026-12-13 18-30-00 Two rings", ["take.json", "input.wav"]);
    expect(takeFiles(t, folders)).toEqual({ midi: null, audio: null, screen: null, gesture: null, seeds: [], addons: [] });
    expect(takeFiles({ ...t, folderName: "elsewhere" }, folders)).toBeNull();
  });
});

describe("a take's gesture lane (Twirl's flow.json)", () => {
  // The sheet at the start (two loops), then: you draw a loop, the loops bump, you change the tempo, a loop
  // fades away on its own, you move and mute a loop.
  const pose = (tx, muted = 0) => [tx, 0, 0, 1, muted, 1, 0, 1];
  const flow = { v: 1, st: { bpm: 120 }, beats: 16, fr: [
    { b: 0, add: [["a", "A", 0], ["b", "B", 0]] }, { b: 0, pose: [["a", pose(0)], ["b", pose(0.1)]] },
    { b: 2, add: [["c", "C", 1.5]], you: 1 },
    { b: 3, pose: [["a", pose(0.05)], ["b", pose(0.12)]] },
    { b: 4, st: { bpm: 60 }, you: 1 },
    { b: 6, del: ["b"] },
    { b: 8, pose: [["a", pose(0.2, 1)]], you: 1 },
  ] };

  it("splits what you did from what the loops did on their own, in seconds through tempo changes", () => {
    const m = flowMarks(flow);
    expect(m.rows.map((r) => r.short)).toEqual(["you", "loops"]);
    expect(m.rows[0].marks).toEqual([
      { t: 1, text: "drew a loop" },
      { t: 2, text: "changed tempo 60" },
      { t: 6, text: "moved a loop, muted a loop" },     // beat 8 at 60 BPM, after 4 beats at 120: 2 + 4 s
    ]);
    expect(m.rows[1].marks).toEqual([{ t: 1.5, text: "moved 2 loops" }, { t: 4, text: "erased a loop" }]);
    expect(m.summary).toBe("3 changes by you; 2 changes by the loops on their own");
  });

  it("leaves out the sheet as it stood when the take began", () => {
    const m = flowMarks({ v: 1, st: { bpm: 90 }, beats: 8, fr: flow.fr.slice(0, 2).concat([{ b: 1, add: [["c", "C", 0.5]], you: 1 }]) });
    expect(m.rows).toEqual([{ name: "What you did", short: "you", marks: [{ t: 0.667, text: "drew a loop" }] }]);
    expect(flowMarks({ v: 1, st: {}, beats: 4, fr: flow.fr.slice(0, 2) })).toBeNull();
  });

  it("is one row when the flow doesn't say who changed what (an older take)", () => {
    const m = flowMarks({ ...flow, fr: flow.fr.map(({ you, ...f }) => f) });
    expect(m.rows.map((r) => r.short)).toEqual(["changes"]);
    expect(m.rows[0].marks.map((x) => x.text)).toEqual(["drew a loop", "moved 2 loops", "changed tempo 60", "erased a loop", "moved a loop, muted a loop"]);
    expect(m.summary).toBe("5 changes");
  });

  it("reads nothing from what isn't a flow", () => {
    for (const x of [null, "flow", {}, { fr: "no" }]) expect(flowMarks(x)).toBeNull();
  });

  it("finds an mtilt-take's gesture lane in its folder", () => {
    const sample = readFileSync(fileURLToPath(new URL("./samples/Library/items/twirl-two-rings.json", import.meta.url)), "utf8");
    const t = { ...takeEntry("t.json", sample), lanes: [{ id: "flow", kind: "gesture", file: "flow.json" }, { id: "p", kind: "notes", track: 1 }] };
    const folders = new Map([["2026-12-13 18-30-00 Two rings", ["take.json", "take.mid", "flow.json"]]]);
    expect(takeFiles(t, folders)).toEqual({ midi: "take.mid", audio: null, screen: null, gesture: "flow.json", seeds: [], addons: [] });
  });
});

describe("sounds another piece added to a take (lanes/<piece>.json)", () => {
  const cushion = {
    format: "mtilt-take-lanes", formatVersion: 1, piece: "cushion", call: "4f0c",
    lanes: [
      { id: "cushion-dry", kind: "audio", name: "Cushion input (dry)", file: "cushion-dry.wav", role: "input", start: 0, seconds: 8 },
      { id: "cushion-wet", kind: "audio", name: "Cushion (wet)", file: "cushion-wet.wav", role: "wet", start: 0.25, seconds: 8 },
    ],
  };
  const names = ["take.json", "take.mid", "take.wav", "lanes/cushion.json", "cushion-wet.wav", "cushion-dry.wav"];

  it("finds the lanes files in a take's folder, for Vane's takes and the suite's", () => {
    const vane = { source: "vane", folderName: "A" }, mtilt = { source: "mtilt", folderName: "A", lanes: [], midiFile: "take.mid" };
    const folders = new Map([["A", [...names, "lanes/notes.txt", "lanes/cushion-2.json"]]]);
    expect(takeFiles(vane, folders).addons).toEqual(["lanes/cushion-2.json", "lanes/cushion.json"]);
    expect(takeFiles(mtilt, folders).addons).toEqual(["lanes/cushion-2.json", "lanes/cushion.json"]);
  });

  it("reads Cushion's wet and dry sound, wet first, with where each begins", () => {
    expect(addonSounds(JSON.stringify(cushion), names)).toEqual([
      { name: "Cushion (wet)", file: "cushion-wet.wav", role: "wet", start: 0.25, piece: "cushion" },
      { name: "Cushion input (dry)", file: "cushion-dry.wav", role: "input", start: 0, piece: "cushion" },
    ]);
  });

  it("leaves out a sound whose file isn't there, or that points out of the take's folder", () => {
    const odd = { ...cushion, lanes: [...cushion.lanes, { id: "x", kind: "audio", file: "../elsewhere.wav", role: "wet" }, { id: "y", kind: "audio", file: "sub/a.wav" }] };
    expect(addonSounds(JSON.stringify(odd), ["cushion-dry.wav", "../elsewhere.wav", "sub/a.wav"]).map((x) => x.file)).toEqual(["cushion-dry.wav"]);
  });

  it("names a sound that has no name by its piece and role", () => {
    const bare = { ...cushion, lanes: [{ id: "w", kind: "audio", file: "cushion-wet.wav", role: "wet" }] };
    expect(addonSounds(JSON.stringify(bare), names)[0].name).toBe("Cushion (wet)");
  });

  it("reads nothing from what isn't a lanes file", () => {
    for (const t of ["", "{", "null", JSON.stringify({ format: "mtilt-take", lanes: cushion.lanes })]) expect(addonSounds(t, names)).toEqual([]);
  });
});

describe("the sample take's made-up Cushion answer", () => {
  it("reads as Cushion's wet and dry sound", () => {
    const dir = new URL("./samples/Takes/Twirl/2026-12-13 18-30-00 Two rings/", import.meta.url);
    const text = readFileSync(fileURLToPath(new URL("lanes/cushion.json", dir)), "utf8");
    const sounds = addonSounds(text, ["take.json", "take.mid", "cushion-wet.wav", "cushion-dry.wav"]);
    expect(sounds.map((x) => [x.name, x.role])).toEqual([["Cushion (wet)", "wet"], ["Cushion input (dry)", "input"]]);
    for (const x of sounds) expect(readFileSync(fileURLToPath(new URL(x.file, dir))).subarray(0, 4).toString()).toBe("RIFF");
  });
});

describe("rating and tagging takes", () => {
  const take = (id, savedAt) => ({ id, file: `${id}.json`, title: id, savedAt, source: "vane", sound: "", chords: "" });
  const a = take("a", "2026-12-13T10:00:00Z"), b = take("b", "2026-12-12T10:00:00Z"), c = take("c", "2026-12-11T10:00:00Z");
  const cur = { a: curation({ rating: 3, tags: ["warm", "bridge"] }), b: curation({ rating: 5, tags: ["Warm"] }), c: curation({}) };
  const of = (t) => cur[t.id];

  it("keys a take by its item's id, else its file", () => {
    expect(takeKey(a)).toBe("a");
    expect(takeKey({ file: "x.json" })).toBe("x.json");
  });

  it("tidies tags: trimmed, no #, spaces folded, none twice whatever the case", () => {
    expect(tidyTags(["  warm ", "#Warm", "bridge   idea", "", 3, "x".repeat(50)])).toEqual(["warm", "bridge idea", "x".repeat(40)]);
    expect(splitTags("warm, bridge idea ,, #solo")).toEqual(["warm", "bridge idea", "solo"]);
  });

  it("keeps a rating from 1 to 5, else none", () => {
    expect([0, 1, 4.6, 5, 6, -2, "3", null].map((r) => curation({ rating: r }).rating)).toEqual([0, 1, 5, 5, 0, 0, 0, 0]);
  });

  it("takes the newer of the browser's copy and the folder's", () => {
    const old = { rating: 2, tags: [], updatedAt: "2026-12-13T10:00:00Z" }, now = { rating: 4, tags: ["x"], updatedAt: "2026-12-13T11:00:00Z" };
    expect(newerCuration(old, now).rating).toBe(4);
    expect(newerCuration(now, old).rating).toBe(4);
    expect(newerCuration(null, old).rating).toBe(2);
    expect(newerCuration(null, null)).toBeNull();
  });

  it("writes and reads a take folder's curation.json", () => {
    const text = curationText({ rating: 4, tags: ["warm", "warm"], updatedAt: "2026-12-13T11:00:00Z" });
    expect(JSON.parse(text)).toEqual({ format: "mtilt-take-curation", formatVersion: 1, rating: 4, tags: ["warm"], updatedAt: "2026-12-13T11:00:00Z" });
    expect(readCuration(text)).toEqual({ rating: 4, tags: ["warm"], updatedAt: "2026-12-13T11:00:00Z" });
    for (const t of ["", "{", JSON.stringify({ rating: 4 })]) expect(readCuration(t)).toBeNull();
    expect(isCurated(curation({}))).toBe(false);
    expect(isCurated(curation({ tags: ["x"] }))).toBe(true);
  });

  it("filters by rating and by every tag chosen, whatever the case", () => {
    expect(filterTakes([a, b, c], { minRating: 4 }, of)).toEqual([b]);
    expect(filterTakes([a, b, c], { tags: ["WARM"] }, of)).toEqual([a, b]);
    expect(filterTakes([a, b, c], { tags: ["warm", "bridge"] }, of)).toEqual([a]);
    expect(filterTakes([a, b, c], {}, of)).toEqual([a, b, c]);
  });

  it("puts the best rated first on request, newest first among equals", () => {
    expect(filterTakes([a, b, c], { sort: "rating" }, of)).toEqual([b, a, c]);
  });

  it("counts the tags, most used first", () => {
    expect(tagCounts([a, b, c], of)).toEqual([{ tag: "warm", count: 2 }, { tag: "bridge", count: 1 }]);
  });

  it("finds takes by their tags too", () => {
    expect(searchTakes([a, b, c], "bridge", (t) => of(t).tags)).toEqual([a]);
  });

  it("shows a rating as stars", () => {
    expect(stars(3)).toBe("★★★☆☆");
    expect(stars(0)).toBe("");
  });
});

describe("Serpe's takes (the sample, as Serpe's Keep writes them)", () => {
  const items = "./samples/Library/items/";
  const folder = "2026-12-13 23-00-00 Take 1";
  const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
  const take = takeEntry("serpe-sample-01.json", read(items + "serpe-sample-01.json"));
  const patterns = JSON.parse(read(`./samples/Takes/Serpe/${folder}/state/patterns.json`));

  it("reads the take as drums, with its patterns and taps, and leaves its pattern items out", () => {
    expect(take).toMatchObject({ source: "mtilt", piece: "serpe", folderName: folder, drums: true, patterns: 2, families: "Euclidean", taps: 3, bpm: 120 });
    expect(describeTake(take)).toBe("Serpe, 6 s, 120 BPM, 17 notes, 2 patterns (Euclidean), 3 taps, lanes: notes ×4 + markers + seed");
    const all = takesFrom(["01", "02", "03"].map((n) => ({ name: `serpe-sample-${n}.json`, text: read(items + `serpe-sample-${n}.json`) })));
    expect(all.map((t) => t.id)).toEqual(["serpe-sample-01"]);
  });

  it("finds a Serpe take by what Serpe read in its patterns", () => {
    expect(searchTakes([take], "tresillo")).toHaveLength(1);
    expect(searchTakes([take], "euclidean serpe")).toHaveLength(1);
    expect(searchTakes([take], "clave")).toHaveLength(0);
  });

  it("isn't drums when a notes lane doesn't say so", () => {
    const o = JSON.parse(read(items + "serpe-sample-01.json"));
    o.payload.take.lanes[0].role = "";
    expect(takeEntry("x.json", JSON.stringify(o)).drums).toBe(false);
  });

  it("finds the take's patterns file, a seed lane in state/", () => {
    const where = takeFiles(take, new Map([[folder, ["take.json", "take.mid", "state/patterns.json"]]]));
    expect(where).toMatchObject({ midi: "take.mid", seeds: ["state/patterns.json"] });
    expect(takeFiles(take, new Map([[folder, ["take.json", "take.mid"]]])).seeds).toEqual([]);
  });

  it("marks each pattern when it went on stage", () => {
    expect(patternMarks(patterns)).toEqual({ name: "Patterns", summary: "2 patterns",
      rows: [{ name: "Patterns", short: "UPI", marks: [{ t: 0, text: "E(3,8)" }, { t: 4, text: "kick=E(3,8) / hat=E(5,8)" }] }] });
  });

  it("names a pattern by its label and its UPI when they differ, and counts a pattern played twice once", () => {
    const m = patternMarks({ format: "serpe-take-patterns", patterns: [{ at: 0, upi: "E(3,8)", label: "Tresillo" }, { at: 2.5, upi: "E(5,8)" }, { at: 4, upi: "E(3,8)", label: "Tresillo" }] });
    expect(m.rows[0].marks.map((x) => x.text)).toEqual(["Tresillo: E(3,8)", "E(5,8)", "Tresillo: E(3,8)"]);
    expect(m.summary).toBe("2 patterns, 3 changes");
  });

  it("reads nothing from what isn't a patterns file, or holds no pattern", () => {
    expect(patternMarks(null)).toBeNull();
    expect(patternMarks({ format: "something-else", patterns: [{ at: 0, upi: "x" }] })).toBeNull();
    expect(patternMarks({ format: "serpe-take-patterns", patterns: [{ upi: "" }, { at: "soon", upi: "E(3,8)" }] })).toBeNull();
  });
});

describe("a Frankensax take kept through Vane's Keep (Vane #35)", () => {
  it("is named and found as Frankensax", async () => {
    const { takesFrom, describeTake, searchTakes } = await import("./take-library.mjs");
    const item = { envelope: "enkerli-library-item", kind: "clip", format: "vane-take", id: "fx1", app: "vane",
      title: "Frankensax: Reedy, 2026-12-14", savedAt: "2026-12-14T05:00:00Z", tags: ["take", "frankensax"],
      facets: { product: "Frankensax", sound: "Reedy", seconds: 4, localOnly: true },
      payload: { folder: "/Users/someone/Music/Vane/Takes/2026-12-14 00-00-00 Reedy", take: { sound: "Reedy", product: "Frankensax" } } };
    const [t] = takesFrom([{ name: "fx1.json", text: JSON.stringify(item) }]);
    expect(t.product).toBe("Frankensax");
    expect(describeTake(t)).toMatch(/^Frankensax, Reedy/);
    expect(searchTakes([t], "frankensax")).toHaveLength(1);
    const [v] = takesFrom([{ name: "v.json", text: JSON.stringify({ ...item, facets: { sound: "Reedy" }, payload: { ...item.payload, take: {} } }) }]);
    expect(describeTake(v)).toMatch(/^Vane, Reedy/);
  });
});
