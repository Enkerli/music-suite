import { describe, it, expect } from "vitest";
import { checkChoice, unwrapChoiceLog, profile } from "@enkerli/learner";
import { validateEnvelope } from "@enkerli/library";
import {
  PICK_DIMENSION, pickChoice, spanChoice, pickContext, choiceItem, keepChoice, browserChoiceLog, browserChoiceItem,
  tonicPitchClass, choicesFromItemText, BROWSER_LOG, BROWSER_LOG_MAX,
} from "./choices.js";
import { checkMessage } from "./bridge-contract.js";

const AT = "2026-12-13T12:00:00.000Z";

/** The shapes the stage holds, cut down to what a choice reads. */
const chordVersions = [
  { suggestion: { leadsheet: "D-7 | G7 | C∆", features: { step: 2, fifth: 1.123456 } } },
  { suggestion: { leadsheet: "Dm7 | Db7 | Cmaj7", features: { step: 1, fifth: 0, tritone: 1 } } },
];
const melodyVersions = [{ melody: { features: { leaps: 3 } } }, { melody: { features: { leaps: 1 } } }, { melody: { features: { leaps: 0 } } }];
const arrangeVersions = [{ result: { features: { parallel: 2, spread: NaN } } }, { result: { features: { parallel: 0 } } }];

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

