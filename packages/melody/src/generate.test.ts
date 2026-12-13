import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, createPreferenceModel, effectiveWeights, lineAndChords, arrange } from "@enkerli/arrange";
import { intervalsAbove, mod12 } from "@enkerli/theory";
import {
  generateMelody, melodyVersions, learnMelodyChoice, learnFromExample, melodyFeatures, defaultMelodyWeights, lineHabits, pickDevelopment,
} from "./index.js";

const EIGHT = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
const FOUR = framesFromLeadsheet("Cm7 | F7 | Bbmaj7 | Bbmaj7");

describe("generateMelody", () => {
  for (const [name, f] of [["eight bars", EIGHT], ["four bars", FOUR]] as const) {
    it(`${name}: in range, in order, filling the progression, landing on the last chord's root or third`, () => {
      const m = generateMelody(f, { seed: 3 });
      expect(m.notes.length).toBeGreaterThan(4);
      for (const n of m.notes) {
        expect(n.pitch).toBeGreaterThanOrEqual(62);
        expect(n.pitch).toBeLessThanOrEqual(79);
      }
      for (let i = 1; i < m.notes.length; i++) {
        const a = m.notes[i - 1]!, b = m.notes[i]!;
        expect(b.startTick).toBeGreaterThan(a.startTick);
        expect(a.startTick + a.durationTicks).toBeLessThanOrEqual(b.startTick);
      }
      const last = m.notes[m.notes.length - 1]!;
      expect(last.startTick + last.durationTicks).toBe(f[f.length - 1]!.end);
      const c = f[f.length - 1]!.chord;
      expect([0, 3, 4]).toContain(mod12(last.pitch - c.rootPc));
    });
  }
  it("puts mostly chord tones on downbeats", () => {
    const m = generateMelody(EIGHT, { seed: 5 });
    const down = m.notes.filter((n) => n.startTick % 1920 === 0);
    const ok = down.filter((n) => {
      const c = EIGHT.find((x) => n.startTick >= x.start && n.startTick < x.end)!.chord;
      return intervalsAbove(c.rootPc, c.pcs).includes(mod12(n.pitch - c.rootPc));
    });
    expect(ok.length / down.length).toBeGreaterThanOrEqual(0.75);
  });
  it("is deterministic for a seed, and another seed gives another line", () => {
    const a = generateMelody(EIGHT, { seed: 9 }).notes;
    expect(generateMelody(EIGHT, { seed: 9 }).notes).toEqual(a);
    expect(generateMelody(EIGHT, { seed: 10 }).notes).not.toEqual(a);
  });
  it("feeds the arranger directly", () => {
    const m = generateMelody(EIGHT, { seed: 2 });
    const r = arrange(m.notes, EIGHT);
    expect(r.trace.notes.map((t) => t.lead)).toEqual(m.notes.map((n) => n.pitch));
  });
});

describe("versions and learning", () => {
  it("gives distinct versions", () => {
    const vs = melodyVersions(EIGHT, { count: 3, seed: 2 });
    expect(vs.length).toBe(3);
    expect(new Set(vs.map((v) => JSON.stringify(v.melody.notes))).size).toBe(3);
  });
  it("a listener who always picks the busiest version gets busier lines", () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const mean = (w?: Record<string, number>) =>
      seeds.reduce((s, seed) => s + generateMelody(EIGHT, { seed, ...(w && { weights: w }) }).notes.length, 0) / seeds.length;
    let model = createPreferenceModel("melody");
    const start = mean();
    for (let round = 0; round < 15; round++) {
      const vs = melodyVersions(EIGHT, { count: 3, seed: round + 1, weights: effectiveWeights(model, defaultMelodyWeights()) });
      let pick = vs[0]!;
      for (const v of vs) if (v.melody.notes.length > pick.melody.notes.length) pick = v;
      model = learnMelodyChoice(model, vs, pick.index);
    }
    const end = mean(effectiveWeights(model, defaultMelodyWeights()));
    expect(end).toBeGreaterThan(start);
  });
  it("learns from an example line: its features get cheaper", () => {
    // A line that leaps a lot (fourths and fifths, no gap fill).
    const ex = [62, 67, 72, 65, 70, 74, 67, 72].map((p, i) => ({ pitch: p, startTick: i * 960, durationTicks: 960 }));
    const f = framesFromLeadsheet("Dm7 | G7 | Cmaj7 | Cmaj7");
    let model = createPreferenceModel("melody");
    const before = effectiveWeights(model, defaultMelodyWeights()).leaps!;
    for (let i = 0; i < 5; i++) model = learnFromExample(model, ex, f, { seed: i + 1 });
    expect(effectiveWeights(model, defaultMelodyWeights()).leaps!).toBeLessThan(before);
  });
});

