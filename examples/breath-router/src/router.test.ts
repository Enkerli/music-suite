import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG, PRESETS, bendValue, estimate, flubStats, initialState, input, messages, render, shape, shapeBend, withPreset,
  type RouterConfig,
} from "./router.js";

// Older tests check exact values, so they run with the dequantizer off; its own tests turn it on.
const cfg = (over: Partial<RouterConfig> = {}): RouterConfig => ({
  ...DEFAULT_CONFIG, dequantize: false, ...over,
  destinations: over.destinations ?? [{ kind: "cc7", channel: 1, cc: 2, min: 0, max: 1 }],
});

/** Feed (t, value) CC2 ch1 pairs, rendering as we go; returns the last 7-bit output per frame. */
function run(c: RouterConfig, events: Array<[number, number]>, until: number) {
  const st = initialState();
  const trace: Array<[number, number]> = [];
  for (const [t, v] of events) {
    for (const f of render(st, c, t)) trace.push([f.t, f.bytes[2]!]);
    input(st, c, t, [0xb0, 2, v]);
  }
  for (const f of render(st, c, until)) trace.push([f.t, f.bytes[2]!]);
  // The very first frame (before any input) reports the initial 0; it isn't a release.
  return { st, trace: trace.filter(([t]) => t > events[0]![0]) };
}

describe("shape", () => {
  it("deadzone, curve, ceiling", () => {
    const c = { deadzone: 0.1, curve: 2, ceiling: 1 };
    expect(shape(0.05, c)).toBe(0);
    expect(shape(1, c)).toBe(1);
    expect(shape(0.55, c)).toBeCloseTo(0.25, 6); // halfway after deadzone, squared
    expect(shape(1, { ...c, ceiling: 0.8 })).toBeCloseTo(0.8, 6);
  });
  it("is monotonic", () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const y = shape(i / 100, { deadzone: 0.02, curve: 1.4, ceiling: 1 });
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });
});

describe("dropout filter (the Zefiro's hard-blow glitch)", () => {
  const c = cfg({ curve: 1, deadzone: 0, attackMs: 0, releaseMs: 0, frameMs: 1, dropoutMs: 12 });

  it("ignores 127 → 0 → 70 within 10 ms", () => {
    // Measured shape: 182039.6 ms 127, then 0, then 70 ten ms later.
    const { trace } = run(c, [[0, 127], [100, 0], [110, 70]], 140);
    const during = trace.filter(([t]) => t >= 100 && t < 110).map(([, v]) => v);
    expect(during.every((v) => v === 127 || v === undefined)).toBe(true);
    expect(trace.some(([, v]) => v === 0)).toBe(false);
    expect(trace.at(-1)![1]).toBe(70);
  });

  it("lets a real release through once the window has passed", () => {
    const { trace } = run(c, [[0, 100], [50, 0]], 100);
    const first0 = trace.find(([, v]) => v === 0)!;
    expect(first0[0]).toBeGreaterThanOrEqual(62); // 50 + 12 ms
    expect(first0[0]).toBeLessThanOrEqual(63);
  });

  it("can be switched off", () => {
    const { trace } = run(cfg({ ...c, dropoutMs: 0 }), [[0, 100], [50, 0]], 60);
    expect(trace.find(([, v]) => v === 0)![0]).toBeLessThanOrEqual(51);
  });
});

describe("smoothing", () => {
  it("turns a 7-bit step into many 14-bit values, rising monotonically", () => {
    const c = cfg({ curve: 1, deadzone: 0, attackMs: 4, destinations: [{ kind: "cc14", channel: 1, cc: 2, min: 0, max: 1 }] });
    const st = initialState();
    render(st, c, 0);
    input(st, c, 0, [0xb0, 2, 64]);
    const frames = render(st, c, 30);
    const values = frames.map((f) => (f.bytes[2]! << 7) | f.bytes[5]!);
    expect(values.length).toBeGreaterThan(5);
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThan(values[i - 1]!);
    expect(values.at(-1)!).toBeGreaterThan(8000); // ~64/127 of 16383 = 8256
    expect(frames[0]!.bytes.slice(0, 2)).toEqual([0xb0, 2]);   // MSB first
    expect(frames[0]!.bytes.slice(3, 5)).toEqual([0xb0, 34]);  // then LSB on CC34
  });

  it("only sends when a destination's value changes", () => {
    const c = cfg({ attackMs: 0, releaseMs: 0 });
    const st = initialState();
    input(st, c, 0, [0xb0, 2, 90]);
    expect(render(st, c, 0).length).toBe(1);
    expect(render(st, c, 50).length).toBe(0); // steady: nothing more
  });
});

