// @vitest-environment happy-dom
// The experience review's newcomer fixes, rendered: the real App in happy-dom at phone, small-tablet, tablet and
// desktop widths. happy-dom does no layout, so this checks what shows and what it says, not how it looks.
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { describe, expect, it, beforeEach } from "vitest";
import App from "./App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const t0 = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("timed out waiting");
    await act(async () => { await sleep(50); });
  }
}
const byText = (sel, text, root = document) => [...root.querySelectorAll(sel)].find((e) => e.textContent.trim() === text);
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
async function mount(width) {
  window.innerWidth = width; window.innerHeight = width < 700 ? 800 : 900;
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root"));
  await act(async () => { root.render(<App />); });
  await act(async () => { await sleep(50); });
  return root;
}
const status = () => document.querySelector(".ar-status [role=status]")?.textContent ?? "";

beforeEach(() => { localStorage.clear(); });

async function makeArrangements() {
  await click(byText(".ar-start button", "Write a melody"));
  await until(() => /melodies over these chords/.test(status()));
  const pick = await until(() => [...document.querySelectorAll(".ar-version button")].find((b) => b.textContent.startsWith("This one")));
  await click(pick);
  await until(() => document.querySelectorAll("[data-card]").length > 0);
}

describe("newcomer fixes, rendered", () => {
  for (const width of [390, 480, 820, 1440]) {
    it(`at ${width} px: start strip, closed layers, Play's reason, then In view`, async () => {
      const root = await mount(width);

      expect(document.querySelector(".ar-start")).toBeTruthy();
      expect(document.querySelectorAll(".ar-start-way").length).toBe(3);
      expect(document.querySelectorAll(".ar-layer-open").length).toBe(0);
      const play = document.querySelector('.ar-transport .es-transport-btn[aria-label="Play"]');
      expect(play.getAttribute("aria-disabled")).toBe("true");
      await click(play);
      expect(status()).toMatch(/^Nothing to play yet/);
      if (width >= 700) expect(document.querySelector(".ar-layers-intro")).toBeTruthy();

      await makeArrangements();
      // Something to play now: the shared Play is no longer marked unavailable.
      expect(document.querySelector(".ar-transport .es-transport-btn").hasAttribute("aria-disabled")).toBe(false);
      expect(document.querySelector(".ar-start")).toBeNull();
      expect(document.querySelector(".ar-layers-intro")).toBeNull();
      if (document.querySelector(".ar-depth")) expect(document.querySelector(".ar-depth").open).toBe(false); // the melody fold folded again


      if (width < 700) {
        expect(document.querySelector(".ar-inview")).toBeNull();
        await click(byText(".ar-tab", "Texture"));
        const iv = await until(() => document.querySelector(".ar-sheet-open .ar-inview"));
        expect(iv.textContent).toMatch(/In view/);
        expect(iv.querySelectorAll(".ar-meter").length).toBeGreaterThan(0);
        const next = iv.querySelector('[aria-label="The next version"]');
        await click(next);
        expect(document.querySelector(".ar-inview .es-num").textContent).toBe("2");
  
      } else if (width < 1100) {
        // medium: Texture opens by itself on the arrangement stage, so the strip shows
        const iv = await until(() => document.querySelector("#ar-layers .ar-inview"));
        expect(iv.querySelector(".ar-inview-tools [aria-label]")).toBeNull(); // no ◀ ▶ at medium
  
      } else {
        expect(document.querySelector(".ar-inview")).toBeNull(); // wide: the cards are beside the layers
      }
      await act(async () => root.unmount());
    }, 20000);
  }

  it("profiles: the picker previews in words, applying says what it set, Undo names it", async () => {
    const root = await mount(1440);
    const summary = document.querySelector(".ar-profile-summary");
    expect(summary.textContent).toMatch(/Your own settings/);
    await click(byText(".ar-start button", "Choose a profile"));
    await until(() => document.querySelector(".ar-profile-pick").open);
    const rows = [...document.querySelectorAll(".ar-pick-row")];
    const text = rows.map((r) => r.textContent).join("\n");
    expect(document.querySelectorAll(".ar-pick-tag").length).toBeGreaterThan(3);
    expect(text).not.toMatch(/barbershop-tag|sax-soli|counter-below|\+ \d+ more/);
    const bb = rows.find((r) => r.querySelector(".ar-pick-name").textContent === "Barbershop tag");
    expect(bb.querySelector(".ar-pick-changes").textContent).toMatch(/^Changes Section to Barbershop quartet/);
    await click(bb);
    expect(document.querySelector(".ar-profile-pick").open).toBe(false);
    expect(status()).toMatch(/^Barbershop tag is on: Barbershop quartet;.*Undo takes it back\.$/);
    expect(summary.textContent).toMatch(/Barbershop tag/);
    const undo = byText(".ar-undo button", "Undo");
    expect(undo.title).toMatch(/^Undo: Profile Barbershop tag → your own settings/);
    await click(undo);
    expect(status()).toMatch(/^Undone: Profile Barbershop tag → your own settings/);
    await act(async () => root.unmount());
  }, 20000);

  it("Hide puts the start strip away and it stays away", async () => {
    let root = await mount(1440);
    await click(byText(".ar-start button", "Hide"));
    expect(document.querySelector(".ar-start")).toBeNull();
    await act(async () => root.unmount());
    root = await mount(1440);
    expect(document.querySelector(".ar-start")).toBeNull();
    await act(async () => root.unmount());
  });
});
