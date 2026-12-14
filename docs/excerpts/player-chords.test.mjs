// @vitest-environment happy-dom
// The chord lane in the player itself: chords.js and player.js on a page, a small take, and what the
// reader gets (the lane's heading, its description, the chord in "Now", the names drawn on the lane).
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));   // (happy-dom's URL takes no file: paths)
const src = (f) => readFileSync(join(here, f), "utf8");

// A type-0 MIDI file at 120 bpm (480 ticks a beat): notes as [beat, beats, pitch, channel], markers as [beat, text],
// controllers as [beat, cc, value].
function smf(notes, markers = [], ccs = []) {
  const ev = [];
  for (const [b, cc, v] of ccs) ev.push([b * 480, [0xb0, cc, v]]);
  for (const [b, len, p, ch = 0] of notes) { ev.push([b * 480, [0x90 | ch, p, 90]]); ev.push([(b + len) * 480, [0x80 | ch, p, 0]]); }
  for (const [b, text] of markers) { const t = [...new TextEncoder().encode(text)]; ev.push([b * 480, [0xff, 0x06, t.length, ...t]]); }
  ev.sort((a, b) => a[0] - b[0] || (a[1][0] & 0xf0) - (b[1][0] & 0xf0));
  const vlq = (n) => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
  const body = [0x00, 0xff, 0x51, 3, 0x07, 0xa1, 0x20];
  let last = 0;
  for (const [t, bytes] of ev) { body.push(...vlq(t - last), ...bytes); last = t; }
  body.push(0, 0xff, 0x2f, 0);
  const len = body.length;
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body]);
}

// Every canvas gets a context that records the text drawn on it.
const drawn = new Map();
function recordingContext(canvas) {
  const texts = drawn.get(canvas) || []; drawn.set(canvas, texts);
  return new Proxy({}, {
    get: (o, k) => k === "fillText" ? (t) => texts.push(String(t)) : k === "measureText" ? (t) => ({ width: String(t).length * 6 })
      : k in o ? o[k] : () => {},
    set: (o, k, v) => { o[k] = v; return true; },
  });
}

let files = {};
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = function () { return recordingContext(this); };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.fetch = async (u) => (files[u] ? { ok: true, arrayBuffer: async () => files[u].buffer.slice(0), text: async () => "" } : { ok: false, status: 404 });
  (0, eval)(src("chords.js"));
  (0, eval)(src("player.js"));
});
afterEach(() => { document.body.replaceChildren(); drawn.clear(); });

async function mountTake(bytes) {
  files = { "take.mid": bytes };
  const root = document.createElement("div"); document.body.append(root);
  const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4 });
  await vi.waitFor(() => { if (!api.state.lane) throw Error("no lane yet"); });
  return { root, api };
}
const laneOf = (root) => root.querySelector(".vp-lane-chords");
const textOn = (cv) => drawn.get(cv) || [];

describe("the player's chord lane", () => {
  it("shows chords read from the notes, by name, on the time line and in Now", async () => {
    const { root, api } = await mountTake(smf([[0, 2, 60], [0, 2, 64], [0, 2, 67], [2, 2, 65], [2, 2, 69], [2, 2, 72]]));
    const lane = laneOf(root);
    expect(lane.hidden).toBe(false);
    expect(lane.querySelector(".vp-chords-from").textContent).toBe("Chords read from the notes");
    const cv = lane.querySelector("canvas.vp-chords");
    expect(cv.getAttribute("aria-label")).toMatch(/^Chords read from the notes: C at .*, F at /);
    expect(api.state.lane.spans.map((x) => x.name)).toEqual(["C", "F"]);
    api.audio.currentTime = 0;   // (no real audio here: the paint below reads 0)
    window.dispatchEvent(new Event("resize"));
    root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
    expect(textOn(cv)).toEqual(expect.arrayContaining(["chords", "C", "F"]));
    expect(root.querySelector(".vp-now-chord").textContent.trim()).toBe("C");
  });

  it("prefers the chords written in the file", async () => {
    const { root, api } = await mountTake(smf([[0, 4, 62], [0, 4, 65]], [[0, "Dm7"], [2, "G7"]]));
    expect(laneOf(root).querySelector(".vp-chords-from").textContent).toBe("Chords written in the file");
    expect(api.state.lane.spans.map((x) => x.name)).toEqual(["Dm7", "G7"]);
  });

  it("shows no chord lane when a take is a single line", async () => {
    const { root } = await mountTake(smf([[0, 1, 60], [1, 1, 62], [2, 1, 64], [3, 1, 65]]));
    const lane = laneOf(root);
    expect(lane.hidden).toBe(true);
    expect(lane.querySelector(".vp-chords-from").textContent).toBe("No chords: the take is a single line");
    expect(lane.querySelector("canvas.vp-chords").hidden).toBe(true);
  });

  it("offers the chord channel only when the take has one beside other notes", async () => {
    const solo = await mountTake(smf([[0, 2, 60], [0, 2, 64], [0, 2, 67]]));
    expect(solo.root.querySelector("select.vp-chord-ch")?.closest("label").hidden).toBe(true);
    document.body.replaceChildren();
    const both = await mountTake(smf([[0, 4, 72], [0, 2, 48, 15], [0, 2, 52, 15], [0, 2, 55, 15], [2, 2, 53, 15], [2, 2, 57, 15], [2, 2, 60, 15]]));
    expect(both.root.querySelector(".vp-chords-from").textContent).toBe("Chords played on the chord channel (16)");
    expect(both.api.state.lane.spans.map((x) => x.name)).toEqual(["C", "F"]);
    expect(both.root.querySelector("select.vp-chord-ch").closest("label").hidden).toBe(false);
  });

  it("puts chords.js on an exported page", () => {
    const page = window.VanePlayer.pageOf({ midi: "take.mid" }, { css: "", js: "/*player*/", chords: "/*chords*/" });
    expect(page.indexOf("/*chords*/")).toBeGreaterThan(-1);
    expect(page.indexOf("/*chords*/")).toBeLessThan(page.indexOf("/*player*/"));
    const zipped = window.VanePlayer.pageOf({ midi: "take.mid" }, { chordsFile: true });
    expect(zipped).toMatch(/<script src="chords\.js"><\/script>/);
  });
});

