import { describe, it, expect } from "vitest";
import { isOwnPort, takeEcho } from "./midi-guard.js";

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