describe("pickChoice: a stage pick as the suite's choice record", () => {
  it("records every version offered, the one kept, and a valid choice", () => {
    const c = pickChoice("melody", melodyVersions, 2, {}, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({ app: "consort", dimension: "line", signal: "pick", kept: "melody C", at: AT });
    expect(c.offered.map((o) => o.id)).toEqual(["melody A", "melody B", "melody C"]);
    expect(c.offered[0].traits).toEqual({ leaps: 3 });
  });

  it("names chords in the suite's stored spelling, so they match ProgGenie's", () => {
    const c = pickChoice("chords", chordVersions, 0, {}, AT);
    expect(c.dimension).toBe("progression");
    expect(c.kept).toBe("Dm7 | G7 | Cmaj7");
    expect(c.offered[1].id).toBe("Dm7 | D♭7 | Cmaj7");
    expect(c.offered[0].traits.fifth).toBe(1.1235); // rounded, still a number
  });

  it("keeps two versions with the same chords apart", () => {
    const same = [chordVersions[0], { suggestion: { leadsheet: "Dm7 | G7 | Cmaj7" } }];
    const c = pickChoice("chords", same, 1, {}, AT);
    expect(new Set(c.offered.map((o) => o.id)).size).toBe(2);
    expect(c.kept).toBe("Dm7 | G7 | Cmaj7 (B)");
    expect(checkChoice(c)).toEqual([]);
  });

  it("drops traits that aren't numbers (a NaN feature would poison a learner)", () => {
    const c = pickChoice("arrangement", arrangeVersions, 0, {}, AT);
    expect(c.dimension).toBe("voicing");
    expect(c.offered[0].traits).toEqual({ parallel: 2 });
  });

  it("counterlines are lines", () => {
    expect(pickChoice("counterlines", arrangeVersions, 1, {}, AT).dimension).toBe("line");
    expect(PICK_DIMENSION.counterlines).toBe("line");
  });

  it("nothing to choose between, or no such version: no record (the tastes' own rule)", () => {
    expect(pickChoice("melody", melodyVersions.slice(0, 1), 0)).toBeNull();
    expect(pickChoice("melody", melodyVersions, 5)).toBeNull();
    expect(pickChoice("melody", melodyVersions, -1)).toBeNull();
    expect(pickChoice("rhythm", melodyVersions, 0)).toBeNull();
  });
});

describe("pickContext: where the pick was made", () => {
  it("the tune is the idea; key as a pitch class with its mode; metre; tags", () => {
    const ctx = pickContext({
      tune: { title: "Lullaby of the Leaves", time: { beats: 3, beatType: 4 } },
      tonic: "E♭", mode: "major", modal: null, texture: "sax-soli", language: "jazz", chordsFrom: "suggested",
    });
    expect(ctx).toEqual({
      idea: "Lullaby of the Leaves", key: { tonic: 3, mode: "major" }, meter: "3/4",
      tags: ["sax-soli", "jazz language", "chords suggested"],
    });
  });

  it("a church mode wins over plain major or minor; no tune means 4/4 and no idea", () => {
    const ctx = pickContext({ tonic: "D", mode: "minor", modal: "dorian" });
    expect(ctx).toEqual({ key: { tonic: 2, mode: "dorian" }, meter: "4/4" });
  });

  it("reads spelled tonics", () => {
    expect(["C", "F♯", "Gb", "B#", "Cb", "x"].map(tonicPitchClass)).toEqual([0, 6, 6, 0, 11, null]);
  });

  it("two picks in the same tune are closer, for the model, than picks in different tunes", () => {
    const a = pickChoice("melody", melodyVersions, 0, pickContext({ tune: { title: "One" }, tonic: "C", mode: "major" }), AT);
    const b = pickChoice("melody", melodyVersions, 1, pickContext({ tune: { title: "Two" }, tonic: "C", mode: "major" }), AT);
    const here = pickContext({ tune: { title: "One" }, tonic: "C", mode: "major" });
    const top = profile([a, b], "line", here, { now: new Date(AT) })[0];
    expect(top.id).toBe("melody A");
  });
});

describe("spanChoice: a mark on part of the picked melody", () => {
  const span = { start: 3840, end: 7680, ticksPerBeat: 480, label: "bars 3–4" };
  const features = { span: { leaps: 0.5, perBar: 4 }, rest: { leaps: 0.1, perBar: NaN } };
  it("keep: the stretch is liked, named by its melody and bars, the rest's traits beside it", () => {
    const c = spanChoice("melody", melodyVersions, 1, span, true, features, pickContext({ tune: { title: "Blue Room" } }), AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({ app: "consort", dimension: "line", signal: "like", kept: "melody B, bars 3–4" });
    expect(c.offered).toEqual([{ id: "melody B, bars 3–4", traits: { leaps: 0.5, perBar: 4 } }]);
    expect(c.span).toEqual({ of: "melody B", start: 3840, end: 7680, ticksPerBeat: 480, rest: { leaps: 0.1 } });
    expect(choiceItem(c, "melody").title).toBe("Consort melody mark, Blue Room");
  });
  it("not this bit: a cut, nothing kept", () => {
    const c = spanChoice("melody", melodyVersions, 0, span, false, features, {}, AT);
    expect(checkChoice(c)).toEqual([]);
    expect(c).toMatchObject({ signal: "cut", kept: null });
  });
  it("no such version, or an empty stretch: no record", () => {
    expect(spanChoice("melody", melodyVersions, 5, span, true, features, {}, AT)).toBeNull();
    expect(spanChoice("melody", melodyVersions, 0, { ...span, end: span.start }, true, features, {}, AT)).toBeNull();
  });
  it("goes where picks go", () => {
    const storage = memoryStorage();
    const c = spanChoice("melody", melodyVersions, 0, span, true, features, {}, AT);
    expect(keepChoice(c, "melody", { storage })).toBe("device");
    expect(browserChoiceLog(storage)).toEqual([c]);
  });
});

describe("choiceItem: as a suite library item", () => {
  it("is a valid, local-only choice log of one", () => {
    const c = pickChoice("melody", melodyVersions, 1, pickContext({ tune: { title: "Blue Room" } }), AT);
    const item = choiceItem(c, "melody");
    expect(validateEnvelope(item).errors).toEqual([]);
    expect(item).toMatchObject({ kind: "choice-log", format: "enkerli-choice-log", app: "consort", savedAt: AT, title: "Consort melody pick, Blue Room" });
    expect(item.facets).toMatchObject({ localOnly: true, idea: "Blue Room", dimensions: "line", choices: 1 });
    expect(item.provenance.license).toBe("NOASSERTION");
    expect(unwrapChoiceLog(item).choices).toEqual([c]);
  });
});

describe("keepChoice: where a pick goes", () => {
  it("in the plugin: a new file in the suite library, by a message the contract accepts", () => {
    const sent = [];
    const bridge = { send: (id, payload) => sent.push([id, payload]) };
    const c = pickChoice("arrangement", arrangeVersions, 1, {}, AT);
    expect(keepChoice(c, "arrangement", { bridge, inPlugin: true })).toBe("library");
    expect(sent).toHaveLength(1);
    const [id, payload] = sent[0];
    expect(id).toBe("enkerliLibrarySave");
    expect(checkMessage("toShell", id, payload)).toEqual([]);
    expect(payload.file).toMatch(/^consort-arrangement-pick-[a-z0-9]{8}\.json$/);
    expect(choicesFromItemText(payload.text)).toEqual([c]);
  });

  it("in a browser: a running log on this device, oldest dropped past the limit", () => {
    const storage = memoryStorage();
    const c = pickChoice("melody", melodyVersions, 0, {}, AT);
    expect(keepChoice(c, "melody", { storage })).toBe("device");
    expect(keepChoice(c, "melody", { storage })).toBe("device");
    expect(browserChoiceLog(storage)).toHaveLength(2);
    storage.setItem(BROWSER_LOG, JSON.stringify({ choices: Array.from({ length: BROWSER_LOG_MAX }, () => ({ ...c, kept: "old" })) }));
    keepChoice(c, "melody", { storage });
    const log = browserChoiceLog(storage);
    expect(log).toHaveLength(BROWSER_LOG_MAX);
    expect(log[log.length - 1].kept).toBe("melody A");
  });

  it("the browser's log becomes one item for the zip; nothing when empty", () => {
    const storage = memoryStorage();
    expect(browserChoiceItem(storage)).toBeNull();
    keepChoice(pickChoice("chords", chordVersions, 1, {}, AT), "chords", { storage });
    const item = browserChoiceItem(storage, AT);
    expect(validateEnvelope(item).errors).toEqual([]);
    expect(item.payload.choices[0].kept).toBe("Dm7 | D♭7 | Cmaj7");
  });

  it("blocked or damaged storage loses the pick, quietly, and says so by returning null", () => {
    const blocked = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    const c = pickChoice("melody", melodyVersions, 0, {}, AT);
    expect(keepChoice(c, "melody", { storage: blocked })).toBeNull();
    expect(keepChoice(null, "melody", { storage: memoryStorage() })).toBeNull();
    const damaged = memoryStorage();
    damaged.setItem(BROWSER_LOG, "{not json");
    expect(browserChoiceLog(damaged)).toEqual([]);
  });
});
