// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPcsRing, maskToPcs, pcsToMask } from "./pcs-ring.js";
import { createPitchGrid, layoutCells } from "./pitch-grid.js";
import { describeLanes } from "./rhythm-views.js";
import { createPianoRoll, describeNotes, layoutNotes } from "./piano-roll.js";
import { createSection } from "./section.js";
import { createRangeSlider, midiName } from "./range-slider.js";
import { createKnob } from "./knob.js";
import { PITCH_CLASS_COLORS, padColor, padInk } from "./pitch-class-colors.js";
import { createGlobalCluster } from "./global-cluster.js";

describe("pcs mask codec (leftmost = LSB, CONVENTIONS.md)", () => {
  it("C ionian 2741 decodes pc i = bit i", () => {
    expect([...maskToPcs(2741)].sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11]);
  });
  it("round-trips", () => {
    expect(pcsToMask(maskToPcs(0x92 << 4))).toBe(0x92 << 4);
    expect(pcsToMask([0])).toBe(0b000000000001);
    expect(pcsToMask([11])).toBe(0b100000000000);
  });
});

describe("pcs ring", () => {
  it("renders 12 segments and marks active ones", () => {
    const el = document.createElement("div");
    const ring = createPcsRing(el, { pcs: 2773, root: 0 });
    const paths = el.querySelectorAll("path");
    expect(paths).toHaveLength(12);
    expect(paths[0].getAttribute("fill")).toBe("var(--es-accent)");
    expect(paths[1].getAttribute("fill")).toBe("var(--es-bg-sunken)");
    expect(ring.mask).toBe(2773);
    expect(el.querySelectorAll("circle")).toHaveLength(1); // root marker
  });

  it("toggle callback fires with the next state", () => {
    const el = document.createElement("div");
    const onToggle = vi.fn();
    createPcsRing(el, { pcs: [0], onToggle });
    el.querySelector('path[data-pc="0"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onToggle).toHaveBeenCalledWith(0, false);
    el.querySelector('path[data-pc="3"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onToggle).toHaveBeenCalledWith(3, true);
  });

  it("update() re-renders", () => {
    const el = document.createElement("div");
    const ring = createPcsRing(el, { pcs: [] });
    ring.update({ pcs: [5], colorByPc: true });
    expect(el.querySelector('path[data-pc="5"]').getAttribute("fill")).toBe("var(--es-pc-5)");
  });

  it("keeps keyboard focus on the same segment after a toggle re-renders", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let ring;
    ring = createPcsRing(el, { pcs: [], onToggle: (pc, on) => ring.update({ pcs: on ? [pc] : [] }) });
    el.querySelector('path[data-pc="4"]').focus();
    el.querySelector('path[data-pc="4"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-pc")).toBe("4");
    expect(document.activeElement?.getAttribute("aria-pressed")).toBe("true");
    el.remove();
  });
});

describe("pitch grid", () => {
  it("hex layout alternates row lengths and pitches isomorphically", () => {
    const cells = layoutCells({ layout: "hex", rows: 3, cols: 4, baseMidi: 48, rowStep: 5, colStep: 2 });
    expect(cells.filter((c) => c.row === 0)).toHaveLength(4);
    expect(cells.filter((c) => c.row === 1)).toHaveLength(3);
    const bottomLeft = cells.find((c) => c.row === 2 && c.col === 0);
    expect(bottomLeft.midi).toBe(48);
    expect(cells.find((c) => c.row === 1 && c.col === 0).midi).toBe(53); // +rowStep
    expect(cells.find((c) => c.row === 2 && c.col === 1).midi).toBe(50); // +colStep
  });

  it("square layout keeps full rows and highlights pcs", () => {
    const el = document.createElement("div");
    const grid = createPitchGrid(el, { layout: "square", rows: 2, cols: 3, highlight: [0] });
    expect(el.querySelectorAll("rect")).toHaveLength(6);
    const c48 = el.querySelector('rect[data-midi="48"]');
    expect(c48.getAttribute("fill")).toBe("var(--es-dim-breath)");
    grid.update({ highlight: [] });
    expect(el.querySelector('rect[data-midi="48"]').getAttribute("fill")).toBe("var(--es-bg-raised)");
  });

  it("hex Exquis geometry: NE = +4 (major 3rd), NW = +3 (minor 3rd), E = +1 (Q5)", () => {
    const cells = layoutCells({ layout: "hex", rows: 5, cols: 5, baseMidi: 48, rowStep: 4, colStep: 1 });
    const at = (r, c) => cells.find((x) => x.row === r && x.col === c);
    const base = at(2, 2);
    expect(at(1, 2).midi - base.midi).toBe(4); // NE major third
    expect(at(1, 1).midi - base.midi).toBe(3); // NW minor third
    expect(at(2, 3).midi - base.midi).toBe(1); // East semitone
  });

  it("square Q5 geometry: chromatic rows in fourths, 5×5 spans two octaves", () => {
    const cells = layoutCells({ layout: "square", rows: 5, cols: 5, baseMidi: 48, rowStep: 5, colStep: 1 });
    const at = (r, c) => cells.find((x) => x.row === r && x.col === c);
    expect(at(2, 0).midi - at(3, 0).midi).toBe(5); // a row up = a fourth
    expect(at(2, 1).midi - at(2, 0).midi).toBe(1); // a column right = a semitone
    const span = Math.max(...cells.map((c) => c.midi)) - Math.min(...cells.map((c) => c.midi));
    expect(span).toBe(24); // two octaves
  });

  it("chord-scale role overlay styles cells by role + glyph, not colour alone (Q5)", () => {
    const el = document.createElement("div");
    const roles = new Map([[0, "chord"], [2, "scale"], [4, "tension"], [5, "avoid"]]);
    createPitchGrid(el, { layout: "square", rows: 1, cols: 6, baseMidi: 48, colStep: 1, roles, now: [0] });
    const cell = (m) => el.querySelector(`rect[data-midi="${m}"]`);
    expect(cell(48).getAttribute("fill")).toBe("var(--es-accent)"); // chord solid
    expect(cell(50).getAttribute("stroke-dasharray")).toBeNull(); // scale solid outline
    expect(cell(52).getAttribute("stroke-dasharray")).toBe("2 2"); // tension dotted
    expect(cell(53).getAttribute("stroke-dasharray")).toBe("3 2"); // avoid dashed
    expect([...el.querySelectorAll("text")].some((t) => t.textContent === "⊘")).toBe(true); // avoid glyph
    expect(cell(48).classList.contains("es-pg-now")).toBe(true); // sounding pulse
  });

  it("colorByPc paints each cell by its pitch class (Exquis pad tokens)", () => {
    const el = document.createElement("div");
    createPitchGrid(el, { layout: "square", rows: 1, cols: 3, baseMidi: 48, colStep: 2, colorByPc: true });
    // 48=C(pc0), 50=D(pc2), 52=E(pc4)
    expect(el.querySelector('rect[data-midi="48"]').getAttribute("fill")).toBe("var(--es-pc-pad-0)");
    expect(el.querySelector('rect[data-midi="50"]').getAttribute("fill")).toBe("var(--es-pc-pad-2)");
    expect(el.querySelector("text").getAttribute("fill")).toBe("var(--es-pc-pad-ink-0)");
  });

  it("tappable cells have a spoken name and an on/off state", () => {
    const el = document.createElement("div");
    createPitchGrid(el, { layout: "square", rows: 1, cols: 2, baseMidi: 60, colStep: 1, highlight: [0], onTap: () => {} });
    const c4 = el.querySelector('rect[data-midi="60"]');
    expect(c4.getAttribute("aria-label")).toBe("C4");
    expect(c4.getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector('rect[data-midi="61"]').getAttribute("aria-pressed")).toBe("false");
  });

  it("read-only cells stay out of the tab order", () => {
    const el = document.createElement("div");
    createPitchGrid(el, { layout: "square", rows: 1, cols: 2 });
    expect(el.querySelector("rect").getAttribute("tabindex")).toBeNull();
    expect(el.querySelector("rect").getAttribute("aria-pressed")).toBeNull();
  });

  it("keeps keyboard focus on the same cell after a tap re-renders", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let grid;
    grid = createPitchGrid(el, {
      layout: "square", rows: 2, cols: 3, baseMidi: 48, rowStep: 1, colStep: 1,
      onTap: (cell) => grid.update({ highlight: [cell.pc] }),
    });
    // MIDI 49 sits on two cells here (row 1 col 1, row 0 col 0); focus must
    // come back to the one that was pressed, not the first match.
    const pressed = el.querySelector('rect[data-cell="0,0"]');
    pressed.focus();
    pressed.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-cell")).toBe("0,0");
    expect(document.activeElement?.getAttribute("aria-pressed")).toBe("true");
    el.remove();
  });
});

describe("canonical pitch-class colours (Exquis Chromeful)", () => {
  it("has 12 entries, pc0 = yellow C with black ink", () => {
    expect(PITCH_CLASS_COLORS).toHaveLength(12);
    expect(PITCH_CLASS_COLORS[0]).toEqual({ name: "C", pad: "#f2f20d", ink: "#0d0d0d" });
    expect(padColor(1)).toBe("#7f0df2"); // C♯ purple
    expect(padInk(1)).toBe("#ffffff");   // white ink on purple
    expect(padInk(6)).toBe("#ffffff");   // white ink on blue F♯
  });
  it("wraps octaves", () => {
    expect(padColor(12)).toBe(padColor(0));
    expect(padColor(-1)).toBe(padColor(11));
  });
});

describe("piano roll layout (pure)", () => {
  const notes = [
    { startBeat: 0, lengthBeats: 2, pitch: 60, velocity: 100 },
    { startBeat: 2, lengthBeats: 2, pitch: 64 },
  ];

  it("maps beats to x and pitch to descending y", () => {
    const { rects, pxPerBeat } = layoutNotes(notes, { width: 400, height: 100, lengthBeats: 4 });
    expect(pxPerBeat).toBe(100);
    expect(rects[0].x).toBe(0);
    expect(rects[1].x).toBe(200);
    expect(rects[1].y).toBeLessThan(rects[0].y); // higher pitch sits higher
  });

  it("guarantees at least an octave of vertical range", () => {
    const { lo, hi } = layoutNotes([{ startBeat: 0, lengthBeats: 1, pitch: 60 }], { width: 100, height: 100 });
    expect(hi - lo).toBeGreaterThanOrEqual(12);
  });

  it("handles empty input", () => {
    expect(layoutNotes([], { width: 100, height: 100 }).rects).toEqual([]);
  });
});

describe("piano roll note list (the canvas as text)", () => {
  it("groups notes by onset, in time order, with bar and beat", () => {
    expect(describeNotes([
      { startBeat: 4.5, lengthBeats: 1, pitch: 67 },
      { startBeat: 0, lengthBeats: 2, pitch: 64 },
      { startBeat: 0, lengthBeats: 2, pitch: 60 },
      { startBeat: 4.5, lengthBeats: 0.5, pitch: 71 },
    ])).toEqual([
      "Bar 1, beat 1: C4 E4, 2 beats",
      "Bar 2, beat 1.5: G4 1 beat, B4 0.5 beats",
    ]);
  });

  it("follows the bar length", () => {
    expect(describeNotes([{ startBeat: 3, lengthBeats: 1, pitch: 60 }], { beatsPerBar: 3 }))
      .toEqual(["Bar 2, beat 1: C4, 1 beat"]);
  });

  it("puts the list under a Notes disclosure, and counts the notes in the picture's name", () => {
    const el = document.createElement("div");
    const roll = createPianoRoll(el, { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60 }] });
    expect(el.querySelector("summary").textContent).toBe("Notes (1)");
    expect(el.querySelectorAll("li").length).toBe(1);
    expect(el.querySelector("canvas").getAttribute("aria-label")).toBe("Piano roll, 1 note");
    roll.update({ notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60 }, { startBeat: 1, lengthBeats: 1, pitch: 62 }] });
    expect(el.querySelectorAll("li").length).toBe(2);
    expect(el.querySelector("summary").textContent).toBe("Notes (2)");
  });

  it("can keep the list for screen readers only, or leave it out", () => {
    const hidden = document.createElement("div");
    createPianoRoll(hidden, { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60 }], noteList: "hidden" });
    expect(hidden.querySelector("details")).toBeNull();
    expect(hidden.querySelector("ol li").textContent).toBe("Bar 1, beat 1: C4, 1 beat");
    const none = document.createElement("div");
    createPianoRoll(none, { notes: [{ startBeat: 0, lengthBeats: 1, pitch: 60 }], noteList: "none" });
    expect(none.querySelector("ol")).toBeNull();
  });
});