describe("gate (lip sensor)", () => {
  it("closes and reopens the breath", () => {
    const c = cfg({ gateCc: 1, attackMs: 0, releaseMs: 0, curve: 1, deadzone: 0 });
    const st = initialState();
    input(st, c, 0, [0xb0, 2, 100]);
    expect(render(st, c, 0).at(-1)!.bytes[2]).toBe(100);
    input(st, c, 5, [0xb0, 1, 0]);
    expect(render(st, c, 10).at(-1)!.bytes[2]).toBe(0);
    input(st, c, 15, [0xb0, 1, 127]);
    expect(render(st, c, 20).at(-1)!.bytes[2]).toBe(100);
  });
});

describe("pass-through", () => {
  it("consumes breath and dropped CCs, passes everything else", () => {
    const c = withPreset(cfg(), "diosynth");
    const st = initialState();
    expect(input(st, c, 0, [0xb4, 2, 50])).toEqual([]);          // breath ch5
    expect(input(st, c, 0, [0xb4, 11, 50])).toEqual([]);         // duplicate CC11 dropped
    expect(input(st, c, 0, [0x94, 62, 99])).toEqual([[0x94, 62, 99]]); // note
    expect(input(st, c, 0, [0xe4, 0, 70])).toEqual([[0xe4, 0, 70]]);   // bend
    expect(input(st, c, 0, [0xb0, 2, 50])).toEqual([[0xb0, 2, 50]]);   // CC2 on another channel
    expect(input(st, c, 0, [0xf8])).toEqual([[0xf8]]);                 // clock
  });

  it("accepts a 14-bit source", () => {
    const c = cfg({ source14: true, curve: 1, deadzone: 0, attackMs: 0, releaseMs: 0,
      destinations: [{ kind: "cc14", channel: 1, cc: 2, min: 0, max: 1 }] });
    const st = initialState();
    input(st, c, 0, [0xb0, 2, 64]);
    input(st, c, 0.5, [0xb0, 34, 100]);
    const f = render(st, c, 1).at(-1)!;
    expect((f.bytes[2]! << 7) | f.bytes[5]!).toBe((64 << 7) | 100);
  });
});

describe("destinations", () => {
  it("routes one breath to several targets with their own ranges", () => {
    const c = cfg({
      attackMs: 0, releaseMs: 0, curve: 1, deadzone: 0,
      destinations: [
        { kind: "cc7", channel: 1, cc: 2, min: 0, max: 1 },
        { kind: "cc7", channel: 2, cc: 52, min: 0.25, max: 0.75 }, // e.g. a filter on another CC
        { kind: "pressure", channel: 1, min: 0, max: 1 },
      ],
    });
    const st = initialState();
    input(st, c, 0, [0xb0, 2, 127]);
    const msgs = messages(render(st, c, 0).at(-1)!.bytes);
    expect(msgs).toEqual([[0xb0, 2, 127], [0xb1, 52, 95], [0xd0, 127]]);
  });
});

describe("presets", () => {
  it("are measured starting points", () => {
    expect(PRESETS.zefiro!.gateCc).toBe(1);
    expect(PRESETS.diosynth!.sourceChannel).toBe(5);
    expect(PRESETS.diosynth!.dropCcs).toContain(11);
  });
});

