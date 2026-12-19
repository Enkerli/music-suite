import { describe, it, expect } from "vitest";
import { validateEnvelope } from "@enkerli/library";
import { learn, serializeModel } from "./model.js";
import { spansFromBars } from "./ingest.js";
import { MODEL_TPB } from "./cells.js";
import type { Clip } from "./types.js";
import {
  defaultModelName, slugify, uniqueName, wrapLearnerModel, unwrapLearnerModel, readModelText,
  itemFileName, isLearnerItem, serializeItem, wrapGloriArpStyle, wrapLearnerTake, nextTakeName, learnerSaveKind, distinctItems, STYLE_FORMAT, TAKE_FORMAT,
  type LearnerTake,
} from "./library.js";
import { toStyleModel } from "./gloriarp.js";

const FOUR = { numerator: 4, denominator: 4 };

function model() {
  const notes = [0, 1, 2, 3].map((b) => ({ pitch: 60 + b, start: b * MODEL_TPB, dur: MODEL_TPB / 2, vel: 90 }));
  const clip: Clip = {
    source: "t", notes,
    context: { ticksPerBeat: MODEL_TPB, meter: FOUR, chords: spansFromBars("C7", MODEL_TPB, FOUR, 1), chordSource: "given" },
    lengthTicks: 4 * MODEL_TPB,
  };
  return learn([clip], { id: "live-comping", mode: "comping" });
}

describe("Learner models in the suite library", () => {
  it("names a model from the mode and the local time", () => {
    expect(defaultModelName("comping", new Date(2026, 11, 12, 8, 54))).toBe("Comping 2026-12-12 08:54");
    expect(defaultModelName("drums", new Date(2027, 0, 3, 17, 5))).toBe("Drums 2027-01-03 17:05");
  });

  it("makes file-safe names", () => {
    expect(slugify("Comping 2026-12-12 08:54")).toBe("comping-2026-12-12-08-54");
    expect(slugify("Chœur à l'été")).toBe("choeur-a-l-ete");
    expect(slugify("   ")).toBe("model");
  });

  it("never reuses a name the library has", () => {
    expect(uniqueName("Funk", [])).toBe("Funk");
    expect(uniqueName("Funk", ["funk", "Funk 2"])).toBe("Funk 3");
    expect(uniqueName("  ", [])).toBe("Model");
  });

  it("wraps a model as a valid style-model item and reads it back", () => {
    const m = model();
    const item = wrapLearnerModel(m, { name: "Funk vamp", id: "11112222-3333", savedAt: "2026-12-12T13:54:00Z" });
    expect(validateEnvelope(item)).toEqual({ ok: true, errors: [] });
    expect(item).toMatchObject({ kind: "style-model", format: "enkerli.learner", app: "gloriarp", title: "Funk vamp" });
    expect(item.provenance.license).toBe("NOASSERTION");
    expect(item.facets).toMatchObject({ mode: "comping", meter: "4/4", localOnly: true });
    expect((item.payload as { id: string }).id).toBe("funk-vamp");
    expect(itemFileName(item)).toBe("funk-vamp-11112222.json");
    expect(isLearnerItem(item)).toBe(true);

    const back = readModelText(serializeItem(item));
    expect(back.name).toBe("Funk vamp");
    expect(back.model.cells.length).toBe(m.cells.length);
    expect(back.item?.id).toBe("11112222-3333");
  });

  it("still reads a bare model, as Learner saved them before", () => {
    const m = model();
    const back = readModelText(serializeModel(m));
    expect(back.item).toBeUndefined();
    expect(back.name).toBe("live-comping");
  });

  it("refuses other kinds of item and other files", () => {
    const clipItem = { ...wrapLearnerModel(model(), { name: "x" }), kind: "clip", format: "midicurator-clip" };
    expect(() => unwrapLearnerModel(clipItem)).toThrow(/not a GloriArp model/);
    expect(() => readModelText("{nope")).toThrow(/not JSON/);
    expect(() => readModelText("{}")).toThrow(/not a learner model/);
  });
});

