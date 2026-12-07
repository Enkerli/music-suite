import { describe, expect, it } from "vitest";
import { readSmfNotes } from "@enkerli/midi";
import { minorNinths, isDominantFlat9, crowding } from "@enkerli/theory";
import { arrange, arrangementSmf, framesFromLeadsheet, chordFor, monophonic, SAX_SOLI, type MelodyNote } from "./index.js";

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

// The spec's three test phrases (docs/ARRANGE.md §13).
const A = { chords: "Cm7 | F7 | Bbmaj7", mel: line([["Eb5", 1], ["D5", 1], ["C5", 1], ["Bb4", 1], ["A4", 1], ["C5", 1], ["Eb5", 1], ["E5", 1], ["F5", 4]]) };
const B = { chords: "Gm7 | C7 | Fmaj7", mel: line([["D4", 1], ["C4", 1], ["Bb3", 1], ["A3", 1], ["G3", 2], ["Bb3", 2], ["A3", 4]]) };
const C = { chords: "Bb6 | Eb7", mel: line([["Bb4", 0.5], ["C5", 0.5], ["D5", 0.5], ["Db5", 0.5], ["D5", 0.5], ["F5", 0.5], ["G5", 0.5], ["Gb5", 0.5], ["G5", 2], ["Eb5", 2]]) };

describe("arrange: rules every result keeps", () => {
  for (const [name, ph] of Object.entries({ A, B, C })) {
    it(`phrase ${name}: lead on top, parts in range and in order, no stray minor ninths`, () => {
      const frames = framesFromLeadsheet(ph.chords);
      const r = arrange(ph.mel, frames);
      expect(r.trace.notes.map((t) => t.notes[0])).toEqual(ph.mel.map((n) => n.pitch));
      for (const t of r.trace.notes) {
        const sounding = t.notes.filter((x): x is number => x !== null);
        for (let i = 1; i < sounding.length; i++) expect(sounding[i]!).toBeLessThanOrEqual(sounding[i - 1]!);
        t.notes.forEach((n, i) => {
          if (n === null) return;
          expect(n).toBeGreaterThanOrEqual(SAX_SOLI[i]!.range[0]);
          expect(n).toBeLessThanOrEqual(SAX_SOLI[i]!.range[1]);
        });
        const chord = frames.find((f) => f.chord.symbol === t.chord)?.chord;
        for (const [lo, hi] of minorNinths(sounding))
          expect(chord && isDominantFlat9(chord.rootPc, chord.pcs, lo, hi) || t.technique.startsWith("approach")).toBeTruthy();
      }
    });
  }
});

describe("arrange: the test phrases", () => {
  it("A: the chromatic E5 gets an approach technique; the long last note opens up", () => {
    const r = arrange(A.mel, framesFromLeadsheet(A.chords));
    const e5 = r.trace.notes[7]!;
    expect(e5.category).toBe("approach");
    expect(e5.technique.startsWith("approach-")).toBe(true);
    expect(["five", "spread", "drop24", "quartal"]).toContain(r.trace.notes[8]!.technique);
  });
  it("A: D5 over Cm7 is a tension, voiced as one", () => {
    const r = arrange(A.mel, framesFromLeadsheet(A.chords));
    expect(r.trace.notes[1]!.category).toBe("tension");
  });
  it("B: the low lead thins the section, and it crowds less than a full close voicing would", () => {
    const r = arrange(B.mel, framesFromLeadsheet(B.chords));
    expect(r.trace.summary.restingPartNotes).toBeGreaterThan(0);
    const last = r.trace.notes[6]!.notes.filter((x): x is number => x !== null);
    expect(crowding(last).cost).toBeLessThan(crowding([57, 53, 52, 48, 41]).cost);
  });
  it("C: chromatic passing notes become diminished or chromatic approach chords", () => {
    const r = arrange(C.mel, framesFromLeadsheet(C.chords));
    for (const i of [3, 7]) expect(r.trace.notes[i]!.technique).toMatch(/^approach-/);
  });
  it("every choice has a runner-up and a reason", () => {
    const r = arrange(A.mel, framesFromLeadsheet(A.chords));
    for (const t of r.trace.notes) {
      expect(t.runnerUp).toBeDefined();
      expect(t.runnerUp!.margin).toBeGreaterThanOrEqual(0);
      expect(t.runnerUp!.decidedBy.length).toBeGreaterThan(0);
    }
  });
});

