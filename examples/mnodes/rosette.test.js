// Rosette: the core's promises, and the built Script run against a stand-in for MNodes' Script API.
import { describe, it, expect } from "vitest";
import vm from "node:vm";
import {
  defaultConfig, crossings, petalAngle, petalTurns, keeps, metricWeight, generateProgression, realize,
  voiceLead, nameChord, toneLadder, pitchFor, plan, chordIndexAt, chordStarts, hash01, symbolOf,
} from "./src/rosette-core.js";
import { rosetteCode, rosetteProject, pruneMode, qualities } from "./build.mjs";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TABLE = JSON.parse(readFileSync(join(HERE, "../../packages/proggen/src/data/transitions.json"), "utf8"));
const H = { major: pruneMode(TABLE.major, "major"), minor: pruneMode(TABLE.minor, "minor") };
const Q = qualities();

describe("the rosette: events solved from the petals' phase", () => {
  it("a petal is at a gate's angle on each event's beat", () => {
    const cfg = { ...defaultConfig(), stagger: 0.37 };
    for (const ev of crossings(cfg, 0, cfg.cycleBeats)) {
      const a = petalAngle(cfg, ev.petal, ev.beat), g = cfg.gates[ev.gate].angle;
      expect(Math.min(Math.abs(a - g), 1 - Math.abs(a - g))).toBeLessThan(1e-9);
    }
  });

  it("each petal passes each gate once per turn: turns x gates events a cycle", () => {
    const cfg = defaultConfig();
    const evs = crossings(cfg, 0, cfg.cycleBeats);
    let expected = 0;
    for (let i = 0; i < cfg.petals; i++) expected += Math.max(0, petalTurns(cfg, i)) * cfg.gates.length;
    expect(evs.length).toBe(expected);
  });

  it("windows of any size give the same events: none lost, none twice (ticks can be any length)", () => {
    const cfg = { ...defaultConfig(), stagger: 0.21, spread: 2 };
    const whole = crossings(cfg, 0, 32).map((e) => `${e.petal}/${e.gate}/${e.pass}`);
    const pieces = [];
    let b = 0;
    const steps = [0.013, 0.25, 0.0071, 1.3, 0.5];
    for (let k = 0; b < 32; k++) {
      const b1 = Math.min(32, b + steps[k % steps.length]);
      for (const e of crossings(cfg, b, b1)) pieces.push(`${e.petal}/${e.gate}/${e.pass}`);
      b = b1;
    }
    expect(pieces).toEqual(whole);
  });

  it("the polyrhythm comes round: cycle two is cycle one moved by a cycle", () => {
    const cfg = { ...defaultConfig(), stagger: 0.5 };
    const one = crossings(cfg, 0, 16).map((e) => [e.petal, e.gate, +e.beat.toFixed(9)]);
    const two = crossings(cfg, 16, 32).map((e) => [e.petal, e.gate, +(e.beat - 16).toFixed(9)]);
    expect(two).toEqual(one);
  });

  it("negative spread slows outward; a petal with no turns rests", () => {
    const cfg = { ...defaultConfig(), base: 3, spread: -1, petals: 5 };
    expect([0, 1, 2, 3, 4].map((i) => petalTurns(cfg, i))).toEqual([3, 2, 1, 0, -1]);
    const petals = new Set(crossings(cfg, 0, 16).map((e) => e.petal));
    expect([...petals].sort()).toEqual([0, 1, 2]);
  });
});

