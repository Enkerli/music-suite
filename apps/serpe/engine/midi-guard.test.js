import { describe, it, expect } from "vitest";
import { isOwnPort, takeEcho, onListenChannel, hitGate } from "./midi-guard.js";

const ports = {
  inputs: [{ id: "in-1", name: "IAC Driver Bus 1" }, { id: "in-2", name: "Launchpad X" }],
  outputs: [{ id: "out-1", name: "IAC Driver Bus 1" }, { id: "out-2", name: "Bitwig In" }],
};

describe("isOwnPort", () => {
  it("knows the two sides of an IAC bus are one port, though their ids differ", () => {
    expect(isOwnPort("in-1", "out-1", ports)).toBe(true);
  });
  it("lets a controller through while Serpe plays elsewhere", () => {
    expect(isOwnPort("in-2", "out-1", ports)).toBe(false);
    expect(isOwnPort("in-1", "out-2", ports)).toBe(false);
  });
  it("needs both an input and an output", () => {
    expect(isOwnPort("in-1", "", ports)).toBe(false);
    expect(isOwnPort("", "out-1", ports)).toBe(false);
  });
  it("still treats one id on both sides as the same port", () => {
    expect(isOwnPort("x", "x", { inputs: [], outputs: [] })).toBe(true);
  });
});

describe("takeEcho", () => {
  it("drops one echo of a sent note and lets the next one through", () => {
    const sent = [{ n: 60, c: 1, t: 1000 }];
    expect(takeEcho(sent, { note: 60, channel: 1 }, 1010)).toBe(true);
    expect(takeEcho(sent, { note: 60, channel: 1 }, 1020)).toBe(false);
  });
  it("forgets sent notes after the window and ignores other notes", () => {
    const sent = [{ n: 60, c: 1, t: 1000 }];
    expect(takeEcho(sent, { note: 62, channel: 1 }, 1010)).toBe(false);
    expect(takeEcho(sent, { note: 60, channel: 1 }, 1300)).toBe(false);
    expect(sent.length).toBe(0);
  });
});

describe("onListenChannel", () => {
  it("listens on one channel, or on all of them with 0", () => {
    expect(onListenChannel(1, 1)).toBe(true);
    expect(onListenChannel(1, 2)).toBe(false);
    expect(onListenChannel(0, 16)).toBe(true);
  });
});

describe("hitGate", () => {
  it("counts one note sent on all 16 channels as one hit, and notices", () => {
    const g = {};
    const r = [];
    for (let ch = 1; ch <= 16; ch++) r.push(hitGate(g, { note: 60, channel: ch }, 1000 + ch * 0.1));
    expect(r.filter((x) => x.hit).length).toBe(1);
    expect(r[15].spread).toBe(true);
  });
  it("counts a chord as one hit without calling it spread", () => {
    const g = {};
    expect(hitGate(g, { note: 60, channel: 1 }, 1000).hit).toBe(true);
    const r = hitGate(g, { note: 64, channel: 1 }, 1003);
    expect(r.hit).toBe(false);
    expect(r.spread).toBe(false);
  });
  it("lets the next hit through once the moment has passed", () => {
    const g = {};
    hitGate(g, { note: 60, channel: 1 }, 1000);
    expect(hitGate(g, { note: 60, channel: 1 }, 1100).hit).toBe(true);
  });
});
