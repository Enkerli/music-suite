import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readSmfNotes } from "@enkerli/midi";
import { looksLikeModel, validateModel } from "@enkerli/accompaniment";
import type { CapturedBar, CapturedNote } from "@enkerli/learner";
import { Controller, chordMask, fromBase64, pcsMask, portamentoOf, toBase64 } from "./controller";

const FUNKA = join(__dirname, "../../../funka");
const WEBUI = join(__dirname, "../WebUI/index.html");

function fakeHost() {
  const sent: { id: string; payload: any }[] = [];
  return { sent, send: (id: string, payload?: unknown) => { sent.push({ id, payload }); }, last: (id: string) => [...sent].reverse().find((m) => m.id === id)?.payload };
}

const chordTones = (pitches: number[]): CapturedNote[] => pitches.map((p) => ({ start: 0, len: 4, pitch: p, vel: 80, ch: 16 }));

describe.skipIf(!existsSync(FUNKA))("the GloriArp page", () => {
  // As the plugin sends them: one bar a message, E♭7 held on channel 16.
  const bars = readdirSync(FUNKA).filter((f) => f.endsWith(".mid")).sort().map((f, i) => {
    const smf = readSmfNotes(new Uint8Array(readFileSync(join(FUNKA, f))));
    const tpq = smf.ticksPerBeat;
    return {
      serial: i + 1, index: i, num: 4, den: 4,
      notes: smf.notes.map((n) => ({ start: n.startTick / tpq, len: n.durationTicks / tpq, pitch: n.pitch, vel: n.velocity ?? 96, ch: 1 })),
      chordNotes: chordTones([51, 55, 58, 61]),
    } satisfies CapturedBar & { serial: number };
  });

  it("learns bars as they come, acknowledges them, and sends a loop", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.start();
    expect(h.sent[0]!.id).toBe("uiReady");
    c.receive("gloriarpSession", { settings: {}, ui: null, live: null, pending: [], clip: null });
    c.receive("gloriarpBars", { bars: bars.slice(0, 2) });
    expect(h.last("gloriarpLearned")).toEqual({ upTo: 2 });
    const loop = h.last("gloriarpSetClip");
    expect(loop.lengthQ).toBe(64);                       // 4 bars of 4/4 over Dm7 | G7 | Cmaj7 | A7, 4 times round
    expect(loop.notes.length).toBeGreaterThan(10);
    expect(h.last("gloriarpLive").models.comping.cells.length).toBeGreaterThan(0);
  });

  it("makes a new take once a loop's worth of new bars is learned", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars: bars.slice(0, 1) });
    const clips = () => h.sent.filter((m) => m.id === "gloriarpSetClip").length;
    expect(clips()).toBe(1);
    c.receive("gloriarpBars", { bars: bars.slice(1, 4) });
    expect(clips()).toBe(1);                              // 3 new bars: not yet
    c.receive("gloriarpBars", { bars: bars.slice(4, 5) });
    expect(clips()).toBe(2);                              // the 4th: a new take
  });

  it("names a model from the mode and the time, and New name makes another", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.now = () => new Date(2026, 11, 12, 8, 54);
    c.receive("gloriarpBars", { bars });
    expect(c.modelName()).toBe("Comping 2026-12-12 08:54");
    c.now = () => new Date(2026, 11, 12, 9, 3);
    c.newName();
    expect(c.modelName()).toBe("Comping 2026-12-12 09:03");
    expect(h.last("gloriarpUi").names.comping).toBe("Comping 2026-12-12 09:03");   // kept with the session
    c.setName("  Funkastic comping ");
    expect(c.modelName()).toBe("Funkastic comping");
    c.setMode("bass");
    expect(c.ui.names.comping).toBe("Funkastic comping");            // each mode keeps its own
  });

  it("saves to the suite library under its name, never over another of the same name", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funkastic comping");
    c.receive("enkerliLibrary", { dir: "/lib", items: [{ file: "funkastic-comping-aaaa1111.json", id: "aaaa1111", title: "Funkastic comping", savedAt: "2026-12-12T13:00:00Z" }] });
    c.saveToLibrary();
    const save = h.last("enkerliLibrarySave");
    const item = JSON.parse(save.text);
    expect(item.title).toBe("Funkastic comping 2");
    expect(c.modelName()).toBe("Funkastic comping 2");
    expect(item.kind).toBe("style-model");
    expect(item.app).toBe("gloriarp");
    expect(item.facets).toMatchObject({ mode: "comping", localOnly: true });
    expect(item.payload.kind).toBe("enkerli.learner");
    expect(save.file).toMatch(/^funkastic-comping-2-[A-Za-z0-9]{1,8}\.json$/);
    c.receive("enkerliLibrarySaved", { file: save.file, ok: true });
    expect(c.message).toContain("Funkastic comping 2");

    // Loading it back, as a fresh page would.
    const d = new Controller(fakeHost());
    d.receive("enkerliLibraryItem", { file: save.file, text: save.text });
    expect(d.session.model()?.cells.length).toBe(c.session.model()?.cells.length);
    expect(d.modelName()).toBe("Funkastic comping 2");
    expect(d.message).toContain("Loaded");
  });

  it("changes the loop each time round, repeating only after the rounds asked for", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    const round = (loop: any, r: number) => JSON.stringify(loop.notes.filter((x: CapturedNote) => x.start >= r * 16 && x.start < (r + 1) * 16).map((x: CapturedNote) => [x.pitch, x.start - r * 16]));
    const four = h.last("gloriarpSetClip");
    expect(four.lengthQ).toBe(64);
    expect(round(four, 1)).not.toBe(round(four, 0));
    c.setUi({ rounds: 1 });
    expect(h.last("gloriarpSetClip").lengthQ).toBe(16);
    c.setUi({ rounds: 8, wander: 0.9 });
    expect(h.last("gloriarpSetClip").lengthQ).toBe(128);
    // An old session without these settings gets the defaults.
    const d = new Controller(fakeHost());
    d.receive("gloriarpSession", { settings: {}, ui: { bars: 4, rounds: 3, wander: 7 }, live: null, pending: [], clip: null });
    expect([d.ui.rounds, d.ui.wander]).toEqual([4, 0.5]);
  });

  it("exports a model GloriArp can play, named after it", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    c.exportStyle();
    const f = h.last("enkerliSaveFile");
    expect(f.name).toBe("funk-vamp.style-model.json");
    const style = JSON.parse(new TextDecoder().decode(fromBase64(f.b64)));
    expect(looksLikeModel(style)).toBe(true);
    expect(validateModel(style).ok).toBe(true);
    expect(style).toMatchObject({ id: "funk-vamp", role: "comping", frame: { symbol: "E♭7" } });
    expect(c.message).toMatch(/GloriArp style/);
    c.setMode("drums");
    c.receive("gloriarpBars", { bars: [{ ...bars[0]!, serial: 99, index: 50 }] });
    c.exportStyle();
    expect(c.message).toMatch(/drum model stays a model/);
  });

  it("exports a model as a named library item, and opens both kinds of file", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    c.saveModel();
    const f = h.last("enkerliSaveFile");
    expect(f.name).toBe("funk-vamp.json");
    const text = new TextDecoder().decode(fromBase64(f.b64));
    const d = new Controller(fakeHost());
    d.receive("fileOpened", { name: "whatever.json", b64: f.b64 });
    expect(d.modelName()).toBe("Funk vamp");
    // A bare model, as GloriArp saved them before: named after its file.
    const bare = JSON.stringify(JSON.parse(text).payload);
    const e = new Controller(fakeHost());
    e.receive("fileOpened", { name: "learner-comping.json", b64: toBase64(new TextEncoder().encode(bare)) });
    expect(e.session.model()).not.toBeNull();
    expect(e.modelName()).toBe("learner-comping");
  });

  it("names takes after the model, or as you type, and keeps each in the library", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    expect(c.takeName()).toBe("Funk vamp take 1");
    c.saveTake();
    const save = h.last("enkerliLibrarySave");
    const item = JSON.parse(save.text);
    expect([item.kind, item.format, item.title]).toEqual(["clip", "learner-take", "Funk vamp take 1"]);
    expect(item.facets).toMatchObject({ mode: "comping", source: "learned", model: "Funk vamp", localOnly: true });
    expect(item.payload.notes.length).toBe(c.take!.notes.length);
    expect(String.fromCharCode(...fromBase64(item.payload.smf).slice(0, 4))).toBe("MThd");
    expect(h.last("enkerliSaveFile").name).toBe("funk-vamp-take-1.mid");
    c.receive("enkerliLibrarySaved", { file: save.file, ok: true });
    expect(c.message).toBe("Saved the take “Funk vamp take 1” to the suite library.");
    expect(c.takeName()).toBe("Funk vamp take 2");     // the next save never takes the same name

    c.setTakeName("Ghost notes");
    expect(c.takeName()).toBe("Ghost notes");
    c.saveTake();
    expect(JSON.parse(h.last("enkerliLibrarySave").text).title).toBe("Ghost notes");
    expect(h.last("enkerliSaveFile").name).toBe("ghost-notes.mid");
    c.setTakeName("Ghost notes");
    expect(c.takeName()).toBe("Ghost notes 2");
    c.newTake();                                          // a new take: named after the model again
    expect(c.ui.takeName).toBe("");
    expect(c.libraryModels()).toEqual([]);                // takes aren't models: Load doesn't list them
  });

  it("puts every save in the library: a model once while unchanged, a style linked to it", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    const all = () => h.sent.filter((m) => m.id === "enkerliLibrarySave").map((m) => JSON.parse(m.payload.text));
    const saves = () => all().filter((s) => s.kind !== "clip");
    const takes = () => all().filter((s) => s.kind === "clip");
    expect(takes()).toHaveLength(1);                      // the first take was kept as it came
    c.saveToLibrary();
    c.saveModel();                                        // unchanged: the file, but no second library item
    expect(saves()).toHaveLength(1);
    const model = saves()[0];
    const file = JSON.parse(new TextDecoder().decode(fromBase64(h.last("enkerliSaveFile").b64)));
    expect(file.id).toBe(model.id);                       // the file and the library item are one item
    expect(c.libraryModels().map((e) => e.title)).toEqual(["Funk vamp"]);

    c.exportStyle();
    const style = saves()[1];
    expect([style.kind, style.format, style.title]).toEqual(["style-model", "gloriarp-style-model", "Funk vamp"]);
    expect(style.provenance.derivedFrom).toEqual([{ id: model.id, role: "model" }]);
    expect(looksLikeModel(style.payload)).toBe(true);
    c.saveTake();
    expect(takes().at(-1).title).toBe("Funk vamp take 1");
    expect(takes().at(-1).provenance.derivedFrom).toEqual([{ id: model.id, role: "model" }]);

    // Once it has learned more, saving writes it again, under a new name.
    c.receive("gloriarpBars", { bars: bars.slice(0, 2).map((b, i) => ({ ...b, serial: 500 + i, index: 500 + i })) });
    c.saveModel();
    expect(saves().at(-1).title).toBe("Funk vamp 2");
    expect(c.libraryModels()).toHaveLength(2);
  });

  it("keeps a model per mode, and restores the whole session", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setMode("bass");
    expect(c.session.model()).toBeNull();
    expect(c.summary()).toMatch(/Nothing learned as bass/);
    c.setMode("comping");
    c.setUi({ progression: "E7#9 | A9", bars: 2 });
    expect(h.last("gloriarpSetClip").lengthQ).toBe(32);   // 2 bars, 4 times round

    const h2 = fakeHost();
    const again = new Controller(h2);
    again.receive("gloriarpSession", { settings: h.last("gloriarpSettings") ?? {}, ui: h.last("gloriarpUi"), live: h.last("gloriarpLive"), pending: [], clip: h.last("gloriarpSetClip") });
    expect(again.session.bars()).toBe(9);
    expect(again.ui.progression).toBe("E7♯9 | A9");
    expect(again.take).not.toBeNull();
    expect(h2.sent.some((m) => m.id === "gloriarpSetClip")).toBe(false);   // the plugin already plays it
  });

  it("follows the chord channel when asked", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars: bars.slice(0, 4) });
    c.setUi({ follow: true, bars: 2 });
    // Two bars of D minor then G7 on the chord channel, with nothing to learn.
    const chordsOnly = [[50, 53, 57, 60], [55, 59, 62, 65]].map((p, i) => ({ serial: 100 + i, index: 50 + i, num: 4, den: 4, notes: [], chordNotes: chordTones(p) }));
    c.receive("gloriarpBars", { bars: chordsOnly });
    expect(c.playingOver()).toMatch(/^D.*\| G/);
    expect(h.last("gloriarpSetClip").lengthQ).toBe(32);   // 2 bars, 4 times round
  });

  it("learns a .mid opened from disk, and saves takes and models as files", () => {
    const h = fakeHost();
    const c = new Controller(h);
    const file = readdirSync(FUNKA).filter((f) => f.endsWith(".mid")).sort()[0]!;
    c.setUi({ learnOver: "E♭7" }, { retake: false });
    c.receive("fileOpened", { name: file, b64: toBase64(new Uint8Array(readFileSync(join(FUNKA, file)))) });
    expect(c.message).toMatch(/^Learned/);
    expect(c.session.bars()).toBe(1);
    c.saveTake();
    const take = h.last("enkerliSaveFile");
    expect(take.name).toMatch(/\.mid$/);
    expect(String.fromCharCode(...fromBase64(take.b64).slice(0, 4))).toBe("MThd");
    c.saveModel();
    const model = h.last("enkerliSaveFile");
    const saved = JSON.parse(new TextDecoder().decode(fromBase64(model.b64)));
    expect(saved.kind).toBe("style-model");          // a library item, the model inside
    expect(saved.payload.mode).toBe("comping");
  });

  it("keeps each new take in the library as it comes, once, and only while asked", () => {
    const h = fakeHost();
    const c = new Controller(h);
    const kept = () => h.sent.filter((m) => m.id === "enkerliLibrarySave").map((m) => JSON.parse(m.payload.text)).filter((s) => s.kind === "clip");
    c.receive("gloriarpBars", { bars: bars.slice(0, 1) });
    expect(kept()).toHaveLength(1);
    c.keepTake();                                          // kept already: nothing new
    expect(kept()).toHaveLength(1);
    expect(c.message).toMatch(/already in the suite library/);
    c.setTakeName("Groove");                               // a new name: kept again, under it
    c.keepTake();
    expect(kept().at(-1).title).toBe("Groove");
    c.receive("gloriarpBars", { bars: bars.slice(1, 5) });  // a loop's worth more: a new take, kept
    expect(kept()).toHaveLength(3);
    expect(new Set(kept().map((t) => t.title)).size).toBe(3);
    c.setUi({ keepTakes: false });
    c.receive("gloriarpBars", { bars: bars.slice(5, 9).map((b, i) => ({ ...b, serial: 300 + i, index: 300 + i })) });
    expect(kept()).toHaveLength(3);
  });

  it("writes chords with ♭ and ♯, however they are typed", () => {
    const c = new Controller(fakeHost());
    c.setUi({ progression: "Bb7 | F#m7b5 | C#maj7", learnOver: "Eb7" });
    expect(c.ui.progression).toBe("B♭7 | F♯m7♭5 | C♯maj7");
    expect(c.ui.learnOver).toBe("E♭7");
  });

  it("plays a GloriArp style from the library over the typed chords", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    c.saveStyle();
    const item = JSON.parse(h.last("enkerliLibrarySave").text);
    c.saveStyle();                                         // unchanged: no second style
    expect(h.sent.filter((m) => m.id === "enkerliLibrarySave" && JSON.parse(m.payload.text).kind === "style-model" && JSON.parse(m.payload.text).format === "gloriarp-style-model")).toHaveLength(1);

    const h2 = fakeHost();
    const d = new Controller(h2);
    d.receive("enkerliLibrary", { dir: "/lib", items: [{ file: "funk.json", id: item.id, kind: item.kind, format: item.format, title: item.title, savedAt: "" }] });
    expect(d.libraryStyles().map((e) => e.title)).toEqual(["Funk vamp"]);
    d.chooseStyle("funk.json");
    expect(h2.last("enkerliLibraryLoad")).toEqual({ file: "funk.json" });
    d.receive("enkerliLibraryItem", { file: "funk.json", text: JSON.stringify(item) });
    expect(d.ui.source).toBe("style");
    expect(d.ui.style?.title).toBe("Funk vamp");
    const loop = h2.last("gloriarpSetClip");
    expect(loop.notes.length).toBeGreaterThan(10);
    const take = JSON.parse(h2.last("enkerliLibrarySave").text);   // the style's first take, kept as it came
    expect([take.kind, take.title, take.facets.source]).toEqual(["clip", "Funk vamp take 1", "style"]);
    expect(d.takeName()).toBe("Funk vamp take 2");
    expect(d.summary()).toMatch(/Funk vamp/);
    expect(d.message).toMatch(/Playing the GloriArp style/);
  });

  it("opens a style file as the style to play", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpBars", { bars });
    c.setName("Funk vamp");
    c.exportStyle();
    const d = new Controller(fakeHost());
    d.receive("fileOpened", { name: "funk-vamp.style-model.json", b64: h.last("enkerliSaveFile").b64 });
    expect(d.ui.source).toBe("style");
    expect(d.take).not.toBeNull();
    expect(d.session.model()).toBeNull();                 // a style isn't learned from: it's played
  });

  it("plays drums on channel 10 unless told otherwise", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.setMode("drums");
    c.receive("gloriarpBars", { bars: bars.slice(0, 2).map((b) => ({ ...b, notes: b.notes.map((n) => ({ ...n, pitch: 36 + (n.pitch % 12), ch: 1 })) })) });
    const chans = () => new Set(h.last("gloriarpSetClip").notes.map((n: CapturedNote) => n.ch));
    expect([...chans()]).toEqual([10]);
    c.setUi({ outChannel: 3 });
    expect([...chans()]).toEqual([3]);
  });

  it("starts light, and keeps the chosen theme", () => {
    const h = fakeHost();
    const c = new Controller(h);
    expect(c.ui.theme).toBe("light");
    c.setTheme("dark");
    const again = new Controller(fakeHost());
    again.receive("gloriarpSession", { settings: {}, ui: h.last("gloriarpUi"), live: null, pending: [], clip: null });
    expect(again.ui.theme).toBe("dark");
  });
});

