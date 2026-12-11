import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readSmfNotes } from "@enkerli/midi";
import type { CapturedBar, CapturedNote } from "@enkerli/learner";
import { Controller, fromBase64, toBase64 } from "./controller";

const FUNKA = join(__dirname, "../../../funka");
const WEBUI = join(__dirname, "../WebUI/index.html");

function fakeHost() {
  const sent: { id: string; payload: any }[] = [];
  return { sent, send: (id: string, payload?: unknown) => { sent.push({ id, payload }); }, last: (id: string) => [...sent].reverse().find((m) => m.id === id)?.payload };
}

const chordTones = (pitches: number[]): CapturedNote[] => pitches.map((p) => ({ start: 0, len: 4, pitch: p, vel: 80, ch: 16 }));

describe.skipIf(!existsSync(FUNKA))("the Learner page", () => {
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
    c.receive("learnerSession", { settings: {}, ui: null, live: null, pending: [], clip: null });
    c.receive("learnerBars", { bars: bars.slice(0, 2) });
    expect(h.last("learnerLearned")).toEqual({ upTo: 2 });
    const loop = h.last("learnerSetClip");
    expect(loop.lengthQ).toBe(16);                       // 4 bars of 4/4 over Dm7 | G7 | Cmaj7 | A7
    expect(loop.notes.length).toBeGreaterThan(10);
    expect(h.last("learnerLive").models.comping.cells.length).toBeGreaterThan(0);
  });

  it("makes a new take once a loop's worth of new bars is learned", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("learnerBars", { bars: bars.slice(0, 1) });
    const clips = () => h.sent.filter((m) => m.id === "learnerSetClip").length;
    expect(clips()).toBe(1);
    c.receive("learnerBars", { bars: bars.slice(1, 4) });
    expect(clips()).toBe(1);                              // 3 new bars: not yet
    c.receive("learnerBars", { bars: bars.slice(4, 5) });
    expect(clips()).toBe(2);                              // the 4th: a new take
  });

  it("keeps a model per mode, and restores the whole session", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("learnerBars", { bars });
    c.setMode("bass");
    expect(c.session.model()).toBeNull();
    expect(c.summary()).toMatch(/Nothing learned as bass/);
    c.setMode("comping");
    c.setUi({ progression: "E7#9 | A9", bars: 2 });
    expect(h.last("learnerSetClip").lengthQ).toBe(8);

    const h2 = fakeHost();
    const again = new Controller(h2);
    again.receive("learnerSession", { settings: h.last("learnerSettings") ?? {}, ui: h.last("learnerUi"), live: h.last("learnerLive"), pending: [], clip: h.last("learnerSetClip") });
    expect(again.session.bars()).toBe(9);
    expect(again.ui.progression).toBe("E7#9 | A9");
    expect(again.take).not.toBeNull();
    expect(h2.sent.some((m) => m.id === "learnerSetClip")).toBe(false);   // the plugin already plays it
  });

  it("follows the chord channel when asked", () => {
    const h = fakeHost();
    const c = new Controller(h);
    c.receive("learnerBars", { bars: bars.slice(0, 4) });
    c.setUi({ follow: true, bars: 2 });
    // Two bars of D minor then G7 on the chord channel, with nothing to learn.
    const chordsOnly = [[50, 53, 57, 60], [55, 59, 62, 65]].map((p, i) => ({ serial: 100 + i, index: 50 + i, num: 4, den: 4, notes: [], chordNotes: chordTones(p) }));
    c.receive("learnerBars", { bars: chordsOnly });
    expect(c.playingOver()).toMatch(/^D.*\| G/);
    expect(h.last("learnerSetClip").lengthQ).toBe(8);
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
    expect(JSON.parse(new TextDecoder().decode(fromBase64(model.b64))).mode).toBe("comping");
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
    (dom.window as any).__ENKERLI__.receive("learnerSession", { settings: { playing: true }, ui: { bars: 8 }, live: null, pending: [], clip: null });
    expect((doc.getElementById("play") as HTMLInputElement).checked).toBe(true);
    expect((doc.getElementById("bars") as HTMLSelectElement).value).toBe("8");
    (doc.querySelector('#modes button[data-mode="drums"]') as HTMLButtonElement).click();
    expect((doc.getElementById("harmony") as HTMLElement).hidden).toBe(true);
    dom.window.close();
  });
});
