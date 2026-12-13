/**
 * Keep's pure core (index.html, between "keep-core: start" and "keep-core:
 * end"): how far back a Keep reaches, the playflow it cuts out of memory, and
 * the files it writes (MIDI, WAV, zip, take.json and its library item). Run
 * in Node, no browser: the block is plain functions. The page around it (the
 * memory, the worklet, the button) is in twirl.test.js, "Twirl · Keep".
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { takeEntry, takeFiles } from "../../../docs/excerpts/take-library.mjs";

const src = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const block = /\/\* keep-core: start[^*]*\*\/([\s\S]*?)\/\* keep-core: end \*\//.exec(src)[1];
const core = new Function(`${block}; return { keepWindow, keepFold, keepFlow, keepMidi, keepWav, keepZip, keepCrc, keepManifest, keepItem, KEEP_PPQ };`)();
const { keepWindow, keepFlow, keepMidi, keepWav, keepZip, keepCrc, keepManifest, keepItem, KEEP_PPQ } = core;

/** Just enough of a Standard MIDI File reader: format, tracks, and each track's notes and metas. */
function readSmf(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o) => String.fromCharCode(...bytes.slice(o, o + 4));
  expect(tag(0)).toBe("MThd");
  const format = d.getUint16(8), n = d.getUint16(10), ppq = d.getUint16(12), tracks = [];
  let o = 14;
  for (let k = 0; k < n; k++) {
    expect(tag(o)).toBe("MTrk");
    const len = d.getUint32(o + 4), end = o + 8 + len, tr = { notes: [], metas: [] };
    let p = o + 8, t = 0, run = 0;
    const vlq = () => { let v = 0, b; do { b = bytes[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    const open = new Map();
    while (p < end) {
      t += vlq();
      let st = bytes[p];
      if (st & 0x80) p++; else st = run;
      if (st === 0xff) { const type = bytes[p++], l = vlq(); tr.metas.push({ t, type, data: bytes.slice(p, p + l) }); p += l; continue; }
      run = st;
      const a = bytes[p++], b = bytes[p++], ch = st & 15;
      if ((st & 0xf0) === 0x90 && b > 0) open.set(ch * 128 + a, { t, ch, note: a, vel: b });
      else if ((st & 0xf0) === 0x80 || (st & 0xf0) === 0x90) { const on = open.get(ch * 128 + a); if (on) { tr.notes.push({ ...on, len: t - on.t }); open.delete(ch * 128 + a); } }
    }
    expect(open.size).toBe(0);
    tracks.push(tr); o = end;
  }
  return { format, ppq, tracks };
}
/** Just enough of a zip reader: names and contents, by the central directory, CRCs checked. */
function readZip(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const e = bytes.length - 22;
  expect(d.getUint32(e, true)).toBe(0x06054b50);
  const n = d.getUint16(e + 10, true), files = {};
  let o = d.getUint32(e + 16, true);
  for (let k = 0; k < n; k++) {
    expect(d.getUint32(o, true)).toBe(0x02014b50);
    const method = d.getUint16(o + 10, true), crc = d.getUint32(o + 16, true), size = d.getUint32(o + 20, true);
    const nl = d.getUint16(o + 28, true), xl = d.getUint16(o + 30, true), cl = d.getUint16(o + 32, true), at = d.getUint32(o + 42, true);
    const name = new TextDecoder().decode(bytes.slice(o + 46, o + 46 + nl));
    const ln = d.getUint16(at + 26, true), lx = d.getUint16(at + 28, true), start = at + 30 + ln + lx;
    let data = bytes.slice(start, start + d.getUint32(o + 20, true));
    if (method === 8) data = new Uint8Array(inflateRawSync(data));
    expect(data.length).toBe(size);
    expect(keepCrc(data)).toBe(crc);
    files[name] = data;
    o += 46 + nl + xl + cl;
  }
  return files;
}

describe("Keep · how far back it reaches", () => {
  const h = { now: 41.3, oldest: 2.5, lastChange: 22.7, playFrom: 9.1 };
  it("to your last change: from the bar it happened in, to the last bar line", () => {
    expect(keepWindow("since-change", h)).toEqual({ from: 20, to: 40 });
  });
  it("the last 4, 8 or 16 bars, ending on the last bar line", () => {
    expect(keepWindow("bars4", h)).toEqual({ from: 24, to: 40 });
    expect(keepWindow("bars8", h)).toEqual({ from: 8, to: 40 });
    expect(keepWindow("bars16", h)).toEqual({ from: 4, to: 40 });       // memory starts at 2.5: from the first bar line in it
  });
  it("to when you pressed play, and all it remembers", () => {
    expect(keepWindow("since-play", h)).toEqual({ from: 8, to: 40 });
    expect(keepWindow("everything", h)).toEqual({ from: 4, to: 40 });
  });
  it("a change in the bar being played: from that bar to now, not an empty take", () => {
    expect(keepWindow("since-change", { ...h, lastChange: 40.2 })).toEqual({ from: 40, to: 41.3 });
  });
  it("memory that began just after the sound did still starts on the first bar line", () => {
    expect(keepWindow("everything", { now: 5.6, oldest: 0.012, lastChange: null, playFrom: 0.012 })).toEqual({ from: 0, to: 4 });
  });
  it("no change in memory: all it remembers; nothing yet: null", () => {
    expect(keepWindow("since-change", { ...h, lastChange: null })).toEqual({ from: 4, to: 40 });
    expect(keepWindow("since-change", { now: 0.1, oldest: 0, lastChange: null, playFrom: 0 })).toBeNull();
    expect(keepWindow("bars4", { now: 2, oldest: 0, lastChange: null, playFrom: 0 })).toBeNull();
  });
});

describe("Keep · the playflow it cuts from memory", () => {
  // Memory began at beat 0 with loop a; b was drawn at 10, a moved at 18, a erased at 30.
  const base = { b: 0, st: { bpm: 100, pen: "auto" }, loops: new Map([["a", { loop: ["A"], start: 0, pose: null }]]) };
  const pose = (start) => [0.1, 0.2, 0, 1, 0, 1, start, 4];
  const frames = [
    { b: 10, add: [["b", ["B"], 10]] },
    { b: 18, pose: [["a", pose(16)]] },
    { b: 24, st: { bpm: 120 } },
    { b: 30, del: ["a"] },
  ];
  it("starts with the sheet as it stood, then what changed, in the take's own beats", () => {
    const fl = keepFlow(base, frames, 20, 36);
    expect(fl).toEqual({
      v: 1, st: { bpm: 100, pen: "auto" }, beats: 16,
      fr: [
        { b: 0, add: [["a", ["A"], -20], ["b", ["B"], -10]] },
        { b: 0, pose: [["a", pose(-4)]] },
        { b: 4, st: { bpm: 120 } },
        { b: 10, del: ["a"] },
      ],
    });
    expect(base.st.bpm).toBe(100);                                   // memory itself is left as it was
    expect(base.loops.get("a").pose).toBeNull();
  });
  it("leaves out what came after the take", () => {
    expect(keepFlow(base, frames, 0, 12).fr).toEqual([{ b: 0, add: [["a", ["A"], 0]] }, { b: 10, add: [["b", ["B"], 10]] }]);
  });
  it("keeps which changes were yours (the sheet it starts from is no one's)", () => {
    const mine = frames.map((f, i) => (i % 2 ? f : { ...f, you: 1 }));   // you drew b and changed the tempo; the rest happened on its own
    const fl = keepFlow(base, mine, 5, 36);
    expect(fl.fr.map((f) => [f.b, !!f.you])).toEqual([[0, false], [5, true], [13, false], [19, true], [25, false]]);
  });
});

describe("Keep · the files", () => {
  const tracks = [
    { name: "Pluck", ch: 0, notes: [{ b: 0, len: 0.5, note: 60, vel: 100 }, { b: 1, len: 0.5, note: 64, vel: 90 }] },
    { name: "Drums", ch: 9, notes: [{ b: 0, len: 0.1, note: 36, vel: 127 }, { b: 0.05, len: 0.1, note: 36, vel: 80 }] },
  ];
  it("take.mid: type 1, a conductor track with tempo and metre, a track per lane on its channel", () => {
    const smf = readSmf(keepMidi({ name: "Twirl take: Take 3", bpm: 96, tempos: [{ b: 4, bpm: 120 }], meter: [4, 4], tracks }));
    expect(smf).toMatchObject({ format: 1, ppq: KEEP_PPQ });
    expect(smf.tracks).toHaveLength(3);
    const tempos = smf.tracks[0].metas.filter((m) => m.type === 0x51).map((m) => [m.t, Math.round(60e6 / ((m.data[0] << 16) | (m.data[1] << 8) | m.data[2]))]);
    expect(tempos).toEqual([[0, 96], [4 * KEEP_PPQ, 120]]);
    expect([...smf.tracks[0].metas.find((m) => m.type === 0x58).data.slice(0, 2)]).toEqual([4, 2]);
    expect(smf.tracks[1].notes.map((n) => [n.t, n.ch, n.note, n.vel])).toEqual([[0, 0, 60, 100], [480, 0, 64, 90]]);
    expect(new TextDecoder().decode(smf.tracks[2].metas.find((m) => m.type === 3).data)).toBe("Drums");
    // The same drum again before the first one ended: the first ends where the second starts.
    expect(smf.tracks[2].notes.map((n) => [n.t, n.ch, n.len])).toEqual([[0, 9, 24], [24, 9, 48]]);
  });
  it("out.wav: 16-bit stereo PCM, as written", () => {
    const pcm = new Int16Array([0, 1, -1, 32767, -32768, 5]);
    const wav = keepWav(pcm, 2, 48000), d = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4)) + String.fromCharCode(...wav.slice(8, 12))).toBe("RIFFWAVE");
    expect([d.getUint16(22, true), d.getUint32(24, true), d.getUint16(34, true), d.getUint32(40, true)]).toEqual([2, 48000, 16, 12]);
    expect([...new Int16Array(wav.slice(44).buffer)]).toEqual([...pcm]);
  });
  it("the zip holds every file whole, by its path, with UTF-8 names", () => {
    const enc = new TextEncoder();
    const zip = keepZip([{ name: "Takes/Twirl/2026-12-13 18-30-00 Take 1/take.json", data: enc.encode("{}") }, { name: "Library/items/é.json", data: new Uint8Array([1, 2, 3]) }], new Date(2026, 11, 13, 18, 30, 0));
    const files = readZip(zip);
    expect(Object.keys(files)).toEqual(["Takes/Twirl/2026-12-13 18-30-00 Take 1/take.json", "Library/items/é.json"]);
    expect(new TextDecoder().decode(files["Takes/Twirl/2026-12-13 18-30-00 Take 1/take.json"])).toBe("{}");
    expect([...files["Library/items/é.json"]]).toEqual([1, 2, 3]);
  });
  it("take.json and its library item are an mtilt-take the Take Player lists and finds", () => {
    const lanes = [{ id: "pluck", kind: "notes", name: "Pluck", track: 1 }, { id: "drums", kind: "notes", name: "Drums", track: 2 },
      { id: "flow", kind: "gesture", name: "What you did", file: "flow.json" }, { id: "out", kind: "audio", name: "Sound", file: "out.wav", role: "main" }];
    const take = keepManifest({ title: "Take 3", when: "2026-12-13T23:30:00.000Z", seconds: 10.0004, bpm: 96, reach: "bars4", lanes, midi: "take.mid" });
    expect(take).toMatchObject({ format: "mtilt-take", formatVersion: 1, piece: "twirl", seconds: 10, clock: { bpm: 96, meter: "4/4", followed: false },
      keep: { reach: "bars", bars: 4 }, files: { midi: "take.mid" } });
    expect(keepManifest({ title: "x", when: "", seconds: 1, bpm: 90, reach: "since-change", lanes: [lanes[2]], midi: null })).not.toHaveProperty("files");
    const folder = "~/Music/MTILT/Takes/Twirl/2026-12-13 18-30-00 Take 3";
    const item = keepItem({ id: "0b3c7e52-1f0a-4c55-9e7d-52a1c3f0d9aa", folder, take, notes: 4 });
    expect(item.facets).toEqual({ piece: "twirl", seconds: 10, bpm: 96, meter: "4/4", notes: 4, lanes: "notes,gesture,audio", keep: "bars", localOnly: true });
    const t = takeEntry("Library/items/0b3c7e52-1f0a-4c55-9e7d-52a1c3f0d9aa.json", JSON.stringify(item));
    expect(t).toMatchObject({ source: "mtilt", piece: "twirl", title: "Twirl, Take 3" });
    expect(takeFiles(t, new Map([["2026-12-13 18-30-00 Take 3", ["take.json", "take.mid", "flow.json", "out.wav"]]])))
      .toEqual({ midi: "take.mid", audio: "out.wav", screen: null, gesture: "flow.json", seeds: [], addons: [] });
  });
});