describe("range slider (dual-thumb output range)", () => {
  it("midiName maps notes (middle C = C4)", () => {
    expect(midiName(60)).toBe("C4");
    expect(midiName(69)).toBe("A4");
    expect(midiName(0)).toBe("C-1");
  });

  it("renders two role=slider thumbs with aria values and a band", () => {
    const el = document.createElement("div");
    createRangeSlider(el, { min: 24, max: 96, values: [36, 84], format: midiName });
    const thumbs = el.querySelectorAll('[role="slider"]');
    expect(thumbs).toHaveLength(2);
    expect(thumbs[0].getAttribute("aria-valuenow")).toBe("36");
    expect(thumbs[1].getAttribute("aria-valuetext")).toBe("C6"); // 84
    expect(el.querySelector(".es-range-band")).not.toBeNull();
  });

  it("emits onChange and exposes values; update() re-renders", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const slider = createRangeSlider(el, { min: 0, max: 100, values: [25, 75], onChange });
    expect(onChange).toHaveBeenLastCalledWith(25, 75); // fires once on init
    expect(slider.values).toEqual([25, 75]);
    slider.update({ values: [10, 90] });
    expect(slider.values).toEqual([10, 90]);
  });

  it("keyboard: arrows step, shift jumps an octave, thumbs never cross", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const slider = createRangeSlider(el, { min: 0, max: 48, step: 1, values: [10, 12], onChange });
    const [lo, hi] = el.querySelectorAll('[role="slider"]');
    lo.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
    // +12 would be 22, but the high thumb at 12 is the ceiling → pinned to 12
    expect(slider.values[0]).toBe(12);
    hi.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(slider.values[1]).toBe(48);
  });
});

