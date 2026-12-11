import { describe, expect, it } from "vitest";
import { MIDDLE_C, directedInterval, intervalClass, midiToNoteName, mod12, nameToPc, noteNameToMidi, octaveOf, pcSet, pcToName } from "./pitch.js";

describe("pitch fundamentals", () => {
  it("mod12 normalizes negatives", () => {
    expect(mod12(-1)).toBe(11);
    expect(mod12(12)).toBe(0);
    expect(mod12(-13)).toBe(11);
  });

  it("parses note names including multiple accidentals", () => {
    expect(nameToPc("C")).toBe(0);
    expect(nameToPc("Eb")).toBe(3);
    expect(nameToPc("F#")).toBe(6);
    expect(nameToPc("Cb")).toBe(11);
    expect(nameToPc("B##")).toBe(1);
    expect(nameToPc("bb")).toBe(10);
    expect(nameToPc("H")).toBeUndefined();
    expect(nameToPc("")).toBeUndefined();
  });

  it("renders names under both spelling policies", () => {
    expect(pcToName(3)).toBe("Eb");
    expect(pcToName(3, "sharp")).toBe("D#");
    expect(pcToName(10, "flat")).toBe("Bb");
  });

  it("interval class is symmetric and capped at 6", () => {
    expect(intervalClass(0, 7)).toBe(5);
    expect(intervalClass(7, 0)).toBe(5);
    expect(intervalClass(0, 6)).toBe(6);
    expect(intervalClass(11, 0)).toBe(1);
  });

  it("directed interval picks the short way, tritone resolves to +6", () => {
    expect(directedInterval(0, 7)).toBe(-5);
    expect(directedInterval(0, 5)).toBe(5);
    expect(directedInterval(0, 6)).toBe(6);
    expect(directedInterval(11, 0)).toBe(1);
  });

  it("pcSet sorts, dedupes, and normalizes", () => {
    expect(pcSet([7, 0, 4, 12, -5])).toEqual([0, 4, 7]);
  });
});

describe("middle C is C4 (MIDI 60)", () => {
  it("names octaves in scientific pitch notation", () => {
    expect(MIDDLE_C).toBe(60);
    expect(midiToNoteName(60)).toBe("C4");
    expect(midiToNoteName(69)).toBe("A4");
    expect(midiToNoteName(59)).toBe("B3");
    expect(midiToNoteName(61)).toBe("Db4");
    expect(midiToNoteName(61, "sharp")).toBe("C#4");
    expect(midiToNoteName(0)).toBe("C-1");
    expect(midiToNoteName(127)).toBe("G9");
    expect(midiToNoteName(36)).toBe("C2");
  });

  it("octaveOf floors below zero", () => {
    expect(octaveOf(60)).toBe(4);
    expect(octaveOf(11)).toBe(-1);
    expect(octaveOf(-1)).toBe(-2);
  });

  it("parses names back, round trip", () => {
    expect(noteNameToMidi("C4")).toBe(60);
    expect(noteNameToMidi("F#1")).toBe(30);
    expect(noteNameToMidi("F♯1")).toBe(30);
    expect(noteNameToMidi("Bb3")).toBe(58);
    expect(noteNameToMidi("D♭5")).toBe(73);
    expect(noteNameToMidi("C-1")).toBe(0);
    expect(noteNameToMidi("e4")).toBe(64);
    expect(noteNameToMidi("C")).toBeUndefined();
    expect(noteNameToMidi("H4")).toBeUndefined();
    for (let m = 0; m < 128; m++) expect(noteNameToMidi(midiToNoteName(m, m % 2 ? "sharp" : "flat"))).toBe(m);
  });
});
