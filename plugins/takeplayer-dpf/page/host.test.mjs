// @vitest-environment happy-dom
// page/host.mjs with a pretend shell and a pretend player: what goes to the plugin when a take is fed, when
// the page plays, and when the host's transport takes over; and turning it off.
import { describe, it, expect, vi } from "vitest";
import { connectHost, isWav, wavOf } from "./host.mjs";
import { createShell, b64ToBytes } from "./shell.mjs";

function rig({ sound = null } = {}) {
  const bridge = { posted: [] };
  bridge.post = (s) => { const { id, payload } = JSON.parse(s.slice("enkerli ".length)); bridge.posted.push({ id, payload }); };
  const shell = createShell(bridge);
  const root = document.createElement("div");
  const audio = document.createElement("audio");
  let t = 0, shown = null, outside = null;
  const loopBox = document.createElement("input"); loopBox.type = "checkbox";
  const api = {
    audio, loopBox,
    hostFeed: () => ({ sound, events: [[0, 0x90, 60, 100], [1, 0x80, 60, 0]], length: 2 }),
    setOutside: (on) => { outside = on; },
    now: () => shown ?? t,
    showAt: (x) => { shown = x; },
    at: (x) => { t = x; },
  };
  const box = document.createElement("input"); box.type = "checkbox";
  const said = [];
  const store = new Map();
  const host = connectHost({ shell, root, getPlayer: () => api, box, say: (x) => said.push(x),
    store: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, decode: async () => ({ length: 2, sampleRate: 8000, numberOfChannels: 1, getChannelData: () => new Float32Array([0.5, -0.5]) }) });
  const sent = (id) => bridge.posted.filter((m) => m.id === id);
  return { bridge, shell, root, api, box, said, host, sent, get outside() { return outside; }, get shown() { return shown; }, setT: (x) => { t = x; } };
}

describe("the take through the host", () => {
  it("is on by default, follows the host, and feeds the take's notes", async () => {
    const r = rig();
    expect(r.box.checked).toBe(true);
    expect(r.sent("takePlayerHostFollow")[0].payload).toEqual({ on: true });
    await r.host.feed();
    const load = r.sent("takePlayerHostLoad");
    expect(load.length).toBe(1);
    expect(load[0].payload).toEqual({ wav: "", soundStart: 0, length: 2, events: [[0, 0x90, 60, 100], [1, 0x80, 60, 0]] });
    expect(r.outside).toBe(true);
    expect(r.said.at(-1)).toMatch(/no recorded sound, so its notes go out on MIDI/);
    await r.host.feed();
    expect(r.sent("takePlayerHostLoad").length).toBe(1);   // the same take: not sent again
  });

  it("sends a WAV as it is, and anything else decoded into one", async () => {
    const wav = wavOf({ length: 3, sampleRate: 44100, numberOfChannels: 2, getChannelData: (c) => new Float32Array(c ? [0, 0, 0] : [1, -1, 0]) });
    expect(isWav(wav)).toBe(true);
    expect(new DataView(wav.buffer).getInt16(44, true)).toBe(32767);
    let r = rig({ sound: { name: "Mix", offset: 0.5, bytes: wav.buffer } });
    await r.host.feed();
    let p = r.sent("takePlayerHostLoad")[0].payload;
    expect([...b64ToBytes(p.wav)]).toEqual([...wav]);
    expect(p.soundStart).toBe(0.5);
    r = rig({ sound: { name: "Bounce.m4a", offset: 0, bytes: new Uint8Array([1, 2, 3, 4]).buffer } });
    await r.host.feed();
    p = r.sent("takePlayerHostLoad")[0].payload;
    const back = b64ToBytes(p.wav);
    expect(isWav(back)).toBe(true);
    expect(new DataView(back.buffer).getUint32(24, true)).toBe(8000);
  });

  it("the page's play, pause, seek and loop drive the plugin's own clock", async () => {
    const r = rig();
    await r.host.feed();
    r.setT(1.25);
    r.api.loopBox.checked = true;
    r.api.audio.dispatchEvent(new Event("play"));
    expect(r.sent("takePlayerHostLoop").at(-1).payload).toEqual({ on: true });
    expect(r.sent("takePlayerHostPlay")[0].payload).toEqual({ from: 1.25 });
    r.api.audio.dispatchEvent(new Event("seeked"));
    expect(r.sent("takePlayerHostSeek")[0].payload).toEqual({ to: 1.25 });
    r.api.audio.dispatchEvent(new Event("pause"));
    expect(r.sent("takePlayerHostStop").length).toBe(1);
  });

  it("while the host plays, the cursor follows it; when it stops, the page takes the take from there", async () => {
    const r = rig();
    await r.host.feed();
    r.bridge.receive("takePlayerHostState", { playing: true, at: 3.5, following: true });
    expect(r.shown).toBe(3.5);
    expect(r.said.at(-1)).toMatch(/Following the host's transport/);
    r.bridge.receive("takePlayerHostState", { playing: false, at: 4, following: false });
    expect(r.shown).toBe(null);
    expect(r.api.now()).toBe(4);
    expect(r.said.at(-1)).toMatch(/The host stopped/);
  });

  it("turned off: the page plays it itself, and the choice is remembered", async () => {
    const r = rig();
    await r.host.feed();
    r.box.checked = false; r.box.dispatchEvent(new Event("change"));
    expect(r.sent("takePlayerHostFollow").at(-1).payload).toEqual({ on: false });
    expect(r.sent("takePlayerHostStop").length).toBe(1);
    expect(r.outside).toBe(false);
    r.api.audio.dispatchEvent(new Event("play"));
    expect(r.sent("takePlayerHostPlay").length).toBe(0);
    r.box.checked = true; r.box.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(r.sent("takePlayerHostLoad").length).toBe(2));   // sent again: the plugin may have another take by now
  });
});