describe("dequantize (stepped controllers)", () => {
  const dq = (on: boolean) => cfg({
    dequantize: on, curve: 1, deadzone: 0, attackMs: 0, releaseMs: 0, frameMs: 3, dropoutMs: 0,
    destinations: [{ kind: "cc14", channel: 1, cc: 2, min: 0, max: 1 }],
  });
  /** A slow crescendo the way the Diosynth sends it: +1 every 40 ms. */
  function slowRamp(c: RouterConfig) {
    const st = initialState();
    const out: Array<[number, number]> = [];
    const take = (until: number) => { for (const f of render(st, c, until)) out.push([f.t, (f.bytes[2]! << 7) | f.bytes[5]!]); };
    for (let i = 0, v = 20; v <= 40; i++, v++) { take(i * 40); input(st, c, i * 40, [0xb0, 2, v]); }
    take(21 * 40);
    return out.filter(([t]) => t > 60 && t < 780);
  }
  /** Longest run of frames with no output change, in ms. */
  function longestPlateau(out: Array<[number, number]>) {
    let worst = 0;
    for (let i = 1; i < out.length; i++) worst = Math.max(worst, out[i]![0] - out[i - 1]![0]);
    return worst;
  }

  it("turns 40 ms steps into a continuous ramp", () => {
    const on = slowRamp(dq(true)), off = slowRamp(dq(false));
    expect(longestPlateau(off)).toBeGreaterThanOrEqual(36);  // the staircase
    expect(longestPlateau(on)).toBeLessThanOrEqual(6);       // a frame or two
    expect(on.length).toBeGreaterThan(off.length * 8);
    for (let i = 1; i < on.length; i++) expect(on[i]![1]).toBeGreaterThanOrEqual(on[i - 1]![1]);
  });

  it("adds no lag: a step lands on the boundary at once", () => {
    const c = dq(true), st = initialState();
    input(st, c, 0, [0xb0, 2, 60]);
    input(st, c, 40, [0xb0, 2, 61]);
    expect(estimate(st, c, 40) * 127).toBeCloseTo(60.5, 1);
  });

  it("never leaves the current step, even when the breath turns round", () => {
    const c = dq(true), st = initialState();
    input(st, c, 0, [0xb0, 2, 50]);
    input(st, c, 40, [0xb0, 2, 51]);
    input(st, c, 80, [0xb0, 2, 50]); // turned round
    for (let t = 80; t < 400; t += 7) {
      const v = estimate(st, c, t) * 127;
      expect(v).toBeGreaterThanOrEqual(49.5 - 1e-6);
      expect(v).toBeLessThanOrEqual(50.5 + 1e-6);
    }
  });

  it("follows the Diosynth's +1/+2 steps without stalling", () => {
    const c = dq(true), st = initialState();
    const vals = [14, 15, 17, 18, 20, 21, 23, 24, 26, 28, 29, 31, 32, 34];
    const out: number[] = [];
    vals.forEach((v, i) => { for (const f of render(st, c, i * 30)) out.push((f.bytes[2]! << 7) | f.bytes[5]!); input(st, c, i * 30, [0xb0, 2, v]); });
    for (const f of render(st, c, vals.length * 30)) out.push((f.bytes[2]! << 7) | f.bytes[5]!);
    const changes = out.slice(10);
    expect(new Set(changes).size).toBeGreaterThan(vals.length * 4);
  });
});