describe.skipIf(!existsSync(WEBUI))("the built page", () => {
  it("starts in a browser-like window and says it's ready", async () => {
    // @ts-ignore: jsdom ships no types here; the test only needs JSDOM.
    const { JSDOM } = await import("jsdom");
    const posted: string[] = [];
    const dom = new JSDOM(readFileSync(WEBUI, "utf8"), {
      runScripts: "dangerously",
      beforeParse(w: any) { w.__ENKERLI__ = { framework: "test", post: (s: string) => posted.push(s) }; },
    });
    const doc = dom.window.document;
    expect(doc.querySelectorAll("#modes button")).toHaveLength(4);
    expect(posted.map((s) => JSON.parse(s.slice("enkerli ".length)).id)).toContain("uiReady");
    (dom.window as any).__ENKERLI__.receive("gloriarpSession", { settings: { playing: true }, ui: { bars: 8 }, live: null, pending: [], clip: null });
    expect((doc.getElementById("play") as HTMLInputElement).checked).toBe(true);
    expect((doc.getElementById("bars") as HTMLSelectElement).value).toBe("8");
    (doc.querySelector('#modes button[data-mode="drums"]') as HTMLButtonElement).click();
    expect((doc.getElementById("harmony") as HTMLElement).hidden).toBe(true);
    expect((doc.getElementById("sourceStyle") as HTMLInputElement).disabled).toBe(true);   // drums play no style

    // GloriArp's shaping shows for the bars just heard, not for the learned take, nor for drums.
    const shaping = doc.getElementById("shaping") as HTMLElement;
    expect(shaping.hidden).toBe(true);
    (doc.querySelector('#modes button[data-mode="bass"]') as HTMLButtonElement).click();
    expect(shaping.hidden).toBe(true);
    (doc.querySelector('#source input[value="replay"]') as HTMLInputElement).click();
    expect(shaping.hidden).toBe(false);
    expect((doc.getElementById("rhythmRow") as HTMLElement).hidden).toBe(false);
    expect((doc.getElementById("gate") as HTMLSelectElement).options).toHaveLength(5);
    (doc.querySelector('#modes button[data-mode="drums"]') as HTMLButtonElement).click();
    expect(shaping.hidden).toBe(true);

    // Light by default, the suite's tokens, and the theme toggle; dark sticks.
    expect(doc.documentElement.getAttribute("data-theme")).toBe("light");
    expect(readFileSync(WEBUI, "utf8")).toContain("--es-bg-raised");
    // The cluster's theme button became the Display and play panel's colour
    // scheme choice (packages/ui, "ui/display-and-play"); main's committed
    // page predated it, so this only failed once the page was rebuilt.
    expect(doc.getElementById("display-toggle")).not.toBeNull();
    const dark = doc.querySelector('input[name^="es-pref-colorScheme-"][value="dark"]') as HTMLInputElement;
    dark.checked = true;
    dark.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    expect(doc.documentElement.getAttribute("data-theme")).toBe("dark");
    const lastUi = () => posted.map((s) => JSON.parse(s.slice("enkerli ".length))).filter((m) => m.id === "gloriarpUi").pop();
    expect(lastUi().payload.theme).toBe("dark");

    // Dragging a slider while the host plays: redraws (one per transport
    // message) leave it where the hand is, and the change sticks.
    const variation = doc.getElementById("variation") as HTMLInputElement;
    const receive = (dom.window as any).__ENKERLI__.receive;
    variation.dispatchEvent(new dom.window.Event("mousedown"));
    variation.value = "0.8";
    variation.dispatchEvent(new dom.window.Event("input"));
    receive("transport", { playing: true, bar: 3, bpm: 100 });
    expect(variation.value).toBe("0.8");
    variation.dispatchEvent(new dom.window.Event("change"));
    dom.window.dispatchEvent(new dom.window.Event("mouseup"));
    await new Promise((r) => setTimeout(r, 5));
    receive("transport", { playing: true, bar: 4, bpm: 100 });
    expect(variation.value).toBe("0.8");
    const ui = posted.map((s) => JSON.parse(s.slice("enkerli ".length))).filter((m) => m.id === "gloriarpUi").pop();
    expect(ui.payload.variation).toBe(0.8);
    dom.window.close();
  });
});