describe("knob (docs/DESIGN_AGENT_ANSWERS.md §3 — a slider that looks like a knob)", () => {
  it("renders role=slider with aria values and a visible readout + label", () => {
    const el = document.createElement("div");
    createKnob(el, { min: 0, max: 1, value: 0.3, label: "pocket", format: (v) => `${Math.round(v * 100)}%` });
    const body = el.querySelector('[role="slider"]');
    expect(body).not.toBeNull();
    expect(body.getAttribute("aria-label")).toBe("pocket");
    expect(body.getAttribute("aria-valuenow")).toBe("0.3");
    expect(body.getAttribute("aria-valuetext")).toBe("30%");
    expect(el.querySelector(".es-knob-readout").value).toBe("30%");
    expect(el.querySelector(".es-knob-label").textContent).toBe("pocket");
  });

  it("emits onChange and exposes value; update() re-renders", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const knob = createKnob(el, { min: 0, max: 100, value: 25, onChange });
    expect(knob.value).toBe(25);
    knob.update({ value: 60 });
    expect(knob.value).toBe(60);
    expect(el.querySelector(".es-knob-readout").value).toBe("60");
  });

  it("keyboard: arrows step, PageUp/Down jump, Home/End clamp to range", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const knob = createKnob(el, { min: 0, max: 10, step: 1, value: 5, onChange });
    const body = el.querySelector('[role="slider"]');
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(knob.value).toBe(6);
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(knob.value).toBe(5);
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    expect(knob.value).toBe(10); // big step = step*10 (5+10=15), clamped to max
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    expect(knob.value).toBe(0); // 10-10=0, clamped to min (same value, different route)
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(knob.value).toBe(10);
    body.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(knob.value).toBe(0);
    expect(onChange).toHaveBeenCalled();
  });

  it("double-click resets to the default value (initial value, unless overridden)", () => {
    const el = document.createElement("div");
    const knob = createKnob(el, { min: 0, max: 1, value: 0.2, default: 0.5 });
    knob.update({ value: 0.9 });
    expect(knob.value).toBe(0.9);
    el.querySelector(".es-knob-body").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(knob.value).toBe(0.5);
  });

  it("click-to-type: the readout is a real editable input that commits on change", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const knob = createKnob(el, { min: 0, max: 1, step: 0.01, value: 0.2, onChange });
    const readout = el.querySelector(".es-knob-readout");
    readout.value = "0.77";
    readout.dispatchEvent(new Event("change", { bubbles: true }));
    expect(knob.value).toBe(0.77);
    expect(onChange).toHaveBeenLastCalledWith(0.77);
  });

  it("garbage typed into the readout is rejected, not silently coerced to 0", () => {
    const el = document.createElement("div");
    const knob = createKnob(el, { min: 0, max: 1, value: 0.4 });
    const readout = el.querySelector(".es-knob-readout");
    readout.value = "not a number";
    readout.dispatchEvent(new Event("change", { bubbles: true }));
    expect(knob.value).toBe(0.4); // unchanged
  });

  it("the readout is a real <input> that can hold a FORMATTED string, not just a bare number — " +
     "a type=number input would silently empty itself on a value like \"50%\"", () => {
    const el = document.createElement("div");
    const onChange = vi.fn();
    const knob = createKnob(el, {
      min: 0, max: 1, value: 0.2, onChange, format: (v) => `${Math.round(v * 100)}%`,
    });
    const readout = el.querySelector(".es-knob-readout");
    expect(readout.type).toBe("text");
    expect(readout.value).toBe("20%"); // survives, unlike type=number
    // Re-typing the formatted percent string itself parses back correctly.
    readout.value = "75%";
    readout.dispatchEvent(new Event("change", { bubbles: true }));
    expect(knob.value).toBe(0.75);
    expect(onChange).toHaveBeenLastCalledWith(0.75);
  });

  it("carries a per-dial hue through as a CSS custom property, for color-coded dial rows", () => {
    const el = document.createElement("div");
    createKnob(el, { hue: "var(--es-dim-pressure)" });
    expect(el.querySelector(".es-knob").style.getPropertyValue("--es-knob-hue")).toBe("var(--es-dim-pressure)");
  });
});

