import { afterEach, describe, expect, it, vi } from "vitest";
import { checkMessage, PAGE_TO_SHELL } from "./bridge-contract.js";

// bridge.js reads window when it loads, so each case sets window first and
// imports a fresh copy.
async function load(win) {
  vi.resetModules();
  globalThis.window = win;
  return import("./bridge.js");
}
afterEach(() => { delete globalThis.window; });

describe("bridge backends", () => {
  it("DPF: sends the wire string and receives through __ENKERLI__.receive", async () => {
    const posted = [];
    const win = { __ENKERLI__: { framework: "dpf", post: (s) => posted.push(s) } };
    const { createBridge, DPF_PREFIX } = await load(win);
    const b = createBridge();
    expect(b.kind).toBe("dpf");
    expect(b.inPlugin).toBe(true);

    b.ready();
    b.send("consortAudition", { on: true, bpm: 132 });
    expect(posted).toEqual([
      DPF_PREFIX + JSON.stringify({ id: "uiReady", payload: {} }),
      DPF_PREFIX + JSON.stringify({ id: "consortAudition", payload: { on: true, bpm: 132 } }),
    ]);

    const got = [];
    b.on("transport", (t) => got.push(t.beat));
    b.on("transport", () => { throw new Error("one bad listener"); });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    win.__ENKERLI__.receive("transport", { bpm: 120, playing: true, beat: 1.5, audition: "host" });
    win.__ENKERLI__.receive("nobodyListens", {});
    expect(got).toEqual([1.5]);
    expect(err).toHaveBeenCalledOnce();
    err.mockRestore();
  });

  it("DPF: clip, files and clear go through the same channel as under JUCE", async () => {
    const posted = [];
    const { createBridge } = await load({ __ENKERLI__: { post: (s) => posted.push(JSON.parse(s.slice(8))) } });
    const b = createBridge();
    expect(b.setClip([{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 90, channel: 16 }], 4)).toBe(true);
    expect(b.saveFile("x.mid", new Uint8Array([77, 84]))).toBe(true);
    expect(b.openFile("*.mid")).toBe(true);
    b.clearClip();
    expect(posted.map((m) => m.id)).toEqual(["enkerliSetClip", "enkerliSaveFile", "enkerliOpenFile", "enkerliClearClip"]);
    for (const m of posted) expect(checkMessage("toShell", m.id, m.payload)).toEqual([]);
  });

  it("JUCE: unchanged, and inPlugin is true", async () => {
    const emitted = [];
    const { createBridge } = await load({ __JUCE__: { backend: { emitEvent: (id, p) => emitted.push([id, p]), addEventListener() {} } } });
    const b = createBridge();
    expect(b.kind).toBe("juce");
    expect(b.inPlugin).toBe(true);
    b.send("consortRecord", { on: false });
    expect(emitted).toEqual([["consortRecord", { on: false }]]);
  });

  it("JUCE wins if a page somehow sees both", async () => {
    const { createBridge } = await load({ __JUCE__: { backend: { emitEvent() {}, addEventListener() {} } }, __ENKERLI__: { post() { throw new Error("no"); } } });
    expect(createBridge().kind).toBe("juce");
  });

  it("a browser: not in a plugin, nothing sent", async () => {
    const { createBridge } = await load({});
    const b = createBridge();
    expect(b.inPlugin).toBe(false);
    expect(b.setClip([], 4)).toBe(false);
    expect(b.saveFile("a", new Uint8Array())).toBe(false);
  });
});

describe("bridge contract", () => {
  it("accepts the clip the page sends today, with expression and setup", () => {
    const clip = {
      notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 96, channel: 1 }, { startBeat: 1, lengthBeats: 0.5, pitch: 62, velocity: 80, channel: 16 }],
      lengthBeats: 4, loop: true, keep: true,
      events: [[0, 0xe0, 0, 64], [0.5, 0xd1, 70]],
      setup: [[0xb0, 101, 0], [0xb0, 100, 6], [0xb0, 6, 15]],
    };
    expect(checkMessage("toShell", "enkerliSetClip", clip)).toEqual([]);
  });

  it("names the channel-convention mistakes the port could make", () => {
    const zeroBased = { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 96, channel: 0 }], lengthBeats: 4 };
    expect(checkMessage("toShell", "enkerliSetClip", zeroBased)).toEqual(["notes[0].channel must be an integer 1–16 (page convention)"]);
    const noteOffAsOn = { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60, velocity: 0, channel: 1 }], lengthBeats: 4 };
    expect(checkMessage("toShell", "enkerliSetClip", noteOffAsOn)).toHaveLength(1);
    const sysex = { notes: [], lengthBeats: 4, events: [[0, 0xf0, 1]] };
    expect(checkMessage("toShell", "enkerliSetClip", sysex)[0]).toMatch(/events\[0\]/);
  });

  it("rejects unknown messages in both directions", () => {
    expect(checkMessage("toShell", "consortGenerate", {})).toEqual(['unknown toShell message "consortGenerate"']);
    expect(checkMessage("toPage", "transportt", {})).toHaveLength(1);
  });

  it("checks shell replies", () => {
    expect(checkMessage("toPage", "transport", { bpm: 120, playing: false, beat: -1, audition: "waiting" })).toEqual([]);
    expect(checkMessage("toPage", "transport", { bpm: 120, playing: false, beat: -1, audition: "paused" })).toHaveLength(1);
    expect(checkMessage("toPage", "consortCapture", { events: [{ beat: 0.25, note: 64, velocity: 0, on: false }] })).toEqual([]);
  });

  it("checks the suite library save and its answer", () => {
    expect(checkMessage("toShell", "enkerliLibrarySave", { file: "consort-melody-pick-ab12cd34.json", text: "{}" })).toEqual([]);
    expect(checkMessage("toShell", "enkerliLibrarySave", { file: "../out.json", text: "{}" })).toHaveLength(1);
    expect(checkMessage("toShell", "enkerliLibrarySave", { file: "x.txt", text: "{}" })).toHaveLength(1);
    expect(checkMessage("toPage", "enkerliLibrarySaved", { file: "a.json", ok: false, error: "full" })).toEqual([]);
  });

  it("every message the app sends is in the contract", async () => {
    const { readFileSync } = await import("node:fs");
    const src = ["App.jsx", "bridge.js", "choices.js"].map((f) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8")).join("\n");
    const sent = new Set([...src.matchAll(/send\("([A-Za-z]+)"/g)].map((m) => m[1]));
    expect(sent.size).toBeGreaterThan(5);
    for (const id of sent) expect(PAGE_TO_SHELL, id).toHaveProperty(id);
  });
});
