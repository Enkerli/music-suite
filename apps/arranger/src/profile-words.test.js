import { describe, expect, it } from "vitest";
import { sanitizeSettings } from "./settings.js";
import { BUILT_IN, applyProfile } from "./profiles.js";
import { layerOf } from "./layers.js";
import { layerWords, profileChanges, previewWords, appliedWords, listWords } from "./profile-words.js";

// What a profile will change, in words, before it applies (Consort experience review, rank 2).
const fresh = () => sanitizeSettings(null);
const byId = (id) => BUILT_IN.find((p) => p.id === id);
const LABELS = { "sax-soli": "Five saxes", barbershop: "Barbershop quartet", satb: "Choir (SATB)", "counter-below": "A countermelody below" };
const opts = { sectionLabel: (id) => LABELS[id] ?? id };

describe("layer words", () => {
  it("say each layer without ids", () => {
    const s = applyProfile(fresh(), byId("barbershop-tag"));
    expect(layerWords("section", layerOf(s, "section"), opts)).toBe("Barbershop quartet");
    expect(layerWords("harmony", layerOf(s, "harmony"), opts)).toBe("functional chords, approach dominants often");
    expect(layerWords("texture", layerOf(s, "texture"), opts)).toBe("jazzy tension, 30% held notes, smoother lines");
    expect(layerWords("feel", layerOf(s, "feel"), opts)).toBe("played straight, voices tuning to one another");
  });
  it("say a line's pace, and a harmony with no colours", () => {
    const s = applyProfile(fresh(), byId("line-against-it"));
    expect(layerWords("section", layerOf(s, "section"), opts)).toBe("A countermelody below, in eighths");
    expect(layerWords("harmony", layerOf(s, "harmony"), opts)).toBe("functional chords, no added colours");
  });
  it("list in plain English", () => {
    expect(listWords(["a"])).toBe("a");
    expect(listWords(["a", "b", "c"])).toBe("a, b and c");
  });
});

describe("profile changes", () => {
  it("name each layer that would change, from and to", () => {
    const { changes, leaves } = profileChanges(fresh(), byId("barbershop-tag"), opts);
    expect(changes.map((c) => c.id)).toEqual(["section", "harmony", "texture", "feel"]);
    expect(changes.find((c) => c.id === "section")).toMatchObject({ from: "Five saxes", to: "Barbershop quartet" });
    expect(leaves).toEqual([]);
  });
  it("say what a partial profile leaves alone", () => {
    const r = profileChanges(fresh(), byId("turlutte-feel"), opts);
    expect(r.changes.map((c) => c.id)).toEqual(["feel"]);
    expect(previewWords(r)).toMatch(/^Changes Feel to played with swing, a lilt, the tempo breathing/);
    expect(previewWords(r)).toMatch(/Leaves Section, Harmony and Texture as they are\.$/);
    const line = profileChanges(fresh(), byId("line-against-it"), opts);
    expect(previewWords(line)).toMatch(/Leaves Texture as it is\.$/);
  });
  it("say nothing changes once the profile is in force", () => {
    const p = byId("plain-hymn");
    const r = profileChanges(applyProfile(fresh(), p), p, opts);
    expect(r.changes).toEqual([]);
    expect(previewWords(r)).toBe("Nothing changes: your layers already match it.");
  });
  it("never show an id in the preview or the status line", () => {
    for (const p of BUILT_IN) {
      const r = profileChanges(fresh(), p, opts);
      const text = `${previewWords(r)} ${appliedWords(p, r)}`;
      expect(text).not.toMatch(/sax-soli|barbershop-tag|counter-below|satb\b|adaptive-bass|\+ \d+ more/);
    }
  });
});

describe("the status line after choosing", () => {
  it("names the profile and what is now on", () => {
    const p = byId("barbershop-tag");
    expect(appliedWords(p, profileChanges(fresh(), p, opts)))
      .toBe("Barbershop tag is on: Barbershop quartet; functional chords, approach dominants often; jazzy tension, 30% held notes, smoother lines; played straight, voices tuning to one another.");
  });
  it("says so when no profile is chosen", () => {
    expect(appliedWords(null, { changes: [] })).toMatch(/^Your own settings/);
  });
});