describe("arrange: behaviour", () => {
  it("is deterministic", () => {
    const f = framesFromLeadsheet(A.chords);
    expect(arrange(A.mel, f).trace).toEqual(arrange(A.mel, f).trace);
  });
  it("weights steer it: making drop 2 expensive removes it", () => {
    const f = framesFromLeadsheet(A.chords);
    const w: Record<string, number> = {};
    for (const b of ["short", "mid", "long"]) w[`tech:drop2@${b}`] = 50;
    const r = arrange(A.mel, f, { weights: w });
    expect(r.trace.notes.some((t) => t.technique === "drop2")).toBe(false);
  });
  it("an anticipation takes the next chord", () => {
    const frames = framesFromLeadsheet("C | F");
    // A (a chord tone of F, not of C) on the last eighth of bar 1, held into bar 2.
    const note = { pitch: m("A4"), startTick: 1680, durationTicks: 720 };
    expect(chordFor(note, frames, 480).symbol).toBe(frames[1]!.chord.symbol);
  });
  it("a note past the last frame keeps the last chord, and anticipates nothing", () => {
    const frames = framesFromLeadsheet("C | A7 | F");   // bars 0-2: 0-1920, 1920-3840, 3840-5760
    // E4: a member of A7 (the second frame), not of F. Once taken for an anticipation of it.
    const late = { pitch: m("E4"), startTick: 6720, durationTicks: 960 };
    expect(chordFor(late, frames, 480).symbol).toBe(frames[2]!.chord.symbol);
    // Starting on the last frame's very end: the last chord too.
    expect(chordFor({ ...late, startTick: 5760 }, frames, 480).symbol).toBe(frames[2]!.chord.symbol);
    // A note before the first frame takes the first.
    const shifted = frames.map((f) => ({ ...f, start: f.start + 960, end: f.end + 960 }));
    expect(chordFor({ pitch: m("G4"), startTick: 0, durationTicks: 480 }, shifted, 480).symbol).toBe(frames[0]!.chord.symbol);
  });
  it("monophonic keeps the top note and cuts overlaps", () => {
    const l = monophonic([
      { pitch: 60, startTick: 0, durationTicks: 960 }, { pitch: 64, startTick: 0, durationTicks: 960 },
      { pitch: 62, startTick: 480, durationTicks: 480 },
    ]);
    expect(l).toEqual([{ pitch: 64, startTick: 0, durationTicks: 480 }, { pitch: 62, startTick: 480, durationTicks: 480 }]);
  });
  it("writes one named track per part, with every note", () => {
    const f = framesFromLeadsheet(A.chords);
    const r = arrange(A.mel, f);
    const bytes = arrangementSmf(r, f);
    expect(bytes[11]).toBe(SAX_SOLI.length + 1);
    const total = r.parts.reduce((s, p) => s + p.notes.length, 0);
    expect(readSmfNotes(bytes).notes.length).toBe(total);
  });
});

describe("frames from chord symbols at exact positions (a lead sheet read from MusicXML)", () => {
  it("holds each chord until the next, reaches back to 0 and on to the end, and lets N.C. keep the chord before", async () => {
    const { framesFromChordTimes } = await import("./index.js");
    const f = framesFromChordTimes([
      { tick: 480, symbol: "F" }, { tick: 1440, symbol: null }, { tick: 2400, symbol: "F" },
      { tick: 2880, symbol: "C7" }, { tick: 3360, symbol: "not a chord" },
    ], 4320);
    expect(f.map((x) => [x.start, x.end, x.chord.symbol])).toEqual([[0, 2880, "F"], [2880, 4320, "C7"]]);
    expect(f[1]!.chord.pcs.sort((a, b) => a - b)).toEqual([0, 4, 7, 10]);
  });
});

describe("arrange: the baritone sax on the root (§14)", () => {
  // A longer line too, with tensions on long notes (where the five-note voicing is chosen) and approach notes.
  const D = { chords: "Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | C6", mel: line([["F5", 1], ["E5", 1], ["D5", 1], ["C5", 1], ["B4", 2], ["A4", 2],
    ["E5", 4], ["G5", 2], ["Bb4", 1], ["Db5", 1], ["A4", 3], ["E5", 1], ["F5", 2], ["Ab4", 2], ["A4", 4]]) };
  for (const [name, ph] of Object.entries({ A, B, C, D })) {
    it(`phrase ${name}: every candidate puts the baritone on the root of the chord the saxes play, or rests it`, () => {
      const frames = framesFromLeadsheet(ph.chords);
      const r = arrange(ph.mel, frames);
      const mel = monophonic(ph.mel);
      let checked = 0;
      r.candidates.forEach((cands, i) => {
        const chord = chordFor(mel[i]!, frames, 480);
        const next = mel[i + 1] ? { lead: mel[i + 1]!.pitch, chord: chordFor(mel[i + 1]!, frames, 480) } : undefined;
        for (const c of cands) {
          const bari = c.notes[c.notes.length - 1];
          if (bari === null || bari === undefined || c.technique === "unison") continue;
          // The chord the saxes play: the lead sheet's, or for an approach the passing chord (the next chord's
          // dominant, or the next voicing moved by the lead's half step).
          const root = c.technique === "approach-dominant" ? next!.chord.rootPc + 7
            : c.technique === "approach-chromatic" ? next!.chord.rootPc + (mel[i]!.pitch - next!.lead)
            : chord.rootPc;
          expect(((bari - root) % 12 + 12) % 12, `${name} note ${i} ${c.technique} ${c.notes.join(" ")}`).toBe(0);
          checked++;
        }
      });
      expect(checked).toBeGreaterThan(mel.length);
    });
  }

  it("the five-note voicing keeps five different notes when the lead isn't the root", () => {
    const r = arrange(line([["E5", 4]]), framesFromLeadsheet("Cmaj7"));
    const five = r.candidates[0]!.find((c) => c.technique === "five");
    expect(five).toBeDefined();
    expect(new Set(five!.notes.map((n) => n! % 12)).size).toBe(5);
    expect(five!.notes[4]! % 12).toBe(0);
  });
});
