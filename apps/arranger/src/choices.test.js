import { describe, expect, it } from "vitest";
import { checkChoice, unwrapChoiceLog } from "@enkerli/learner";
import { optionsOf, pickContext, pickItem, STAGE_DIMENSION } from "./choices.js";

const AT = "2026-12-13T04:00:00.000Z";
const chordVersions = [
  { index: 0, lean: "the current taste", suggestion: { leadsheet: "Dm7 | G7 | Cmaj7", features: { motion: 3.5, colour: 1 } } },
  { index: 1, lean: "more colour", suggestion: { leadsheet: "Dm9 | G13 | Cmaj9", features: { motion: 3.25, colour: 4 } } },
];
const arrangeVersions = [
  { index: 0, lean: "the current taste", result: { features: { leaps: 2 } } },
  { index: 1, lean: "leaning toward wider", result: { features: { leaps: 5, bad: Number.NaN } } },
  { index: 2, lean: "the current taste", result: { features: {} } },
];

describe("Consort picks as choice records", () => {
  it("names chords by the chords, and keeps the features as traits", () => {
    const o = optionsOf("chords", chordVersions);
    expect(o.map((x) => x.id)).toEqual(["Dm7 | G7 | Cmaj7", "Dm9 | G13 | Cmaj9"]);
    expect(o[1].traits).toEqual({ motion: 3.25, colour: 4 });
  });

  it("keeps two versions with the same lean apart, and drops what isn't a number", () => {
    const o = optionsOf("arrangement", arrangeVersions);
    expect(o.map((x) => x.id)).toEqual(["1, the current taste", "leaning toward wider", "3, the current taste"]);
    expect(o[1].traits).toEqual({ leaps: 5 });
    expect(o[2].traits).toBeUndefined();
  });

  it("builds a context from what the page knows", () => {
    expect(pickContext({
      tune: { title: "Morning reel", time: { beats: 6, beatType: 8 } }, batch: "2026-12-13 04:00",
      tonicPc: 2, mode: "minor", sectionId: "sax-soli", language: "modal", lines: true,
    })).toEqual({
      idea: "Morning reel", take: "2026-12-13 04:00", key: { tonic: 2, mode: "minor" }, meter: "6/8",
      sound: "consort:sax-soli", tags: ["modal", "counterpoint"],
    });
    expect(pickContext({ source: "your line (take.mid)", beatsPerBar: 3 })).toEqual({ idea: "your line (take.mid)", meter: "3/4" });
    expect(pickContext()).toEqual({});
  });

  it("makes one local-only choice-log item per pick", () => {
    const r = pickItem("chords", chordVersions, 1, { idea: "Morning reel" }, AT);
    expect(r.item.kind).toBe("choice-log");
    expect(r.item.app).toBe("consort");
    expect(r.item.facets.localOnly).toBe(true);
    expect(r.item.provenance.license).toBe("NOASSERTION");
    expect(r.item.title).toBe("Chords B picked for Morning reel");
    expect(r.file).toMatch(/^chords-b-picked-for-morning-reel-[A-Za-z0-9]{8}\.json$/);
    const log = unwrapChoiceLog(JSON.parse(r.text));
    expect(log.idea).toBe("Morning reel");
    expect(log.choices).toHaveLength(1);
    const c = log.choices[0];
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({ at: AT, app: "consort", dimension: "progression", kept: "Dm9 | G13 | Cmaj9", signal: "pick" });
    expect(c.offered).toHaveLength(2);
  });

  it("each stage decides its own dimension", () => {
    expect(STAGE_DIMENSION).toEqual({ chords: "progression", melody: "melody", arrangement: "voicing" });
    const m = pickItem("melody", [{ lean: "the current taste", melody: { features: { steps: 1 } } }, { lean: "AABA, a different taste", melody: { features: { steps: 0 } } }], 0, {}, AT);
    expect(m.item.title).toBe("Melody A picked");
    expect(unwrapChoiceLog(m.item).choices[0]).toMatchObject({ dimension: "melody", kept: "the current taste" });
    expect(checkChoice(unwrapChoiceLog(m.item).choices[0])).toEqual([]);
  });

  it("makes nothing when there was no choice to make", () => {
    expect(pickItem("chords", chordVersions.slice(0, 1), 0)).toBeNull();
    expect(pickItem("chords", chordVersions, 5)).toBeNull();
    expect(pickItem("elsewhere", chordVersions, 0)).toBeNull();
  });
});
