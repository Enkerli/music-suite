// @vitest-environment happy-dom
// Consort's picks as choice records, on the real engines where a version is cheap to make.
import { describe, expect, it, beforeEach } from "vitest";
import table from "@enkerli/proggen/data/transitions.json";
import { chordVersions } from "@enkerli/harmonize";
import { melodyVersions } from "@enkerli/melody";
import { framesFromLeadsheet } from "@enkerli/arrange";
import { checkChoice, unwrapChoiceLog } from "@enkerli/learner";
import { validateEnvelope } from "@enkerli/library";
import {
  consortContext, chordPick, melodyPick, arrangementPick, loadPendingChoices, savePendingChoices, choiceLogItem,
} from "./choices.js";

const AT = "2026-12-13T04:00:00.000Z";
const TPB = 480;
// Ode to Joy's opening, in G: enough for harmonize to offer versions.
const LINE = [71, 71, 72, 74, 74, 72, 71, 69, 67, 67, 69, 71, 71, 69, 69].map((pitch, i) => ({ pitch, startTick: i * TPB, durationTicks: TPB, velocity: 90 }));

describe("Consort's picks as choice records", () => {
  beforeEach(() => localStorage.clear());

  it("a chord pick (harmonize) offers every version as bar notation, with its features as traits", () => {
    const vs = chordVersions(LINE, { table, count: 3, seed: 2, ticksPerBeat: TPB, beatsPerBar: 4 });
    expect(vs.length).toBeGreaterThan(1);
    const c = chordPick(vs, 1, { tonicPc: 7, mode: "major", idea: "Ode to Joy", language: "contemporary" }, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({ app: "consort", dimension: "progression", signal: "pick", kept: vs[1].suggestion.leadsheet, at: AT });
    expect(c.offered).toHaveLength(vs.length);
    expect(Object.keys(c.offered[0].traits ?? {}).length).toBeGreaterThan(0);
    expect(c.context).toMatchObject({ key: { tonic: 7, mode: "major" }, idea: "Ode to Joy" });
    expect(c.context.tags).toEqual(["chords", "harmonize", "contemporary"]);
  });

  it("a melody pick is a line, each version named by its letter, form and lean", () => {
    const frames = framesFromLeadsheet("Cmaj7 | Am7 | Dm7 | G7", { ticksPerBeat: TPB });
    const vs = melodyVersions(frames, { count: 3, seed: 1, ticksPerBeat: TPB });
    expect(vs.length).toBeGreaterThan(1);
    const c = melodyPick(vs, 0, { tonicPc: 0, mode: "major", sectionId: "sax-soli" }, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c.dimension).toBe("line");
    expect(c.kept).toBe(`A: ${vs[0].melody.form}, ${vs[0].lean}`);
    expect(c.context).toMatchObject({ sound: "consort:sax-soli", tags: ["melody", "sax-soli"] });
  });

  it("an arrangement pick is a voicing for a section, a line for counterpoint", () => {
    const vs = [
      { lean: "the current taste", result: { features: { range: 1, crowd: 2 } } },
      { lean: "more drop 2", result: { features: { range: 0, crowd: 1 } } },
    ];
    const voicing = arrangementPick(vs, 1, { sectionId: "barbershop" }, {}, AT);
    expect(checkChoice(voicing)).toEqual([]);
    expect(voicing).toMatchObject({ dimension: "voicing", kept: "2: more drop 2" });
    expect(voicing.offered[1].traits).toEqual({ range: 0, crowd: 1 });
    const lines = arrangementPick(vs, 0, {}, { counter: true }, AT);
    expect(lines).toMatchObject({ dimension: "line", kept: "1: the current taste", context: { tags: ["counterpoint"] } });
  });

  it("no record when there was nothing to choose between", () => {
    const one = [{ lean: "the current taste", result: { features: {} } }];
    expect(arrangementPick(one, 0)).toBeNull();
    expect(arrangementPick([], 0)).toBeNull();
  });

  it("two versions with one name stay two options", () => {
    const vs = [{ lean: "x", result: {} }, { lean: "x", result: {} }];
    const c = arrangementPick(vs, 1);
    expect(c.offered.map((o) => o.id)).toEqual(["1: x", "2: x"]);
    const same = [{ suggestion: { leadsheet: "C | G", features: {} } }, { suggestion: { leadsheet: "C | G", features: {} } }];
    expect(chordPick(same, 1).kept).toBe("C | G (2)");
  });

  it("leaves out what Consort doesn't know", () => {
    expect(consortContext({})).toEqual({});
    expect(consortContext({ tonicPc: 2, mode: "minor", idea: " " })).toEqual({ key: { tonic: 2, mode: "minor" } });
  });

  it("waits on this device, then keeps as one valid local-only choice-log item", () => {
    const vs = [{ lean: "a", result: { features: { range: 1 } } }, { lean: "b", result: { features: { range: 2 } } }];
    const cs = [arrangementPick(vs, 0, {}, {}, AT), arrangementPick(vs, 1, {}, { counter: true }, AT)];
    savePendingChoices(cs);
    expect(loadPendingChoices()).toEqual(cs);
    const item = choiceLogItem(loadPendingChoices(), { idea: "Ode to Joy", now: new Date(AT) });
    expect(validateEnvelope(item).ok).toBe(true);
    expect(item).toMatchObject({ kind: "choice-log", app: "consort", title: "Ode to Joy, 2026-12-13" });
    expect(item.facets).toMatchObject({ localOnly: true, choices: 2, dimensions: "line,voicing" });
    expect(unwrapChoiceLog(item).choices).toEqual(cs);
    savePendingChoices([]);
    expect(loadPendingChoices()).toEqual([]);
  });
});