// Empty lanes aren't shown: a take with no breath, expression, pressure or slide gets no expression lane.
describe("the player's expression lane", () => {
  // With a recorded sound, so the player needn't render one (happy-dom has no audio to render with).
  const mountTake = async (bytes) => {
    files = { "take.mid": bytes, "take.wav": new Uint8Array([0x52, 0x49, 0x46, 0x46]) };
    const root = document.createElement("div"); document.body.append(root);
    window.VanePlayer.mount(root, { midi: "take.mid", audio: "take.wav", audioType: "audio/wav", seconds: 4 });
    return { root };
  };
  // Painted once loaded (the roll's description is written then).
  const paint = async (root) => {
    await vi.waitFor(() => { if (!root.querySelector("canvas.vp-roll").getAttribute("aria-label").includes("notes")) throw Error("not loaded"); });
    window.dispatchEvent(new Event("resize")); root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
  };
  const roll = (root) => root.querySelector("canvas.vp-roll");

  it("isn't there when the take has no breath or expression", async () => {
    const { root } = await mountTake(smf([[0, 2, 60], [2, 2, 64]]));
    await paint(root);
    expect(textOn(roll(root))).not.toEqual(expect.arrayContaining(["expr."]));
    expect(textOn(roll(root)).join(" ")).not.toMatch(/breath|expression|CC2/);
    expect(roll(root).getAttribute("aria-label")).toBe("Piano roll: 2 notes");
    expect(root.querySelector(".vp-legend").textContent).toBe("");
  });

  it("is there, named, when the take has breath", async () => {
    const { root } = await mountTake(smf([[0, 2, 60], [2, 2, 64]], [], [[0, 2, 40], [1, 2, 90], [3, 2, 20]]));
    await paint(root);
    expect(textOn(roll(root))).toEqual(expect.arrayContaining(["CC2", "breath"]));
    expect(roll(root).getAttribute("aria-label")).toBe("Piano roll: 2 notes; below it, Breath (CC2)");
    expect(root.querySelector(".vp-legend").textContent).toContain("Breath (CC2)");
  });
});

