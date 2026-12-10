import { describe, expect, it } from "vitest";
import { sanitizeSettings } from "./settings.js";
import { LAYER_IDS, layerOf, withLayer, layerDiff, same } from "./layers.js";
import {
  BUILT_IN, sanitizeProfile, applyProfile, layerChanged, changedLayers, profileOf, readProfile, profileFile, mergeProfiles, setupToProfile,
} from "./profiles.js";

// Profiles set layers, never the tune (docs/CONSORT_DESIGN_ANSWERS.md §4).
const fresh = () => sanitizeSettings(null);
const byId = (id) => BUILT_IN.find((p) => p.id === id);

describe("layers", () => {
  it("a layer set from its own reading changes nothing", () => {
    const s = fresh();
    for (const id of LAYER_IDS) expect(same(layerOf(withLayer(s, id, layerOf(s, id)), id), layerOf(s, id))).toBe(true);
  });
  it("a layer is set whole: keys left out take the defaults", () => {
    const s = withLayer(fresh(), "texture", { tension: 0.1, independence: 0.7 });
    const t = withLayer(s, "texture", { tension: 0.3 });
    expect(t.shape).toMatchObject({ tension: 0.3, independence: 0 });
  });
  it("the section layer sets that section's roles, and leaves the others'", () => {
    let s = withLayer(fresh(), "section", { section: "barbershop", roles: { bass: "walking" } });
    s = withLayer(s, "section", { section: "sax-soli", roles: { bari: "root-fifth" } });
    expect(s.section).toBe("sax-soli");
    expect(s.roles).toEqual({ barbershop: { bass: "walking" }, "sax-soli": { bari: "root-fifth" } });
  });
  it("a layer's difference from the defaults is all a file needs", () => {
    const s = withLayer(fresh(), "texture", { tension: 0.2 });
    expect(layerDiff("texture", layerOf(s, "texture"))).toEqual({ tension: 0.2 });
  });
});

describe("profiles", () => {
  it("every built-in is a valid profile, its layers kept as set", () => {
    for (const p of BUILT_IN) {
      const q = sanitizeProfile(p);
      expect(q).not.toBeNull();
      expect(Object.keys(q.layers).sort()).toEqual(Object.keys(p.layers).sort());
    }
  });
  it("applying one sets its layers and names it; nothing is changed until a control moves", () => {
    const p = byId("trad-reel-saxes");
    const s = applyProfile(fresh(), p);
    expect(s.profile).toBe("trad-reel-saxes");
    expect(s.language).toBe("modal");
    expect(s.chordColours.double).toBe(1);
    expect(s.chordColours.alternate).toBeCloseTo(1 / 3);
    expect(s.shape.tension).toBe(0.2);
    expect(changedLayers(s, p)).toEqual([]);
    const t = { ...s, shape: { ...s.shape, tension: 0.6 } };
    expect(changedLayers(t, p)).toEqual(["texture"]);
    // Reverting the one layer.
    expect(changedLayers(withLayer(t, "texture", p.layers.texture), p)).toEqual([]);
  });
  it("one that leaves layers out stacks on another", () => {
    const s = applyProfile(applyProfile(fresh(), byId("barbershop-tag")), byId("turlutte-feel"));
    expect(s.section).toBe("barbershop");
    expect(s.perform.swing).toBe(1.38);
    expect(layerChanged(s, byId("turlutte-feel"), "section")).toBe(false);
    expect(changedLayers(s, byId("barbershop-tag"))).toEqual(["feel"]);
  });
  it("is saved from the settings, round-trips as a file, and refuses what isn't one", () => {
    const s = applyProfile(fresh(), byId("cinematic-choir"));
    const p = profileOf(s, "My choir", { layers: ["harmony", "section"] });
    expect(Object.keys(p.layers)).toEqual(["harmony", "section"]);
    expect(p.id).toBe("my-choir");
    const back = readProfile(profileFile(p));
    expect(back.profile).toEqual(p);
    expect(readProfile("{").error).toMatch(/JSON/);
    expect(readProfile('{"name":"x","layers":{}}').error).toMatch(/profile/);
    expect(sanitizeProfile({ name: "x", layers: { texture: { tension: 9, nonsense: 1 } } }).layers.texture).toEqual({ tension: 1 });
  });
  it("the person's own join the built-ins, never replacing one", () => {
    const mine = profileOf(fresh(), "Trad reel for saxes", { id: "trad-reel-saxes" });
    const other = profileOf(fresh(), "Mine");
    const list = mergeProfiles(BUILT_IN, [mine, other]);
    expect(list.filter((p) => p.id === "trad-reel-saxes")).toHaveLength(1);
    expect(list.find((p) => p.id === "trad-reel-saxes").source).toBe("built in");
    expect(list.find((p) => p.id === "mine").source).toBe("yours");
  });
  it("a setup of before becomes a profile with all four layers", () => {
    const p = setupToProfile({ name: "Wide saxes", settings: { shape: { tension: 0.8 } }, sectionId: "barbershop", tuning: "adaptive", hStyle: "functional", withPad: true });
    expect(p.name).toBe("Wide saxes");
    expect(p.source).toBe("setup");
    const s = applyProfile(fresh(), p);
    expect(s).toMatchObject({ section: "barbershop", tuning: "adaptive", language: "functional" });
    expect(s.shape.tension).toBe(0.8);
  });
});