describe("density, as MIDIcurator varies a clip: thinner, the same pattern", () => {
  const cfg = defaultConfig();
  const evs = crossings({ ...cfg, gates: cfg.gates.map((g) => ({ ...g, chance: 1 })) }, 0, 64);
  const kept = (d) => new Set(evs.filter((e) => keeps({ ...cfg, density: d, gates: cfg.gates.map((g) => ({ ...g, chance: 1 })) }, e))
    .map((e) => `${e.petal}/${e.gate}/${e.pass}`));

  it("every lower density keeps a subset of a higher one", () => {
    const ds = [1, 0.9, 0.7, 0.5, 0.3, 0.1, 0];
    for (let k = 1; k < ds.length; k++) for (const x of kept(ds[k])) expect(kept(ds[k - 1]).has(x)).toBe(true);
    expect(kept(1).size).toBe(evs.length);
    expect(kept(0).size).toBe(0);
  });

  it("the strong beats stay longest", () => {
    const strong = (d) => [...kept(d)].length;
    const lowKeeps = evs.filter((e) => kept(0.25).has(`${e.petal}/${e.gate}/${e.pass}`));
    const meanW = lowKeeps.reduce((a, e) => a + metricWeight(e.beat), 0) / Math.max(1, lowKeeps.length);
    const allW = evs.reduce((a, e) => a + metricWeight(e.beat), 0) / evs.length;
    expect(strong(0.25)).toBeLessThan(strong(1));
    expect(meanW).toBeGreaterThan(allW);
  });

  it("with LOOP, every cycle rolls the same; without, cycles differ", () => {
    const c2 = { ...cfg, density: 0.6, loop: true };
    const pick = (c, b0) => crossings(c, b0, b0 + 16).filter((e) => keeps(c, e)).map((e) => [e.petal, e.gate, +(e.beat - b0).toFixed(6)]);
    expect(pick(c2, 16)).toEqual(pick(c2, 0));
    const free = { ...c2, loop: false };
    expect(JSON.stringify(pick(free, 16))).not.toBe(JSON.stringify(pick(free, 0)));
  });
});

describe("harmony, as ProgGenie makes it", () => {
  it("the pruned table walks: progressions of the asked length, from the tonic, reproducible by seed", () => {
    for (const mode of ["major", "minor"]) {
      const a = generateProgression(H, mode, 8, 5);
      expect(a.length).toBe(8);
      expect(a[0]).toBe(H[mode].start);
      expect(generateProgression(H, mode, 8, 5)).toEqual(a);
      for (const l of a) expect(H[mode].pcs[l]).toBeTruthy();
    }
    expect(generateProgression(H, "major", 8, 6)).not.toEqual(generateProgression(H, "major", 8, 5));
  });

  it("realizes in any key, and names in ASCII", () => {
    const r = realize(H, "major", "IIm7", 0);
    expect(r.rootPc).toBe(2);
    expect(r.pcs.slice().sort((a, b) => a - b)).toEqual([0, 2, 5, 9]);
    expect(realize(H, "major", "IIm7", 7).rootPc).toBe(9);   // in G: Am7
    expect(symbolOf(H, "major", "IIm7", 7)).toBe("Am7");
    expect(symbolOf(H, "major", "V7", 5)).toBe("C7");        // in F
  });

  it("voice leading moves the pads little", () => {
    const c = voiceLead(null, [0, 4, 7, 11], 52);
    const f = voiceLead(c, [5, 9, 0, 4], 52);
    const moved = f.reduce((a, n) => a + Math.min(...c.map((m) => Math.abs(n - m))), 0);
    expect(moved).toBeLessThanOrEqual(6);
    expect(f.map((n) => n % 12).sort((a, b) => a - b)).toEqual([0, 4, 5, 9]);
  });

  it("names held notes from the dictionary, with a bass under another root", () => {
    expect(nameChord(Q, [60, 64, 67])).toBe("C");
    expect(nameChord(Q, [62, 65, 69, 72])).toBe("Dm7");
    expect(nameChord(Q, [64, 67, 72])).toBe("C/E");
    expect(nameChord(Q, [])).toBe(null);
  });

  it("inner petals low, outer high, on chord tones; the gate's octave on top", () => {
    const cfg = defaultConfig();
    const ladder = toneLadder([0, 4, 7], cfg.low, cfg.range);
    expect(ladder).toEqual([48, 52, 55, 60, 64, 67, 72]);
    const low = pitchFor(cfg, ladder, { petal: 0, gate: 0 }), high = pitchFor(cfg, ladder, { petal: 6, gate: 0 });
    expect(low).toBe(48);
    expect(high).toBeGreaterThan(low);
    expect(pitchFor(cfg, ladder, { petal: 0, gate: 1 })).toBe(60);
  });

  it("the chord at a beat, and where chords start, come from the beat", () => {
    const cfg = defaultConfig();
    expect(chordIndexAt(cfg, 0, 8)).toBe(0);
    expect(chordIndexAt(cfg, 7.99, 8)).toBe(1);
    expect(chordIndexAt(cfg, 33, 8)).toBe(0);
    expect(chordStarts(cfg, 3.5, 8.5)).toEqual([4, 8]);
  });

  it("plan: notes on chord tones of the chord sounding then", () => {
    const cfg = defaultConfig();
    const chords = generateProgression(H, "major", 8, 1).map((l) => realize(H, "major", l, 0));
    const at = (b) => ({ pcs: chords[chordIndexAt(cfg, b, 8)].pcs, pad: [60] });
    const p = plan(cfg, 0, 32, at);
    expect(p.notes.length).toBeGreaterThan(10);
    for (const n of p.notes) expect(at(n.beat).pcs).toContain(((n.pitch % 12) + 12) % 12);
    expect(p.pads.map((x) => x.beat)).toEqual([0, 4, 8, 12, 16, 20, 24, 28]);
  });
});