describe("key delay (flubs)", () => {
  // frameMs 1 so emission times are exact (normally they fall on the next frame).
  const kd = (ms: number) => cfg({ keyDelayMs: ms, sourceChannel: 5, frameMs: 1, destinations: [] });
  const on = (n: number, v = 90) => [0x94, n, v];
  const off = (n: number) => [0x94, n, 0];      // the Dio's note-off: note-on velocity 0
  /** Feed events, render a frame every ms, collect what reaches the synth. */
  function play(c: RouterConfig, events: Array<[number, number[]]>, until: number) {
    const st = initialState();
    const sent: Array<[number, number[]]> = [];
    let i = 0;
    for (let t = 0; t <= until; t++) {
      while (i < events.length && events[i]![0] <= t) { for (const m of input(st, c, events[i]![0], events[i]![1])) sent.push([events[i]![0], m]); i++; }
      for (const f of render(st, c, t)) for (const m of messages(f.bytes)) sent.push([f.t, m]);
    }
    return { st, sent };
  }
  const notesOn = (sent: Array<[number, number[]]>) => sent.filter(([, m]) => (m[0]! & 0xf0) === 0x90 && m[2]! > 0).map(([t, m]) => [t, m[1]]);

  it("passes notes straight through when off", () => {
    const { sent } = play(kd(0), [[0, on(60)], [100, on(62)], [104, off(60)]], 120);
    expect(notesOn(sent)).toEqual([[0, 60], [100, 62]]);
  });

  it("never delays the first note of a phrase", () => {
    const { sent } = play(kd(8), [[10, on(60)]], 30);
    expect(notesOn(sent)).toEqual([[10, 60]]);
  });

  it("swallows a note replaced within the delay (the Dio's overlap pattern)", () => {
    // 60 sounding; fingers pass through 62 for 5 ms on the way to 64.
    const { st, sent } = play(kd(8), [[0, on(60)], [100, on(62)], [104, off(60)], [105, on(64)], [109, off(62)]], 140);
    expect(notesOn(sent)).toEqual([[0, 60], [113, 64]]);   // 62 never sounds; 64 after 8 ms
    // legato kept: 60's off comes AFTER 64's on
    const tOff60 = sent.find(([, m]) => m[1] === 60 && m[2] === 0)![0];
    expect(tOff60).toBeGreaterThanOrEqual(113);
    expect(st.suppressed).toBe(1);
  });

  it("keeps the first note when the fingers pass through another and come back (A -> B -> A)", () => {
    const { st, sent } = play(kd(8), [[0, on(60)], [100, on(62)], [104, off(60)], [106, on(60)], [108, off(62)], [300, off(60)]], 320);
    expect(notesOn(sent)).toEqual([[0, 60]]);                              // 62 never sounds, 60 is not struck again
    const offs60 = sent.filter(([, m]) => m[1] === 60 && m[2] === 0).map(([t]) => t);
    expect(offs60).toEqual([300]);                                         // and is not cut short
    expect(st.suppressed).toBe(1);
  });

  it("delays a clean legato change by exactly the delay", () => {
    const { sent } = play(kd(7), [[0, on(60)], [200, on(62)], [205, off(60)]], 230);
    expect(notesOn(sent)).toEqual([[0, 60], [207, 62]]);
  });
});

describe("flub analysis", () => {
  it("finds short legato notes and suggests a key delay", () => {
    const c = cfg({ flubMs: 40, sourceChannel: 5, destinations: [] });
    const st = initialState();
    const seq: Array<[number, number[]]> = [];
    let t = 0;
    // 8 clean notes of 300 ms with a 6–12 ms flub between some of them
    for (let i = 0; i < 8; i++) {
      seq.push([t, [0x94, 60 + i, 90]]);
      if (i % 2) { seq.push([t + 300, [0x94, 90, 90]]); t += 300 + 6 + i; } else t += 300;
    }
    seq.push([t, [0x94, 72, 90]], [t + 300, [0x94, 72, 0]]); // end on a real note, then release
    for (const [tt, m] of seq) input(st, c, tt, m);
    const s = flubStats(st, c);
    expect(s.flubs.length).toBe(4);
    expect(s.flubs.every((f) => f.lenMs < 40 && f.note === 90)).toBe(true);
    expect(s.suggestedKeyDelayMs).toBeGreaterThanOrEqual(10);
    expect(s.suggestedKeyDelayMs).toBeLessThanOrEqual(16);
    // flubs of 7, 9, 11, 13 ms: two under 10 ms, two from 10 to 20
    expect(s.histogram.filter((h) => h.upTo <= 20).map((h) => h.count)).toEqual([2, 2]);
  });
});

