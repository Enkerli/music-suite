import { describe, expect, it } from "vitest";
import { snapTick, sanitizeSettings } from "./settings.js";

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