// A take's gesture lane (Twirl's "What you did"): a row per who changed the sheet, on the MIDI's time line.
describe("the player's marks lane", () => {
  // A lane as wide as on a laptop (happy-dom lays nothing out), so the names have room.
  let rect;
  beforeAll(() => {
    rect = HTMLCanvasElement.prototype.getBoundingClientRect;
    HTMLCanvasElement.prototype.getBoundingClientRect = function () { return this.classList.contains("vp-marks") ? { width: 900, height: 48, left: 0, top: 0 } : rect.call(this); };
  });
  afterAll(() => { HTMLCanvasElement.prototype.getBoundingClientRect = rect; });
  const marks = { name: "What you did", summary: "2 changes by you; 1 change by the loops on their own", rows: [
    { name: "What you did", short: "you", marks: [{ t: 0.5, text: "drew a loop" }, { t: 1.2, text: "changed tempo 90" }] },
    { name: "The loops on their own", short: "loops", marks: [{ t: 0.8, text: "moved 2 loops" }] },
  ] };
  const mount = async (data) => {
    files = { "take.mid": smf([[0, 2, 60], [2, 2, 64]]), "take.wav": new Uint8Array([0x52, 0x49, 0x46, 0x46]) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", audio: "take.wav", audioType: "audio/wav", seconds: 4, ...data });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    window.dispatchEvent(new Event("resize")); root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
    return { root, api };
  };

  it("shows what you did and what the loops did, named, and says it in words", async () => {
    const { root } = await mount({ marks });
    const lane = root.querySelector(".vp-lane-marks");
    expect(lane.querySelector(".vp-marks-head").textContent).toBe("What you did: 2 changes by you; 1 change by the loops on their own");
    const cv = lane.querySelector("canvas.vp-marks");
    expect(cv.getAttribute("aria-label")).toBe("What you did: 2 changes by you; 1 change by the loops on their own. Yours: drew a loop at 1 s, changed tempo 90 at 1 s");
    expect(textOn(cv)).toEqual(expect.arrayContaining(["you", "loops", "drew a loop", "changed tempo 90"]));
    expect(textOn(cv)).not.toContain("moved 2 loops");   // the loops' own changes are named only at the playhead
  });

  it("follows the MIDI when it's moved", async () => {
    const { root, api } = await mount({ marks });
    api.setTiming(1, api.state.base.bpm);
    drawn.clear();
    root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
    // at 0 s, nothing has changed yet once the MIDI starts a second later
    expect(root.querySelector(".vp-now-did").textContent).toBe("");
  });

  it("isn't there when the take has no gesture lane", async () => {
    const { root } = await mount({});
    expect(root.querySelector(".vp-lane-marks")).toBeNull();
    expect(root.querySelector(".vp-now-did")).toBeNull();
  });
});

describe("the grid layouts", () => {
  const cell = (g, c, r) => g.cells.find((x) => x.c === c && x.r === r).n;
  it("keeps each step the same interval", () => {
    const { gridLayout } = window.VanePlayer;
    const h = gridLayout("harmonic", [60, 64, 67]);
    expect(cell(h, 3, 0) - cell(h, 2, 0)).toBe(4);   // right: a major third
    expect(cell(h, 2, 1) - cell(h, 2, 0)).toBe(7);   // up-right from an even row: a fifth
    expect(cell(h, 1, 1) - cell(h, 2, 0)).toBe(3);   // up-left: a minor third
    expect(cell(h, 3, 2) - cell(h, 2, 1)).toBe(7);   // up-right from an odd row: still a fifth
    const w = gridLayout("wicki", [60, 62, 64]);
    expect(cell(w, 1, 0) - cell(w, 0, 0)).toBe(2);
    expect(cell(w, 0, 2) - cell(w, 0, 0)).toBe(12);  // two rows up: an octave
    const q = gridLayout("fourths", [60, 61]);
    expect(cell(q, 1, 0) - cell(q, 0, 0)).toBe(1);
    expect(cell(q, 0, 1) - cell(q, 0, 0)).toBe(5);
    const x = gridLayout("exquis", [60, 64, 67]);
    expect(cell(x, 1, 0) - cell(x, 0, 0)).toBe(1);   // right: a semitone
    expect(cell(x, 0, 1) - cell(x, 0, 0)).toBe(4);   // up-right: a major third
    expect(cell(x, 1, 1) - cell(x, 2, 0)).toBe(3);   // up-left: a minor third
  });
  it("stands upright as Exquis does: 11 rows of 6 and 5, semitones across, thirds up", () => {
    const { gridLayout, gridRatio } = window.VanePlayer;
    const g = gridLayout("exquis", [60, 64, 67], { upright: true });
    expect([g.upright, g.cols, g.rows]).toEqual([true, 6, 11]);
    expect(g.cells.length).toBe(61);
    expect(g.cells.filter((c) => c.r === 0).length).toBe(6);
    expect(g.cells.filter((c) => c.r === 1).length).toBe(5);
    expect(gridRatio(g)).toBeGreaterThan(1);   // taller than wide
    const lying = gridLayout("exquis", [60, 64, 67]);
    expect(lying.upright).toBe(false);
    expect(gridRatio(lying)).toBeLessThan(1);
    // Every layout can stand upright, and still holds a wide take.
    for (const id of ["exquis", "harmonic", "wicki", "fourths"]) {
      const up = gridLayout(id, [36, 48, 60, 64, 67, 72, 84], { upright: true });
      expect(up.outside, id).toEqual([]);
      expect(gridRatio(up), id).toBeGreaterThan(1);
    }
  });
  it("holds every note of a take in as few rows as it can", () => {
    const { gridLayout } = window.VanePlayer;
    const notes = [36, 43, 48, 55, 60, 61, 64, 67, 70, 72, 79, 84];
    for (const id of ["exquis", "harmonic", "wicki", "fourths"]) {
      const g = gridLayout(id, notes);
      expect(g.outside, id).toEqual([]);
      expect(g.rows, id).toBeLessThanOrEqual(12);
      for (const n of notes) expect(g.cells.some((x) => x.n === n), `${id} ${n}`).toBe(true);
      expect(g.base, id).toBeLessThanOrEqual(36);
    }
    expect(gridLayout("fourths", [60, 64]).rows).toBe(3);
  });
});

describe("the player's grid view", () => {
  let rect;
  beforeAll(() => {
    rect = HTMLCanvasElement.prototype.getBoundingClientRect;
    HTMLCanvasElement.prototype.getBoundingClientRect = function () { return this.classList.contains("vp-grid") ? { width: 900, height: 300, left: 0, top: 0 } : rect.call(this); };
  });
  afterAll(() => { HTMLCanvasElement.prototype.getBoundingClientRect = rect; try { localStorage.clear(); } catch {} });
  afterEach(() => { try { localStorage.clear(); } catch {} });
  const mount = async (notes, data = {}) => {
    files = { "take.mid": smf(notes) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, ...data });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    return { root, api };
  };
  const repaint = (root) => root.querySelector(".vp-seek").dispatchEvent(new Event("input"));

  const add = (root, v) => { const sel = root.querySelector(".vp-add-view"); sel.value = v; sel.dispatchEvent(new Event("change")); };
  const offered = (root) => [...root.querySelector(".vp-add-view").options].map((o) => o.textContent);

  it("is offered for a take with notes, and stands upright beside the lanes, which stay", async () => {
    const { root } = await mount([[0, 2, 60], [0, 2, 64], [0, 2, 67]]);
    const bar = root.querySelector(".vp-viewbar");
    expect(bar.hidden).toBe(false);
    expect(offered(root)).toEqual(["Add a view\u2026", "Grid", "TUBS"]);
    add(root, "grid");
    const cv = root.querySelector("canvas.vp-grid"), roll = root.querySelector("canvas.vp-roll");
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(false);
    expect(root.querySelector(".vp-side").contains(cv)).toBe(true);
    expect(root.querySelector(".vp-side").hidden).toBe(false);
    expect(roll.hidden).toBe(false);
    expect(root.querySelector("canvas.vp-span").hidden).toBe(false);
    expect(offered(root)).toEqual(["Add a view\u2026", "TUBS"]);
    expect(cv.getAttribute("aria-label")).toMatch(/^Grid of the notes as they sound: Hex, Exquis \(thirds\), right a semitone, up-right a major third.*; 11 rows of 6, upright beside the lanes\.$/);
    drawn.clear(); repaint(root);
    expect(textOn(cv)).toEqual(expect.arrayContaining(["C4", "E", "G"]));
    expect(textOn(roll).length).toBeGreaterThan(0);
  });

  it("lies down as a lane on request, and remembers the layout and where it stands", async () => {
    const { root } = await mount([[0, 1, 60], [1, 1, 62]]);
    add(root, "grid");
    const lay = root.querySelector(".vp-grid-sel"), place = root.querySelector(".vp-grid-place");
    lay.value = "fourths"; lay.dispatchEvent(new Event("change"));
    place.value = "lane"; place.dispatchEvent(new Event("change"));
    expect(root.querySelector(".vp-grid-about").textContent).toBe("right a semitone, up a fourth");
    const cv = root.querySelector("canvas.vp-grid");
    expect(cv.getAttribute("aria-label")).toContain("Square, in fourths");
    expect(cv.getAttribute("aria-label")).not.toContain("upright");
    expect(root.querySelector(".vp-addons").contains(cv)).toBe(true);
    expect(root.querySelector(".vp-side").hidden).toBe(true);
    document.body.replaceChildren();
    const again = await mount([[0, 1, 60]]);
    expect(again.root.querySelector(".vp-addon-grid").hidden).toBe(false);
    expect(again.root.querySelector(".vp-grid-sel").value).toBe("fourths");
    expect(again.root.querySelector(".vp-grid-place").value).toBe("lane");
    expect(again.root.querySelector("canvas.vp-roll").hidden).toBe(false);
  });

  it("is taken away again, and the menu offers it back", async () => {
    const { root, api } = await mount([[0, 1, 60]], { view: "grid" });   // a page from before names one view
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(false);
    root.querySelector(".vp-addon-grid .vp-view-off").click();
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(true);
    expect(offered(root)).toEqual(["Add a view\u2026", "Grid", "TUBS"]);
    api.setView("grid");
    expect(api.state.views).toEqual(["grid"]);
    api.setView("lanes");
    expect(api.state.views).toEqual([]);
    expect(root.querySelector("canvas.vp-roll").hidden).toBe(false);
  });

  it("isn't offered when the take has no notes", async () => {
    const { root } = await mount([]);
    expect(root.querySelector(".vp-viewbar").hidden).toBe(true);
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(true);
  });
});

