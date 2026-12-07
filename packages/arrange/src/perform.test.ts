import { describe, expect, it } from "vitest";
import {
  swingTick, onBinaryGrid, metricWeight, lineAccents, phrases, phraseArc, walk, noteCurves, perform,
  assignMpeChannels, controlEvents, setupMessages, bendValue, DEFAULT_VIBRATO, MPE_MEMBERS,
  arrange, framesFromLeadsheet, rng, FEELS, liltShifts, driftOffsets, validateRole, ROLE_LIBRARY, sungWarp,
} from "./index.js";

const TPB = 480;
const note = (startTick: number, durationTicks: number, pitch = 60, velocity = 96) => ({ startTick, durationTicks, pitch, velocity });
/** A line of eighths: pitches in order from tick 0. */
const eighths = (ps: number[]) => ps.map((p, i) => note(i * 240, 240, p));
const NONE = { swing: 1, accents: 0, jazzAccents: 0, blend: 0, timing: 0, dynamics: 0, tremolo: 0, scoop: 0, vibrato: { depth: 0 } };

describe("swing", () => {
  it("moves the offbeat eighth to r/(1+r) of the beat; the beat stays", () => {
    expect(swingTick(0, 2, TPB)).toBe(0);
    expect(swingTick(480, 2, TPB)).toBe(480);
    expect(swingTick(240, 2, TPB)).toBeCloseTo(320);   // 2:1, a triplet's
    expect(swingTick(240, 3, TPB)).toBeCloseTo(360);   // 3:1, dotted eighth and sixteenth
    expect(swingTick(240 + 960, 1.5, TPB)).toBeCloseTo(960 + 288);
    expect(swingTick(240, 1, TPB)).toBe(240);          // straight
  });
  it("moves sixteenths within their half, and leaves tuplets alone", () => {
    expect(swingTick(120, 2, TPB)).toBeCloseTo(160);
    expect(swingTick(360, 2, TPB)).toBeCloseTo(400);
    expect(onBinaryGrid(160, TPB)).toBe(false);
    expect(swingTick(160, 2, TPB)).toBe(160);
    expect(swingTick(320, 2.5, TPB)).toBe(320);
  });
  it("is monotonic: written order is heard order", () => {
    let prev = -1;
    for (let t = 0; t <= 1920; t += 60) { const s = swingTick(t, 2.3, TPB); expect(s).toBeGreaterThan(prev); prev = s; }
  });
  it("counts from where the bars start: after a pickup, and in another metre", () => {
    // A pickup of one beat in 3/4: bar 1 begins at tick 480, so 480 and 1920 are downbeats.
    const line = [note(0, 480, 60), note(480, 480, 60), note(960, 480, 60), note(1440, 480, 60), note(1920, 480, 60)];
    const p = perform([{ notes: line, lead: true, channel: 0 }], { ...NONE, accents: 1, beatsPerBar: 3, barStart: 480 });
    expect(p.map((n) => n.startTick)).toEqual(line.map((n) => n.startTick));
    expect(p[1]!.velocity).toBeGreaterThan(p[2]!.velocity);
    expect(p[4]!.velocity).toBe(p[1]!.velocity);
    expect(p[0]!.velocity).toBe(p[2]!.velocity);
    // An eighth pickup: the swing still moves the offbeats of the bars' own beats.
    const sw = perform([{ notes: [note(0, 240, 60), note(240, 240, 62), note(480, 240, 64)], lead: true, channel: 0 }],
      { ...NONE, swing: 2, barStart: 240 });
    expect(sw.map((n) => Math.round(n.startTick))).toEqual([80, 240, 560]);
  });
  it("in perform, swung eighths come out long-short, the bar unchanged", () => {
    const p = perform([{ notes: eighths([60, 62, 64, 65, 67, 69, 71, 72]), lead: true, channel: 0 }], { ...NONE, swing: 2 });
    expect(p.map((n) => Math.round(n.startTick))).toEqual([0, 320, 480, 800, 960, 1280, 1440, 1760]);
    expect(Math.round(p[0]!.durationTicks)).toBe(320);
    expect(Math.round(p[1]!.durationTicks)).toBe(160);
  });
});