describe("reading material from elsewhere", () => {
  it("splits a tune from its accompaniment and detects the chords", () => {
    const notes = [
      // melody
      { pitch: 76, startTick: 0, durationTicks: 960 }, { pitch: 77, startTick: 960, durationTicks: 960 },
      { pitch: 79, startTick: 1920, durationTicks: 1920 },
      // C major then F major under it
      ...[48, 52, 55].map((p) => ({ pitch: p, startTick: 0, durationTicks: 1920 })),
      ...[53, 57, 60].map((p) => ({ pitch: p, startTick: 1920, durationTicks: 1920 })),
    ];
    const { line, frames } = lineAndChords(notes);
    expect(line.map((n) => n.pitch)).toEqual([76, 77, 79]);
    expect(frames!.map((f) => f.chord.rootPc)).toEqual([0, 5]);
    expect(Object.keys(melodyFeatures(line, frames!)).some((k) => k.startsWith("cadence@"))).toBe(true);
  });
});

describe("rhythm: figures", () => {
  const lines = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => generateMelody(EIGHT, { seed, rhythm: "figures" }));
  it("keeps the line in order, without overlaps, filling the progression and landing", () => {
    for (const m of lines) {
      for (let i = 1; i < m.notes.length; i++) {
        const a = m.notes[i - 1]!, b = m.notes[i]!;
        expect(b.startTick).toBeGreaterThan(a.startTick);
        expect(a.durationTicks).toBeGreaterThan(0);
        expect(a.startTick + a.durationTicks).toBeLessThanOrEqual(b.startTick);
      }
      const last = m.notes[m.notes.length - 1]!;
      expect(last.startTick + last.durationTicks).toBe(EIGHT[EIGHT.length - 1]!.end);
      const c = EIGHT[EIGHT.length - 1]!.chord;
      expect([0, 3, 4]).toContain(mod12(last.pitch - c.rootPc));
    }
  });
  it("writes triplets, sixteenths and syncopations, all on a 12-per-beat grid", () => {
    const at = lines.flatMap((m) => m.notes.map((n) => n.startTick % 480));
    for (const t of at) expect(t % 40).toBe(0);
    expect(at.some((t) => t === 160 || t === 320)).toBe(true); // triplets
    expect(at.some((t) => t === 120 || t === 360)).toBe(true); // sixteenths
    // An anticipation: an offbeat eighth before a bar line, held across it.
    expect(lines.some((m) => m.notes.some((n) => n.startTick % 1920 === 1680 && n.startTick + n.durationTicks > Math.ceil((n.startTick + 1) / 1920) * 1920))).toBe(true);
  });
  it("the eighths style is what the generator always wrote: eighth-note onsets only", () => {
    const m = generateMelody(EIGHT, { seed: 3 });
    for (const n of m.notes) expect(n.startTick % 240).toBe(0);
    expect(m.cell.grid).toBe(12);
  });
  it("an anticipation takes the next bar's chord", () => {
    let checked = 0;
    for (const m of lines) for (const n of m.notes) {
      const line = Math.ceil((n.startTick + 1) / 1920) * 1920;
      if (n.startTick % 1920 !== 1680 || n.startTick + n.durationTicks <= line || line >= 15360) continue;
      const c = EIGHT.find((x) => line >= x.start && line < x.end)!.chord;
      expect(intervalsAbove(c.rootPc, c.pcs)).toContain(mod12(n.pitch - c.rootPc));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
  it("the arranger voices every note, tuplets included", () => {
    for (const m of lines.slice(0, 4)) {
      const r = arrange(m.notes, EIGHT);
      expect(r.trace.notes.map((t) => t.tick)).toEqual(m.notes.map((n) => n.startTick));
      for (const p of r.parts) for (const n of p.notes) expect(m.notes.some((x) => x.startTick === n.startTick)).toBe(true);
    }
  });
});

describe("line habits (variety)", () => {
  const RANGE: [number, number] = [62, 79];
  // A small seeded stream, so the test doesn't lean on the generator's own.
  const stream = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
  const turns = (pitches: number[]) => {
    const dirs = pitches.slice(1).map((p, i) => Math.sign(p - pitches[i]!)).filter((d) => d !== 0);
    let zig = 0, grams = 0;
    for (let i = 0; i + 3 < dirs.length; i++, grams++) if (dirs[i] !== dirs[i + 1] && dirs[i + 1] !== dirs[i + 2] && dirs[i + 2] !== dirs[i + 3]) zig++;
    return zig / Math.max(1, grams);
  };

  it("variety 0 gives the old recipe and the whole range", () => {
    const h = lineHabits(stream(1), RANGE, 0);
    expect(h.window).toEqual(RANGE);
    expect(h.fill).toBeCloseTo(0.8);
    expect(h.momentum).toBeCloseTo(0.5);
    expect(h.start).toBeCloseTo(0.4);
    expect(h.repeat).toBe(0);
  });

  it("with habits, lines repeat notes more often, as tunes do", () => {
    const share = (variety: number) => {
      let rep = 0, moves = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const ps = generateMelody(EIGHT, { seed, tries: 1, variety }).notes.map((n) => n.pitch);
        for (let i = 1; i < ps.length; i++, moves++) if (ps[i] === ps[i - 1]) rep++;
      }
      return rep / moves;
    };
    expect(share(1)).toBeGreaterThan(share(0) + 0.08);
  });

  it("habits stay in their ranges, and the window inside the range", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const h = lineHabits(stream(seed), RANGE);
      for (const x of [h.fill, h.momentum, h.stepwise, h.start, h.contrast]) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(1);
      }
      expect(h.contrast).toBeGreaterThan(h.start);
      expect(h.repeat).toBeGreaterThanOrEqual(0);
      expect(h.repeat).toBeLessThanOrEqual(0.4);
      expect(h.window[0]).toBeGreaterThanOrEqual(RANGE[0]);
      expect(h.window[1]).toBeLessThanOrEqual(RANGE[1]);
      expect(h.window[1] - h.window[0]).toBeGreaterThanOrEqual(5);
    }
  });

  it("variety 0 writes the lines the generator wrote before habits (frozen 2026-12-13)", () => {
    const one = (seed: number) => generateMelody(EIGHT, { seed, tries: 1, variety: 0 }).notes;
    expect(one(1).map((n) => n.pitch)).toEqual([69, 67, 64, 62, 65, 64, 72, 76, 69, 67, 67, 69, 69, 67, 64, 62, 71, 72, 72, 76, 69, 67, 67, 72]);
    expect(one(2).map((n) => n.pitch)).toEqual([69, 72, 72, 74, 77, 72, 75, 76, 69, 72, 72, 71, 67, 72, 74, 72]);
    expect(one(2).map((n) => n.startTick)).toEqual([0, 720, 960, 1920, 2640, 3840, 5040, 5760, 7680, 8400, 8640, 9600, 10320, 11520, 12720, 13440]);
    expect(generateMelody(EIGHT, { seed: 1, tries: 1, variety: 0 }).habits).toBeUndefined();
  });

  it("with habits, lines turn at every note less often and spread their ranges wider", () => {
    const lines = (variety: number) => Array.from({ length: 60 }, (_, i) => generateMelody(EIGHT, { seed: i + 1, tries: 1, variety }).notes.map((n) => n.pitch));
    const span = (ps: number[]) => Math.max(...ps) - Math.min(...ps);
    const sd = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const [old, now] = [lines(0), lines(1)];
    expect(mean(now.map(turns))).toBeLessThan(mean(old.map(turns)));
    expect(sd(now.map(span))).toBeGreaterThan(sd(old.map(span)));
  });

  it("a line in a narrow window spans less than one in a wide window", () => {
    const narrow: number[] = [], wide: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const m = generateMelody(EIGHT, { seed, tries: 1 });
      const [a, b] = m.habits!.window, ps = m.notes.map((n) => n.pitch), span = Math.max(...ps) - Math.min(...ps);
      if (b - a <= 7) narrow.push(span);
      else if (b - a >= 14) wide.push(span);
    }
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    expect(narrow.length).toBeGreaterThan(20);
    expect(wide.length).toBeGreaterThan(20);
    expect(mean(wide) - mean(narrow)).toBeGreaterThan(3);
  });
});