describe("GloriArp styles and takes in the suite library", () => {
  it("keeps a GloriArp style as a style-model item that points back to its model", () => {
    const style = toStyleModel(model(), { id: "funk-vamp" });
    const item = wrapGloriArpStyle(style, { name: "Funk vamp", fromModel: "model-id-1234" });
    expect(validateEnvelope(item).ok).toBe(true);
    expect([item.kind, item.format, item.app]).toEqual(["style-model", "gloriarp-style-model", "gloriarp"]);
    expect(item.payload).toEqual({ ...style });              // verbatim: GloriArp reads it as is
    expect(item.provenance.derivedFrom).toEqual([{ id: "model-id-1234", role: "model" }]);
    expect(item.facets).toMatchObject({ role: "comping", chord: style.frame.symbol, localOnly: true });
    expect(isLearnerItem(item)).toBe(false);                 // not a Learner model: Load doesn't list it
    expect(learnerSaveKind(item)).toBe("style");
  });

  it("names takes after their model, never twice the same", () => {
    expect(nextTakeName("Funk vamp", [])).toBe("Funk vamp take 1");
    expect(nextTakeName("Funk vamp", ["funk vamp take 1", "Funk vamp take 3"])).toBe("Funk vamp take 2");
    expect(nextTakeName("Funk vamp", ["Funk vamp take 1"], "replay")).toBe("Funk vamp replay 1");
    expect(nextTakeName("  ", [])).toBe("GloriArp take 1");
  });

  it("keeps a take as a clip item, with what made it", () => {
    const take: LearnerTake = {
      mode: "comping", source: "learned", ticksPerBeat: 480, bars: 4, meter: FOUR, bpm: 96,
      notes: [{ pitch: 60, start: 0, dur: 240, vel: 90 }], chords: "C7 | F7", seed: 7, rounds: 4, smf: "TVRoZA==",
    };
    const item = wrapLearnerTake(take, { name: "Funk vamp take 1", fromModel: "model-id-1234" });
    expect(validateEnvelope(item).ok).toBe(true);
    expect([item.kind, item.format, item.title]).toEqual(["clip", "learner-take", "Funk vamp take 1"]);
    expect(item.facets).toMatchObject({ mode: "comping", source: "learned", bars: 4, seed: 7, chords: "C7 | F7", localOnly: true });
    expect((item.payload as any).notes).toHaveLength(1);
    expect((item.payload as any).smf).toBe("TVRoZA==");
    expect(item.provenance.derivedFrom?.[0].id).toBe("model-id-1234");
    expect(learnerSaveKind(item)).toBe("take");
    expect(learnerSaveKind(wrapLearnerModel(model(), { name: "m" }))).toBe("model");
    expect(learnerSaveKind({ kind: "clip", format: "midicurator-clip" })).toBeNull();
  });
});

describe("distinctItems", () => {
  const style = (file: string, title: string, savedAt: string, facets: Record<string, unknown> = { role: "bass", bars: 5 }) =>
    ({ file, kind: "style-model", format: STYLE_FORMAT, title, savedAt, facets });

  it("shows a style kept twice once, as the newest, and says how many there are", () => {
    const out = distinctItems([
      style("funkacid-b.json", "funkacid", "2026-12-13T02:00:00Z"),
      style("acid-a.json", "acid", "2026-12-13T01:30:00Z", { role: "bass", bars: 8 }),
      style("funkacid-a.json", "funkacid", "2026-12-13T01:00:00Z"),
      style("acid-b.json", "acid", "2026-12-13T01:00:00Z", { role: "bass", bars: 8 }),
    ]);
    expect(out.map((e) => [e.file, e.copies])).toEqual([["funkacid-b.json", 2], ["acid-a.json", 2]]);
  });

  it("keeps apart items that would read differently: another role, length, kind or title", () => {
    const out = distinctItems([
      style("a.json", "funkacid", "2026-12-13T01:00:00Z"),
      style("b.json", "funkacid", "2026-12-13T01:00:00Z", { role: "comping", bars: 5 }),
      style("c.json", "funkacid", "2026-12-13T01:00:00Z", { role: "bass", bars: 4 }),
      { ...style("d.json", "funkacid", "2026-12-13T01:00:00Z"), kind: "clip", format: TAKE_FORMAT },
      style("e.json", "funkacid 2", "2026-12-13T01:00:00Z"),
    ]);
    expect(out.map((e) => e.copies)).toEqual([1, 1, 1, 1, 1]);
  });
});