describe("collapsible section", () => {
  it("builds the es-section shell and reports toggles", () => {
    const host = document.createElement("div");
    const onToggle = vi.fn();
    const { body, details } = createSection(host, { title: "Quantizer", open: false, onToggle });
    expect(details.className).toBe("es-section");
    expect(details.open).toBe(false);
    expect(details.querySelector("summary").textContent).toBe("Quantizer");
    body.textContent = "content";
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(onToggle).toHaveBeenCalledWith(true);
  });
});

describe("global cluster (the shared frame)", () => {
  afterEach(() => {
    localStorage.clear();
    for (const a of ["data-theme", "data-es-text-size", "data-es-spacing", "data-es-motion"]) {
      document.documentElement.removeAttribute(a);
    }
    document.body.textContent = "";
  });

  it("renders the slots in the canonical order with stable ids", () => {
    const el = document.createElement("div");
    createGlobalCluster(el, {
      midi: { outputs: [{ id: "o1", name: "IAC Bus 1" }] },
      library: { count: 3, onToggle: () => {} },
    });
    const ids = [...el.querySelectorAll(".es-cluster > * > button, .es-cluster > button")].map((b) => b.id);
    expect(ids).toEqual(["display-toggle", "midi-chip", "library-toggle"]);
    expect(el.querySelector(".lib-count-badge").textContent).toBe("3");
  });

  it("omits MIDI/library slots when not configured — nothing reflows", () => {
    const el = document.createElement("div");
    createGlobalCluster(el, {});
    expect(el.querySelector("#display-toggle")).not.toBeNull();
    expect(el.querySelector("#midi-chip")).toBeNull();
    expect(el.querySelector("#library-toggle")).toBeNull();
  });

  it("the theme button and the Cozy/Dense toggle are gone", () => {
    const el = document.createElement("div");
    createGlobalCluster(el, { densityTarget: document.createElement("div") });
    expect(el.querySelector("#theme-toggle")).toBeNull();
    expect(el.querySelector("#density-toggle")).toBeNull();
    expect(el.textContent).not.toMatch(/Cozy|Dense/);
  });

  it("Display and play is a disclosure: labelled, expands, never a modal", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    createGlobalCluster(el, {});
    const btn = el.querySelector("#display-toggle");
    const panel = document.getElementById(btn.getAttribute("aria-controls"));
    expect(btn.textContent).toContain("Display and play");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    expect(panel.getAttribute("role")).toBe("group");
    expect(panel.getAttribute("aria-modal")).toBeNull();
    expect(document.getElementById(panel.getAttribute("aria-labelledby")).textContent).toBe("Display and play");
    btn.click();
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(btn.nextElementSibling).toBe(panel); // Tab goes straight into it
    btn.click();
    expect(panel.hidden).toBe(true);
  });

  it("has the four options as labelled radio groups, System checked first", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    createGlobalCluster(el, {});
    el.querySelector("#display-toggle").click();
    const fields = [...el.querySelectorAll("fieldset")];
    expect(fields.map((f) => f.querySelector("legend").textContent))
      .toEqual(["Colour scheme", "Text size", "Spacing", "Motion"]);
    for (const f of fields) {
      const radios = [...f.querySelectorAll('input[type="radio"]')];
      expect(radios.length).toBe(3);
      expect(new Set(radios.map((r) => r.name)).size).toBe(1); // one group: arrows move within it
      for (const r of radios) expect(r.closest("label").textContent.trim()).not.toBe("");
      expect(radios[0].checked).toBe(true);
    }
    expect(fields[0].querySelector("label").textContent).toMatch(/^System \((Light|Dark)\)$/);
  });

  it("a choice applies at once, is saved for the suite, and reaches the app hook", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const onThemeChange = vi.fn();
    createGlobalCluster(el, { onThemeChange });
    el.querySelector("#display-toggle").click();
    const pick = (value, field) => {
      const r = el.querySelectorAll("fieldset")[field].querySelector(`input[value="${value}"]`);
      r.checked = true;
      r.dispatchEvent(new Event("change", { bubbles: true }));
    };
    pick("dark", 0);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(onThemeChange).toHaveBeenCalledWith("dark");
    pick("larger", 1);
    pick("spacious", 2);
    pick("still", 3);
    const root = document.documentElement;
    expect(root.getAttribute("data-es-text-size")).toBe("larger");
    expect(root.getAttribute("data-es-spacing")).toBe("spacious");
    expect(root.getAttribute("data-es-motion")).toBe("still");
    expect(JSON.parse(localStorage.getItem("enkerli.prefs.v1")))
      .toMatchObject({ colorScheme: "dark", textSize: "larger", spacing: "spacious", motion: "still" });
  });

  it("Reset to System undoes every choice", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    localStorage.setItem("enkerli.prefs.v1", JSON.stringify({ textSize: "large", motion: "reduced" }));
    createGlobalCluster(el, {});
    el.querySelector("#display-toggle").click();
    expect(el.querySelector('input[value="large"]').checked).toBe(true);
    el.querySelector(".es-prefs-reset").click();
    expect(el.querySelector('fieldset:nth-of-type(2) input[value="system"]').checked).toBe(true);
    expect(document.documentElement.hasAttribute("data-es-text-size")).toBe(false);
    expect(document.documentElement.hasAttribute("data-es-motion")).toBe(false);
  });

  it("Escape closes the panel and puts focus back on its button", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    createGlobalCluster(el, {});
    const btn = el.querySelector("#display-toggle");
    btn.click();
    const radio = el.querySelector('input[type="radio"]');
    radio.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(btn);
  });

  it("an app's update() (MIDI ports changing) leaves the open panel alone", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const c = createGlobalCluster(el, { midi: { outputs: [] } });
    el.querySelector("#display-toggle").click();
    const radio = el.querySelector('input[type="radio"]');
    radio.focus();
    c.update({ midi: { outputs: [{ id: "o", name: "Exquis" }] } });
    expect(el.querySelector("#display-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(radio);
    expect(el.querySelector("#midi-chip").textContent).toContain("MIDI · 1");
  });

  it("Compact spacing still sets .es-dense on an app's old density target", () => {
    const el = document.createElement("div");
    const target = document.createElement("div");
    createGlobalCluster(el, { densityTarget: target });
    el.querySelector("#display-toggle").click();
    const compact = el.querySelector('input[value="compact"]');
    compact.checked = true;
    compact.dispatchEvent(new Event("change"));
    expect(target.classList.contains("es-dense")).toBe(true);
    const comfy = el.querySelector('input[value="comfortable"]');
    comfy.checked = true;
    comfy.dispatchEvent(new Event("change"));
    expect(target.classList.contains("es-dense")).toBe(false);
  });

  it("doesn't undo an app's own .es-dense at start", () => {
    const target = document.createElement("div");
    target.classList.add("es-dense"); // e.g. Serpe's AUv3 config
    createGlobalCluster(document.createElement("div"), { densityTarget: target });
    expect(target.classList.contains("es-dense")).toBe(true);
  });

  it("MIDI chip states: counts ports, flags no-Web-MIDI", () => {
    const el = document.createElement("div");
    const c = createGlobalCluster(el, {
      midi: { inputs: [{ id: "i", name: "Rise" }], outputs: [{ id: "o", name: "Exquis" }] },
    });
    expect(el.querySelector("#midi-chip").textContent).toContain("MIDI · 2");
    expect(el.querySelector("#midi-chip").dataset.state).toBe("connected");
    c.update({ midi: { unavailable: true } });
    expect(el.querySelector("#midi-chip").textContent).toContain("No Web MIDI");
    expect(el.querySelector("#midi-chip").dataset.state).toBe("unavailable");
  });

  it("build-id slot: non-interactive rightmost chip, only when configured", () => {
    const el = document.createElement("div");
    const c = createGlobalCluster(el, { build: "web·1a2b3c" });
    const chip = el.querySelector("#build-chip");
    expect(chip.textContent).toBe("web·1a2b3c");
    expect(chip.tagName).toBe("SPAN"); // not a button — nothing to press
    expect([...el.querySelectorAll(".es-cluster > *")].at(-1).id).toBe("build-chip");
    c.update({ build: null });
    expect(el.querySelector("#build-chip")).toBeNull();
  });

  it("MIDI chip native state: JUCE standalone/plugin reads 'native', never 'No Web MIDI'", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    createGlobalCluster(el, { midi: { native: true, badge: "Standalone" } });
    const chip = el.querySelector("#midi-chip");
    expect(chip.textContent).toContain("MIDI · native");
    expect(chip.textContent).not.toContain("No Web MIDI");
    expect(chip.dataset.state).toBe("connected");
    chip.click();
    expect(document.body.textContent).toContain("MIDI is handled by the app itself");
    el.remove();
  });

  it("chip opens the device panel; only provided directions render", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    createGlobalCluster(el, {
      midi: { outputs: [{ id: "o", name: "Exquis" }], noneOption: "Internal (Web Audio)" },
    });
    el.querySelector("#midi-chip").click();
    const names = [...el.querySelectorAll(".es-device-name")].map((n) => n.textContent);
    expect(names).toEqual(["MIDI Out"]); // out-only app: no dead In row
    expect(el.querySelector(".es-device-select select option").textContent).toBe("Internal (Web Audio)");
    el.remove();
  });
});