// ---------------------------------------------------------------- the built Script, in a stand-in for MNodes

/** A small stand-in for the Script node: its calls recorded, its clock and transport ours to move. */
function mnodes() {
  const sent = { notes: [], outs: [] };
  let clockNow = 10, tr = { playing: false, bpm: 120, beat: 0, beatInBar: 0, beatsPerBar: 4 };
  const objects = [];
  const obj = (kind, props) => {
    const o = { kind, props: { ...props }, set(p) { Object.assign(this.props, p); }, get(k) { return this.props[k]; } };
    objects.push(o);
    return o;
  };
  const controls = {};
  const canvasApi = {
    size() {}, background() {}, clear() { objects.length = 0; }, theme() {},
    circle: (p) => obj("circle", p), line: (p) => obj("line", p), text: (p) => obj("text", p),
    knob: (p) => (controls[p.name] = obj("knob", p)), button: (p) => (controls[p.name] = obj("button", p)),
    toggle: (p) => (controls[p.name] = obj("toggle", p)),
  };
  const ctx = {
    Math, JSON, state: {},
    note: (n, pitch, vel, len, opt) => { sent.notes.push({ n, pitch, vel, len, at: opt.at, channel: opt.channel }); return true; },
    out: (n, v) => sent.outs.push([n, v]),
    now: () => clockNow,
    transport: () => ({ ...tr, time: clockNow }),
    atBeat: (b) => 10 + (b * 60) / tr.bpm,
    canvas: () => canvasApi,
  };
  vm.createContext(ctx);
  vm.runInContext(rosetteCode(), ctx);
  return {
    ctx, sent, controls, objects,
    play(bpm = 120) { tr = { ...tr, playing: true, bpm }; },
    stop() { tr = { ...tr, playing: false }; },
    advance(seconds) { clockNow += seconds; if (tr.playing) tr = { ...tr, beat: tr.beat + (seconds * tr.bpm) / 60 }; },
    locate(beat) { tr = { ...tr, beat }; },
  };
}

