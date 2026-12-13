// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from "vitest";
import { createPlayhead, playheadFrame, motionLevel } from "./playhead.js";
import { createTransport } from "./transport.js";
import { beatAt, positionText, travelToBeat } from "../playback.js";

afterEach(() => document.documentElement.removeAttribute("data-es-motion"));

describe("beatAt — glide between clock reports", () => {
  it("moves on at the reported tempo since the report came", () => {
    // 120 BPM = 2 beats a second; 250 ms later = half a beat on.
    expect(beatAt({ playing: true, beat: 3, bpm: 120, at: 1000 }, 1250)).toBeCloseTo(3.5);
  });
  it("wraps at a looping clip's length", () => {
    expect(beatAt({ playing: true, beat: 15.5, bpm: 120, at: 0 }, 500, 16)).toBeCloseTo(0.5);
  });
  it("is null when the clock isn't running", () => {
    expect(beatAt({ playing: false, beat: 3, bpm: 120 }, 0)).toBeNull();
    expect(beatAt({ beat: -1 }, 0)).toBeNull();
    expect(beatAt(null, 0)).toBeNull();
  });
  it("glides backwards in reverse, from the travel the clock reports", () => {
    // 1 beat travelled in a 4-beat clip = beat 3; half a beat later = beat 2.5.
    expect(beatAt({ playing: true, beat: 3, travel: 1, direction: "reverse", bpm: 120, at: 0 }, 250, 4)).toBeCloseTo(2.5);
  });
  it("turns at the end in ping-pong", () => {
    // 3.5 beats travelled, half a beat on = 4: the far end; another beat = back at 3.
    expect(beatAt({ playing: true, beat: 3.5, travel: 3.5, direction: "pingpong", bpm: 120, at: 0 }, 250, 4)).toBeCloseTo(4);
    expect(beatAt({ playing: true, beat: 3.5, travel: 3.5, direction: "pingpong", bpm: 120, at: 0 }, 750, 4)).toBeCloseTo(3);
  });
  it("maps travel the way the scheduler does", () => {
    expect(travelToBeat(0, 4, "reverse")).toBe(0);
    expect(travelToBeat(0.5, 4, "reverse")).toBeCloseTo(3.5);
    expect(travelToBeat(5, 4, "pingpong")).toBeCloseTo(3);
    expect(travelToBeat(9, 4, "pingpong")).toBeCloseTo(1);
    expect(travelToBeat(5, 4, "forward")).toBeCloseTo(1);
  });
  it("says the position counted from 1", () => {
    expect(positionText(0)).toBe("Bar 1, beat 1");
    expect(positionText(9.5)).toBe("Bar 3, beat 2");
    expect(positionText(5, 3)).toBe("Bar 2, beat 3");
    expect(positionText(null)).toBe("");
  });
});

describe("motion follows the person's choice", () => {
  it("full moves every frame, reduced once a beat, still draws no line", () => {
    expect(playheadFrame(2.4, "full").drawAt).toBeCloseTo(2.4);
    expect(playheadFrame(2.4, "reduced").drawAt).toBe(2);
    expect(playheadFrame(2.4, "still").drawAt).toBeNull();
    expect(playheadFrame(2.4, "still").text).toBe("Bar 1, beat 3");
  });
  it("reads Display and play's choice from the page", () => {
    document.documentElement.setAttribute("data-es-motion", "still");
    expect(motionLevel()).toBe("still");
  });
});

describe("createPlayhead", () => {
  it("hands views a new frame only when what they draw changes", () => {
    document.documentElement.setAttribute("data-es-motion", "reduced");
    let t = 0;
    const report = { playing: true, beat: 0, bpm: 60, at: 0 }; // one beat a second
    const frames = [];
    const ph = createPlayhead({ read: () => report, now: () => t, onFrame: (f) => frames.push(f) });
    ph.stop();
    t = 400; ph.tick(); // still beat 0: nothing new
    t = 1100; ph.tick(); // beat 1
    expect(frames.map((f) => f.drawAt)).toEqual([0, 1]);
    expect(frames[1].text).toBe("Bar 1, beat 2");
  });

  it("feeds the transport's position in words", () => {
    const host = document.createElement("div");
    const t = createTransport(host, {});
    expect(host.querySelector(".es-transport-pos").hidden).toBe(true);
    t.update({ position: 9.5 });
    expect(host.querySelector(".es-transport-pos").textContent).toBe("Bar 3, beat 2");
  });
});
