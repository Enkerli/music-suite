// @vitest-environment jsdom
// The lab page's library section, in a DOM: open a library folder, see its takes, search, play a GloriArp
// take, and be asked for Vane's takes folder before a Vane take plays, then play it from there.
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const sample = readFileSync(here("./samples/Library/items/twirl-two-rings.json"), "utf8");
const body = readFileSync(here("./lab.html"), "utf8").match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, "");

// A file as a folder input gives it: its path inside the folder picked.
const file = (path, text, type = "") => {
  const f = new File([text], path.split("/").pop(), { type });
  Object.defineProperty(f, "webkitRelativePath", { value: path });
  return f;
};
const pick = (input, files) => {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
};
const settle = () => new Promise((r) => setTimeout(r, 20));

const SMF = btoa(String.fromCharCode(0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0));
const item = (o) => JSON.stringify({ envelope: "enkerli-library-item", envelopeVersion: 1, kind: "clip", formatVersion: 1, provenance: { license: "NOASSERTION", generator: { app: o.app } }, ...o });
const vaneItem = item({ id: "v1234567", format: "vane-take", app: "vane", title: "Frankensax, 2026-12-12 14:08", savedAt: "2026-12-12T19:08:32Z",
  facets: { sound: "Frankensax", seconds: 12.3, bpm: 132, notes: 31 }, payload: { folder: "/Users/someone/Music/Vane/Takes/2026-12-12 14-08-20 Frankensax", take: { sound: "Frankensax" } } });
const gloriItem = item({ id: "g1234567", format: "learner-take", app: "gloriarp", title: "Walking over a ii V", savedAt: "2026-12-11T10:00:00Z",
  facets: { chords: "Dm7 | G7", bars: 2 }, payload: { smf: SMF, chords: "Dm7 | G7", bars: 2 } });

