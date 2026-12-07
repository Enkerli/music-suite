import { describe, expect, it } from "vitest";
import { applyRoles, framesFromLeadsheet, pulseLine, sanitizeRoles, BARBERSHOP, type MelodyNote } from "../index.js";

const T = 480, BAR = 3 * T;
const n = (beat: number, beats: number, pitch: number, channel?: number) =>
  ({ startTick: beat * T, durationTicks: beats * T, pitch, velocity: 90, ...(channel !== undefined ? { channel } : {}) });
const frames = framesFromLeadsheet("D | D | G | G", { beatsPerBar: 3 });

describe("root and fifth pulse", () => {
  it("every other dm takes the other of root and fifth", () => {
    const lead: MelodyNote[] = [n(0, 6, 62)];
    // D2 (38) over D: the fifth a fourth below is A1 (33); with the range at [36, 55] it goes up to A2 (45) instead.
    const p = pulseLine([n(0, 6, 38)], lead, { beatsPerBar: 3, push: false, alternate: { frames, range: [28, 55] } });
    expect(p.map((x) => x.pitch)).toEqual([38, 33, 38, 33, 38, 33, 38, 33, 38, 33]);
    const up = pulseLine([n(0, 6, 38)], lead, { beatsPerBar: 3, push: false, alternate: { frames, range: [36, 55] } });
    expect(up[1]!.pitch).toBe(45);
    expect(up[0]!.pitch).toBe(38); // the downbeat keeps the voiced pitch
  });
  it("from the fifth, up to the root; another chord tone keeps its pitch", () => {
    const lead: MelodyNote[] = [n(0, 3, 62), n(3, 3, 62)];
    const fifth = pulseLine([n(0, 3, 45)], lead, { beatsPerBar: 3, push: false, alternate: { frames, range: [36, 60] } });
    expect(fifth.map((x) => x.pitch)).toContain(50);
    const third = pulseLine([n(0, 3, 42)], lead, { beatsPerBar: 3, push: false, alternate: { frames, range: [36, 60] } });
    expect(new Set(third.map((x) => x.pitch))).toEqual(new Set([42]));
  });
});

describe("roles", () => {
  const parts = BARBERSHOP.map((part, i) => ({
    part,
    notes: [n(0, 1, 60 - 5 * i, part.channel), n(1, 1, 60 - 5 * i, part.channel), n(2, 1, 60 - 5 * i, part.channel), n(3, 3, 59 - 5 * i, part.channel)],
  }));
  const result = { parts };

  it("leaves everything as voiced without roles", () => {
    expect(applyRoles(result, {}, { frames, beatsPerBar: 3 })).toBe(result);
  });
  it("holds a part: one note per run of a pitch, on its channel", () => {
    const r = applyRoles(result, { tenor: "held" }, { frames, beatsPerBar: 3 });
    const tenor = r.parts.find((p) => p.part.id === "tenor")!;
    expect(tenor.notes).toHaveLength(2);
    expect(tenor.notes[0]!.durationTicks).toBe(BAR);
    expect(tenor.notes[0]!.channel).toBe(BARBERSHOP.find((p) => p.id === "tenor")!.channel);
  });
  it("never changes the lead", () => {
    const leadId = BARBERSHOP.find((p) => p.lead)!.id;
    const r = applyRoles(result, { [leadId]: "held" }, { frames, beatsPerBar: 3 });
    expect(r.parts.find((p) => p.part.id === leadId)!.notes).toHaveLength(4);
  });
  it("a pulse bass answers the lead", () => {
    const r = applyRoles(result, { bass: "steady" }, { frames, beatsPerBar: 3 });
    expect(r.parts.find((p) => p.part.id === "bass")!.notes.map((x) => x.startTick / T)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("sanitizes stored roles", () => {
    expect(sanitizeRoles({ barbershop: { bass: "pulse", tenor: "voiced", lead: "dance" }, x: 3 })).toEqual({ barbershop: { bass: "pulse" } });
    expect(sanitizeRoles(null)).toEqual({});
  });
});
