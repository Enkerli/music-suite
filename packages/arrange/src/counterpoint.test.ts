import { describe, expect, it } from "vitest";
import { readSmfNotes } from "@enkerli/midi";
import {
  counterpoint, counterVersions, learnCounterChoice, counterpointSmf, defaultCounterWeights, intervalName,
  framesFromLeadsheet, createPreferenceModel, effectiveWeights, type MelodyNote,
} from "./index.js";

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const m = (s: string) => {
  const r = /^([A-G]b?)(-?\d)$/.exec(s)!;
  return NAMES[r[1]!]! + 12 * (Number(r[2]) + 1);
};
const line = (notes: [string, number][], tpb = 480): MelodyNote[] => {
  let t = 0;
  return notes.map(([p, beats]) => {
    const n = { pitch: m(p), startTick: t, durationTicks: beats * tpb };
    t += beats * tpb;
    return n;
  });
};

const CHORDS = "Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7";
const MEL = line([
  ["A4", 1], ["F4", 1], ["D4", 1], ["E4", 1], ["F4", 3], ["G4", 1], ["E4", 2], ["D4", 1], ["C4", 1],
  ["B3", 2], ["E4", 2], ["Db4", 1], ["E4", 1], ["G4", 2], ["F4", 1], ["E4", 1], ["D4", 1], ["A4", 1],
  ["G4", 1], ["F4", 1], ["E4", 1], ["D4", 1], ["B3", 1], ["G3", 1], ["C4", 8],
]);
const frames = framesFromLeadsheet(CHORDS);
const at = (notes: readonly { startTick: number; durationTicks: number; pitch: number }[], t: number) =>
  notes.find((n) => n.startTick <= t && t < n.startTick + n.durationTicks)?.pitch ?? null;

describe("intervalName", () => {
  it("names simple and compound intervals", () => {
    expect(intervalName(0)).toBe("unison");
    expect(intervalName(7)).toBe("P5");
    expect(intervalName(-12)).toBe("octave");
    expect(intervalName(16)).toBe("M3 +8ve");
    expect(intervalName(28)).toBe("M3 +2 8ve");
  });
});

describe("counterpoint: one line below the melody", () => {
  const r = counterpoint(MEL, frames);
  const counter = r.parts[1]!.notes;

  it("is deterministic and stays in its range, under the melody", () => {
    expect(counterpoint(MEL, frames).parts[1]!.notes).toEqual(counter);
    const [lo, hi] = r.parts[1]!.part.range;
    for (const n of counter) {
      expect(n.pitch).toBeGreaterThanOrEqual(lo);
      expect(n.pitch).toBeLessThanOrEqual(hi);
      const mp = at(MEL, n.startTick);
      if (mp !== null) expect(n.pitch).toBeLessThan(mp);
    }
  });

  it("keeps the rules: no parallel fifths or octaves, chord tones on strong beats, no clashes", () => {
    expect(r.features.parallel ?? 0).toBe(0);
    expect(r.features.strongNCT ?? 0).toBe(0);
    expect(r.features.clash ?? 0).toBe(0);
    expect(r.features.unresolved ?? 0).toBe(0);
    // On every downbeat the sounding counter note belongs to the chord or its tensions.
    for (const t of r.trace.notes) expect(["chord tone", "tension", "passing", "neighbour", "suspension"]).toContain(t.technique);
  });

  it("has its own rhythm: it moves while the melody holds", () => {
    const melodyOnsets = new Set(MEL.map((n) => n.startTick));
    const own = counter.filter((n) => !melodyOnsets.has(n.startTick)).length;
    expect(own).toBeGreaterThanOrEqual(3);
    expect(counter.length).toBeLessThan(MEL.length + 4);
  });

  it("ends on the root or the third of the last chord", () => {
    const last = counter[counter.length - 1]!;
    expect([0, 4]).toContain(last.pitch % 12);
  });

  it("explains each note", () => {
    expect(r.trace.notes.length).toBeGreaterThan(5);
    expect(r.trace.notes[1]!.why).toMatch(/under the melody/);
  });
});

describe("counterpoint: a descant, two lines, a busier grid", () => {
  it("a line above stays above", () => {
    const r = counterpoint(MEL, frames, { lines: [{ position: "above" }] });
    for (const n of r.parts[1]!.notes) {
      const mp = at(MEL, n.startTick);
      if (mp !== null) expect(n.pitch).toBeGreaterThan(mp);
    }
    expect(r.features.parallel ?? 0).toBe(0);
  });

  it("two lines: each against the melody and the other, three tracks out", () => {
    const r = counterpoint(MEL, frames, { lines: [{ position: "above" }, { position: "below" }] });
    expect(r.parts.map((p) => p.part.name)).toEqual(["Melody", "Counterline 1", "Counterline 2"]);
    expect(r.features.parallel ?? 0).toBe(0);
    const smf = readSmfNotes(counterpointSmf(r, frames, { bpm: 100 }));
    expect(smf.notes.length).toBe(r.parts.reduce((s, p) => s + p.notes.length, 0));
  });

  it("a half-beat grid gives a busier line", () => {
    const quarter = counterpoint(MEL, frames).parts[1]!.notes.length;
    const eighth = counterpoint(MEL, frames, { grid: 0.5 }).parts[1]!.notes.length;
    expect(eighth).toBeGreaterThan(quarter);
  });

  it("runs fast enough for a page", () => {
    const t0 = Date.now();
    counterpoint(MEL, frames, { lines: [{ position: "above" }, { position: "below" }], grid: 0.5 });
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});

describe("counterpoint: versions and learning", () => {
  it("offers distinct versions", () => {
    const vs = counterVersions(MEL, frames, { count: 3, seed: 2 });
    expect(vs.length).toBeGreaterThanOrEqual(2);
    expect(vs[0]!.lean).toBe("the current taste");
  });

  it("a listener who always picks the busiest line moves the taste toward motion", () => {
    let model = createPreferenceModel("counter");
    const notesOf = (w: Record<string, number>) => counterpoint(MEL, frames, { weights: w }).parts[1]!.notes.length;
    const before = notesOf(defaultCounterWeights());
    for (let seed = 1; seed <= 6; seed++) {
      const vs = counterVersions(MEL, frames, { count: 3, seed, weights: effectiveWeights(model, defaultCounterWeights()) });
      if (vs.length < 2) continue;
      const busiest = vs.reduce((a, b) => (b.result.parts[1]!.notes.length > a.result.parts[1]!.notes.length ? b : a));
      model = learnCounterChoice(model, vs, busiest.index);
    }
    expect(model.choices).toBeGreaterThan(0);
    const after = notesOf(effectiveWeights(model, defaultCounterWeights()));
    expect(after).toBeGreaterThan(before); // 18 notes before, 23 after six picks (2026-12-04)
  });
});

describe("a triplet grid", () => {
  it("writes lines in triplet eighths: every onset on a third of a beat, none overlapping", () => {
    const r = counterpoint(MEL, frames, { grid: 1 / 3, seed: 2 });
    const lines = r.parts.slice(1).flatMap((p) => p.notes);
    expect(lines.length).toBeGreaterThan(8);
    for (const p of r.parts.slice(1)) {
      for (const n of p.notes) { expect(n.startTick % 160).toBe(0); expect(n.durationTicks % 160).toBe(0); }
      for (let i = 1; i < p.notes.length; i++) expect(p.notes[i - 1]!.startTick + p.notes[i - 1]!.durationTicks).toBeLessThanOrEqual(p.notes[i]!.startTick);
    }
    expect(lines.some((n) => n.startTick % 480 !== 0)).toBe(true);
  });
});