describe("views beside the lanes", () => {
  afterEach(() => { try { localStorage.clear(); } catch {} document.body.replaceChildren(); });
  const mount = async (notes, data = {}) => {
    files = { "take.mid": smf(notes) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, ...data });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    return { root, api };
  };
  const add = (root, v) => { const sel = root.querySelector(".vp-add-view"); sel.value = v; sel.dispatchEvent(new Event("change")); };
  const order = (root) => [...root.querySelector(".vp-addons").children].filter((x) => !x.hidden).map((x) => x.getAttribute("aria-label"));
  const notes = [[0, 0.25, 36, 9], [1, 0.25, 38, 9], [0, 1, 60], [1, 1, 64]];

  it("go in the order they were added, under the roll, and move up and down", async () => {
    const { root, api } = await mount(notes, { gridPlace: "lane" });
    add(root, "tubs"); add(root, "grid");
    expect(order(root)).toEqual(["TUBS", "Grid"]);
    const tubsUp = root.querySelector(".vp-addon-tubs .vp-view-up"), gridUp = root.querySelector(".vp-addon-grid .vp-view-up");
    expect(tubsUp.disabled).toBe(true);
    gridUp.click();
    expect(order(root)).toEqual(["Grid", "TUBS"]);
    expect(api.state.views).toEqual(["grid", "tubs"]);
    expect(localStorage.getItem("vp-views")).toBe("grid,tubs");
    const lanes = root.querySelector(".vp-lanes"), roll = root.querySelector("canvas.vp-roll");
    expect(roll.compareDocumentPosition(root.querySelector(".vp-addons")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lanes.contains(root.querySelector(".vp-addons"))).toBe(true);
    expect(root.querySelector(".vp-add-view").disabled).toBe(true);   // every view this take has is shown
  });

  it("keep the upright grid out of the moving: only lanes move", async () => {
    const { root } = await mount(notes);
    add(root, "grid"); add(root, "tubs");
    expect(order(root)).toEqual(["TUBS"]);
    expect(root.querySelector(".vp-addon-grid .vp-view-up").hidden).toBe(true);
    expect(root.querySelector(".vp-addon-tubs .vp-view-up").hidden).toBe(true);   // one lane: nothing to move past
  });

  it("are kept with a download, and come back from it in the same order", async () => {
    const { root, api } = await mount(notes, { gridPlace: "lane", views: ["tubs", "grid"], grid: "wicki" });
    expect(api.state.views).toEqual(["tubs", "grid"]);
    root.querySelector(".vp-addon-grid .vp-view-up").click();
    const kept = api.exportData();
    expect(kept.views).toEqual(["grid", "tubs"]);
    expect([kept.gridPlace, kept.grid, kept.view]).toEqual(["lane", "wicki", undefined]);
    document.body.replaceChildren();
    const again = await mount(notes, kept);
    expect(again.api.state.views).toEqual(["grid", "tubs"]);
    expect(again.root.querySelector(".vp-grid-place").value).toBe("lane");
  });
});

describe("the TUBS layout", () => {
  // A bar of rock beat on the drum channel (channel 10, index 9): kick on 1 and 3, snare on 2 and 4, hats in eighths.
  const beat = [[0, 0.25, 36, 9], [2, 0.25, 36, 9], [1, 0.25, 38, 9], [3, 0.25, 38, 9], ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k / 2, 0.25, 42, 9])];
  const layout = (notes, step) => window.VanePlayer.tubsLayout(window.VanePlayer.parseMIDI(smf(notes).buffer), step);
  const stepsOf = (L, label) => L.hits.filter((x) => L.rows[x.row].label === label).map((x) => x.step);

  it("gives a drum part a row per drum, cymbals on top, and fills the box where each hit starts", () => {
    const L = layout(beat);
    expect(L.rows.map((r) => r.label)).toEqual(["Closed hat", "Snare", "Kick"]);
    expect(L.perBar).toBe(16);
    expect(L.bars).toBe(1);
    expect(stepsOf(L, "Kick")).toEqual([0, 8]);
    expect(stepsOf(L, "Snare")).toEqual([4, 12]);
    expect(stepsOf(L, "Closed hat")).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(L.loose).toBe(0);
  });
  it("counts in the box length asked for", () => {
    const L = layout(beat, "8");
    expect(L.perBar).toBe(8);
    expect(stepsOf(L, "Closed hat")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(layout(beat, "16t").perBar).toBe(24);
    expect(layout(beat, "32").perBar).toBe(32);
  });
  it("gives pitched notes a row per pitch, high to low, and a row per part past 16 rows", () => {
    expect(layout([[0, 1, 60], [1, 1, 62], [2, 1, 64]]).rows.map((r) => r.label)).toEqual(["E4", "D4", "C4"]);
    const many = layout(Array.from({ length: 20 }, (_, k) => [k / 4, 0.25, 50 + k]));
    expect(many.rows.map((r) => r.label)).toEqual(["Notes"]);
    expect(many.hits).toHaveLength(20);   // a box for each note's start, on the one row
  });
  it("says how many notes fall between boxes", () => {
    expect(layout([[0.1, 1, 60], [1, 1, 60]]).loose).toBe(1);
  });
  it("follows the take's time signature and tempo changes", () => {
    const { tubsLayout } = window.VanePlayer;
    const notes = [{ t: 0, end: 0.5, n: 60, vel: 100, ch: 0, part: 0 }, { t: 3, end: 3.5, n: 62, vel: 100, ch: 0, part: 0 }];
    const m = { notes, parts: [], bpm: 120, duration: 4, meter: [3, 4], tempoMap: [{ sec: 0, beat: 0, bpm: 120 }, { sec: 2, beat: 4, bpm: 60 }] };
    const L = tubsLayout(m);
    expect(L.perBar).toBe(12);
    expect(L.hits.map((x) => x.step)).toEqual([0, 20]);   // 3 s: 4 beats at 120, then 1 at 60
    expect(tubsLayout({ ...m, meter: [6, 8] }).perBar).toBe(12);
    expect(tubsLayout({ ...m, meter: undefined, tempoMap: undefined }).perBar).toBe(16);
  });
});

