import { describe, it, expect } from "vitest";
import { validateEnvelope } from "@enkerli/library";
import { learn, serializeModel } from "./model.js";
import { spansFromBars } from "./ingest.js";
import { MODEL_TPB } from "./cells.js";
import type { Clip } from "./types.js";
import {
  defaultModelName, slugify, uniqueName, wrapLearnerModel, unwrapLearnerModel, readModelText,
  itemFileName, isLearnerItem, serializeItem,
} from "./library.js";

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
    expect(item).toMatchObject({ kind: "style-model", format: "enkerli.learner", app: "learner", title: "Funk vamp" });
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
    expect(() => unwrapLearnerModel(clipItem)).toThrow(/not a Learner model/);
    expect(() => readModelText("{nope")).toThrow(/not JSON/);
    expect(() => readModelText("{}")).toThrow(/not a learner model/);
  });
});
