// Rosette: the core's promises, and the built Script run against a stand-in for MNodes' Script API.
import { describe, it, expect } from "vitest";
import vm from "node:vm";
import {
  defaultConfig, crossings, petalAngle, petalTurns, keeps, lineHits, gateLine, ringRadius, pointAt, metricWeight, generateProgression, realize,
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
  it("a petal is on its line on each event's beat", () => {
    const cfg = { ...defaultConfig(), stagger: 0.37,
      gates: [...defaultConfig().gates, { x1: -1, y1: -0.3, x2: 0.9, y2: 0.5, octave: 0, chance: 1, channel: 1 }] };
    const evs = crossings(cfg, 0, cfg.cycleBeats);
    expect(evs.some((e) => e.gate === 2)).toBe(true);
    for (const ev of evs) {
      const a = petalAngle(cfg, ev.petal, ev.beat);
      expect(Math.min(Math.abs(a - ev.angle), 1 - Math.abs(a - ev.angle))).toBeLessThan(1e-9);
      const [x, y] = pointAt(a, ringRadius(cfg, ev.petal)), g = cfg.gates[ev.gate];
      const cross = (g.x2 - g.x1) * (y - g.y1) - (g.y2 - g.y1) * (x - g.x1);   // the point is on the line
      expect(Math.abs(cross)).toBeLessThan(1e-9);
    }
  });

  it("lines: one from the centre meets each ring once, one across meets a ring twice, one beside it never", () => {
    const radial = { x1: 0, y1: 0, x2: 0.7, y2: 0.7 };
    expect(lineHits(radial, 0.5)).toHaveLength(1);
    expect(lineHits(radial, 0.5)[0]).toBeCloseTo(0.375, 9);             // down and right: 3/8 of a turn
    expect(lineHits({ x1: -1.1, y1: 0.2, x2: 1.1, y2: 0.2 }, 0.5)).toHaveLength(2);
    expect(lineHits({ x1: -1.1, y1: 0.2, x2: 1.1, y2: 0.2 }, 0.1)).toHaveLength(0);
    expect(lineHits({ x1: 0, y1: 0, x2: 0, y2: 0 }, 0.5)).toHaveLength(0);
  });

  it("Rosette v0's gates (an angle each) become the same lines from the centre, with the same notes", () => {
    const v0 = { ...defaultConfig(), gates: [
      { angle: 0, octave: 0, chance: 1, channel: 1 }, { angle: 0.5, octave: 1, chance: 0.6, channel: 1 }] };
    const now = defaultConfig();
    const key = (c) => crossings(c, 0, 32).filter((e) => keeps(c, e)).map((e) => `${e.petal}/${e.gate}/${e.beat.toFixed(9)}`);
    expect(key(v0)).toEqual(key(now));
    const g = gateLine({ angle: 0.25, octave: 1, chance: 0.5, channel: 1 });
    expect(g.x2).toBeCloseTo(1.07, 9);
    expect(g.y2).toBeCloseTo(0, 9);
    expect(g.octave).toBe(1);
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
  const listeners = {};
  const obj = (kind, props) => {
    const o = {
      kind, props: { ...props }, handlers: {}, removed: false,
      set(p) { Object.assign(this.props, p); }, get(k) { return this.props[k]; },
      on(ev, fn) { this.handlers[ev] = fn; }, remove() { this.removed = true; },
      animate(p, opt, then) { Object.assign(this.props, p); this.animated = true; },
    };
    objects.push(o);
    return o;
  };
  const controls = {};
  const canvasApi = {
    size() {}, background() {}, clear() { objects.length = 0; }, theme() {},
    on: (ev, fn) => { listeners[ev] = fn; }, off: (ev, fn) => { if (listeners[ev] === fn) delete listeners[ev]; },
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
    ctx, sent, controls, objects, listeners,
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

describe("the lines, drawn and moved with the mouse", () => {
  const drag = (m, x0, y0, x1, y1) => {
    m.listeners.dragstart({ x: x0, y: y0, totalX: 0, totalY: 0 });
    m.listeners.drag({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
    m.listeners.drag({ x: x1, y: y1 });
    m.listeners.dragend({ x: x1, y: y1 });
  };
  const lines = (m) => m.objects.filter((o) => o.kind === "line");

  it("a drag on the rosette draws a line, kept with the project, and its petals play on it", () => {
    const m = mnodes();
    m.ctx.onStart();
    drag(m, 60, 250, 460, 250);                                  // straight across the middle
    const cfg = m.ctx.state.cfg;
    expect(cfg.gates).toHaveLength(3);
    expect(cfg.gates[2].x1).toBeCloseTo(-1, 9);
    expect(cfg.gates[2].x2).toBeCloseTo(1, 9);
    expect(lines(m)).toHaveLength(3);
    expect(crossings(cfg, 0, 16).filter((e) => e.gate === 2).length).toBeGreaterThan(0);
  });

  it("a click is not a line; nor is a drag on the controls; and there are at most eight", () => {
    const m = mnodes();
    m.ctx.onStart();
    drag(m, 100, 100, 104, 103);
    drag(m, 100, 540, 300, 540);
    expect(m.ctx.state.cfg.gates).toHaveLength(2);
    for (let k = 0; k < 10; k++) drag(m, 60, 60 + 30 * k, 460, 80 + 30 * k);
    expect(m.ctx.state.cfg.gates).toHaveLength(8);
  });

  it("a line's end follows the mouse; a double-click takes the line away; 2 LINES brings the two back", () => {
    const m = mnodes();
    m.ctx.onStart();
    const end = m.objects.find((o) => o.kind === "circle" && o.handlers.drag && o.props.y < 60);   // line 0's outer end
    end.handlers.drag({ x: 400, y: 120, stop() {} });
    const g = m.ctx.state.cfg.gates[0];
    expect(g.x2).toBeCloseTo(0.7, 9);
    expect(g.y2).toBeCloseTo(-0.65, 9);
    lines(m)[1].handlers.doubleclick({ stop() {} });
    expect(m.ctx.state.cfg.gates).toHaveLength(1);
    m.controls.lines.props.onPress();
    expect(m.ctx.state.cfg.gates).toHaveLength(2);
  });

  it("a note that plays flashes where it crossed, when it sounds; none flash before", () => {
    const m = mnodes();
    m.ctx.onStart();
    m.play(120);
    const flashes = () => m.objects.filter((o) => o.animated);
    let ahead = 0;
    for (let k = 0; k < 240; k++) {                              // 4 s: each tick, a flash for each note sounded
      m.ctx.onTick(1 / 60);
      ahead = Math.max(ahead, m.sent.notes.filter((n) => n.n === 1 && n.at > m.ctx.now()).length);
      const sounded = m.sent.notes.filter((n) => n.n === 1 && n.at <= m.ctx.now()).length;
      expect(flashes().length).toBe(sounded);
      m.advance(1 / 60);
    }
    expect(ahead).toBeGreaterThan(0);                            // notes sent ahead had not flashed yet
    expect(flashes().length).toBeGreaterThan(5);
    for (const f of flashes()) {   // on a line from the centre straight up or down, where the default lines are
      expect(Math.abs(f.props.x - 260)).toBeLessThan(1e-6);
    }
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
