import { describe, it, expect } from "vitest";
import {
  loopSeconds, loopsElapsed, readPhase, lanePhases,
  initialPlayState, playReducer, isPlaying, playStatus,
  segmentName, statusLine, loopLengthText,
} from "./playback.js";

const run = (s, ...evs) => evs.reduce(playReducer, s);
const near = (a, b) => expect(a).toBeCloseTo(b, 9);

describe("Free or Sync length", () => {
  it("Sync: 4 beats at 120 BPM lasts 2 seconds", () => {
    expect(loopSeconds({ mode: "sync", beats: 4 }, 120)).toBe(2);
  });

  it("Free: seconds are kept within 0.25–20", () => {
    expect(loopSeconds({ mode: "free", seconds: 0.1 })).toBe(0.25);
    expect(loopSeconds({ mode: "free", seconds: 30 })).toBe(20);
  });

  it("Sync anchors to the beat position, whatever the tempo", () => {
    const loop = { mode: "sync", beats: 4 };
    near(loopsElapsed({ ppq: 6, bpm: 90 }, loop), 1.5);
    near(loopsElapsed({ ppq: 6, bpm: 180 }, loop), 1.5); // tempo change: same place
  });

  it("Sync follows a host loop back to bar 1 at once", () => {
    const loop = { mode: "sync", beats: 4 };
    expect(readPhase(loopsElapsed({ ppq: 15.9 }, loop), "forward")).toBeGreaterThan(0.9);
    expect(readPhase(loopsElapsed({ ppq: 0 }, loop), "forward")).toBe(0);
  });

  it("Sync with no beat position counts seconds at the clock's tempo", () => {
    near(loopsElapsed({ seconds: 3, bpm: 120 }, { mode: "sync", beats: 4 }), 1.5);
  });

  it("Free counts seconds; given only beats, converts at the tempo", () => {
    near(loopsElapsed({ seconds: 3 }, { mode: "free", seconds: 2 }), 1.5);
    near(loopsElapsed({ ppq: 6, bpm: 120 }, { mode: "free", seconds: 2 }), 1.5);
  });

  it("says the length in words", () => {
    expect(loopLengthText({ mode: "sync", beats: 1 })).toBe("1 beat");
    expect(loopLengthText({ mode: "sync", beats: 8 })).toBe("8 beats");
    expect(loopLengthText({ mode: "free", seconds: 2.5 })).toBe("2.5 s");
    expect(loopLengthText({ mode: "free", seconds: 0.25 })).toBe("0.25 s");
  });
});

describe("Direction", () => {
  it("forward reads 0 → 1 and wraps", () => {
    near(readPhase(0.25, "forward"), 0.25);
    near(readPhase(1.25, "forward"), 0.25);
  });

  it("reverse starts at the end, with no glide from 0", () => {
    expect(readPhase(0, "reverse")).toBe(1);
    near(readPhase(0.25, "reverse"), 0.75);
  });

  it("ping-pong goes there over one loop and back over the next", () => {
    near(readPhase(0.5, "pingpong"), 0.5);
    near(readPhase(1, "pingpong"), 1);
    near(readPhase(1.5, "pingpong"), 0.5);
    near(readPhase(2, "pingpong"), 0);
  });
});

describe("Per-lane freedom", () => {
  it("lanes follow the shared loop by default", () => {
    expect(lanePhases(0.25, "forward", [{}, {}])).toEqual([0.25, 0.25]);
  });

  it("a lane on its own has its own speed and direction", () => {
    const [a, b] = lanePhases(0.25, "forward", [
      { own: true, speed: 2 },
      { own: true, direction: "reverse" },
    ]);
    near(a, 0.5);
    near(b, 0.75);
  });

  it("lanes in one sync group share the first lane's timing", () => {
    const [a, b, c] = lanePhases(0.25, "forward", [
      { own: true, speed: 3, group: 1 },
      { own: true, speed: 0.5, direction: "reverse", group: 1 },
      { own: true, speed: 0.5 },
    ]);
    near(a, 0.75);
    near(b, 0.75); // follows lane 1, not its own settings
    near(c, 0.125);
  });

  it("a phase offset moves where the lane reads, after direction", () => {
    const [a, b] = lanePhases(0.25, "forward", [{ offset: 0.5 }, { offset: 0.9 }]);
    near(a, 0.75);
    near(b, 0.15);
  });
});

describe("Pause that holds", () => {
  it("with no host, play and pause are the person's", () => {
    let s = initialPlayState();
    expect(playStatus(s)).toBe("paused");
    s = run(s, { type: "toggle" });
    expect(isPlaying(s)).toBe(true);
    expect(s.started).toBe(1);
    s = run(s, { type: "toggle" });
    expect(playStatus(s)).toBe("paused");
  });

  it("under a stopped host the piece is ready and starts with the host", () => {
    let s = initialPlayState({ external: true });
    expect(playStatus(s)).toBe("ready");
    expect(run(s, { type: "toggle" })).toEqual(s); // nothing to pause yet
    s = run(s, { type: "clock", running: true });
    expect(playStatus(s)).toBe("playing");
    expect(s.started).toBe(1);
  });

  it("the person's pause survives the host's routine events", () => {
    let s = run(initialPlayState({ external: true }),
      { type: "clock", running: true }, { type: "toggle" });
    expect(playStatus(s)).toBe("paused");
    s = run(s, { type: "clock", running: true }); // repeated, not a fresh start
    expect(playStatus(s)).toBe("paused");
    expect(statusLine(s)).toMatch(/until you press play or the host starts again/);
  });

  it("a fresh start from the host clears the pause and rewinds", () => {
    let s = run(initialPlayState({ external: true }),
      { type: "clock", running: true }, { type: "toggle" },
      { type: "clock", running: false });
    expect(playStatus(s)).toBe("paused");
    s = run(s, { type: "clock", running: true });
    expect(playStatus(s)).toBe("playing");
    expect(s.started).toBe(2);
  });

  it("a pause left from before the host stopped can be let go", () => {
    const s = run(initialPlayState({ external: true }),
      { type: "clock", running: true }, { type: "toggle" },
      { type: "clock", running: false }, { type: "toggle" });
    expect(playStatus(s)).toBe("ready");
  });

  it("host clock events are ignored without a host", () => {
    const s = initialPlayState();
    expect(run(s, { type: "clock", running: true })).toBe(s);
  });

  it("a host appearing or leaving resets to its stopped state", () => {
    const s = run(initialPlayState({ playing: true }), { type: "external", external: true });
    expect(playStatus(s)).toBe("ready");
  });
});

describe("Words", () => {
  const playing = run(initialPlayState(), { type: "toggle" });
  it("the lit segment says its state and what a press does", () => {
    expect(segmentName("forward", "forward", playing)).toBe("Forward, playing. Press to pause.");
    expect(segmentName("reverse", "forward", playing)).toBe("Reverse. Press to play in reverse.");
  });

  it("a held pause under a stopped host says a press lets it start with the host", () => {
    const s = run(initialPlayState({ external: true }),
      { type: "clock", running: true }, { type: "toggle" }, { type: "clock", running: false });
    expect(segmentName("pingpong", "pingpong", s)).toBe("Ping-pong, paused. Press to start with the host.");
  });
});
