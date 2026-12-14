import { describe, it, expect } from "vitest";
import { playhead, follow, fromTick, pluginTick } from "./playhead.js";

describe("playhead", () => {
  it("fromTick keeps what is heard from the cue on, moved to 0", () => {
    const notes = [
      { pitch: 60, startTick: 0, durationTicks: 480 },
      { pitch: 62, startTick: 480, durationTicks: 960, curve: { stepTicks: 60, bend: [0], pressure: [1], slide: [0.5] } },
      { pitch: 64, startTick: 1440, durationTicks: 480 },
    ];
    const out = fromTick(notes, 960);
    expect(out).toEqual([
      { pitch: 62, startTick: 0, durationTicks: 480 },        // still sounding: shortened, its curve dropped
      { pitch: 64, startTick: 480, durationTicks: 480 },
    ]);
    expect(fromTick(notes, 0)).toBe(notes);
  });

  it("pluginTick runs back in reverse and turns in ping-pong, from the travel the plugin reports", () => {
    expect(pluginTick({ beat: 7, travel: 1, direction: "reverse", at: 0, bpm: 120 }, 500, 8, 480)).toBeCloseTo(6 * 480);
    expect(pluginTick({ beat: 7.5, travel: 7.5, direction: "pingpong", at: 0, bpm: 120 }, 500, 8, 480)).toBeCloseTo(7.5 * 480);
  });
  it("pluginTick moves the last transport on by the time since, wrapped to the clip", () => {
    expect(pluginTick({ beat: -1, at: 0, bpm: 120 }, 1000, 8, 480)).toBeNull();
    expect(pluginTick({ beat: 1, at: 0, bpm: 120 }, 500, 8, 480)).toBeCloseTo(2 * 480);   // half a second at 120 = a beat
    expect(pluginTick({ beat: 7.5, at: 0, bpm: 120 }, 500, 8, 480)).toBeCloseTo(0.5 * 480); // past the end: wraps
  });

  it("the store tells its subscribers, and follow(null) clears what plays but keeps the cue", () => {
    let n = 0;
    const off = playhead.subscribe(() => { n += 1; });
    playhead.set({ cue: 960 });
    follow({ id: "m0", tick: () => 100 });
    expect(playhead.get()).toEqual({ id: "m0", tick: 100, cue: 960 });
    follow(null);
    expect(playhead.get()).toEqual({ id: null, tick: null, cue: 960 });
    expect(n).toBe(3);
    off();
    playhead.set({ cue: 0 });
  });
});