describe("metre and accents", () => {
  it("weighs the downbeat, the middle, the beats, the offbeats", () => {
    expect([0, 480, 960, 1440, 240, 120, 160].map((t) => metricWeight(t, TPB, 4))).toEqual([1, 0.5, 0.75, 0.5, 0.25, 0.15, 0.15]);
    expect(metricWeight(1920, TPB, 4)).toBe(1);
    expect(metricWeight(960, TPB, 3)).toBe(0.5); // no middle beat in 3/4
  });
  it("accents the line's top notes, syncopations and notes after rests; ghosts low offbeat notes in a run", () => {
    const line = [note(0, 240, 60), note(240, 240, 64), note(480, 240, 62), note(720, 240, 57), note(960, 240, 62),
      note(1200, 480, 65), /* held across beat 4: a syncopation */ note(1920, 480, 60)];
    const a = lineAccents(line, TPB);
    expect(a[1]).toBeGreaterThan(0.5);     // a top note
    expect(a[3]).toBeLessThan(0);          // ghosted: offbeat, short, below both neighbours
    expect(a[5]).toBeGreaterThan(0.9);     // top and syncopated
    expect(a[0]).toBeGreaterThan(0);       // after silence
  });
  it("puts more velocity on strong beats as accents rise", () => {
    const line = eighths([60, 60, 60, 60, 60, 60, 60, 60]);
    const p = perform([{ notes: line, lead: true, channel: 0 }], { ...NONE, accents: 1 });
    expect(p[0]!.velocity).toBeGreaterThan(p[4]!.velocity);  // the downbeat over beat 3
    expect(p[4]!.velocity).toBeGreaterThan(p[2]!.velocity);  // beat 3 over beat 2
    expect(p[2]!.velocity).toBeGreaterThan(p[1]!.velocity);  // a beat over an offbeat
    const flat = perform([{ notes: line, lead: true, channel: 0 }], NONE);
    expect(new Set(flat.map((n) => n.velocity)).size).toBe(1);
  });
});

describe("blend", () => {
  it("brings the lead forward and the inner voices beneath it, the bottom in between", () => {
    const parts = [0, 1, 2, 3, 4].map((i) => ({ notes: [note(0, 960, 72 - i * 4)], lead: i === 0, channel: i }));
    const p = perform(parts, { ...NONE, blend: 1 });
    const v = (part: number) => p.find((n) => n.part === part)!.velocity;
    expect(v(0)).toBeGreaterThan(v(4));
    expect(v(4)).toBeGreaterThan(v(2));
    expect(v(1)).toBe(v(2));
  });
});

