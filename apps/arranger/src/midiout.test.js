import { describe, expect, it } from "vitest";
import { perform, controlEvents, setupMessages } from "@enkerli/arrange";
import { midiSchedule } from "./midiout.js";

describe("the page's MIDI out", () => {
  it("setup first; at a tick, note-offs, then controllers, then note-ons", () => {
    const notes = [
      { pitch: 60, startTick: 0, durationTicks: 480, velocity: 90, channel: 1 },
      { pitch: 62, startTick: 480, durationTicks: 480, velocity: 200, channel: 1 },
    ];
    const events = [{ tick: 480, bytes: [0xe1, 0, 70] }, { tick: 0, bytes: [0xe1, 0, 64] }];
    const s = midiSchedule(notes, { events, setup: [[0xb0, 101, 0]] });
    expect(s.map((x) => [x.tick, x.bytes[0]])).toEqual([
      [0, 0xb0], [0, 0xe1], [0, 0x91], [480, 0x81], [480, 0xe1], [480, 0x91], [960, 0x81],
    ]);
    expect(s[5].bytes[2]).toBe(127); // velocity kept in range
  });
  it("in MPE, each note's own channel carries its curves, before its note-on", () => {
    const parts = [0, 1, 2].map((i) => ({ notes: [{ pitch: 72 - 4 * i, startTick: 0, durationTicks: 1920 }], lead: i === 0, channel: i }));
    const played = perform(parts, { output: "mpe", bpm: 120 });
    const s = midiSchedule(played, { events: controlEvents(played, { output: "mpe" }), setup: setupMessages("mpe", []) });
    for (const n of played) {
      const on = s.findIndex((x) => x.bytes[0] === (0x90 | n.channel) && x.bytes[1] === n.pitch);
      const bend = s.findIndex((x) => x.bytes[0] === (0xe0 | n.channel));
      expect(bend).toBeGreaterThanOrEqual(0);
      expect(bend).toBeLessThan(on);
    }
    expect(new Set(played.map((n) => n.channel)).size).toBe(3);
  });
});