describe("the player's TUBS view", () => {
  let rect;
  beforeAll(() => {
    rect = HTMLCanvasElement.prototype.getBoundingClientRect;
    HTMLCanvasElement.prototype.getBoundingClientRect = function () { return this.classList.contains("vp-tubs") ? { width: 900, height: 110, left: 0, top: 0 } : rect.call(this); };
  });
  afterAll(() => { HTMLCanvasElement.prototype.getBoundingClientRect = rect; try { localStorage.clear(); } catch {} });
  afterEach(() => { try { localStorage.clear(); } catch {} });
  const mount = async (notes, data = {}) => {
    files = { "take.mid": smf(notes) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, ...data });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    return { root, api };
  };
  const repaint = (root) => root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
  const drums = [[0, 0.25, 36, 9], [1, 0.25, 38, 9], [2, 0.25, 36, 9], [3, 0.25, 38, 9]];

  const add = (root, v) => { const sel = root.querySelector(".vp-add-view"); sel.value = v; sel.dispatchEvent(new Event("change")); };

  it("is offered beside the grid, and shows the boxes under the roll", async () => {
    const { root } = await mount(drums);
    expect([...root.querySelector(".vp-add-view").options].map((o) => o.textContent)).toEqual(["Add a view\u2026", "Grid", "TUBS"]);
    add(root, "tubs");
    const cv = root.querySelector("canvas.vp-tubs");
    expect(root.querySelector(".vp-addon-tubs").hidden).toBe(false);
    expect(root.querySelector("canvas.vp-roll").hidden).toBe(false);
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(true);
    expect(root.querySelector(".vp-tubs-about").textContent).toBe("4/4, 16 boxes a bar");
    expect(cv.getAttribute("aria-label")).toMatch(/^Boxes \(TUBS\), a row per voice or drum, a box per 1\/16 step, 16 to a bar in 4\/4: 2 rows \(Snare, Kick\); 4 filled over 1 bar\.$/);
    drawn.clear(); repaint(root);
    expect(textOn(cv)).toEqual(expect.arrayContaining(["Snare", "Kick", "Bar 1", "2", "3", "4"]));
  });

  it("changes the box length, and remembers it with the view", async () => {
    const { root } = await mount(drums);
    add(root, "tubs");
    const box = root.querySelector(".vp-tubs-step");
    box.value = "8"; box.dispatchEvent(new Event("change"));
    expect(root.querySelector(".vp-tubs-about").textContent).toBe("4/4, 8 boxes a bar");
    document.body.replaceChildren();
    const again = await mount(drums);
    expect(again.root.querySelector(".vp-addon-tubs").hidden).toBe(false);
    expect(again.root.querySelector(".vp-tubs-step").value).toBe("8");
  });

  it("is set from the page or the API, and taken away again", async () => {
    const { root, api } = await mount([[0, 1, 60], [0.1, 1, 64]], { view: "tubs", tubsStep: "32" });
    expect(root.querySelector(".vp-addon-tubs").hidden).toBe(false);
    expect(root.querySelector(".vp-tubs-step").value).toBe("32");
    api.addView("tubs", "16");
    expect(root.querySelector(".vp-tubs-about").textContent).toBe("4/4, 16 boxes a bar; 1 note falls between boxes");
    api.removeView("tubs");
    expect(root.querySelector(".vp-addon-tubs").hidden).toBe(true);
    expect(root.querySelector("canvas.vp-roll").hidden).toBe(false);
  });
});

// A second of sound at 44.1 kHz: a sine, or a sawtooth (the same pitch, brighter), between stretches of silence.
const RATE = 44100;
function tone(hzs, { saw = false, seconds = 1, gap = 0 } = {}) {
  const x = new Float32Array(Math.round(RATE * (seconds + 2 * gap))), g = Math.round(RATE * gap);
  for (let i = 0; i < RATE * seconds; i++) {
    let v = 0;
    for (const f of hzs) {
      if (saw) for (let h = 1; h * f < RATE / 2; h++) v += Math.sin((2 * Math.PI * f * h * i) / RATE) / h;
      else v += Math.sin((2 * Math.PI * f * i) / RATE);
    }
    x[g + i] = 0.3 * v;
  }
  return x;
}
const median = (a) => { const l = [...a].filter((v) => !Number.isNaN(v)).sort((x, y) => x - y); return l[l.length >> 1]; };

describe("the spectrum", () => {
  it("puts a sine's brightness at its own frequency, and its energy in the row there", async () => {
    const sp = await window.VanePlayer.spectrumOf(tone([1000]), RATE);
    expect(sp.fps).toBeCloseTo(50, 0);
    expect(median(sp.centroid)).toBeGreaterThan(950);
    expect(median(sp.centroid)).toBeLessThan(1050);
    const f = sp.frames >> 1, row = (hz) => Math.floor((Math.log(hz / sp.fLo) / Math.log(sp.fHi / sp.fLo)) * sp.rows);
    const strongest = [...sp.data.subarray(f * sp.rows, (f + 1) * sp.rows)].reduce((best, v, r, a) => (v > a[best] ? r : best), 0);
    expect(Math.abs(strongest - row(1000))).toBeLessThanOrEqual(2);
  });
  it("finds a sawtooth brighter than a sine at the same pitch", async () => {
    const sine = await window.VanePlayer.spectrumOf(tone([220]), RATE), saw = await window.VanePlayer.spectrumOf(tone([220], { saw: true }), RATE);
    expect(median(saw.centroid)).toBeGreaterThan(2 * median(sine.centroid));
  });
  it("leaves the brightness out where it's quiet", async () => {
    const sp = await window.VanePlayer.spectrumOf(tone([500], { gap: 0.5 }), RATE);
    expect(Number.isNaN(sp.centroid[sp.at(0.1)])).toBe(true);
    expect(Number.isNaN(sp.centroid[sp.at(1)])).toBe(false);
    expect(Number.isNaN(sp.centroid[sp.at(1.9)])).toBe(true);
  });
});