describe("phrases and walks", () => {
  it("splits at rests and long notes, and arcs to the high point", () => {
    const line = [note(0, 240, 60), note(240, 240, 64), note(480, 960, 62), note(1440, 240, 60), note(1920, 240, 67), note(2160, 240, 65)];
    expect(phrases(line, TPB)).toEqual([[0, 2], [3, 3], [4, 5]]);
    const arc = phraseArc([note(0, 1, 60), note(1, 1, 62), note(2, 1, 67), note(3, 1, 64), note(4, 1, 60)], [0, 4]);
    expect(arc.indexOf(Math.max(...arc))).toBe(2);
  });
  it("walks within ±1, pins downbeats, and is seeded", () => {
    const w = [1, 0.25, 0.5, 0.25, 0.75, 0.25, 0.5, 0.25, 1, 0.15, 0.15];
    const a = walk(w, 1, rng(3));
    expect(a).toEqual(walk(w, 1, rng(3)));
    expect(a[0]).toBe(0);
    expect(a[8]).toBe(0);
    for (const x of a) expect(Math.abs(x)).toBeLessThanOrEqual(1);
    expect(walk(w, 0, rng(3)).every((x) => x === 0)).toBe(true);
  });
  it("microtiming stays within its bounds and never reorders a line", () => {
    const line = eighths(Array.from({ length: 32 }, (_, i) => 60 + (i % 7)));
    const p = perform([{ notes: line, lead: true, channel: 0 }, { notes: line.map((n) => ({ ...n, pitch: n.pitch - 5 })), channel: 1 }],
      { ...NONE, timing: 1, bpm: 120, seed: 4 });
    const maxTicks = (45 / 1000) * 2 * TPB; // 25 ms walk + lean + bias + looseness, at 120 bpm
    for (const pt of [0, 1]) {
      const mine = p.filter((n) => n.part === pt);
      mine.forEach((n, i) => {
        expect(Math.abs(n.startTick - line[i]!.startTick)).toBeLessThanOrEqual(maxTicks);
        if (i) expect(n.startTick).toBeGreaterThan(mine[i - 1]!.startTick);
        if (i) expect(mine[i - 1]!.startTick + mine[i - 1]!.durationTicks).toBeLessThanOrEqual(n.startTick + 1e-9);
      });
    }
    // Downbeats of the lead stay put (the walk pins them; only the phrase lean moves them, a few ms).
    const lead = p.filter((n) => n.part === 0);
    for (let i = 0; i < 32; i += 8) expect(Math.abs(lead[i]!.startTick - line[i]!.startTick)).toBeLessThanOrEqual((10 / 1000) * 2 * TPB);
    expect(perform([{ notes: line, lead: true, channel: 0 }], { ...NONE, timing: 1, seed: 4 })).toEqual(
      perform([{ notes: line, lead: true, channel: 0 }], { ...NONE, timing: 1, seed: 4 }));
  });
  it("with everything at zero, plays what is written", () => {
    const line = eighths([60, 62, 64, 65]);
    const p = perform([{ notes: line, lead: true, channel: 3 }], NONE);
    expect(p.map((n) => [n.startTick, n.durationTicks, n.velocity, n.channel])).toEqual(line.map((n) => [n.startTick, n.durationTicks, 96, 3]));
    for (const n of p) expect(n.curve.bend.every((c) => c === 0)).toBe(true);
  });
});