describe("the second source: the bars just heard, played again over the chords", () => {
  const n = (start: number, pitch: number): CapturedNote => ({ start, len: 0.9, pitch, vel: 90, ch: 1 });
  const C7 = chordTones([48, 52, 55, 58]);
  const F7 = chordTones([53, 57, 60, 63]);
  const heard = [
    { serial: 1, index: 0, num: 4, den: 4, notes: [n(0, 36), n(1, 43), n(2, 36), n(3, 43)], chordNotes: C7 },
    { serial: 2, index: 1, num: 4, den: 4, notes: [n(0, 41), n(1, 48), n(2, 41), n(3, 48)], chordNotes: F7 },
  ];

  it("replays the heard bass line over the typed chords, keeping its rhythm", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: { source: "replay", progression: "D7 | G7", bars: 2, rounds: 1, variation: 0 }, live: null, pending: [], clip: null });
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    const loop = h.last("gloriarpSetClip");
    expect(loop.lengthQ).toBe(8);
    expect(loop.notes.map((x: CapturedNote) => x.start)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(loop.notes.slice(0, 4).map((x: CapturedNote) => x.pitch % 12)).toEqual([2, 9, 2, 9]);
    expect(c.summary()).toMatch(/last 2 bar/);
  });

  it("switches between the two sources, and keeps the heard bars in the saved session", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    const learned = h.last("gloriarpSetClip");
    c.setUi({ source: "replay", progression: "D7 | G7", bars: 2 });
    const replayed = h.last("gloriarpSetClip");
    expect(replayed).not.toEqual(learned);
    expect(h.last("gloriarpLive").heard).toHaveLength(2);

    const h2 = fakeHost();
    const c2 = new Controller(h2);
    c2.receive("gloriarpSession", { settings: {}, ui: h.last("gloriarpUi"), live: h.last("gloriarpLive"), pending: [], clip: replayed });
    expect(c2.heard).toHaveLength(2);
    expect(c2.take?.bars).toBe(8);   // 2 bars, 4 times round
    expect(h2.sent.some((m) => m.id === "gloriarpSetClip")).toBe(false);   // the plugin already plays it
  });

  it("shapes the replay with GloriArp's pocket, gate, slides and rhythm, as the page sets them", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: { source: "replay", progression: "D7 | G7", bars: 2, rounds: 1, variation: 0 }, live: null, pending: [], clip: null });
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    const plain = h.last("gloriarpSetClip");
    expect(plain.notes.some((x: any) => "glide" in x)).toBe(false);   // no slides by default

    c.setUi({ slide: 1 });
    const slid = h.last("gloriarpSetClip");
    expect(slid.notes[0].glide).toBe(0);                     // the first note has nothing to slide from
    expect(slid.notes.some((x: any) => x.glide === 120)).toBe(true);
    expect(slid.notes.every((x: any) => x.glide === 0 || x.glide === 120)).toBe(true);

    c.setUi({ slide: 0, gate: "staccato" });
    const short = h.last("gloriarpSetClip");
    const total = (clip: any) => clip.notes.reduce((a: number, x: any) => a + x.len, 0);
    expect(total(short)).toBeLessThan(total(plain));

    c.setUi({ gate: "as-played", rhythm: "E(3,8)" });
    const three = h.last("gloriarpSetClip");
    // The pattern spans the bars heard once: E(3,8) over 2 bars steps in quarters.
    expect(three.notes.map((x: CapturedNote) => x.start)).toEqual([0, 3, 6]);
    expect(c.message).toBe("");
  });

  it("says when it can't read a rhythm, and plays on with the rhythm heard", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: { source: "replay", progression: "D7 | G7", bars: 2, rounds: 1, variation: 0 }, live: null, pending: [], clip: null });
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    const plain = h.last("gloriarpSetClip");
    c.setUi({ rhythm: "x..x..x." });
    expect(c.message).toMatch(/^The rhythm “x\.\.x\.\.x\.” isn't one GloriArp can read/);
    expect(h.last("gloriarpSetClip").notes).toEqual(plain.notes);
    c.setUi({ rhythm: "" });
    expect(c.message).toBe("");
  });

  it("keeps an older session's pocket at half its Variation", () => {
    const c = new Controller(fakeHost());
    c.receive("gloriarpSession", { settings: {}, ui: { source: "replay", variation: 0.6 }, live: null, pending: [], clip: null });
    expect(c.ui.pocket).toBeCloseTo(0.3);
    const c2 = new Controller(fakeHost());
    c2.receive("gloriarpSession", { settings: {}, ui: { variation: 0.6, pocket: 0, gate: "sideways", slide: 7 }, live: null, pending: [], clip: null });
    expect(c2.ui.pocket).toBe(0);
    expect(c2.ui.gate).toBe("as-played");
    expect(c2.ui.slide).toBe(0);
  });
});