describe("a second idea (development)", () => {
  const stream = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };

  it("variety 0 always echoes; variety 1 mostly brings a second idea", () => {
    const r = stream(7);
    for (let i = 0; i < 50; i++) expect(pickDevelopment(r, 0)).toBe("echo");
    const counts: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) { const d = pickDevelopment(r, 1); counts[d] = (counts[d] ?? 0) + 1; }
    for (const d of ["echo", "answer", "invert", "retime"]) expect(counts[d]).toBeGreaterThan(200);
    expect(counts.echo!).toBeLessThan(600);
  });

  it("every development keeps the line in range, in order and filling the progression", () => {
    const seen = new Set<string>();
    for (const f of [EIGHT, FOUR]) for (const rhythm of ["eighths", "figures"] as const) for (let seed = 1; seed <= 60; seed++) {
      const m = generateMelody(f, { seed, tries: 1, rhythm });
      seen.add(m.development!);
      if (m.development !== "echo") expect(m.answer).toBeDefined();
      for (let i = 0; i < m.notes.length; i++) {
        const n = m.notes[i]!;
        expect(n.pitch).toBeGreaterThanOrEqual(62);
        expect(n.pitch).toBeLessThanOrEqual(79);
        if (i) expect(m.notes[i - 1]!.startTick + m.notes[i - 1]!.durationTicks).toBeLessThanOrEqual(n.startTick);
      }
      const last = m.notes[m.notes.length - 1]!;
      expect(last.startTick + last.durationTicks).toBe(f[f.length - 1]!.end);
    }
    expect([...seen].sort()).toEqual(["answer", "echo", "invert", "retime"]);
  });

  it("an answer or a retimed bar takes the second idea's rhythm", () => {
    const barTicks = 4 * 480, slotTicks = 480 / 12;
    let checked = 0;
    for (let seed = 1; seed <= 80 && checked < 5; seed++) {
      const m = generateMelody(EIGHT, { seed, tries: 1 });
      if ((m.development !== "answer" && m.development !== "retime") || m.roles[0] !== "a") continue;
      const bar2 = m.notes.filter((n) => n.startTick >= barTicks && n.startTick < 2 * barTicks).map((n) => n.startTick - barTicks);
      expect(bar2.every((t) => m.answer!.onsets.includes(t / slotTicks))).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