describe("the player's spectrogram view", () => {
  let rect, had;
  beforeAll(() => {
    rect = HTMLCanvasElement.prototype.getBoundingClientRect;
    HTMLCanvasElement.prototype.getBoundingClientRect = function () { return this.classList.contains("vp-spec") ? { width: 900, height: 260, left: 0, top: 0 } : rect.call(this); };
    had = window.OfflineAudioContext;
    // Every sound decodes to the same second of a 1 kHz sine.
    window.OfflineAudioContext = class {
      async decodeAudioData() { const d = tone([1000]); return { numberOfChannels: 1, length: d.length, sampleRate: RATE, duration: d.length / RATE, getChannelData: () => d }; }
    };
  });
  afterAll(() => { HTMLCanvasElement.prototype.getBoundingClientRect = rect; window.OfflineAudioContext = had; try { localStorage.clear(); } catch {} });
  afterEach(() => { try { localStorage.clear(); } catch {} });
  const mount = async (data = {}) => {
    files = { "take.mid": smf([[0, 2, 72]]), "take.wav": new Uint8Array(64) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, ...data });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    return { root, api };
  };
  const repaint = (root) => root.querySelector(".vp-seek").dispatchEvent(new Event("input"));

  it("isn't offered without recorded sound", async () => {
    const { root } = await mount();
    expect([...root.querySelector(".vp-add-view").options].map((o) => o.value)).toEqual(["", "grid", "tubs"]);
  });

  it("shows the sound's frequencies and its brightness line, with the lanes still there", async () => {
    const { root, api } = await mount({ audio: "take.wav" });
    const sel = root.querySelector(".vp-add-view");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Add a view\u2026", "Grid", "TUBS", "Spectrogram"]);
    sel.value = "spectrogram"; sel.dispatchEvent(new Event("change"));
    const cv = root.querySelector("canvas.vp-spec");
    expect(root.querySelector(".vp-addon-spectrogram").hidden).toBe(false);
    expect(root.querySelector("canvas.vp-roll").hidden).toBe(false);
    await vi.waitFor(() => { if (!api.spectrum()) throw Error("not worked out yet"); });
    expect(root.querySelector(".vp-spec-about").textContent).toBe("40 Hz to 16 kHz, log scale; brightness mostly near 1 kHz");
    expect(cv.getAttribute("aria-label")).toMatch(/^Spectrogram of Rendered sound: frequencies from 40 Hz to 16 kHz .* mostly near 1 kHz/);
    drawn.clear(); repaint(root);
    expect(textOn(cv)).toEqual(expect.arrayContaining(["100 Hz", "1 kHz", "10 kHz", "Brightness 1 kHz"]));
  });

  it("hides the brightness line on request, and remembers it", async () => {
    const { root, api } = await mount({ audio: "take.wav", view: "spectrogram" });
    await vi.waitFor(() => { if (!api.spectrum()) throw Error("not worked out yet"); });
    const box = root.querySelector(".vp-spec-bright");
    expect(box.checked).toBe(true);
    box.checked = false; box.dispatchEvent(new Event("change"));
    drawn.clear(); repaint(root);
    const cv = root.querySelector("canvas.vp-spec");
    expect(textOn(cv).some((t) => t.startsWith("Brightness"))).toBe(false);
    document.body.replaceChildren();
    const again = await mount({ audio: "take.wav" });
    expect(again.api.state.views).toEqual([]);   // the view came from the page, not remembered
    expect(again.root.querySelector(".vp-spec-bright").checked).toBe(false);
  });
});