describe("tap to play: one loop per memorized chord, and taps as choices", () => {
  const n = (start: number, pitch: number): CapturedNote => ({ start, len: 0.9, pitch, vel: 90, ch: 1 });
  const C7 = chordTones([48, 52, 55, 58]);
  const heard = [
    { serial: 1, index: 0, num: 4, den: 4, notes: [n(0, 36), n(1.5, 43), n(2, 36), n(3, 43)], chordNotes: C7 },
    { serial: 2, index: 1, num: 4, den: 4, notes: [n(0, 36), n(1.5, 43), n(2, 36), n(3, 43)], chordNotes: C7 },
  ];
  const session = (ui: object = {}, settings: object = {}) => {
    const h = fakeHost();
    const c = new Controller(h);
    c.now = () => new Date("2026-12-12T22:00:00Z");
    c.receive("gloriarpSession", {
      settings, ui: { source: "replay", progression: "C7", bars: 2, rounds: 1, variation: 0, wander: 0, ...ui }, live: null, pending: [], clip: null,
    });
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    return { h, c };
  };

  it("sends one clip with a group per chord, all on the same rhythm", () => {
    const { h, c } = session({ memory: ["D7", "G7", "", "C7"] });
    const plain = h.last("gloriarpSetClip");
    expect(plain.notes.every((x: any) => x.group === undefined)).toBe(true);   // not tapping yet
    c.setSettings({ tapping: true });
    const loop = h.last("gloriarpSetClip");
    expect(loop.lengthQ).toBe(8);
    const groups = [...new Set(loop.notes.map((x: any) => x.group))].sort();
    expect(groups).toEqual([0, 1, 3]);                                            // the empty slot has none
    const starts = (g: number) => loop.notes.filter((x: any) => x.group === g).map((x: any) => x.start);
    expect(starts(1)).toEqual(starts(0));
    expect(starts(3)).toEqual(starts(0));
    const roots = (g: number) => new Set(loop.notes.filter((x: any) => x.group === g && x.start % 2 === 0).map((x: any) => x.pitch % 12));
    expect([...roots(0)]).toEqual([2]);    // D
    expect([...roots(1)]).toEqual([7]);    // G
    expect(c.ui.progression).toBe("C7");   // the chords played over are as they were
    c.setSettings({ tapping: false });
    expect(h.last("gloriarpSetClip").notes.every((x: any) => x.group === undefined)).toBe(true);
  });

  it("fills the chords to tap from the chords played over, each once", () => {
    const { c } = session({ progression: "Dm7 G7 | Cmaj7 | Dm7 G7 | A7" });
    c.fillMemory();
    expect(c.ui.memory).toEqual(["Dm7", "G7", "Cmaj7", "A7"]);
    c.setMemory("Bb7, Eb7 | Bb7 F7 C7 G7 D7 A7 E7 B7");
    expect(c.ui.memory).toEqual(["B♭7", "E♭7", "F7", "C7", "G7", "D7", "A7", "E7"]);   // eight at most
  });

  it("taps from the page go to the plugin, and the pad shows at once", () => {
    const { h, c } = session({ memory: ["D7", "G7"] }, { tapping: true });
    c.tap(1);
    expect(h.last("gloriarpTap")).toEqual({ slot: 1 });
    expect(c.transport.slot).toBe(1);
    c.tap(9);
    expect(h.last("gloriarpTap")).toEqual({ slot: 1 });   // out of range: nothing sent
  });

  it("turns taps into choices: held, skipped, came back to, and rests", () => {
    const { h, c } = session({ memory: ["D7", "G7", "C7"], idea: "shuffle" }, { tapping: true });
    c.receive("gloriarpTaps", { taps: [{ slot: 0, q: 0 }, { slot: 1, q: 4 }, { slot: 2, q: 4.5 }, { slot: 0, q: 6 }, { slot: 8, q: 10 }] });
    expect(h.last("gloriarpTapsKept")).toEqual({ count: 5 });
    expect(c.choices.map((x) => [x.kept, x.signal])).toEqual([["D7", "hold"], [null, "skip"], ["C7", "hold"], ["D7", "return"]]);
    expect(c.choices[0]!.offered.map((o) => o.id)).toEqual(["D7", "G7", "C7"]);
    expect(c.choices[0]!.strength).toBeCloseTo(1.5 * 0.6);   // held a bar: half again as strong
    expect(c.choices[0]!.context).toMatchObject({ idea: "shuffle", take: "take 1", phrase: 0 });
    expect(c.choices[2]!.context.phrase).toBeCloseTo(0.563);  // 4.5 of 8 quarter notes into the loop
    expect(c.choices[0]!.app).toBe("gloriarp");
  });

  it("keeps the choices in the library as a local-only choice log, then starts the next take", () => {
    const { h, c } = session({ memory: ["D7", "G7"], idea: "shuffle" }, { tapping: true });
    c.receive("gloriarpTaps", { taps: [{ slot: 0, q: 0 }, { slot: 1, q: 8 }] });
    const item = c.keepChoices()!;
    expect(item.kind).toBe("choice-log");
    expect(item.title).toBe("shuffle, take 1");
    expect(item.facets).toMatchObject({ idea: "shuffle", choices: 2, localOnly: true });
    const saved = h.last("enkerliLibrarySave");
    expect(saved.file).toMatch(/^shuffle-take-1-.*\.json$/);
    const log = JSON.parse(saved.text).payload;
    expect(log.format).toBe("enkerli-choice-log");
    expect(log.choices.map((x: any) => x.kept)).toEqual(["D7", "G7"]);   // the chord still playing counts too
    expect(c.choices).toEqual([]);
    expect(c.tapTake).toBe(2);
    expect(c.keepChoices()).toBeNull();
    expect(c.message).toMatch(/No taps/);
  });

  it("Variation and Wander set by hand become steering choices, kept with the taps", () => {
    const { h, c } = session({ memory: ["D7", "G7"], idea: "shuffle" }, { tapping: true });
    c.setSlider("variation", 0.9);
    c.setSlider("variation", 1);          // moved again: only where it settled counts
    expect(c.ui.variation).toBe(1);
    expect(c.choices).toHaveLength(1);
    expect(c.choices[0]).toMatchObject({ app: "gloriarp", dimension: "rhythm", signal: "slider", kept: "loose", strength: 1.5 });
    expect(c.choices[0]!.offered.map((o) => o.id)).toEqual(["close to what it learned", "loose"]);
    expect(c.choices[0]!.context).toMatchObject({ idea: "shuffle", take: "take 1" });
    c.receive("gloriarpTaps", { taps: [{ slot: 0, q: 0 }] });
    c.setSlider("variation", 0);           // after a tap: a new choice, not a replacement
    c.setSlider("wander", 0.25);
    expect(c.choices.map((x) => x.kept)).toEqual(["loose", "close to what it learned", "in the order learned"]);
    expect(c.choices[2]!.strength).toBeCloseTo(0.75);   // halfway to an end: half as strong
    const item = c.keepChoices()!;
    expect(item.facets).toMatchObject({ dimensions: "chord,rhythm", choices: 4 });   // the tap still playing counts too
    expect(JSON.parse(h.last("enkerliLibrarySave").text).payload.choices).toHaveLength(4);
  });

  it("Pocket and Slides set by hand are steering choices too, each about what it shapes", () => {
    const { c } = session({ memory: ["D7"], idea: "shuffle" }, { tapping: true });
    c.setSlider("pocket", 1);
    c.setSlider("slide", 0);
    expect(c.ui).toMatchObject({ pocket: 1, slide: 0 });
    expect(c.choices.map((x) => [x.dimension, x.kept])).toEqual([["rhythm", "deep in the pocket"], ["expression", "detached"]]);
  });

  it("a slider value out of range is clamped; one that isn't a number is ignored", () => {
    const { c } = session({}, {});
    c.setSlider("wander", 3);
    expect(c.ui.wander).toBe(1);
    c.setSlider("wander", Number.NaN);
    expect(c.ui.wander).toBe(1);
    expect(c.choices).toHaveLength(1);
  });

  it("keeps the chords to tap and the idea with the session", () => {
    const { h, c } = session({}, { tapping: true });
    c.setMemory("D7 G7");
    c.setIdea("shuffle");
    c.setSettings({ tapChannel: 10, tapBase: 48 });
    const c2 = new Controller(fakeHost());
    c2.receive("gloriarpSession", { settings: h.last("gloriarpSettings"), ui: h.last("gloriarpUi"), live: null, pending: [], clip: null });
    expect(c2.ui.memory).toEqual(["D7", "G7"]);
    expect(c2.ui.idea).toBe("shuffle");
    expect(c2.settings).toMatchObject({ tapping: true, tapChannel: 10, tapBase: 48 });
    const c3 = new Controller(fakeHost());
    c3.receive("gloriarpSession", { settings: {}, ui: { memory: "D7", idea: 3 }, live: null, pending: [], clip: null });
    expect(c3.ui.memory).toEqual([]);
    expect(c3.ui.idea).toBe("");
  });
});