describe("the Take Player's library section", () => {
  const mount = vi.fn();
  beforeAll(async () => {
    document.body.innerHTML = body;
    globalThis.VanePlayer = { mount };
    // jsdom's File has no text(); browsers do.
    if (!Blob.prototype.text) Blob.prototype.text = function () { return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsText(this); }); };
    URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
    URL.revokeObjectURL = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    delete window.showDirectoryPicker;   // the plain folder input, as in Safari and Firefox
    await import("./lab-library.mjs");
  });
  const $ = (id) => document.getElementById(id);
  const rows = () => [...$("lib-list").querySelectorAll("button")];

  it("lists the takes in the library folder, newest first, and skips other items", async () => {
    pick($("lib-input"), [
      file("Library/items/vane-take-1.json", vaneItem),
      file("Library/items/gloriarp-take-1.json", gloriItem),
      file("Library/items/prog.json", item({ id: "p1234567", kind: "progression", format: "proggenie-leadsheet", app: "proggenie", title: "ii V" })),
      file("Library/notes.txt", "not an item"),
    ]);
    await settle();
    expect(rows().map((b) => b.querySelector("b").textContent)).toEqual(["Frankensax, 2026-12-12 14:08", "Walking over a ii V"]);
    expect($("lib-status").textContent).toBe("2 takes in Library.");
    expect($("lib-list").hidden).toBe(false);
  });

  it("searches by Sound or chords", async () => {
    $("lib-q").value = "g7";
    $("lib-q").dispatchEvent(new Event("input"));
    expect(rows()).toHaveLength(1);
    expect($("lib-status").textContent).toBe("1 take found.");
    $("lib-q").value = "";
    $("lib-q").dispatchEvent(new Event("input"));
    expect(rows()).toHaveLength(2);
  });

  it("plays a GloriArp take straight away, through the sketch synth", async () => {
    rows()[1].click();
    await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount.mock.calls[0][1]).toMatchObject({ title: "Walking over a ii V", audio: null });
    expect(mount.mock.calls[0][1].midi).toMatch(/^blob:/);
  });

  it("asks for Vane's takes folder, then plays the take with its sound", async () => {
    rows()[0].click();
    await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    expect($("takes-need").hidden).toBe(false);
    expect($("takes-why").textContent).toContain("Music/Vane/Takes");
    pick($("takes-input"), [
      file("Takes/2026-12-12 14-08-20 Frankensax/take.json", "{}"),
      file("Takes/2026-12-12 14-08-20 Frankensax/take.mid", "MThd", "audio/midi"),
      file("Takes/2026-12-12 14-08-20 Frankensax/take.wav", "RIFF", "audio/wav"),
      file("Takes/2026-12-01 09-00-00 Dio/take.mid", "MThd"),
    ]);
    await settle();
    expect(mount).toHaveBeenCalledTimes(2);
    expect(mount.mock.calls[1][1]).toMatchObject({ title: "Frankensax, 2026-12-12 14:08", sound: "Frankensax", seconds: 12.3, appName: "Vane", audioType: "audio/wav" });
    expect(mount.mock.calls[1][1].audio).toMatch(/^blob:/);
    expect($("takes-need").hidden).toBe(true);
    expect(rows()[0].getAttribute("aria-current")).toBe("true");
  });

  it("brings the sounds Cushion added to a Vane take, from the take's lanes folder", async () => {
    const lanes = JSON.stringify({ format: "mtilt-take-lanes", formatVersion: 1, piece: "cushion", lanes: [
      { id: "cushion-wet", kind: "audio", name: "Cushion (wet)", file: "cushion-wet.wav", role: "wet", start: 0, seconds: 12 },
      { id: "cushion-dry", kind: "audio", name: "Cushion input (dry)", file: "cushion-dry.wav", role: "input", start: 0, seconds: 12 } ] });
    rows()[0].click();
    await settle();
    const before = mount.mock.calls.length;
    pick($("takes-input"), [
      file("Takes/2026-12-12 14-08-20 Frankensax/take.json", "{}"),
      file("Takes/2026-12-12 14-08-20 Frankensax/take.mid", "MThd", "audio/midi"),
      file("Takes/2026-12-12 14-08-20 Frankensax/take.wav", "RIFF", "audio/wav"),
      file("Takes/2026-12-12 14-08-20 Frankensax/cushion-wet.wav", "RIFF", "audio/wav"),
      file("Takes/2026-12-12 14-08-20 Frankensax/cushion-dry.wav", "RIFF", "audio/wav"),
      file("Takes/2026-12-12 14-08-20 Frankensax/lanes/cushion.json", lanes, "application/json"),
    ]);
    await settle();
    expect(mount.mock.calls.length).toBe(before + 1);
    const data = mount.mock.calls.at(-1)[1];
    expect(data.audio).toMatch(/^blob:/);
    expect(data.sounds.map((x) => [x.name, x.role, x.audioType])).toEqual([["Cushion (wet)", "wet", "audio/wav"], ["Cushion input (dry)", "input", "audio/wav"]]);
    expect(data.sounds.every((x) => /^blob:/.test(x.audio))).toBe(true);
    expect($("lib-status").textContent).toContain("with Cushion (wet) and Cushion input (dry)");
  });

  it("plays an mtilt-take from MTILT/Takes, with its piece's name, after asking for that folder", async () => {
    const soundOnly = item({ id: "r1234567", format: "mtilt-take", app: "rnd-companion", title: "RND Companion, Pad", savedAt: "2026-12-10T10:00:00Z",
      payload: { folder: "/Users/someone/Music/MTILT/Takes/RND Companion/2026-12-10 05-00-00 Pad",
        take: { format: "mtilt-take", formatVersion: 1, piece: "rnd-companion", seconds: 4, lanes: [{ id: "out", kind: "audio", file: "out.wav", role: "main" }] } } });
    pick($("lib-input"), [file("Library/items/twirl-two-rings.json", sample), file("Library/items/vane-take-1.json", vaneItem), file("Library/items/rnd.json", soundOnly)]);
    await settle();
    expect(rows().map((b) => b.querySelector("b").textContent)).toEqual(["Twirl, Two rings", "Frankensax, 2026-12-12 14:08", "RND Companion, Pad"]);
    expect(rows()[0].querySelector("span").textContent).toMatch(/^Twirl, 8 s, 120 BPM, 20 notes, lanes: notes ×2/);
    mount.mockClear();
    rows()[0].click();
    await settle();
    expect(mount).not.toHaveBeenCalled();   // Vane's takes folder is open, and this take isn't in it
    expect($("takes-why").textContent).toContain("2026-12-13 18-30-00 Two rings");
    pick($("takes-input"), [
      file("Takes/Twirl/2026-12-13 18-30-00 Two rings/take.json", "{}"),
      file("Takes/Twirl/2026-12-13 18-30-00 Two rings/take.mid", "MThd", "audio/midi"),
      file("Takes/RND Companion/2026-12-10 05-00-00 Pad/take.json", "{}"),
      file("Takes/RND Companion/2026-12-10 05-00-00 Pad/out.wav", "RIFF", "audio/wav"),
    ]);
    await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount.mock.calls[0][1]).toMatchObject({ title: "Twirl, Two rings", appName: "Twirl", seconds: 8, audio: null });
    expect(mount.mock.calls[0][1].midi).toMatch(/^blob:/);
    expect($("lib-status").textContent).toBe('Playing "Twirl, Two rings" through the sketch synth.');
  });

  it("says so when an mtilt-take holds no MIDI yet", async () => {
    mount.mockClear();
    rows()[2].click();
    await settle();
    expect(mount).not.toHaveBeenCalled();
    expect($("lib-status").textContent).toMatch(/^"RND Companion, Pad" holds no MIDI/);
  });

  it("shows what you did in a kept Twirl take, from its gesture lane", async () => {
    const kept = item({ id: "k1234567", format: "mtilt-take", app: "twirl", title: "Take 3", savedAt: "2026-12-13T20:00:00Z",
      payload: { folder: "/Users/someone/Music/MTILT/Takes/Twirl/2026-12-13 15-00-00 Take 3",
        take: { format: "mtilt-take", formatVersion: 1, piece: "twirl", seconds: 8, files: { midi: "take.mid" }, lanes: [
          { id: "pluck", kind: "notes", name: "Pluck", track: 1 }, { id: "flow", kind: "gesture", name: "What you did", file: "flow.json" }] } } });
    const flow = { v: 1, st: { bpm: 120 }, beats: 16, fr: [{ b: 0, add: [["a", "A", 0]] }, { b: 4, add: [["c", "C", 3.5]], you: 1 }, { b: 6, del: ["a"] }] };
    pick($("lib-input"), [file("Library/items/kept.json", kept)]);
    await settle();
    mount.mockClear();
    rows()[0].click();
    await settle();
    pick($("takes-input"), [
      file("Takes/Twirl/2026-12-13 15-00-00 Take 3/take.json", "{}"),
      file("Takes/Twirl/2026-12-13 15-00-00 Take 3/take.mid", "MThd", "audio/midi"),
      file("Takes/Twirl/2026-12-13 15-00-00 Take 3/flow.json", JSON.stringify(flow), "application/json"),
    ]);
    await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    const { marks } = mount.mock.calls[0][1];
    expect(marks.name).toBe("What you did");
    expect(marks.rows.map((r) => [r.short, r.marks.map((m) => `${m.text} at ${m.t}`)])).toEqual([["you", ["drew a loop at 2"]], ["loops", ["erased a loop at 3"]]]);
  });

  it("plays a Serpe take as drums, with its patterns marked when they went on stage", async () => {
    const lib = "./samples/Library/items/", dir = "Takes/Serpe/2026-12-13 23-00-00 Take 1/";
    const read = (p) => readFileSync(here(p), "utf8");
    pick($("lib-input"), ["01", "02", "03"].map((n) => file(`Library/items/serpe-sample-${n}.json`, read(`${lib}serpe-sample-${n}.json`))));
    await settle();
    expect(rows().map((b) => b.querySelector("b").textContent)).toEqual(["Serpe, Take 1"]);   // its two patterns are items, not takes
    expect(rows()[0].textContent).toContain("2 patterns (Euclidean), 3 taps");
    mount.mockClear();
    rows()[0].click();
    await settle();
    pick($("takes-input"), ["take.json", "take.mid", "state/patterns.json"].map((n) => file(dir + n, readFileSync(here(`./samples/${dir}${n}`)))));
    await settle();
    expect(mount).toHaveBeenCalledTimes(1);
    const data = mount.mock.calls[0][1];
    expect(data).toMatchObject({ title: "Serpe, Take 1", appName: "Serpe", drums: true, audio: null });
    expect(data.marks.summary).toBe("2 patterns");
    expect(data.marks.rows[0].marks.map((m) => `${m.text} at ${m.t}`)).toEqual(["E(3,8) at 0", "kick=E(3,8) / hat=E(5,8) at 4"]);
  });

  // Rating and tagging. The page keeps them in this browser (localStorage), and in the take's folder as
  // curation.json when the takes folder came from Chromium's picker; the folder input only reads that file.
  const row = (title) => rows().find((b) => b.querySelector("b").textContent === title);
  const change = (sel, value) => { sel.value = value; sel.dispatchEvent(new Event("change")); };
  const addTags = (text) => { $("cur-tag").value = text; $("cur-tag").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); };

  it("rates and tags the chosen take, and shows both in its row", async () => {
    pick($("lib-input"), [file("Library/items/vane-take-1.json", vaneItem), file("Library/items/gloriarp-take-1.json", gloriItem)]);
    await settle();
    expect($("lib-filters").hidden).toBe(false);
    row("Walking over a ii V").click();
    await settle();
    expect($("cur").hidden).toBe(false);
    expect($("cur-h").textContent).toBe('Rate and tag "Walking over a ii V"');
    expect($("cur-where").textContent).toBe("Kept in this browser (this take has no folder of its own).");
    expect($("cur-clear").disabled).toBe(true);
    const four = $("cur-stars").querySelector('input[value="4"]');
    four.checked = true; four.dispatchEvent(new Event("change"));
    addTags("walking, #jazz , Walking");
    await settle();
    expect($("cur-tag").value).toBe("");
    expect([...$("cur-tags").querySelectorAll("li")].map((li) => li.firstChild.textContent)).toEqual(["walking", "jazz"]);
    const line = row("Walking over a ii V").querySelector(".lab-tagline");
    expect(line.querySelector(".lab-stars").textContent).toBe("★★★★☆");
    expect(line.querySelector(".lab-stars").getAttribute("aria-label")).toBe("4 stars");
    expect(line.textContent).toContain("#walking #jazz");
    expect(row("Frankensax, 2026-12-12 14:08").querySelector(".lab-tagline")).toBeNull();
    const kept = JSON.parse(localStorage.getItem("take-player.curation.v1"));
    expect(kept.g1234567).toMatchObject({ rating: 4, tags: ["walking", "jazz"] });
  });

  it("finds takes by tag, by rating and by tag chip, and orders them by rating", async () => {
    $("lib-q").value = "jazz"; $("lib-q").dispatchEvent(new Event("input"));
    expect(rows().map((b) => b.querySelector("b").textContent)).toEqual(["Walking over a ii V"]);
    $("lib-q").value = ""; $("lib-q").dispatchEvent(new Event("input"));
    change($("lib-min"), "3");
    expect(rows()).toHaveLength(1);
    expect($("lib-status").textContent).toBe("1 take found.");
    change($("lib-min"), "0");
    const chips = [...$("lib-tags").querySelectorAll("button")];
    expect(chips.map((b) => b.textContent)).toEqual(expect.arrayContaining(["walking (1)", "jazz (1)"]));
    chips.find((b) => b.textContent === "jazz (1)").click();
    expect(rows()).toHaveLength(1);
    expect($("lib-tags").querySelector('[aria-pressed="true"]').textContent).toBe("jazz (1)");
    $("lib-tags").querySelector('[aria-pressed="true"]').click();
    expect(rows()).toHaveLength(2);
    expect(rows()[0].querySelector("b").textContent).toBe("Frankensax, 2026-12-12 14:08");   // newest first
    change($("lib-sort"), "rating");
    expect(rows()[0].querySelector("b").textContent).toBe("Walking over a ii V");
    change($("lib-sort"), "newest");
  });

  it("removes a tag and clears the rating", async () => {
    $("cur-tags").querySelector('[aria-label="Remove the tag walking"]').click();
    await settle();
    expect([...$("cur-tags").querySelectorAll("li")].map((li) => li.firstChild.textContent)).toEqual(["jazz"]);
    expect($("cur-clear").disabled).toBe(false);
    $("cur-clear").click();
    await settle();
    expect(row("Walking over a ii V").querySelector(".lab-stars")).toBeNull();
    expect(row("Walking over a ii V").querySelector(".lab-tagline").textContent).toBe("#jazz");
    expect($("cur-stars").querySelector("input:checked")).toBeNull();
  });

  it("reads a take's rating and tags from the curation.json in its folder", async () => {
    row("Frankensax, 2026-12-12 14:08").click();
    await settle();
    const fromFolder = JSON.stringify({ format: "mtilt-take-curation", formatVersion: 1, rating: 5, tags: ["keeper"], updatedAt: "2026-12-13T12:00:00Z" });
    pick($("takes-input"), [
      file("Takes/2026-12-12 14-08-20 Frankensax/take.mid", "MThd", "audio/midi"),
      file("Takes/2026-12-12 14-08-20 Frankensax/curation.json", fromFolder, "application/json"),
    ]);
    await settle();
    expect(row("Frankensax, 2026-12-12 14:08").querySelector(".lab-stars").textContent).toBe("★★★★★");
    expect(row("Frankensax, 2026-12-12 14:08").querySelector(".lab-tagline").textContent).toContain("#keeper");
    expect($("cur-where").textContent).toMatch(/^Kept in this browser\. Open the takes folder/);
  });
});
