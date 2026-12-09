import { describe, expect, it } from "vitest";
import { snapTick, sanitizeSettings, sanitizeMutes, partHeard, heardNotes, plainHarmony, candidateOptions, DEFAULT_SETTINGS } from "./settings.js";

describe("recording's grid", () => {
  it("sixteenths: everything to the nearest sixteenth", () => {
    expect([0, 70, 150, 170, 330].map((t) => snapTick(t, "sixteenths", 480))).toEqual([0, 120, 120, 120, 360]);
  });
  it("with triplets: the nearer of a sixteenth and a triplet eighth, ties to the sixteenth", () => {
    expect([150, 170, 330, 300, 140].map((t) => snapTick(t, "triplets", 480))).toEqual([160, 160, 320, 320, 120]);
  });
  it("settings keep the choice, and default to sixteenths", () => {
    expect(sanitizeSettings({}).melody.recordGrid).toBe("sixteenths");
    expect(sanitizeSettings({ melody: { recordGrid: "triplets" } }).melody.recordGrid).toBe("triplets");
    expect(sanitizeSettings({ melody: { recordGrid: "eighths" } }).melody.recordGrid).toBe("eighths");
    expect([100, 130, 370].map((t) => snapTick(t, "eighths", 480))).toEqual([0, 240, 480]);
    expect(sanitizeSettings({}).perform.singerTuning).toBe(true);
    expect(sanitizeSettings({}).perform.asSung).toBe(false);
    expect(sanitizeSettings({ perform: { singerTuning: false, asSung: true } }).perform).toMatchObject({ singerTuning: false, asSung: true });
    expect(sanitizeSettings({ melody: { recordGrid: "quintuplets" } }).melody.recordGrid).toBe("sixteenths");
  });
});

describe("the roles' scale", () => {
  it("is the key's unless a known mode is saved", () => {
    expect(sanitizeSettings({}).roleScale).toBe("key");
    expect(sanitizeSettings({ roleScale: "mixolydian" }).roleScale).toBe("mixolydian");
    expect(sanitizeSettings({ roleScale: "blues" }).roleScale).toBe("key");
    expect(sanitizeSettings({ roleScale: "minor" }).roleScale).toBe("key");
  });
});

describe("the lilt and the drift", () => {
  it("default to off and stay within 0-1", () => {
    expect(DEFAULT_SETTINGS.perform.lilt).toBe(0);
    expect(DEFAULT_SETTINGS.perform.drift).toBe(0);
    const s = sanitizeSettings({ perform: { lilt: 3, drift: -1 } });
    expect(s.perform.lilt).toBe(1);     // clamped, as the other sliders are
    expect(s.perform.drift).toBe(0);
    expect(sanitizeSettings({ perform: { lilt: "x" } }).perform.lilt).toBe(0);
    expect(sanitizeSettings({ perform: { lilt: 0.5, drift: 1 } }).perform).toMatchObject({ lilt: 0.5, drift: 1 });
  });
});

describe("mutes and solos", () => {
  it("keeps only mute and solo, per section and part name", () => {
    expect(sanitizeMutes({ satb: { Alto: "mute", Bass: "solo", Tenor: "loud" }, x: 3, y: {} })).toEqual({ satb: { Alto: "mute", Bass: "solo" } });
    expect(sanitizeMutes(null)).toEqual({});
    expect(sanitizeSettings({ mutes: { satb: { Alto: "mute" } } }).mutes).toEqual({ satb: { Alto: "mute" } });
    expect(sanitizeSettings({}).mutes).toEqual({});
  });
  it("hears all but the muted, or only the soloed", () => {
    expect(partHeard("Alto", { Alto: "mute" })).toBe(false);
    expect(partHeard("Bass", { Alto: "mute" })).toBe(true);
    expect(partHeard("Bass", { Alto: "solo" })).toBe(false);
    expect(partHeard("Alto", { Alto: "solo", Bass: "mute" })).toBe(true);
  });
  it("filters notes by their part, and leaves notes with no part alone", () => {
    const notes = [{ part: "Alto", pitch: 60 }, { part: "Bass", pitch: 48 }, { pitch: 72 }];
    expect(heardNotes(notes, {})).toBe(notes);
    expect(heardNotes(notes, { Bass: "mute" }).map((n) => n.pitch)).toEqual([60, 72]);
    expect(heardNotes(notes, { Bass: "solo" }).map((n) => n.pitch)).toEqual([48, 72]);
  });
});

describe("harmony in the parts", () => {
  it("defaults to auto: plain for ABC tunes, jazz otherwise", () => {
    const v = sanitizeSettings({}).voicing;
    expect(v.plain).toBe("auto");
    expect(plainHarmony(v, true)).toBe(true);
    expect(plainHarmony(v, false)).toBe(false);
    expect(candidateOptions(v, "soli", true).plain).toBe(true);
    expect(candidateOptions(v, "soli", false).plain).toBeUndefined();
  });
  it("can be set either way, whatever the source", () => {
    expect(plainHarmony(sanitizeSettings({ voicing: { plain: "plain" } }).voicing, false)).toBe(true);
    expect(plainHarmony(sanitizeSettings({ voicing: { plain: "jazz" } }).voicing, true)).toBe(false);
    expect(sanitizeSettings({ voicing: { plain: "loud" } }).voicing.plain).toBe("auto");
  });
});

describe("shape controls", () => {
  it("default to the taste as it is, and stay within 0-1", () => {
    expect(sanitizeSettings({}).shape).toEqual({ tension: 0.5, space: 0, independence: 0, holds: 0 });
    expect(sanitizeSettings({ shape: { tension: 3, space: -1, independence: 0.4, holds: "x" } }).shape)
      .toEqual({ tension: 1, space: 0, independence: 0.4, holds: 0 });
  });
});

describe("spices", () => {
  it("default to none, and keep only known spices, in their own order", () => {
    expect(sanitizeSettings({}).spices).toEqual([]);
    expect(sanitizeSettings({ spices: ["pedal", "nope", "augmented", "pedal"] }).spices).toEqual(["augmented", "pedal"]);
    expect(sanitizeSettings({ spices: "augmented" }).spices).toEqual([]);
  });
});

describe("chord colours", () => {
  it("default to none, and keep only known colours, in their own order", () => {
    expect(sanitizeSettings({}).chordColours).toEqual([]);
    expect(sanitizeSettings({ chordColours: ["modal", "x", "augmented"] }).chordColours).toEqual(["augmented", "modal"]);
  });
});