describe("follow at once: chords on the chord channel steer the groove", () => {
  const n = (start: number, pitch: number): CapturedNote => ({ start, len: 0.9, pitch, vel: 90, ch: 1 });
  const C7 = chordTones([48, 52, 55, 58]);
  const heard = [
    { serial: 1, index: 0, num: 4, den: 4, notes: [n(0, 36), n(1.5, 43), n(2, 36), n(3, 43)], chordNotes: C7 },
    { serial: 2, index: 1, num: 4, den: 4, notes: [n(0, 36), n(1.5, 43), n(2, 36), n(3, 43)], chordNotes: C7 },
  ];
  const session = (ui: object = {}, settings: object = {}) => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", {
      settings: { tapping: true, steer: true, ...settings }, ui: { source: "replay", progression: "C7", bars: 2, rounds: 1, variation: 0, wander: 0, ...ui }, live: null, pending: [], clip: null,
    });
    c.setMode("bass");
    c.receive("gloriarpBars", { bars: heard });
    return { h, c };
  };
  const mask = (...pcs: number[]) => pcsMask(pcs);
  const Dm7 = mask(2, 5, 9, 0), G7 = mask(7, 11, 2, 5), Cmaj7 = mask(0, 4, 7, 11);

  it("sends the plugin each memorized chord's notes with its pad", () => {
    const { h, c } = session({ memory: ["Dm7", "G7", "", "Cmaj7"] });
    expect(chordMask("Dm7")).toBe(Dm7);
    expect(h.last("gloriarpChordMap")).toEqual({ entries: [{ mask: Dm7, slot: 0 }, { mask: G7, slot: 1 }, { mask: Cmaj7, slot: 3 }] });
    c.setMemory("G7 Dm7");
    expect(h.last("gloriarpChordMap").entries).toEqual([{ mask: G7, slot: 0 }, { mask: Dm7, slot: 1 }]);
    c.setSettings({ steer: false });
    expect(h.last("gloriarpSettings")).toMatchObject({ steer: false });
  });

  it("adds a chord it hasn't memorized, makes its loop, and maps it", () => {
    const { h, c } = session({ memory: ["Dm7", "G7"] });
    const clips = () => h.sent.filter((m) => m.id === "gloriarpSetClip").length;
    const before = clips();
    c.receive("gloriarpChordHeard", { mask: Cmaj7, bass: 48 });
    expect(c.ui.memory.slice(0, 2)).toEqual(["Dm7", "G7"]);
    expect(chordMask(c.ui.memory[2]!)).toBe(Cmaj7);
    expect(clips()).toBe(before + 1);
    expect([...new Set(h.last("gloriarpSetClip").notes.map((x: any) => x.group))].sort()).toEqual([0, 1, 2]);
    // The map goes after the clip, so the plugin has the loop to switch to.
    const ids = h.sent.map((m) => m.id);
    expect(ids.lastIndexOf("gloriarpChordMap")).toBeGreaterThan(ids.lastIndexOf("gloriarpSetClip"));
    expect(h.last("gloriarpChordMap").entries).toContainEqual({ mask: Cmaj7, slot: 2 });
    expect(c.message).toMatch(/added it/);
  });

  it("adds a richer chord as its own pad, but with all eight full plays it as the one it holds", () => {
    const Dm9 = mask(2, 5, 9, 0, 4);
    const roomy = session({ memory: ["Dm7", "G7"] });
    roomy.c.receive("gloriarpChordHeard", { mask: Dm9, bass: 38 });
    expect(roomy.c.ui.memory).toEqual(["Dm7", "G7", "D-9"]);
    const { h, c } = session({ memory: ["C7", "Dm7", "E7", "F7", "G7", "A7", "B7", "C∆7"] });
    c.receive("gloriarpChordHeard", { mask: Dm9, bass: 38 });
    expect(c.ui.memory[1]).toBe("Dm7");                       // no pad given up
    expect(c.ui.heardAs).toEqual([{ mask: Dm9, chord: "Dm7" }]);
    expect(h.last("gloriarpChordMap").entries).toContainEqual({ mask: Dm9, slot: 1 });
    expect(c.message).toMatch(/plays as Dm7/);
    // It stays with Dm7 when the pads move.
    c.setMemory("Dm7 G7");
    expect(h.last("gloriarpChordMap").entries).toContainEqual({ mask: Dm9, slot: 0 });
    // And with the session.
    c.setSettings({ steer: true });
    const c2 = new Controller(fakeHost());
    c2.receive("gloriarpSession", { settings: h.last("gloriarpSettings"), ui: h.last("gloriarpUi"), live: null, pending: [], clip: null });
    expect(c2.ui.heardAs).toEqual([{ mask: Dm9, chord: "Dm7" }]);
    expect(c2.settings.steer).toBe(true);
  });

  it("with all eight pads full, gives up the one chosen longest ago, never the one playing", () => {
    const { c } = session({ memory: ["C7", "D7", "E7", "F7", "G7", "A7", "B7", "Dm7"] });
    c.receive("gloriarpTaps", { taps: [{ slot: 0, q: 0 }, { slot: 2, q: 1 }, { slot: 3, q: 2 }, { slot: 4, q: 3 }, { slot: 5, q: 4 }, { slot: 6, q: 5 }, { slot: 7, q: 6 }] });
    c.receive("transport", { slot: 1 });    // D7 playing now, and chosen last
    c.receive("gloriarpChordHeard", { mask: Cmaj7, bass: 48 });
    expect(chordMask(c.ui.memory[0]!)).toBe(Cmaj7);              // C7 was chosen longest ago
    expect(c.message).toMatch(/C7's pad/);
    c.receive("transport", { slot: 2 });
    c.receive("gloriarpChordHeard", { mask: mask(1, 5, 8), bass: 49 });   // D♭
    expect(chordMask(c.ui.memory[3]!)).toBe(mask(1, 5, 8));      // F7 next; E7 is playing
  });

  it("does nothing with Follow at once off, for drums, or for a single note", () => {
    const off = session({ memory: ["Dm7"] }, { steer: false });
    off.c.receive("gloriarpChordHeard", { mask: Cmaj7, bass: 48 });
    expect(off.c.ui.memory).toEqual(["Dm7"]);
    const one = session({ memory: ["Dm7"] });
    one.c.receive("gloriarpChordHeard", { mask: mask(0), bass: 48 });
    expect(one.c.ui.memory).toEqual(["Dm7"]);
    expect(one.c.message).toMatch(/couldn't name/);
    const drums = session({ memory: ["Dm7"] });
    drums.c.setMode("drums");
    drums.c.receive("gloriarpChordHeard", { mask: Cmaj7, bass: 48 });
    expect(drums.c.ui.memory).toEqual(["Dm7"]);
  });
});