describe("two smoothing stages", () => {
  it("turn a jump into an S-curve: slower to start, no overshoot, same destination", () => {
    const one = cfg({ attackMs: 4, releaseMs: 4, frameMs: 1 }), two = cfg({ attackMs: 4, releaseMs: 4, frameMs: 1, smoothOrder: 2 });
    const a = run(one, [[0, 0], [10, 127]], 80), b = run(two, [[0, 0], [10, 127]], 80);
    const at = (tr: Array<[number, number]>, t: number) => tr.filter(([u]) => u <= t).at(-1)?.[1] ?? 0;
    expect(at(b.trace, 12)).toBeLessThan(at(a.trace, 12));      // starts more gently
    expect(Math.max(...b.trace.map(([, v]) => v))).toBe(127);   // gets there, never past
    expect(at(b.trace, 80)).toBe(127);
  });
});

describe("bend", () => {
  const b = (over: Partial<RouterConfig> = {}) => ({ ...DEFAULT_CONFIG, bendOn: true, ...over });
  it("rest point, deadzone, travel and semitones each way", () => {
    const c = b({ bendZero: 0.1, bendDeadzone: 0.2, bendInUp: 0.5, bendInDown: 0.4, bendUpSemis: 2, bendDownSemis: 1 });
    expect(shapeBend(0.1, c)).toBe(0);                  // at rest
    expect(shapeBend(0.15, c)).toBe(0);                 // inside the deadzone (0.05 of 0.5 travel = 10%)
    expect(shapeBend(0.6, c)).toBeCloseTo(2);           // full travel up
    expect(shapeBend(0.9, c)).toBeCloseTo(2);           // past it: clamped
    expect(shapeBend(-0.3, c)).toBeCloseTo(-1);         // full travel down
    expect(shapeBend(0.1 + 0.5 * 0.6, c)).toBeCloseTo(2 * 0.5); // 60% travel: halfway past the deadzone
  });
  it("lip zero, up only; invert swaps the sides", () => {
    const c = b({ bendDownSemis: 0, bendUpSemis: 2, bendDeadzone: 0 });
    expect(shapeBend(-1, c)).toBeCloseTo(0);
    expect(shapeBend(1, c)).toBeCloseTo(2);
    expect(shapeBend(-1, { ...c, bendInvert: true })).toBeCloseTo(2);
  });
  it("semitones to 14-bit for the synth's range", () => {
    expect(bendValue(0, 2)).toBe(8192);
    expect(bendValue(2, 2)).toBe(16383);
    expect(bendValue(-2, 2)).toBe(0);
    expect(bendValue(1, 2)).toBe(8192 + 4096);
    expect(bendValue(1, 48)).toBe(8192 + Math.round(8191 / 48));
  });
  it("consumes incoming bend and sends a smoothed 14-bit bend on its channel", () => {
    const c = b({ bendDeadzone: 0, bendSmoothMs: 2, frameMs: 1, destinations: [] });
    const st = initialState();
    render(st, c, 0);                                                // start the frame clock
    expect(input(st, c, 0, [0xe4, 0, 0x40 + 0x20])).toEqual([]);   // ch 5, half up (raw 12288)
    const frames = render(st, c, 40).flatMap((f) => messages(f.bytes));
    const last = frames.at(-1)!;
    expect(last[0]).toBe(0xe4);
    expect(((last[2]! << 7) | last[1]!) - 8192).toBe(4096);          // 1 st of the synth's 2
    expect(frames.length).toBeGreaterThan(3);                          // it glides there
  });
  it("bend off: incoming bend is dropped and the synth held at the centre", () => {
    const c = b({ bendBlock: true, frameMs: 1, destinations: [] });
    const st = initialState();
    render(st, c, 0);
    expect(input(st, c, 0, [0xe4, 0, 0x7f])).toEqual([]);
    const ms = render(st, c, 20).flatMap((f) => messages(f.bytes));
    expect(ms).toEqual([[0xe4, 0, 64]]);
  });
  it("off: bend passes through untouched", () => {
    const st = initialState();
    expect(input(st, { ...DEFAULT_CONFIG }, 0, [0xe4, 1, 0x50])).toEqual([[0xe4, 1, 0x50]]);
  });
});
