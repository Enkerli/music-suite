// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createTransport, bindPlayKey, clockText } from "./transport.js";
import { initialPlayState, playReducer } from "../playback.js";

const playing = playReducer(initialPlayState(), { type: "toggle" });
const seg = (host, dir) => host.querySelector(`.es-transport-btn[data-dir="${dir}"]`);

describe("createTransport — direction doubles as play", () => {
  it("draws the three directions, the lit one named with its state", () => {
    const host = document.createElement("div");
    createTransport(host, { direction: "forward", state: playing });
    expect(host.querySelectorAll(".es-transport-btn").length).toBe(3);
    expect(seg(host, "forward").getAttribute("aria-label")).toBe("Forward, playing. Press to pause.");
    expect(seg(host, "forward").getAttribute("aria-pressed")).toBe("true");
    expect(seg(host, "reverse").getAttribute("aria-label")).toBe("Reverse. Press to play in reverse.");
    expect(host.querySelector(".es-transport-word").textContent).toBe("Playing");
  });

  it("a press on the lit segment toggles; on another, changes direction", () => {
    const host = document.createElement("div");
    const onToggle = vi.fn(), onDirection = vi.fn();
    createTransport(host, { direction: "forward", onToggle, onDirection });
    seg(host, "forward").click();
    seg(host, "pingpong").click();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onDirection).toHaveBeenCalledWith("pingpong");
  });

  it("only the lit segment is in the tab order; arrows move between them", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    createTransport(host, { direction: "forward" });
    expect(seg(host, "forward").tabIndex).toBe(0);
    expect(seg(host, "reverse").tabIndex).toBe(-1);
    seg(host, "forward").focus();
    seg(host, "forward").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(seg(host, "reverse"));
    host.remove();
  });

  it("a piece with no direction gets one plain Play and Pause button", () => {
    const host = document.createElement("div");
    const t = createTransport(host, { directions: ["forward"] });
    const b = host.querySelector(".es-transport-btn");
    expect(b.getAttribute("aria-label")).toBe("Play");
    t.update({ state: playing });
    expect(b.getAttribute("aria-label")).toBe("Pause");
  });

  it("a plugin the host starts gets no buttons, only the state and the clock", () => {
    const host = document.createElement("div");
    createTransport(host, { directions: [], state: initialPlayState({ external: true }), clock: { source: "host", bpm: 96 } });
    expect(host.querySelectorAll(".es-transport-btn").length).toBe(0);
    expect(host.querySelector(".es-transport-seg").hidden).toBe(true);
    expect(host.querySelector(".es-transport-word").textContent).toBe("Ready");
    expect(host.querySelector(".es-badge").textContent).toBe("Host, 96 BPM");
  });

  it("says the held pause in full for screen readers", () => {
    const host = document.createElement("div");
    let s = initialPlayState({ external: true });
    s = playReducer(playReducer(s, { type: "clock", running: true }), { type: "toggle" });
    createTransport(host, { state: s, clock: { source: "host", bpm: 96 } });
    expect(host.querySelector("[aria-live]").textContent).toMatch(/Stays paused/);
    expect(host.querySelector(".es-transport-word").textContent).toBe("Paused");
  });
});

describe("createTransport — clock and loop length", () => {
  it("names the clock; the tempo box shows only for the own clock", () => {
    const host = document.createElement("div");
    const t = createTransport(host, { clock: { source: "host", bpm: 96.2 } });
    expect(host.querySelector(".es-badge").textContent).toBe("Host, 96 BPM");
    expect(host.querySelector(".es-transport-tempo").hidden).toBe(true);
    t.update({ clock: { source: "own", bpm: 110 } });
    expect(host.querySelector(".es-transport-tempo").hidden).toBe(false);
    expect(host.querySelector(".es-transport-tempo input").value).toBe("110");
    expect(clockText({ source: "midi", bpm: 120 })).toBe("MIDI clock, 120 BPM");
  });

  it("with nothing to play, the button stays pressable and says why", () => {
    const host = document.createElement("div");
    const onToggle = vi.fn();
    const t = createTransport(host, { directions: ["forward"], unavailable: "Nothing to play yet.", onToggle });
    const b = host.querySelector(".es-transport-btn");
    expect(b.getAttribute("aria-disabled")).toBe("true");
    expect(b.title).toBe("Nothing to play yet.");
    b.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
    t.update({ unavailable: null });
    expect(b.hasAttribute("aria-disabled")).toBe(false);
  });

  it("a page with its own tempo box can leave the clock out", () => {
    const host = document.createElement("div");
    createTransport(host, { directions: ["forward"], clock: null });
    expect(host.querySelector(".es-transport-clock").hidden).toBe(true);
  });

  it("Sync shows beats, Free shows seconds, and the toggle swaps them", () => {
    const host = document.createElement("div");
    const onLoop = vi.fn();
    const t = createTransport(host, { loop: { mode: "sync", beats: 4, seconds: 2 }, onLoop });
    const slider = host.querySelector(".es-transport-length");
    expect(slider.getAttribute("aria-valuetext")).toBe("4 beats");
    host.querySelector(".es-transport-loop .es-btn").click();
    expect(onLoop).toHaveBeenCalledWith({ mode: "free", beats: 4, seconds: 2 });
    t.update({ loop: { mode: "free", beats: 4, seconds: 2 } });
    expect(slider.getAttribute("aria-valuetext")).toBe("2 s");
  });

  it("note players can keep beats only", () => {
    const host = document.createElement("div");
    createTransport(host, { loop: { mode: "free", seconds: 3, beats: 8 }, freeAllowed: false });
    expect(host.querySelector(".es-transport-loop .es-btn").hidden).toBe(true);
    expect(host.querySelector(".es-transport-length").getAttribute("aria-valuetext")).toBe("8 beats");
  });

  it("no loop, no loop controls", () => {
    const host = document.createElement("div");
    createTransport(host, {});
    expect(host.querySelector(".es-transport-loop").hidden).toBe(true);
  });
});

describe("bindPlayKey — Space plays from anywhere outside panels", () => {
  const press = (target, init = {}) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true, ...init }));

  it("toggles from the page, restarts with Shift", () => {
    const onToggle = vi.fn(), onRestart = vi.fn();
    const off = bindPlayKey(onToggle, { onRestart });
    press(document.body);
    press(document.body, { shiftKey: true });
    off();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it("leaves typing, buttons and open panels alone", () => {
    const onToggle = vi.fn();
    const off = bindPlayKey(onToggle);
    const input = document.createElement("input");
    const panel = document.createElement("div");
    panel.dataset.esPanel = "";
    const inner = document.createElement("span");
    panel.appendChild(inner);
    document.body.append(input, panel);
    press(input);
    press(inner);
    off();
    input.remove(); panel.remove();
    expect(onToggle).not.toHaveBeenCalled();
  });
});