describe("slides in a saved .mid file", () => {
  it("writes portamento before a note that slides, and turns it off before one that doesn't", () => {
    expect(portamentoOf([{ pitch: 60, start: 0, dur: 100, vel: 90 }])).toEqual([]);
    expect(portamentoOf([
      { pitch: 60, start: 0, dur: 100, vel: 90, glide: 0 },
      { pitch: 62, start: 480, dur: 100, vel: 90, glide: 120 },
    ])).toEqual([
      { tick: 0, controller: 65, value: 0 },
      { tick: 480, controller: 65, value: 127 },
      { tick: 480, controller: 5, value: 8 },
    ]);
  });
});

describe("its own clock, where no host gives a transport", () => {
  it("is off at 120 bpm until the page turns it on, and comes back from the session", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: null, live: null, pending: [], clip: null });
    expect(c.settings).toMatchObject({ clock: false, clockBpm: 120 });
    expect(c.transport).toMatchObject({ host: true, clock: false });
    c.setSettings({ clock: true, clockBpm: 96 });
    expect(h.last("gloriarpSettings")).toMatchObject({ clock: true, clockBpm: 96 });
    c.receive("transport", { playing: true, bar: 2, bpm: 96, host: false, clock: true });
    expect(c.transport).toMatchObject({ host: false, clock: true, bar: 2 });

    const again = new Controller(fakeHost());
    again.receive("gloriarpSession", { settings: h.last("gloriarpSettings"), ui: null, live: null, pending: [], clip: null });
    expect(again.settings).toMatchObject({ clock: true, clockBpm: 96 });
  });

  it("plays forward by default; a direction is sent, kept in the session and checked when it comes back", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: null, live: null, pending: [], clip: null });
    expect(c.settings.direction).toBe("forward");
    c.setSettings({ direction: "pingpong" });
    expect(h.last("gloriarpSettings")).toMatchObject({ direction: "pingpong" });
    c.receive("transport", { playing: true, beat: 3, travel: 5, direction: "pingpong", host: false, clock: true });
    expect(c.transport).toMatchObject({ travel: 5, direction: "pingpong" });

    const again = new Controller(fakeHost());
    again.receive("gloriarpSession", { settings: h.last("gloriarpSettings"), ui: null, live: null, pending: [], clip: null });
    expect(again.settings.direction).toBe("pingpong");
    const odd = new Controller(fakeHost());
    odd.receive("gloriarpSession", { settings: { direction: "sideways" }, ui: null, live: null, pending: [], clip: null });
    expect(odd.settings.direction).toBe("forward");
  });

  it("never hears the port it plays to unless asked; the switch is sent, kept and only offered where the guard is", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("gloriarpSession", { settings: {}, ui: null, live: null, pending: [], clip: null });
    expect(c.settings.listenToOwnPort).toBe(false);
    expect(c.transport.guard).toBe(false);
    c.receive("transport", { playing: false, host: false, guard: true });
    expect(c.transport.guard).toBe(true);
    c.setSettings({ listenToOwnPort: true });
    expect(h.last("gloriarpSettings")).toMatchObject({ listenToOwnPort: true });

    const again = new Controller(fakeHost());
    again.receive("gloriarpSession", { settings: h.last("gloriarpSettings"), ui: null, live: null, pending: [], clip: null });
    expect(again.settings.listenToOwnPort).toBe(true);
    const odd = new Controller(fakeHost());
    odd.receive("gloriarpSession", { settings: { listenToOwnPort: "yes" }, ui: null, live: null, pending: [], clip: null });
    expect(odd.settings.listenToOwnPort).toBe(false);
  });

  it("notes when each report came, for the playhead, and asks for a restart", () => {
    const h = fakeHost();
    const c = new Controller(h);
    let ms = 1000;
    c.clock = () => ms;
    c.receive("transport", { playing: true, beat: 2.5, bpm: 120, host: false, clock: true });
    expect(c.transport).toMatchObject({ beat: 2.5, at: 1000 });
    ms = 1100;
    c.receive("transport", { beat: 2.7 });
    expect(c.transport.at).toBe(1100);
    c.restartClock();
    expect(h.sent.some((m) => m.id === "gloriarpRestartClock")).toBe(true);
  });
});

