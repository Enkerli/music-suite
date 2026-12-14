// @vitest-environment happy-dom
// The grid's playhead while a version plays: it stays drawn when the plugin's clip (padded to whole
// bars) plays past the grid's last note, waiting at the grid's end rather than vanishing.
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import Grid from "./Grid.jsx";
import { playhead } from "./playhead.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const TPB = 480;
const parts = [{ name: "Melody", notes: [{ pitch: 60, startTick: 0, durationTicks: 3 * TPB }] }];
const frames = [{ start: 0, end: 3 * TPB, chord: { symbol: "N.C." } }];

async function mount() {
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root"));
  await act(async () => { root.render(<Grid parts={parts} frames={frames} label="Melody A" playId="m0" />); });
  return root;
}
const line = () => document.querySelector(".ar-grid-playhead");

describe("the grid's playhead", () => {
  afterEach(() => act(() => { playhead.set({ id: null, tick: null, cue: 0 }); }));

  it("is drawn while its version plays", async () => {
    await mount();
    await act(async () => { playhead.set({ id: "m0", tick: TPB }); });
    expect(line()).not.toBeNull();
  });

  it("stays at the grid's end while the clip plays its padding", async () => {
    await mount();
    await act(async () => { playhead.set({ id: "m0", tick: TPB }); });
    const inside = Number(line().getAttribute("x1"));
    await act(async () => { playhead.set({ id: "m0", tick: 3.5 * TPB }); }); // past the last note: a padded bar's silence
    expect(line()).not.toBeNull();
    expect(Number(line().getAttribute("x1"))).toBeGreaterThan(inside);
  });

  it("hides a cue past the grid's end", async () => {
    await mount();
    await act(async () => { playhead.set({ id: null, tick: null, cue: 4 * TPB }); });
    expect(document.querySelector(".ar-grid-cue")).toBeNull();
  });
});