describe("curves", () => {
  const base = { velocity: 100, accent: 0, lead: true, scoopCents: 0, vibrato: DEFAULT_VIBRATO, tremolo: 0.25, seed: 1 };
  it("vibrato waits, then grows; short notes get none", () => {
    const c = noteCurves({ ...base, seconds: 2 }, 0.01);
    const amp = (a: number, b: number) => Math.max(...c.bend.slice(a, b).map(Math.abs));
    expect(amp(0, 28)).toBe(0);                       // before the delay
    expect(amp(30, 45)).toBeLessThan(amp(150, 200));  // growing
    expect(amp(150, 200)).toBeGreaterThan(DEFAULT_VIBRATO.depth * 0.9);
    expect(amp(150, 200)).toBeLessThanOrEqual(DEFAULT_VIBRATO.depth + 1e-9);
    expect(noteCurves({ ...base, seconds: 0.3 }, 0.01).bend.every((x) => x === 0)).toBe(true);
  });
  it("its rate starts slower and settles near the rate", () => {
    const c = noteCurves({ ...base, seconds: 3, vibrato: { ...DEFAULT_VIBRATO, drift: 1 } }, 0.002);
    const crossings = (a: number, b: number) => { let k = 0; for (let i = a + 1; i < b; i++) if (c.bend[i - 1]! < 0 && c.bend[i]! >= 0) k++; return k; };
    const early = crossings(150, 400) / 0.5, late = crossings(1000, 1500); // per second
    expect(early).toBeLessThan(late);
    expect(Math.abs(late - DEFAULT_VIBRATO.rate)).toBeLessThan(0.8);
  });
  it("scoops up into the pitch", () => {
    const c = noteCurves({ ...base, seconds: 1, scoopCents: 40, vibrato: { ...DEFAULT_VIBRATO, depth: 0 } }, 0.01);
    expect(c.bend[0]).toBeCloseTo(-40);
    expect(c.bend[4]!).toBeGreaterThan(c.bend[0]!);
    expect(c.bend[10]).toBe(0);
  });
  it("pressure and slide stay in 0-1 and follow the velocity", () => {
    const loud = noteCurves({ ...base, seconds: 1.5, velocity: 120 }, 0.01), soft = noteCurves({ ...base, seconds: 1.5, velocity: 50 }, 0.01);
    for (const v of [...loud.pressure, ...loud.slide, ...soft.pressure, ...soft.slide]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(loud.pressure[50]!).toBeGreaterThan(soft.pressure[50]!);
  });
});

describe("output", () => {
  it("MPE: a channel per sounding note, from the members, the longest-released first", () => {
    const notes = [note(0, 480), note(0, 480), note(0, 480), note(480, 480), note(960, 480)].map((n) => ({ ...n, channel: 0 }));
    const a = assignMpeChannels(notes);
    expect(new Set(a.slice(0, 3).map((n) => n.channel)).size).toBe(3);
    for (const n of a) expect(MPE_MEMBERS).toContain(n.channel);
    expect(a.slice(0, 3).map((n) => n.channel)).not.toContain(a[3]!.channel); // not a channel just released
  });
  it("in perform, MPE gives chords' notes their own channels and a section keeps the parts'", () => {
    const parts = [0, 1, 2].map((i) => ({ notes: [note(0, 480, 70 - i * 4), note(480, 480, 71 - i * 4)], lead: i === 0, channel: i }));
    const sec = perform(parts, { output: "section" });
    expect(sec.map((n) => n.channel).sort()).toEqual([0, 0, 1, 1, 2, 2]);
    const mpe = perform(parts, { output: "mpe", timing: 0 });
    const at0 = mpe.filter((n) => n.startTick < 240).map((n) => n.channel);
    expect(new Set(at0).size).toBe(3);
    expect(at0.every((c) => c >= 1 && c <= 14)).toBe(true);
  });
  it("bend values: 8192 is none, the range is the end", () => {
    expect(bendValue(0, 2)).toBe(8192);
    expect(bendValue(200, 2)).toBe(16383);
    expect(bendValue(-200, 2)).toBe(0);
    expect(bendValue(-100, 48)).toBe(Math.round(8192 - 8192 / 48));
  });
  it("events: only changes, per channel, a note's first values at its start", () => {
    const p = perform([{ notes: [note(0, 1920, 72)], lead: true, channel: 2 }], { bpm: 120 });
    const ev = controlEvents(p, { output: "section" });
    expect(ev[0]!.tick).toBe(p[0]!.startTick);
    expect(ev.filter((e) => e.tick === p[0]!.startTick).map((e) => e.bytes[0])).toEqual([0xe2, 0xb2, 0xd2]);
    for (const e of ev) expect([0xe2, 0xb2, 0xd2]).toContain(e.bytes[0]);
    const bends = ev.filter((e) => e.bytes[0] === 0xe2);
    for (let i = 1; i < bends.length; i++) expect(bends[i]!.bytes).not.toEqual(bends[i - 1]!.bytes);
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.tick).toBeGreaterThanOrEqual(ev[i - 1]!.tick);
  });
  it("setup: MPE's zone and ranges; a section's MPE off and ranges on its channels", () => {
    const mpe = setupMessages("mpe", []);
    expect(mpe.slice(0, 3)).toEqual([[0xb0, 101, 0], [0xb0, 100, 6], [0xb0, 6, 14]]);
    expect(mpe.filter((m) => m[1] === 6 && (m[0]! & 0x0f) > 0).every((m) => m[2] === 48)).toBe(true);
    const sec = setupMessages("section", [0, 1, 2, 3, 4]);
    expect(sec.slice(0, 3)).toEqual([[0xb0, 101, 0], [0xb0, 100, 6], [0xb0, 6, 0]]);
    expect(sec.filter((m) => m[1] === 6).length).toBe(6);
  });
});

