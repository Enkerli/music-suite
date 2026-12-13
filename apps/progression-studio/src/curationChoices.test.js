// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { checkChoice, unwrapChoiceLog } from "@enkerli/learner";
import { validateEnvelope } from "@enkerli/library";
import {
  curationContext, transitionChoice, ratingChoice, loadPendingChoices, savePendingChoices, curationLogItem,
} from "./curationChoices.js";

const AT = "2026-12-13T04:00:00.000Z";

describe("ProgGenie's likes and cuts as choice records", () => {
  beforeEach(() => globalThis.localStorage?.clear?.());

  it("an emphasized transition is a like on the chord dimension, in functional labels", () => {
    const c = transitionChoice("IIm7", "V7", true, { tonicPc: 3, mode: "major", where: "leadsheet", idea: "Blue Bossa" }, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({
      app: "proggenie", dimension: "chord", signal: "like", kept: "IIm7 → V7", at: AT,
      context: { key: { tonic: 3, mode: "major" }, tags: ["curation", "leadsheet"], idea: "Blue Bossa" },
    });
  });

  it("a de-emphasized transition is a cut: nothing kept", () => {
    const c = transitionChoice("V7", "IVmaj7", false, { tonicPc: 0, mode: "major", where: "corpus" }, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c.signal).toBe("cut");
    expect(c.kept).toBeNull();
    expect(c.offered).toEqual([{ id: "V7 → IVmaj7" }]);
  });

  it("no choice for a chord moving to itself or a missing chord", () => {
    expect(transitionChoice("V7", "V7", true)).toBeNull();
    expect(transitionChoice(null, "V7", true)).toBeNull();
  });

  it("rating the whole progression is a like or a cut on the progression dimension", () => {
    const like = ratingChoice(["IIm7", "V7", "Imaj7"], true, { tonicPc: 0, mode: "major", where: "progression" }, AT);
    expect(checkChoice(like)).toEqual([]);
    expect(like).toMatchObject({ dimension: "progression", signal: "like", kept: "IIm7 V7 Imaj7" });
    const meh = ratingChoice(["IIm7", "V7", "Imaj7"], false, {}, AT);
    expect(meh.signal).toBe("cut");
    expect(meh.kept).toBeNull();
    expect(ratingChoice([], true)).toBeNull();
  });

  it("leaves out what it doesn't know: no key, no idea", () => {
    expect(curationContext({ where: "transitions" })).toEqual({ tags: ["curation", "transitions"] });
    expect(curationContext({ tonicPc: 7, mode: "minor", idea: "  " })).toEqual({ key: { tonic: 7, mode: "minor" }, tags: ["curation"] });
  });

  it("keeps waiting choices on this device until they are kept", () => {
    const cs = [transitionChoice("IIm7", "V7", true, {}, AT), ratingChoice(["Imaj7", "VIm7"], false, {}, AT)];
    savePendingChoices(cs);
    expect(loadPendingChoices()).toEqual(cs);
    savePendingChoices([]);
    expect(loadPendingChoices()).toEqual([]);
  });

  it("kept, they make one valid local-only choice-log item", () => {
    const cs = [transitionChoice("IIm7", "V7", true, {}, AT), ratingChoice(["Imaj7", "VIm7"], false, {}, AT)];
    const item = curationLogItem(cs, { idea: "Blue Bossa", now: new Date(AT) });
    expect(validateEnvelope(item).ok).toBe(true);
    expect(item).toMatchObject({ kind: "choice-log", app: "proggenie", title: "Blue Bossa, 2026-12-13" });
    expect(item.facets).toMatchObject({ localOnly: true, choices: 2, dimensions: "chord,progression", idea: "Blue Bossa" });
    expect(unwrapChoiceLog(item).choices).toEqual(cs);
    expect(curationLogItem(cs, { now: new Date(AT) }).title).toBe("Likes and cuts, 2026-12-13");
  });
});