describe("the suite library's messages", () => {
  it("asks for its own kinds, keeps only GloriArp's items, and lists again after a save", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.start();
    expect(h.last("enkerliLibraryList")).toEqual({ kinds: ["style-model", "clip"] });
    c.receive("enkerliLibrary", { dir: "/lib", items: [
      { file: "funk-aaaa1111.json", id: "aaaa1111", kind: "style-model", format: "gloriarp-style-model", title: "Funk", savedAt: "" },
      { file: "take-bbbb2222.json", id: "bbbb2222", kind: "clip", format: "learner-take", title: "Take", savedAt: "" },
      { file: "clip-cccc3333.json", id: "cccc3333", kind: "clip", format: "midicurator-clip", title: "Someone else's clip", savedAt: "" },
    ] });
    expect(c.libraryStyles().map((e) => e.file)).toEqual(["funk-aaaa1111.json"]);
    expect(c.library.map((e) => e.file)).toEqual(["funk-aaaa1111.json", "take-bbbb2222.json"]);
    // The same style kept twice (here and from MIDIcurator) lists once, as the newer copy.
    c.receive("enkerliLibrary", { dir: "/lib", items: [
      { file: "acid-1111.json", id: "1111", kind: "style-model", format: "gloriarp-style-model", title: "acid", savedAt: "2026-12-13T01:00:00Z", facets: { role: "bass", bars: 8 } },
      { file: "acid-2222.json", id: "2222", kind: "style-model", format: "gloriarp-style-model", title: "acid", savedAt: "2026-12-13T02:00:00Z", facets: { role: "bass", bars: 8 } },
    ] });
    expect(c.libraryStyles().map((e) => e.file)).toEqual(["acid-2222.json"]);
    c.receive("enkerliLibrary", { dir: "/lib", items: [
      { file: "funk-aaaa1111.json", id: "aaaa1111", kind: "style-model", format: "gloriarp-style-model", title: "Funk", savedAt: "" },
      { file: "take-bbbb2222.json", id: "bbbb2222", kind: "clip", format: "learner-take", title: "Take", savedAt: "" },
    ] });
    const asked = h.sent.filter((m) => m.id === "enkerliLibraryList").length;
    c.receive("enkerliLibrarySaved", { file: "new-dddd4444.json", ok: true });
    expect(h.sent.filter((m) => m.id === "enkerliLibraryList").length).toBe(asked + 1);
    c.receive("enkerliLibrarySaved", { file: "new-dddd4444.json", ok: false, error: "the library already has it" });
    expect(h.sent.filter((m) => m.id === "enkerliLibraryList").length).toBe(asked + 1);
    expect(c.message).toContain("Couldn't save");
  });
});
