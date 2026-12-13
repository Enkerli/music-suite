import { describe, it, expect } from "vitest";
import table from "@enkerli/proggen/data/transitions.json";
import { unwrapChoiceLog } from "@enkerli/learner";
import { PADS, padsFor, tapDurations, leadsheetFromTaps, choicesFromTaps, choiceLogItem } from "./tapChords.js";
import { parseLeadsheet } from "@enkerli/theory";

const C = { tonic: "C", mode: "major" };
const openers = ["Imaj7", "IIm7", "V7", "VIm7", "IVmaj7", "IIIm7"];

describe("tap to play in ProgGenie: eight chords on offer, taps as choices", () => {
  it("offers the openers at the start, as pads with a bass and voiced notes", () => {
    const pads = padsFor({ table: table.major, key: C, openers });
    expect(pads.map((p) => p.label)).toEqual(openers);
    const I = pads[0];
    expect(I.symbol).toBe("Cmaj7");
    expect(I.bass).toBe(36); // C2
    expect(I.notes.length).toBeGreaterThanOrEqual(3);
  });

  it("offers eight continuations after a chord, voice-led from it, never the chord itself", () => {
    const [ii] = padsFor({ table: table.major, key: C, openers: ["IIm7"] });
    const pads = padsFor({ table: table.major, key: C, last: ii, openers });
    expect(pads).toHaveLength(PADS);
    expect(pads.map((p) => p.label)).not.toContain("IIm7");
    expect(new Set(pads.map((p) => p.id)).size).toBe(PADS);
    // ii → V is the corpus's strongest move out of ii in major.
    expect(pads[0].label).toBe("V7");
  });

  it("lets the taste profile reorder the pads", () => {
    const [ii] = padsFor({ table: table.major, key: C, openers: ["IIm7"] });
    const plain = padsFor({ table: table.major, key: C, last: ii, openers });
    const favourite = plain[plain.length - 1].label;
    const curation = { multipliers: { [`IIm7 → ${favourite}`]: 1e6 } };
    const tasted = padsFor({ table: table.major, key: C, last: ii, openers, curation });
    expect(tasted[0].label).toBe(favourite);
  });

  it("holds each tap until the next, in half bars between 2 and 8 beats; the last gets a bar", () => {
    const beat = 500; // 120 BPM
    const taps = [{ at: 0 }, { at: 4 * beat }, { at: 5 * beat }, { at: 25 * beat }];
    expect(tapDurations(taps, 120)).toEqual([4, 2, 8, 4]);
  });

  it("writes the taps as bar notation the leadsheet reads in its key", () => {
    const taps = [{ label: "IIm7" }, { label: "V7" }, { label: "Imaj7" }, { label: null }];
    const text = leadsheetFromTaps(taps, [2, 2, 8, 4]);
    // ii V in one bar, I held two bars (the second a repeat), and the rest lets I carry on.
    expect(text).toBe("IIm7 V7 | Imaj7 | % | %");
    const prog = parseLeadsheet(text, C);
    expect(prog.sections[0].bars[0].chords.map((c) => c.inputText ?? c.symbol)).toHaveLength(2);
  });

  it("drops rests before the first chord and pads an odd half bar", () => {
    expect(leadsheetFromTaps([{ label: null }, { label: "V7" }], [2, 2])).toBe("V7");
    expect(leadsheetFromTaps([], [])).toBe("");
  });

  it("records each tap as a pick among the pads on offer, and keeps them as a local choice log", () => {
    const taps = [
      { label: "IIm7", offered: ["Imaj7", "IIm7", "V7"], at: Date.UTC(2026, 11, 12, 23, 0) },
      { label: null, offered: ["V7", "IVmaj7"], at: Date.UTC(2026, 11, 12, 23, 0, 2) },
      { label: "V7", offered: ["V7", "IVmaj7"], at: Date.UTC(2026, 11, 12, 23, 0, 4) },
    ];
    const choices = choicesFromTaps(taps, { tonicPc: 0, mode: "major", idea: "Late set", take: "take 2" });
    expect(choices).toHaveLength(3);
    expect(choices[0]).toMatchObject({ app: "proggenie", dimension: "chord", kept: "IIm7", signal: "pick" });
    expect(choices[0].offered.map((o) => o.id)).toEqual(["Imaj7", "IIm7", "V7"]);
    expect(choices[1].kept).toBeNull(); // a rest picks none
    expect(choices[2].context).toMatchObject({ key: { tonic: 0, mode: "major" }, phrase: 1, idea: "Late set", take: "take 2", tags: ["tap to play"] });
    expect(choices[0].at).toBe("2026-12-12T23:00:00.000Z");

    const item = choiceLogItem(choices, { idea: "Late set", take: 2 });
    expect(item.kind).toBe("choice-log");
    expect(item.title).toBe("Late set, take 2");
    expect(item.facets.localOnly).toBe(true);
    expect(item.provenance.license).toBe("NOASSERTION");
    expect(unwrapChoiceLog(item).choices).toHaveLength(3);
  });
});
