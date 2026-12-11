// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  announce,
  createRovingGroup,
  isActivateKey,
  keyboardProblems,
  nextIndex,
  setSingleKeyShortcuts,
  singleKeyShortcutAllowed,
  singleKeyShortcutsEnabled,
  usesArrowKeys,
  usesOwnKeys,
} from "./keyboard.js";
import { createPcsRing } from "./components/pcs-ring.js";
import { createPitchGrid } from "./components/pitch-grid.js";
import { createCircleView, createStepView } from "./components/rhythm-views.js";
import { createKnob } from "./components/knob.js";
import { createRangeSlider } from "./components/range-slider.js";
import { createPianoRoll } from "./components/piano-roll.js";

afterEach(() => { document.body.replaceChildren(); });

const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("nextIndex", () => {
  it("moves along a line and wraps", () => {
    expect(nextIndex("ArrowRight", 0, 4)).toBe(1);
    expect(nextIndex("ArrowDown", 3, 4)).toBe(0);
    expect(nextIndex("ArrowLeft", 0, 4)).toBe(3);
    expect(nextIndex("Home", 2, 4)).toBe(0);
    expect(nextIndex("End", 0, 4)).toBe(3);
  });

  it("stops at the ends when told not to wrap", () => {
    expect(nextIndex("ArrowRight", 3, 4, { wrap: false })).toBe(3);
    expect(nextIndex("ArrowLeft", 0, 4, { wrap: false })).toBe(0);
  });

  it("moves a whole row in a grid", () => {
    // 3 columns, 7 items: rows [0 1 2] [3 4 5] [6]
    expect(nextIndex("ArrowDown", 1, 7, { cols: 3 })).toBe(4);
    expect(nextIndex("ArrowUp", 4, 7, { cols: 3 })).toBe(1);
    expect(nextIndex("ArrowDown", 5, 7, { cols: 3 })).toBe(2); // wraps to the top of its column
    expect(nextIndex("ArrowUp", 0, 7, { cols: 3 })).toBe(6);   // wraps to the bottom of its column
    expect(nextIndex("ArrowDown", 5, 7, { cols: 3, wrap: false })).toBe(5);
  });

  it("leaves the other arrow pair alone when an axis is given", () => {
    expect(nextIndex("ArrowLeft", 2, 4, { axis: "vertical" })).toBeNull();
    expect(nextIndex("ArrowDown", 2, 4, { axis: "vertical" })).toBe(3);
  });

  it("ignores keys that aren't moves", () => {
    expect(nextIndex("a", 0, 4)).toBeNull();
    expect(nextIndex("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("isActivateKey and usesOwnKeys", () => {
  it("treats Enter and Space as a tap", () => {
    expect(isActivateKey({ key: "Enter" })).toBe(true);
    expect(isActivateKey({ key: " " })).toBe(true);
    expect(isActivateKey({ key: "a" })).toBe(false);
  });

  it("knows which elements use keys themselves", () => {
    const b = document.createElement("button");
    const i = document.createElement("input");
    const d = document.createElement("div");
    const s = document.createElement("div");
    s.setAttribute("role", "slider");
    expect(usesOwnKeys(b)).toBe(true);
    expect(usesOwnKeys(i)).toBe(true);
    expect(usesOwnKeys(s)).toBe(true);
    expect(usesOwnKeys(d)).toBe(false);
    expect(usesOwnKeys(document.body)).toBe(false);
  });
});

describe("usesArrowKeys", () => {
  it("is true for sliders, lists and roving items, false for a plain button", () => {
    const slider = document.createElement("div");
    slider.setAttribute("role", "slider");
    const button = document.createElement("button");
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    group.innerHTML = `<div role="button" tabindex="0"></div><div role="button" tabindex="-1"></div>`;
    document.body.append(group);
    expect(usesArrowKeys(slider)).toBe(true);
    expect(usesArrowKeys(button)).toBe(false);
    expect(usesArrowKeys(group.firstElementChild)).toBe(true);
  });
});

describe("single-key shortcuts can be turned off", () => {
  afterEach(() => { localStorage.clear(); });

  it("are on by default, and the switch is remembered", () => {
    expect(singleKeyShortcutsEnabled()).toBe(true);
    setSingleKeyShortcuts(false);
    expect(singleKeyShortcutsEnabled()).toBe(false);
    expect(JSON.parse(localStorage.getItem("enkerli.prefs.v1"))).toEqual({ singleKeyShortcuts: false });
    setSingleKeyShortcuts(true);
    expect(singleKeyShortcutsEnabled()).toBe(true);
  });

  it("keeps other preferences in the shared record", () => {
    localStorage.setItem("enkerli.prefs.v1", JSON.stringify({ textSize: "large" }));
    setSingleKeyShortcuts(false);
    expect(JSON.parse(localStorage.getItem("enkerli.prefs.v1"))).toEqual({ textSize: "large", singleKeyShortcuts: false });
  });

  it("stand aside for typing and for modifier keys", () => {
    const input = document.createElement("input");
    expect(singleKeyShortcutAllowed({ key: "d", target: document.body })).toBe(true);
    expect(singleKeyShortcutAllowed({ key: "d", target: input })).toBe(false);
    expect(singleKeyShortcutAllowed({ key: "d", metaKey: true, target: document.body })).toBe(false);
    setSingleKeyShortcuts(false);
    expect(singleKeyShortcutAllowed({ key: "d", target: document.body })).toBe(false);
  });
});

describe("createRovingGroup", () => {
  function setup() {
    const host = document.createElement("div");
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", "Things");
    document.body.appendChild(host);
    const pressed = [];
    const render = () => {
      host.replaceChildren(...[0, 1, 2].map((i) => {
        const b = document.createElement("div");
        b.setAttribute("role", "button");
        b.setAttribute("aria-label", `Item ${i}`);
        return b;
      }));
    };
    render();
    const group = createRovingGroup(host, {
      items: () => [...host.children],
      onActivate: (i) => { pressed.push(i); group.remember(); render(); group.refresh(); },
    });
    group.refresh();
    return { host, group, pressed };
  }

  it("is one tab stop that the arrows move", () => {
    const { host } = setup();
    expect([...host.children].map((c) => c.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    host.children[0].focus();
    key(host.children[0], "ArrowRight");
    expect(document.activeElement).toBe(host.children[1]);
    expect(host.children[1].getAttribute("tabindex")).toBe("0");
    expect(host.children[0].getAttribute("tabindex")).toBe("-1");
  });

  it("activates with Enter and keeps focus through a re-render", () => {
    const { host, pressed } = setup();
    host.children[0].focus();
    key(host.children[0], "End");
    key(document.activeElement, "Enter");
    expect(pressed).toEqual([2]);
    expect(document.activeElement).toBe(host.children[2]);
    expect(keyboardProblems(host)).toEqual([]);
  });
});

describe("announce", () => {
  it("uses one status region for every message", () => {
    announce("Lock on");
    announce("Lock off");
    const regions = document.querySelectorAll('[role="status"]');
    expect(regions.length).toBe(1);
    expect(regions[0].textContent).toBe("Lock off");
  });
});

describe("keyboardProblems", () => {
  it("flags a clickable shape that has no role, no name and no tab stop", () => {
    const host = document.createElement("div");
    host.innerHTML = `<svg><rect style="cursor:pointer" data-index="3"></rect></svg>`;
    const problems = keyboardProblems(host);
    expect(problems.some((p) => p.includes("can't be reached by keyboard"))).toBe(true);
    expect(problems.some((p) => p.includes("has no name"))).toBe(true);
    expect(problems.some((p) => p.includes("has no role"))).toBe(true);
  });

  it("flags a roving group with no tab stop", () => {
    const host = document.createElement("div");
    host.innerHTML = `<div role="group" aria-label="g">
      <div role="button" tabindex="-1" aria-label="a"></div>
      <div role="button" tabindex="-1" aria-label="b"></div></div>`;
    expect(keyboardProblems(host)).toEqual([expect.stringContaining("has 0 tab stops")]);
  });

  it("passes a named, focusable control", () => {
    const host = document.createElement("div");
    host.innerHTML = `<button type="button">Play</button><div role="slider" tabindex="0" aria-label="Tempo"></div>`;
    expect(keyboardProblems(host)).toEqual([]);
  });
});

// The shared check, run over every shared component that answers a pointer.
// A new interactive component belongs in this list.
describe("every shared play surface can be reached and named", () => {
  const host = () => { const el = document.createElement("div"); document.body.appendChild(el); return el; };

  it("pitch-class ring", () => {
    const el = host();
    createPcsRing(el, { pcs: [0, 4, 7], onToggle: () => {} });
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("pitch grid", () => {
    const el = host();
    createPitchGrid(el, { layout: "square", rows: 2, cols: 3, baseMidi: 60, onTap: () => {} });
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("rhythm circle", () => {
    const el = host();
    createCircleView(el, { steps: [1, 0, 0, 1, 0, 0, 1, 0], onToggle: () => {} });
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("step lane", () => {
    const el = host();
    createStepView(el, { steps: [1, 0, 0, 1, 0, 0, 1, 0], onToggle: () => {} });
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("knob", () => {
    const el = host();
    createKnob(el, { label: "Cutoff", value: 0.5 });
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("range slider", () => {
    const el = host();
    createRangeSlider(el, {});
    expect(keyboardProblems(el)).toEqual([]);
  });

  it("piano roll", () => {
    const el = host();
    createPianoRoll(el, { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60 }] });
    expect(keyboardProblems(el)).toEqual([]);
  });
});
