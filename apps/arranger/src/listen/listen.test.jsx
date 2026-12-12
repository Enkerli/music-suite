// @vitest-environment happy-dom
// Listen and choose, rendered: the real page in happy-dom at phone, small-tablet, tablet and desktop widths,
// with Consort's real engine and the sound replaced by a recorder. happy-dom does no layout, so this checks
// what shows, what it says and what plays, not how it looks.
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const played = [];
vi.mock("../audio.js", async (importOriginal) => ({
  ...(await importOriginal()),
  play: (notes, opts) => { played.push({ notes, opts }); return { stop() {}, done: new Promise(() => {}) }; },
}));
const { default: ListenAndChoose } = await import("./ListenAndChoose.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().startsWith(text));
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const status = () => document.querySelector(".lc-status").textContent;
async function mount(width) {
  window.innerWidth = width;
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root"));
  await act(async () => { root.render(<ListenAndChoose />); });
  await act(async () => { await sleep(20); });
  return root;
}
beforeEach(() => { played.length = 0; });

describe("Listen and choose, rendered", () => {
  for (const width of [390, 480, 820, 1440]) {
    it(`at ${width} px: first sound in one press, then a pair, a pick, your ear and keeping`, async () => {
      const root = await mount(width);

      // The first screen: a tune is already there, and one press plays it. No settings in sight.
      expect(document.querySelector(".lc-tune h2").textContent).toBe("Your tune: Ode to Joy");
      const big = byText(".lc-yours button", "▶ Play Ode to Joy as a choir");
      expect(big).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/Tension|Independence|Section layer/);
      await click(big);
      expect(played).toHaveLength(1);
      expect(new Set(played[0].notes.map((n) => n.pan)).size).toBe(4);
      expect(big.textContent).toBe("■ Stop");

      // The pair: two versions, one way apart, each with its own play and keep.
      expect(document.querySelector(".lc-pair h2").textContent).toBe("Which do you prefer?");
      expect(document.querySelector(".lc-ask").textContent).toMatch(/differ in this one way only/);
      const options = document.querySelectorAll(".lc-option");
      expect(options).toHaveLength(2);
      const ask = document.querySelector(".lc-ask").textContent;

      // A/B: switching from version 1 to version 2 plays version 2 (from the same spot, see player.js).
      await click(byText(".lc-option button", "▶ Version 1"));
      await click(byText(".lc-option button", "▶ Version 2"));
      expect(played).toHaveLength(3);
      expect(played[1].notes).not.toEqual(played[2].notes);

      // Keep version 1: the workbench name shows up only now, as the name for what was heard.
      await click(byText(".lc-option button", "Keep version 1"));
      expect(status()).toMatch(/^Noted: you chose .+ In the full workbench, this is .+ layer\./);
      expect(document.querySelectorAll(".lc-ear-list li")).toHaveLength(1);
      expect(document.querySelector(".lc-ear-name").textContent).toMatch(/^In the workbench: .+ layer\.$/);
      expect(document.querySelector(".lc-ask").textContent).not.toBe(ask); // a new question
      expect(document.querySelectorAll(".lc-path-list li")).toHaveLength(1);

      // Something different: the ensemble question, then pick the other ensemble.
      await click(byText(".lc-row button", "Something different"));
      expect(document.querySelector(".lc-ask").textContent).toMatch(/^Which ensemble suits this tune\?/);
      await click(byText(".lc-option button", "Keep version 2"));
      expect(byText(".lc-yours button", "▶ Play Ode to Joy as a")).toBeTruthy();
      expect(byText(".lc-yours button", "▶ Play Ode to Joy as a choir")).toBeFalsy();
      expect(document.querySelectorAll(".lc-ear-list li")).toHaveLength(2);

      // Go back to the first pick: the ensemble is a choir again, and the path keeps every step.
      await click(document.querySelector(".lc-path-list li button"));
      await click(byText(".lc-path button", "Go back to pick 1"));
      expect(byText(".lc-yours button", "▶ Play Ode to Joy as a choir")).toBeTruthy();
      expect(document.querySelectorAll(".lc-path-list li")).toHaveLength(3);
      expect(document.querySelectorAll(".lc-ear-list li")).toHaveLength(1);

      // Forget it: your ear is empty again.
      await click(byText(".lc-ear-list button", "Forget"));
      expect(document.querySelector(".lc-ear").textContent).toMatch(/Nothing yet/);

      // Keep this one: the Tweak table names the workbench settings, and the workbench is one link away.
      await click(byText(".lc-keep button", "Good enough: keep this one"));
      expect(document.querySelector(".lc-pair")).toBeNull();
      expect([...document.querySelectorAll(".lc-table td")].map((t) => t.textContent)).toContain("Ensemble");
      expect(document.querySelector('.lc-keep a[href="./index.html"]').textContent).toBe("Open the full workbench");

      await act(async () => { root.unmount(); });
    });
  }

  it("another tune, and a pasted one; a pasted tune without chords says why", async () => {
    const root = await mount(390);
    await click(byText(".lc-chips button", "Amazing Grace"));
    expect(document.querySelector(".lc-tune h2").textContent).toBe("Your tune: Amazing Grace");
    expect(byText(".lc-yours button", "▶ Play Amazing Grace as a choir")).toBeTruthy();

    await click(byText(".lc-chips button", "Paste your own"));
    const ta = document.querySelector("#lc-abc");
    const type = async (text) => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
      await act(async () => { set.call(ta, text); ta.dispatchEvent(new Event("input", { bubbles: true })); });
    };
    await type("X:1\nT:Bare\nM:4/4\nL:1/4\nK:C\nC D E F|G4|]");
    await click(byText(".lc-paste button", "Use this tune"));
    expect(status()).toMatch(/^I couldn't use that tune: no chord symbols/);

    await type('X:1\nT:Little Tune\nM:4/4\nL:1/4\nK:C\n"C"C E G E|"F"F A "G"G2|"C"E D C2|]');
    await click(byText(".lc-paste button", "Use this tune"));
    expect(document.querySelector(".lc-tune h2").textContent).toBe("Your tune: Little Tune");
    await act(async () => { root.unmount(); });
  });

  it("keys: 1 and 2 play the versions, Y plays yours", async () => {
    const root = await mount(1440);
    const key = async (k) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k })); }); };
    await key("1"); await key("2"); await key("y");
    expect(played).toHaveLength(3);
    expect(played[2].notes).not.toEqual(played[1].notes);
    await act(async () => { root.unmount(); });
  });
});
