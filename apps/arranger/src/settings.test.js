import { describe, expect, it } from "vitest";
import { snapTick, sanitizeSettings, sanitizeMutes, partHeard, heardNotes, plainHarmony, candidateOptions, sanitizePreferences, DEFAULT_SETTINGS } from "./settings.js";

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

describe("chord spelling (was harmony in the parts)", () => {
  it("follows tension by default: triads in the consonant zone, rich above it", () => {
    const v = sanitizeSettings({}).voicing;
    expect(v.spelling).toBe("follow");
    expect(plainHarmony(v, 0.2)).toBe(true);
    expect(plainHarmony(v, 0.5)).toBe(false);
    expect(candidateOptions(v, "soli", 0.1).plain).toBe(true);
    expect(candidateOptions(v, "soli", 0.5).plain).toBeUndefined();
  });
  it("can be set one way whatever the tension, and reads the old menu's values", () => {
    expect(plainHarmony(sanitizeSettings({ voicing: { spelling: "triads" } }).voicing, 0.9)).toBe(true);
    expect(plainHarmony(sanitizeSettings({ voicing: { spelling: "rich" } }).voicing, 0)).toBe(false);
    expect(sanitizeSettings({ voicing: { plain: "plain" } }).voicing.spelling).toBe("triads");
    expect(sanitizeSettings({ voicing: { plain: "jazz" } }).voicing.spelling).toBe("rich");
    expect(sanitizeSettings({ voicing: { plain: "auto" } }).voicing.spelling).toBe("follow");
    expect(sanitizeSettings({ voicing: { spelling: "loud" } }).voicing.spelling).toBe("follow");
  });
});

describe("settings for the layers", () => {
  it("read colour and spice lists (before amounts) as everywhere", () => {
    const s = sanitizeSettings({ chordColours: ["approach", "x"], spices: ["pedal"] });
    expect(s.chordColours).toEqual({ approach: 1 });
    expect(s.spices).toEqual({ pedal: 1 });
    expect(sanitizeSettings({ chordColours: { mediant: 2 / 3, modal: 0 } }).chordColours).toEqual({ mediant: 2 / 3 });
  });
  it("bring in the page's choices that a setup or an older session kept beside the settings", () => {
    const s = sanitizeSettings({}, { sectionId: "satb", busy: "triplets", withPad: false, tuning: "adaptive", hStyle: "functional" });
    expect(s).toMatchObject({ section: "satb", busy: "triplets", pad: false, tuning: "adaptive", language: "functional" });
    expect(sanitizeSettings({ section: "nope", language: "loud", tuning: "x" })).toMatchObject({ section: "sax-soli", language: "contemporary", tuning: "equal" });
  });
  it("keep the chord channel to the suite's two: 16 (the default, and for anything else) or 1", () => {
    expect(sanitizeSettings({}).chordChannel).toBe(16);
    expect(sanitizeSettings({ chordChannel: 1 }).chordChannel).toBe(1);
    expect(sanitizeSettings({ chordChannel: 7 }).chordChannel).toBe(16);
    expect(sanitizeSettings({ chordChannel: "1" }).chordChannel).toBe(16);
  });
  it("leave the person's preferences out; an older settings object still gives them", () => {
    expect(sanitizeSettings({ versions: 5 }).versions).toBeUndefined();
    expect(sanitizePreferences({ versions: 5, degrees: false, voiceLeading: true })).toEqual({ versions: 5, degrees: false, voiceLeading: true, keepChoices: true });
    expect(sanitizePreferences(null)).toEqual({ versions: 3, degrees: true, voiceLeading: false, keepChoices: true });
    expect(sanitizePreferences({ keepChoices: false }).keepChoices).toBe(false);
    expect(sanitizePreferences({ versions: 40 }).versions).toBe(6);
  });
});

describe("what a change of settings did, in words", () => {
  it("names the setting and both values, and counts the rest", async () => {
    const { settingsChange } = await import("./settings.js");
    const a = sanitizeSettings({}), b = sanitizeSettings({ shape: { tension: 0.6 } });
    expect(settingsChange(a, b)).toBe("Tension 0.50 → 0.60");
    expect(settingsChange(b, a)).toBe("Tension 0.60 → 0.50");
    expect(settingsChange(a, sanitizeSettings({ shape: { tension: 0.6 }, language: "modal" }))).toMatch(/^Language contemporary → modal \(\+ 1 more\)$/);
    expect(settingsChange(a, a)).toBe("nothing");
    // A profile is said by its name, never its id (Consort experience review 2.2).
    const names = { profileName: (id) => ({ "barbershop-tag": "Barbershop tag" })[id] };
    const withProfile = sanitizeSettings({ profile: "barbershop-tag", section: "barbershop" });
    expect(settingsChange(a, withProfile, names)).toBe("Profile your own settings → Barbershop tag, with the layers it sets");
    expect(settingsChange(withProfile, a, names)).toBe("Profile Barbershop tag → your own settings, with the layers it sets");
  });
});
