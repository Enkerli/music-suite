import { describe, expect, it } from "vitest";
import { validateEnvelope } from "@enkerli/library";
import {
  checkChoice, emptyLog, fromLibraryItem, fromProgGenieRating, fromSlider, fromSpanMark, fromTap, fromVersionPick, versionOption,
  contextSimilarity, profile, stability, unwrapChoiceLog, wrapChoiceLog, type Choice,
} from "./choice.js";

const NOW = new Date("2026-12-12T21:00:00Z");
const at = (min: number): string => new Date(NOW.getTime() - min * 60_000).toISOString();
const memory = ["Dm9", "Cm7", "Bbmaj7#11", "Fm7"].map((id) => ({ id }));

describe("choice record", () => {
  it("adapters make valid choices", () => {
    const cs: Choice[] = [
      fromTap(memory, "Dm9", 6, { at: at(5) }),
      fromVersionPick("consort", "voicing", [{ id: "open" }, { id: "close" }], "open", {}, at(4)),
      fromProgGenieRating(["ii", "V", "I"], false, {}, at(3)),
      fromSlider("gloriarp", "rhythm", ["held", "busy"], 0.5, { at: at(2) }),
    ];
    for (const c of cs) expect(checkChoice(c)).toEqual([]);
  });

  it("reads taps as hold, skip or return", () => {
    expect(fromTap(memory, "Dm9", 4).signal).toBe("hold");
    const skip = fromTap(memory, "Cm7", 0.5);
    expect(skip.signal).toBe("skip");
    expect(skip.kept).toBeNull();
    expect(fromTap(memory, "Dm9", 2, { returned: true }).signal).toBe("return");
  });

  it("keeps two ideas apart instead of averaging them", () => {
    const a = { idea: "Dio Smoothie", take: "1" };
    const b = { idea: "Coral Flower", take: "1" };
    const cs: Choice[] = [
      fromTap(memory, "Dm9", 8, { context: a, at: at(10) }),
      fromTap(memory, "Dm9", 8, { context: a, at: at(9) }),
      fromTap(memory, "Fm7", 8, { context: b, at: at(8) }),
      fromTap(memory, "Fm7", 8, { context: b, at: at(7) }),
      fromTap(memory, "Fm7", 8, { context: b, at: at(6) }),
    ];
    expect(profile(cs, "chord", { idea: "Dio Smoothie" }, { now: NOW })[0]!.id).toBe("Dm9");
    expect(profile(cs, "chord", { idea: "Coral Flower" }, { now: NOW })[0]!.id).toBe("Fm7");
  });

  it("an unpinned slider gives way to playing; a pinned one holds", () => {
    const play = Array.from({ length: 30 }, (_, i) =>
      fromVersionPick("gloriarp", "rhythm", [{ id: "held" }, { id: "busy" }], "busy", {}, at(30 - i)));
    const loose = [fromSlider("gloriarp", "rhythm", ["held", "busy"], -1, { at: at(40) }), ...play];
    const pinned = [fromSlider("gloriarp", "rhythm", ["held", "busy"], -1, { at: at(40), pinned: true }), ...play.slice(0, 1)];
    expect(profile(loose, "rhythm", {}, { now: NOW })[0]!.id).toBe("busy");
    expect(profile(pinned, "rhythm", {}, { now: NOW })[0]!.id).toBe("held");
  });

  it("a saved library item counts much less than a pick", () => {
    const saved = fromLibraryItem({
      envelope: "enkerli-library-item", envelopeVersion: 1, id: "x", kind: "progression",
      format: "proggenie-progression", formatVersion: 1, title: "I vi ii V", app: "proggenie",
      savedAt: at(1), provenance: { license: "CC0-1.0" },
    });
    const pick = fromVersionPick("proggenie", "progression", [{ id: "I vi ii V" }, { id: "I IV V" }], "I IV V", {}, at(1));
    const p = profile([saved, pick], "progression", {}, { now: NOW });
    expect(p[0]!.id).toBe("I IV V");
  });

  it("finds what stays put across takes of one idea", () => {
    const cs = ["1", "2", "3"].flatMap((take, i) => [
      fromTap(memory, "Dm9", 6, { context: { idea: "Dio", take }, at: at(10 + i) }),
      fromTap(memory, memory[i + 1]!.id, 6, { context: { idea: "Dio", take }, at: at(5 + i) }),
    ]);
    const s = stability(cs, "chord", "Dio");
    expect(s.takes).toBe(3);
    expect(s.stable).toEqual(["Dm9"]);
    expect(s.free).toEqual(["Bbmaj7#11", "Cm7", "Fm7"]);
  });

  it("tells passages and sounds apart: stabs at a phrase end, held voices elsewhere", () => {
    const end = { idea: "Dio", section: "last phrase", phrase: 0.95 };
    const mid = { idea: "Dio", section: "B", phrase: 0.4 };
    const cs = [
      fromVersionPick("consort", "rhythm", [{ id: "stabs" }, { id: "held" }], "stabs", end, at(3)),
      fromVersionPick("consort", "rhythm", [{ id: "stabs" }, { id: "held" }], "held", mid, at(2)),
    ];
    expect(profile(cs, "rhythm", end, { now: NOW })[0]!.id).toBe("stabs");
    expect(profile(cs, "rhythm", mid, { now: NOW })[0]!.id).toBe("held");
    expect(contextSimilarity({ sound: "reed" }, { sound: "reed" })).toBe(1);
    expect(contextSimilarity({ sound: "reed" }, { sound: "brass" })).toBe(0);
  });

  it("similarity counts only what both contexts have", () => {
    expect(contextSimilarity({}, {})).toBe(0.5);
    expect(contextSimilarity({ idea: "a" }, { idea: "a" })).toBe(1);
    expect(contextSimilarity({ idea: "a", phrase: 0 }, { idea: "b", phrase: 0 })).toBeLessThan(0.5);
  });

  it("wraps as a valid local-only library item and back", () => {
    const log = emptyLog("Dio Smoothie");
    log.choices.push(fromTap(memory, "Dm9", 4, { at: at(1) }));
    const item = wrapChoiceLog(log, { name: "Dio takes", app: "gloriarp", id: "11111111-1111-4111-8111-111111111111" });
    expect(validateEnvelope(item).ok).toBe(true);
    expect(item.facets?.localOnly).toBe(true);
    expect(unwrapChoiceLog(item)?.choices).toHaveLength(1);
  });

  it("a version keeps its features as traits, and only finite numbers", () => {
    const o = versionOption("C | Am7 | Dm7 G7 | C", { planing: 2, bits: 3.5, bad: Number.NaN });
    expect(o).toEqual({ id: "C | Am7 | Dm7 G7 | C", traits: { planing: 2, bits: 3.5 } });
    expect(versionOption("version 1")).toEqual({ id: "version 1" });
    const c = fromVersionPick("consort", "line", [o, versionOption("other", { planing: 0 })], o.id);
    expect(checkChoice(c)).toEqual([]);
  });

  it("a span mark keeps or cuts part of one option, with the rest's traits beside it", () => {
    const span = { start: 3840, end: 7680, ticksPerBeat: 480, label: "bars 3–4" };
    const keep = fromSpanMark("consort", "line", "melody A", span, true, { traits: { leaps: 0.5 }, rest: { leaps: 0.1, bad: Number.NaN }, at: at(1) });
    expect(checkChoice(keep)).toEqual([]);
    expect(keep.offered).toEqual([{ id: "melody A, bars 3–4", traits: { leaps: 0.5 } }]);
    expect(keep.kept).toBe("melody A, bars 3–4");
    expect(keep.signal).toBe("like");
    expect(keep.span).toEqual({ of: "melody A", start: 3840, end: 7680, ticksPerBeat: 480, rest: { leaps: 0.1 } });
    const cut = fromSpanMark("consort", "line", "melody A", span, false, { at: at(1) });
    expect(cut.kept).toBeNull();
    expect(cut.signal).toBe("cut");
    expect(checkChoice(cut)).toEqual([]);
    expect(profile([cut], "line", {}, { now: NOW })[0]!.score).toBeLessThan(0);
    expect(checkChoice({ ...keep, span: { ...keep.span!, end: 100 } })).toContain("span must end after it starts");
    expect(checkChoice({ ...keep, span: { ...keep.span!, of: "" } })).toContain("span needs the option it belongs to");
  });
});
