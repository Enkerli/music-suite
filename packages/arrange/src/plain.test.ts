import { describe, expect, it } from "vitest";
import { arrange, framesFromLeadsheet, categorize, SAX_SOLI, type MelodyNote } from "./index.js";

// Plain harmony, the trad profile (docs/ARRANGING_SPEC.md §3.4).
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const m = (s: string) => NAMES[s[0]!]! + 12 * (Number(s.slice(1)) + 1);
const line = (ps: string[], beats = 1, tpb = 480): MelodyNote[] =>
  ps.map((p, i) => ({ pitch: m(p), startTick: i * beats * tpb, durationTicks: beats * tpb }));

// A reel-like run over plain triads: chord tones on the beats, passing notes between.
const RUN = line(["G5", "A5", "B5", "C6", "D6", "C6", "B5", "A5", "G5", "F5", "E5", "F5", "G5", "A5", "B5", "G5"], 0.5);
const CHORDS = "G | C G | G | D G";
const pcsOf = (n: number) => ((n % 12) + 12) % 12;

describe("plain harmony", () => {
  const frames = framesFromLeadsheet(CHORDS);
  const plain = arrange(RUN, frames, { section: SAX_SOLI, candidates: { plain: true } });
  const jazz = arrange(RUN, frames, { section: SAX_SOLI });
  const outside = (r: typeof plain) => {
    let n = 0, all = 0;
    for (const t of r.trace.notes) {
      const f = frames.find((x) => x.start <= t.tick && t.tick < x.end)!;
      t.notes.forEach((p, i) => { if (i === 0 || p === null) return; all++; if (!f.chord.pcs.map(pcsOf).includes(pcsOf(p))) n++; });
    }
    return n / all;
  };

  it("only the chord's own notes are chord tones", () => {
    const g = frames[0]!.chord;
    expect(categorize(m("A5"), g)).toBe("tension");
    expect(categorize(m("A5"), g, true)).toBe("approach");
    expect(categorize(m("B5"), g, true)).toBe("chord-tone");
  });

  it("keeps a triad a triad: no 6th or 9th added under a chord tone", () => {
    for (const t of plain.trace.notes) {
      if (t.category !== "chord-tone") continue;
      const f = frames.find((x) => x.start <= t.tick && t.tick < x.end)!;
      for (const p of t.notes) if (p !== null) expect(f.chord.pcs.map(pcsOf)).toContain(pcsOf(p));
    }
  });

  it("holds the other parts under a passing note, tied, instead of doubling it", () => {
    const passing = plain.trace.notes.filter((t) => t.category === "approach");
    expect(passing.length).toBeGreaterThan(0);
    expect(passing.some((t) => t.technique === "soli-passing")).toBe(true);
    expect(passing.filter((t) => t.technique === "unison").length).toBe(0);
    // Held notes are tied: the parts under the lead play fewer notes than the lead.
    const lead = plain.parts[0]!.notes.length;
    expect(plain.parts.slice(1).every((p) => p.notes.length < lead)).toBe(true);
  });

  it("puts far fewer of the other parts' notes outside the chord than the jazz soli", () => {
    expect(outside(plain)).toBeLessThan(outside(jazz) / 2);
  });

  it("leaves the default (jazz) arrangement as it was", () => {
    const again = arrange(RUN, frames, { section: SAX_SOLI, candidates: { plain: false } });
    expect(again.trace.notes.map((t) => t.notes.join())).toEqual(jazz.trace.notes.map((t) => t.notes.join()));
  });
});