describe("the sound ring (TwirlKeep, the audio worklet)", () => {
  // The worklet's class, run in Node with just enough of an AudioWorkletGlobalScope around it.
  const code = /const KEEP_WORKLET = `([\s\S]*?)`;/.exec(src)[1];
  function ring({ frames, chunk, rate = 1000 }) {
    const scope = { currentTime: 0, sampleRate: rate, sent: [] };
    const Base = class { constructor() { this.port = { postMessage: (m) => scope.sent.push(m), onmessage: null }; } };
    let Cls = null;
    new Function("AudioWorkletProcessor", "registerProcessor", "scope", `with (scope) { ${code} }`)(Base, (_, c) => { Cls = c; }, scope);
    const node = new Cls({ processorOptions: { frames, chunk } });
    let next = 0;   // the value of the next sample written: 1, 2, 3…
    const block = () => {
      const L = Float32Array.from({ length: 128 }, () => ((++next % 30000) + 0.5) / 32767);   // (the ring truncates)
      node.process([[L, L]], [[new Float32Array(128)]]);
      scope.currentTime += 128 / rate;
    };
    const ask = (from, to) => node.port.onmessage({ data: { id: 1, from, to } });
    return { node, scope, block, ask, written: () => next };
  }
  const assemble = (sent) => {
    const start = sent.find((m) => m.start), out = new Int16Array(start.total * 2);
    for (const m of sent) if (m.data) out.set(m.data, m.at * 2);
    return { out, done: sent.some((m) => m.done), start };
  };

  it("hands a full ring over a slice per block, oldest first, without losing what the next blocks write over", () => {
    const r = ring({ frames: 1024, chunk: 100 });
    for (let b = 0; b < 12; b++) r.block();            // 1536 samples: the ring has wrapped
    const upto = r.written();
    r.ask(r.scope.currentTime - 1.024, Infinity);      // everything it holds
    let blocks = 0;
    while (!r.scope.sent.some((m) => m.done)) { r.block(); blocks++; }
    // a slice per block, never the whole take at once; the slice is at least two blocks' worth, so the
    // copying stays ahead of the writing (here the slice asked for, 100, is less than a block, 128)
    expect(blocks).toBe(Math.ceil(1024 / 256));
    for (const m of r.scope.sent) if (m.data) expect(m.data.length).toBeLessThanOrEqual(512);
    const { out } = assemble(r.scope.sent);
    const want = Array.from({ length: 1024 }, (_, i) => (upto - 1023 + i) % 30000);
    expect(Array.from({ length: 1024 }, (_, i) => out[2 * i])).toEqual(want);
    expect(out[1]).toBe(out[0]);                       // left and right
  });

  it("cuts out the span asked for, and leaves silence for what was never heard", () => {
    const r = ring({ frames: 4096, chunk: 64 });
    for (let b = 0; b < 4; b++) r.block();             // 512 samples heard, 0.512 s at 1000 Hz
    r.ask(0.512 - 0.6, 0.512 - 0.1);                   // from before the start to 0.1 s ago
    while (!r.scope.sent.some((m) => m.done)) r.block();
    const { out, start } = assemble(r.scope.sent);
    expect(start.total).toBe(500);
    expect(start.rate).toBe(1000);
    const left = Array.from({ length: 500 }, (_, i) => out[2 * i]);
    expect(left.slice(0, 88).every((v) => v === 0)).toBe(true);   // 88 samples before anything was heard
    expect(left.slice(88)).toEqual(Array.from({ length: 412 }, (_, i) => i + 1));
  });
});