describe("an arranged section, played", () => {
  it("keeps every part's notes, in order and without overlaps, close to where they were written", () => {
    const frames = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | Cmaj7");
    const line = [72, 74, 76, 77, 76, 74, 72, 71, 72, 74, 76, 79, 77, 76, 74, 72].map((p, i) => note(i * 480, 480, p));
    const r = arrange(line, frames);
    const parts = r.parts.map((p) => ({ notes: p.notes, lead: !!p.part.lead || p === r.parts[0], channel: p.part.channel }));
    const played = perform(parts, { swing: 1.6, bpm: 140, seed: 2 });
    expect(played.length).toBe(r.parts.reduce((s, p) => s + p.notes.length, 0));
    for (const [pi, p] of r.parts.entries()) {
      const mine = played.filter((n) => n.part === pi);
      expect(mine.map((n) => n.pitch)).toEqual(p.notes.map((n) => n.pitch));
      for (let i = 1; i < mine.length; i++) expect(mine[i - 1]!.startTick + mine[i - 1]!.durationTicks).toBeLessThanOrEqual(mine[i]!.startTick + 1e-9);
    }
  });
});

describe("the turlutte feel: lilt and drift", () => {
  const BAR = TPB * 4;
  const line = Array.from({ length: 64 }, (_, i) => note(i * 240, 240, 60 + (i % 5)));
  const parts = [{ notes: line, lead: true, channel: 0 }, { notes: line.map((n) => ({ ...n, pitch: n.pitch - 4 })), channel: 1 }];
  const offbeatFractions = (ns: { startTick: number }[]) =>
    ns.filter((_, i) => i % 2 === 1).map((n, k) => (n.startTick - (2 * k + 1) * 240 + 240) / TPB);

  it("puts the offbeat where the singers do: 0.58 of the beat", () => {
    expect(swingTick(240, FEELS.turlutte.swing, TPB) / TPB).toBeCloseTo(0.58, 2);
    expect(swingTick(240, 1.38, TPB, 0.03) / TPB).toBeCloseTo(0.61, 2);
    expect(swingTick(240, 1, TPB, 0) ).toBe(240);
  });
  it("moves the offbeat from beat to beat, the same in every part, and keeps the written order", () => {
    const p = perform(parts, { ...NONE, swing: 1.38, lilt: 1 });
    const a = p.filter((n) => n.part === 0), b = p.filter((n) => n.part === 1);
    expect(a.map((n) => n.startTick)).toEqual(b.map((n) => n.startTick));
    const f = offbeatFractions(a);
    const mean = f.reduce((x, y) => x + y, 0) / f.length;
    const sd = Math.sqrt(f.reduce((x, y) => x + (y - mean) ** 2, 0) / f.length);
    expect(mean).toBeGreaterThan(0.54); expect(mean).toBeLessThan(0.62);
    expect(sd).toBeGreaterThan(0.02); expect(sd).toBeLessThan(0.12);
    for (let i = 1; i < a.length; i++) expect(a[i]!.startTick).toBeGreaterThan(a[i - 1]!.startTick);
    // the beats themselves stay put (no drift, no timing)
    a.filter((_, i) => i % 2 === 0).forEach((n, k) => expect(n.startTick).toBeCloseTo(k * TPB, 6));
  });
  it("lets the tempo breathe within bounds, every part together", () => {
    const bpm = 200, msTicks = (ms: number) => (ms / 1000) * (bpm / 60) * TPB;
    const p = perform(parts, { ...NONE, drift: 1, bpm });
    const a = p.filter((n) => n.part === 0), b = p.filter((n) => n.part === 1);
    expect(a.map((n) => n.startTick)).toEqual(b.map((n) => n.startTick));
    const dev = a.map((n, i) => n.startTick - line[i]!.startTick);
    expect(Math.max(...dev.map(Math.abs))).toBeGreaterThan(msTicks(2));
    expect(Math.max(...dev.map(Math.abs))).toBeLessThanOrEqual(msTicks(80) + 1e-6);
    for (const o of driftOffsets(400, 1.2, 1, rng(3))) expect(Math.abs(o)).toBeLessThanOrEqual(80);
  });
  it("changes nothing when off", () => {
    expect(perform(parts, { ...NONE, lilt: 0, drift: 0 })).toEqual(perform(parts, NONE));
    expect(liltShifts(8, 0, rng(1)).every((x) => x === 0)).toBe(true);
  });
  it("is what the turlutte roles bring", () => {
    for (const id of ["tamdilam", "tamdilam-above", "unison"]) expect(ROLE_LIBRARY.find((r) => r.id === id)?.feel).toBe("turlutte");
    const base = { schemaVersion: 1, id: "x", name: "x", rhythm: { kind: "lead" }, duration: { kind: "untilNext" }, pitch: { kind: "parallel", interval: 3 } };
    expect(validateRole({ ...base, feel: "turlutte" }).ok).toBe(true);
    expect(validateRole({ ...base, feel: "polka" }).ok).toBe(false);
  });
});