describe("other sounds of a take (an effect's wet and dry sound)", () => {
  let had;
  beforeAll(() => {
    had = window.OfflineAudioContext;
    // Every sound decodes to the same second of a 1 kHz sine.
    window.OfflineAudioContext = class {
      async decodeAudioData() { const d = tone([1000]); return { numberOfChannels: 1, length: d.length, sampleRate: RATE, duration: d.length / RATE, getChannelData: () => d }; }
    };
  });
  afterAll(() => { window.OfflineAudioContext = had; try { localStorage.clear(); } catch {} });
  afterEach(() => { try { localStorage.clear(); } catch {} });
  const CUSHION = [
    { name: "Cushion (wet)", audio: "cushion-wet.wav", role: "wet" },
    { name: "Cushion input (dry)", audio: "cushion-dry.wav", role: "input" },
  ];
  const mount = async (data = {}) => {
    files = { "take.mid": smf([[0, 2, 72]]), "take.wav": new Uint8Array(64), "cushion-wet.wav": new Uint8Array(64), "cushion-dry.wav": new Uint8Array(64) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, audio: "take.wav", ...data });
    await vi.waitFor(() => { if (!api.state.base || !root.querySelector("audio").src) throw Error("not loaded"); });
    return { root, api };
  };
  const radios = (root) => [...root.querySelectorAll('.vp-hear input[type="radio"]')];
  const pick = (r) => { r.checked = true; r.dispatchEvent(new Event("change")); };

  it("adds nothing to a take with one sound", async () => {
    const { root } = await mount();
    expect(radios(root)).toEqual([]);
    expect(root.querySelectorAll(".vp-lane-sound").length).toBe(0);
  });

  it("gives each sound a lane, and plays the wet sound first", async () => {
    const { root, api } = await mount({ sounds: CUSHION });
    const lanes = [...root.querySelectorAll(".vp-lane-sound")];
    expect(lanes.map((l) => l.querySelector(".vp-lane-head span").textContent)).toEqual(["Cushion (wet)", "Cushion input (dry)"]);
    expect(radios(root).map((r) => r.getAttribute("aria-label"))).toEqual(["Hear Rendered sound", "Hear Cushion (wet)", "Hear Cushion input (dry)"]);
    expect(radios(root).map((r) => r.checked)).toEqual([false, true, false]);
    expect(api.exportData().hear).toBe("wet");
    const wetUrl = api.audio.src;
    pick(radios(root)[2]);
    expect(api.audio.src).not.toBe(wetUrl);
    expect(radios(root).map((r) => r.checked)).toEqual([false, false, true]);
    expect(api.exportData().hear).toBe("input");
  });

  it("goes on from the same moment, and remembers which kind of sound you picked", async () => {
    const { root, api } = await mount({ sounds: CUSHION });
    api.audio.currentTime = 0.6;
    pick(radios(root)[0]);
    api.audio.dispatchEvent(new Event("loadedmetadata"));
    expect(api.audio.currentTime).toBeCloseTo(0.6, 5);
    expect(localStorage.getItem("vp-hear")).toBe("main");
    document.body.replaceChildren();
    const again = await mount({ sounds: CUSHION });
    expect(radios(again.root).map((r) => r.checked)).toEqual([true, false, false]);
    expect(again.api.exportData().hear).toBe("main");
  });

  it("lines up a sound that begins later in the take", async () => {
    const { root, api } = await mount({ sounds: [{ ...CUSHION[0], start: 1.5 }], hear: "wet" });
    root.querySelector(".vp-seek").value = "2";
    root.querySelector(".vp-seek").dispatchEvent(new Event("input"));
    expect(api.audio.currentTime).toBeCloseTo(0.5, 5);   // 2 s into the take is 0.5 s into the wet sound
    expect(api.state.total).toBeGreaterThanOrEqual(2.5);  // the wet sound's end, 1.5 s + 1 s, is on the time line
  });

  it("shows the spectrogram of the sound heard", async () => {
    const rect = HTMLCanvasElement.prototype.getBoundingClientRect;
    HTMLCanvasElement.prototype.getBoundingClientRect = function () { return this.classList.contains("vp-spec") ? { width: 900, height: 260, left: 0, top: 0 } : rect.call(this); };
    try {
      const { root, api } = await mount({ sounds: CUSHION, view: "spectrogram" });
      const cv = root.querySelector("canvas.vp-spec");
      await vi.waitFor(() => { if (!api.spectrum()) throw Error("not worked out yet"); });
      expect(cv.getAttribute("aria-label")).toMatch(/^Spectrogram of Cushion \(wet\):/);
      expect(root.querySelector(".vp-spec-about").textContent).toMatch(/^Cushion \(wet\): 40 Hz to 16 kHz/);
      pick(radios(root)[2]);
      await vi.waitFor(() => { if (!/^Spectrogram of Cushion input/.test(cv.getAttribute("aria-label"))) throw Error("still the wet one"); });
    } finally { HTMLCanvasElement.prototype.getBoundingClientRect = rect; }
  });

  it("is offered as a spectrogram even when the take's own sound is the sketch synth", async () => {
    files = { "take.mid": smf([[0, 2, 72]]), "cushion-wet.wav": new Uint8Array(64), "cushion-dry.wav": new Uint8Array(64) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, sounds: CUSHION });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    expect([...root.querySelector(".vp-add-view").options].map((o) => o.value)).toContain("spectrogram");
  });
});

describe("a take of drums (Serpe's)", () => {
  // Serpe's notes pick General MIDI drums on whatever channel they go out (its snare on channel 1, here).
  const snareOn1 = [[0, 0.25, 38], [1.5, 0.25, 38], [3, 0.25, 38], [0, 0.25, 36], [2, 0.25, 36]];
  const layout = (notes, opts) => window.VanePlayer.tubsLayout(window.VanePlayer.parseMIDI(smf(notes).buffer), "16", opts);
  afterEach(() => { try { localStorage.clear(); } catch {} });

  it("gives every note a drum's row when the take says it is drums", () => {
    expect(layout(snareOn1).rows.map((r) => r.label)).toEqual(["D2", "C2"]);
    const L = layout(snareOn1, { drums: true });
    expect(L.rows.map((r) => [r.label, r.drum])).toEqual([["Snare", true], ["Kick", true]]);
    expect(L.hits.filter((x) => L.rows[x.row].label === "Snare").map((x) => x.step)).toEqual([0, 6, 12]);
  });

  it("shows the boxes first, with a row per lane's drum and one for your taps", async () => {
    files = { "take.mid": new Uint8Array(readFileSync(join(here, "samples/Takes/Serpe/2026-12-13 23-00-00 Take 1/take.mid"))) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 6, drums: true });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    expect(root.querySelector(".vp-addon-tubs").hidden).toBe(false);
    expect(root.querySelector(".vp-addon-grid").hidden).toBe(true);
    const label = root.querySelector("canvas.vp-tubs").getAttribute("aria-label");
    expect(label).toContain("4 rows (Pattern: Snare, kick: Kick, hat: Closed hat, Your taps: Side stick)");
    expect(label).toContain("17 filled over 3 bars");   // 6 snares, 3 kicks, 5 hats and 3 taps, none on the same box of a row
  });

  it("keeps the views the reader chose, past the grid alone", async () => {
    localStorage.setItem("vp-views", "spectrogram");
    files = { "take.mid": smf(snareOn1) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, drums: true });
    await vi.waitFor(() => { if (!api.state.base) throw Error("not loaded"); });
    expect(root.querySelector(".vp-addon-tubs").hidden).toBe(true);
  });

  it("sounds drums as drums in the sketch, and pitched notes as before", async () => {
    const made = [], had = window.OfflineAudioContext;
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
    const node = (kind, extra = {}) => { const n = { kind, connect: (x) => x, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), ...extra }; made.push(n); return n; };
    window.OfflineAudioContext = class {
      constructor(ch, len, sr) { this.length = len; this.sampleRate = sr; this.destination = {}; }
      createGain() { return node("gain"); }
      createBiquadFilter() { return node("filter"); }
      createOscillator() { return node("osc"); }
      createBufferSource() { return node("noise"); }
      createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
      async startRendering() { return { getChannelData: () => new Float32Array(this.length) }; }
    };
    try {
      const play = async (notes, data) => {
        made.length = 0;
        files = { "take.mid": smf(notes) };
        const root = document.createElement("div"); document.body.append(root);
        const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, ...data });
        await vi.waitFor(() => { if (!root.querySelector(".vp-play") || root.querySelector(".vp-play").disabled) throw Error("not ready"); });
        return { osc: made.filter((n) => n.kind === "osc").map((n) => n.type), noise: made.filter((n) => n.kind === "noise").length };
      };
      expect(await play([[0, 0.25, 36], [1, 0.25, 38]], { drums: true })).toEqual({ osc: ["sine"], noise: 1 });   // a thump, a burst
      expect(await play([[0, 0.25, 42, 9]], {})).toEqual({ osc: [], noise: 1 });                                // channel 10 is drums anyway
      expect(await play([[0, 1, 60]], {})).toEqual({ osc: ["sawtooth"], noise: 0 });
    } finally { window.OfflineAudioContext = had; }
  });
});