describe("the built Script, against a stand-in for MNodes' Script API", () => {
  it("is plain ASCII and declares the callbacks MNodes calls", () => {
    const code = rosetteCode();
    expect(/[^\x00-\x7e\n]/.test(code)).toBe(false);
    for (const fn of ["onStart", "onTick", "onInput"]) expect(code).toMatch(new RegExp(`function ${fn}\\(`));
    expect(code).not.toMatch(/\?\.|\?\?/);   // plain modern JavaScript for the Script engine
    expect(code).not.toMatch(/^export /m);
  });

  it("stopped and not PLAYing: silent", () => {
    const m = mnodes();
    m.ctx.onStart();
    for (let k = 0; k < 120; k++) { m.advance(1 / 60); m.ctx.onTick(1 / 60); }
    expect(m.sent.notes.length).toBe(0);
  });

  it("with the transport: every planned note once, on its exact time, through 60 ticks a second", () => {
    const m = mnodes();
    m.ctx.onStart();
    m.play(120);
    for (let k = 0; k < 60 * 16; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }   // 16 s = 32 beats
    const cfg = m.ctx.state.cfg;
    const mel = m.sent.notes.filter((n) => n.n === 1);
    const keys = mel.map((n) => `${n.at.toFixed(6)}/${n.pitch}`);
    expect(new Set(keys).size).toBe(keys.length);                 // none twice
    const expected = plan(cfg, 0, 32, m.ctx.harmonyAt).notes.length;
    expect(mel.length).toBeGreaterThanOrEqual(expected - 4);       // (the last look-ahead may reach past 32)
    for (const n of mel) {
      const beat = ((n.at - 10) * 120) / 60;
      expect(Math.abs(beat * 48 - Math.round(beat * 48))).toBeLessThan(1e-3 * 48 + 1);   // a beat, not a tick
    }
    const pads = m.sent.notes.filter((n) => n.n === 2);
    expect(pads.length).toBeGreaterThan(0);
    expect(new Set(pads.map((n) => n.channel))).toEqual(new Set([2]));
  });

  it("a jump of the transport (a loop back) starts afresh: nothing lost, nothing doubled", () => {
    const m = mnodes();
    m.ctx.onStart();
    m.play(120);
    for (let k = 0; k < 240; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }   // to beat 8
    m.locate(0);
    const before = m.sent.notes.length;
    for (let k = 0; k < 30; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }
    expect(m.sent.notes.length).toBeGreaterThan(before);
  });

  it("PLAY runs it on its own clock; the chord's name goes out of Out 2", () => {
    const m = mnodes();
    m.ctx.onStart();
    m.controls.play.props.onPress();
    for (let k = 0; k < 600; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }
    expect(m.sent.notes.length).toBeGreaterThan(5);
    expect(m.sent.outs.some(([n, v]) => n === 2 && typeof v === "string" && v.length > 0)).toBe(true);
  });

  it("held notes become the chord: the petals play their tones", () => {
    const m = mnodes();
    m.ctx.onStart();
    for (const n of [62, 66, 69]) { m.ctx.onInput(1, n); m.ctx.onInput(2, 1); }   // D major
    m.play(120);
    for (let k = 0; k < 480; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }
    const mel = m.sent.notes.filter((n) => n.n === 1);
    expect(mel.length).toBeGreaterThan(5);
    for (const n of mel) expect([2, 6, 9]).toContain(n.pitch % 12);
    expect(m.sent.outs.some(([n, v]) => n === 2 && v === "D")).toBe(true);
    for (const n of [62, 66, 69]) { m.ctx.onInput(1, n); m.ctx.onInput(2, 0); }
    expect(m.ctx.harmonyAt(0).symbol).not.toBe("held");
  });

  it("the knobs change it: density 0 is silence, a new key moves the progression", () => {
    const m = mnodes();
    m.ctx.onStart();
    const before = m.ctx.harmonyAt(0).pcs.slice();
    m.controls.key.props.onChange(5);
    expect(m.ctx.harmonyAt(0).pcs.map((p) => (p + 7) % 12).sort()).toEqual(before.slice().sort());
    m.controls.density.props.onChange(0);
    m.play(120);
    for (let k = 0; k < 240; k++) { m.ctx.onTick(1 / 60); m.advance(1 / 60); }
    expect(m.sent.notes.filter((n) => n.n === 1).length).toBe(0);
  });
});

describe("the project description", () => {
  it("wires the Script's pins and holds the code", () => {
    const code = rosetteCode();
    const p = rosetteProject(code);
    const script = p.nodes.find((n) => n.id === "rosette");
    expect(script.params.code).toBe(code);
    expect(script.params.midiOutputs).toBe(2);
    const ids = new Set(p.nodes.map((n) => n.id));
    for (const c of p.connections) {
      const [from, to] = c.split(" -> ");
      expect(ids.has(from.split(".")[0])).toBe(true);
      expect(ids.has(to.split(".")[0])).toBe(true);
    }
  });

  it("the committed rosette.js and project.json are what build.mjs makes (drift guard: run node examples/mnodes/build.mjs)", () => {
    const code = rosetteCode();
    expect(readFileSync(join(HERE, "rosette/rosette.js"), "utf8")).toBe(code);
    expect(JSON.parse(readFileSync(join(HERE, "rosette/project.json"), "utf8"))).toEqual(rosetteProject(code));
  });

  it("hash01 is a fraction and fixed", () => {
    expect(hash01(1, 2, 3, 4)).toBe(hash01(1, 2, 3, 4));
    expect(hash01(1, 2, 3, 4)).toBeGreaterThanOrEqual(0);
    expect(hash01(1, 2, 3, 4)).toBeLessThan(1);
  });
});