describe("a singer's line: its own tuning and its sung places", () => {
  const line = [
    { pitch: 60, startTick: 0, durationTicks: 240, cents: -25, sung: { startTick: 10, durationTicks: 200 } },
    { pitch: 62, startTick: 240, durationTicks: 240, cents: 0, sung: { startTick: 290, durationTicks: 180 } },
    { pitch: 64, startTick: 480, durationTicks: 480, cents: 50, sung: { startTick: 470, durationTicks: 400 } },
  ];
  const under = [{ pitch: 48, startTick: 0, durationTicks: 960 }];
  const parts = [{ notes: line, lead: true, channel: 0 }, { notes: under, channel: 1 }];

  it("puts each note's cents on its bend, all through it, and marks it", () => {
    const plain = perform([{ notes: line.map(({ cents: _, sung: __, ...n }) => n), lead: true, channel: 0 }], { seed: 4 });
    const own = perform([{ notes: line, lead: true, channel: 0 }], { seed: 4 });
    own.forEach((n, i) => {
      expect(n.curve.bend.map((b, k) => Math.round(b - plain[i]!.curve.bend[k]!))).toEqual(n.curve.bend.map(() => line[i]!.cents));
      expect(!!n.singer).toBe(line[i]!.cents !== 0);
    });
    const ev = controlEvents(own, { output: "section" });
    expect(ev.some((e) => e.bytes[0] === 0xe0 && e.bytes[2]! < 64)).toBe(true); // flat: below the 8192 centre
  });

  it("asSung: the lead where it was sung, the other parts on its warped time", () => {
    const out = perform(parts, { asSung: true, swing: 2, lilt: 1, drift: 1, timing: 0 });
    const lead = out.filter((n) => n.part === 0);
    expect(lead.map((n) => n.startTick)).toEqual([10, 290, 470]);
    expect(lead.map((n) => n.durationTicks)).toEqual([200, 180, 400]);
    const bass = out.find((n) => n.part === 1)!;
    expect(bass.startTick).toBeCloseTo(10); // with the lead's first note (no timing: no lead or lag)
    const warp = sungWarp(line)!;
    expect(warp(360)).toBeCloseTo(290 + (120 / 240) * 180); // between two sung places, in proportion
    expect(warp(1000)).toBe(990);                            // after them, by the last offset
  });
});