// Seen in the Take Player app (2026-12-14): a take with no recorded sound has no spectrogram, so adding the grid
// and then TUBS from the menu used up every view, the menu was disabled while it held the focus, and focus
// went to null.focus(). The keyboard now lands on the Remove button of the view just added.
describe("adding the last view from the menu", () => {
  it("keeps the focus somewhere useful", async () => {
    const { root, api } = await mountTake(smf([[0, 1, 60], [1, 1, 64], [2, 1, 67], [3, 1, 72]]));
    const errors = [];
    const onErr = (e) => errors.push(e.error || e.message);
    window.addEventListener("error", onErr);
    const menu = root.querySelector(".vp-add-view");
    const options = () => [...menu.options].map((o) => o.value).filter(Boolean);
    for (const v of options()) {
      menu.focus();
      menu.value = v;
      menu.onchange();
    }
    window.removeEventListener("error", onErr);
    expect(errors).toEqual([]);
    expect(api.state.views.length).toBeGreaterThan(0);
    expect(menu.disabled).toBe(true);
    expect(document.activeElement?.classList.contains("vp-view-off")).toBe(true);
  });
});

// Alex, 2026-12-14: "We should be able to drag and drop lanes." Each lane has a grip; the arrow keys on it move
// the lane as a drag does, and the order goes with a download and comes back from one.
describe("moving lanes", () => {
  const order = (root) => [...root.querySelector(".vp-lanes").children].filter((c) => c.dataset.lane && !c.hidden).map((c) => c.dataset.lane);
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  it("moves a lane with the arrow keys on its grip, and keeps the order with a download", async () => {
    try { localStorage.clear(); } catch {}
    const { root, api } = await mountTake(smf([[0, 1, 60], [1, 1, 64]]));
    const before = order(root);
    expect(before.indexOf("notes")).toBeLessThan(before.indexOf("out"));
    const grip = root.querySelector(".vp-lane-notes .vp-grip");
    expect(grip.getAttribute("aria-label")).toMatch(/^Move the notes lane: drag, or use the up and down arrow keys$/);
    grip.focus();
    key(grip, "ArrowDown");
    key(grip, "ArrowDown");
    const after = order(root);
    expect(after.indexOf("notes")).toBeGreaterThan(after.indexOf("out"));
    expect(document.activeElement).toBe(grip);
    expect(root.querySelector(".vp-sr").textContent).toBe("Notes moved down.");
    expect(api.exportData().laneOrder).toEqual([...root.querySelector(".vp-lanes").children].filter((c) => c.dataset.lane).map((c) => c.dataset.lane));
    key(grip, "ArrowUp"); key(grip, "ArrowUp"); key(grip, "ArrowUp"); key(grip, "ArrowUp"); key(grip, "ArrowUp");
    expect(order(root)[0]).toBe("notes");   // and no further than the top
  });
  it("opens with the order a download kept", async () => {
    try { localStorage.clear(); } catch {}
    files = { "take.mid": smf([[0, 1, 60], [1, 1, 64]]) };
    const root = document.createElement("div"); document.body.append(root);
    const api = window.VanePlayer.mount(root, { midi: "take.mid", seconds: 4, laneOrder: ["out", "notes"] });
    await vi.waitFor(() => { if (!api.state.lane) throw Error("no lane yet"); });
    const o = order(root);
    expect(o.indexOf("out")).toBeLessThan(o.indexOf("notes"));
  });
});

// Inside the Take Player plugin the host plays the take; the page hands it over (hostFeed) and goes quiet.
describe("playing through the host", () => {
  it("hands over the notes in time order, ends before starts, and the timing as set", async () => {
    const { root, api } = await mountTake(smf([[0, 1, 60], [1, 1, 64, 2]], [], [[0.5, 2, 80]]));
    const f = api.hostFeed();
    expect(f.sound).toBe(null);   // a take with no recorded sound: its notes only (the sketch is the page's)
    expect(f.events).toEqual([[0, 0x90, 60, 90], [0.25, 0xb0, 2, 80], [0.5, 0x80, 60, 0], [0.5, 0x92, 64, 90], [1, 0x82, 64, 0]]);
    let told = 0;
    root.addEventListener("vp-feed", () => told++);
    api.setTiming(0.1, api.state.bpm);
    expect(told).toBe(1);
    expect(api.hostFeed().events[0]).toEqual([0.1, 0x90, 60, 90]);
  });
  it("goes quiet, and shows where the host is", async () => {
    const { api } = await mountTake(smf([[0, 1, 60]]));
    api.setOutside(true);
    expect(api.audio.muted).toBe(true);
    api.showAt(0.42);
    expect(api.now()).toBe(0.42);
    api.showAt(null); api.setOutside(false);
    expect(api.audio.muted).toBe(false);
    expect(api.now()).toBe(0);
  });
});
