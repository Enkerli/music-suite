import { describe, expect, it } from "vitest";
import { compareWords, traceGroups, techWord, metersOf } from "./words.js";

describe("the why in words", () => {
  const shape = (o) => ({ outsideChord: 0.05, resting: 0, withLead: 0.5, held: 0.1, herd: 0.3, ...o });
  it("compares two versions in words, numbers in brackets", () => {
    const w = compareWords({ n: 1, shape: shape({ withLead: 0.57 }), techniques: { close: 9 } }, { n: 2, shape: shape({ withLead: 0.4, resting: 0.2 }), techniques: { drop2: 8, close: 1 } });
    expect(w).toBe("2 moves less with the melody (40% vs 57%), rests more (20% vs 0%), uses drop 2 where 1 uses close.");
    expect(compareWords({ n: 1, shape: shape(), techniques: { close: 3 } }, { n: 3, shape: shape(), techniques: { close: 4 } })).toMatch(/^1 and 3 are close/);
  });
  it("groups the trace by four bars, a sentence first", () => {
    const trace = [1, 1, 2, 3, 5, 6].map((bar, i) => ({ tick: bar, technique: i < 3 ? "close" : i === 3 ? "drop2" : "close", runnerUp: i === 0 ? {} : null }));
    const g = traceGroups(trace, (t) => t);
    expect(g.map((x) => [x.first, x.last, x.rows])).toEqual([[1, 3, [0, 1, 2, 3]], [5, 6, [4, 5]]]);
    expect(g[0].sentence).toBe("Mostly close, with drop 2 once. 1 had a close second.");
    expect(g[1].sentence).toBe("Close throughout.");
  });
  it("names techniques as the page does", () => {
    expect(techWord("drop2")).toBe("drop 2");
    expect(techWord("upper-triad")).toBe("upper-structure triads");
  });
  it("gives four meters, the same order on every card, with a target where a control sets one", () => {
    const m = metersOf(shape(), [], { rests: 0.3 });
    expect(m.map((x) => x.id)).toEqual(["tension", "with", "rests", "smooth"]);
    expect(m[2].target).toBe(0.3);
    expect(metersOf(shape(), null).length).toBe(3);
  });
});

describe("headlines that tell a batch apart", () => {
  it("leads each version with what sets it apart, each lead once", async () => {
    const { batchHeadlines } = await import("./words.js");
    const shape = (withLead, outsideChord) => ({ withLead, outsideChord, resting: 0, held: 0.5 });
    const same = "Jazzy: the parts holding while the tune moves.";
    const h = batchHeadlines([
      { headline: same, shape: shape(0.77, 0.1), meanSemis: 2.0 },
      { headline: same, shape: shape(0.70, 0.1), meanSemis: 2.1 },
      { headline: same, shape: shape(0.55, 0.1), meanSemis: 3.4 },
    ]);
    expect(new Set(h).size).toBe(3);
    expect(h[2]).toMatch(/^(The most independent|Leaps the most)/);
    expect(h[0]).toMatch(/^(Moves most with the tune|The smoothest)/);
    expect(h.every((x) => x.endsWith(same))).toBe(true);
  });
  it("leaves a single version as it is", async () => {
    const { batchHeadlines } = await import("./words.js");
    expect(batchHeadlines([{ headline: "Plain.", shape: { withLead: 1 } }])).toEqual(["Plain."]);
  });
});