// The "library drawer" pattern (kind-grouped cards, two-tap delete) was
// superseded by @enkerli/ui/library-browser (Design pass · Q2, tested in
// library-browser.test.js) once both design efforts converged on one
// save/recall surface — see components.css's note above the LibraryBrowser
// block. library-drawer.js is retired; the cluster's Library slot (tested
// above) now opens the browser in every adopting app.

/**
 * The rings' text alternative.
 *
 * `role="img"` + this string is the ONLY way the visualisation reaches someone
 * not looking at it, so what it leaves out is not available anywhere else.
 * Duration arcs are the identity view — an arc's length is how long that onset
 * sounds — and until 2026-08-02 the description listed onsets and accents only.
 * With `LS(r){mask}` in the notation that omission is the difference between an
 * open hat and a closed one.
 */
describe("describeLanes — what the rings say when you cannot see them", () => {
  it("names the lane, its density and where the onsets fall", () => {
    const d = describeLanes([{ steps: [1, 0, 0, 1, 0, 0, 1, 0] }]);
    expect(d).toBe("1 lane. Lane 1: 3 of 8 steps, on 1, 4, 7.");
  });

  it("reports SUSTAINED onsets — the arcs' own information", () => {
    const d = describeLanes([{ steps: [1, 0, 1, 0], longs: [1, 0, 0, 0] }]);
    expect(d).toContain("sustained on 1");
  });

  it("says nothing about duration when the pattern carries none", () => {
    expect(describeLanes([{ steps: [1, 0, 1, 0] }])).not.toContain("sustained");
  });

  it("uses a lane's real label, and ignores the positional default", () => {
    // `kick=E(3,8)` should say kick; a bare lane should not say "lane1" twice.
    expect(describeLanes([{ label: "kick", steps: [1, 0] }])).toContain("Lane 1 (kick)");
    expect(describeLanes([{ label: "lane1", steps: [1, 0] }])).toBe("1 lane. Lane 1: 1 of 2 steps, on 1.");
  });

  it("still reports accents and mute", () => {
    const d = describeLanes([{ steps: [1, 0, 1, 0], accents: [0, 0, 1, 0] }], [true]);
    expect(d).toContain("accented on 3");
    expect(d).toContain("muted");
  });
});
