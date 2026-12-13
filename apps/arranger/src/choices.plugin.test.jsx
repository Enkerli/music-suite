// @vitest-environment happy-dom
// In the plugin, a pick on the stage is kept in the suite library as a choice record (choices.js): the real
// App, with a fake DPF shell installed before it loads, so the page takes itself for the plugin.
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { describe, expect, it, beforeAll } from "vitest";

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
const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text);
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const status = () => document.querySelector(".ar-status [role=status]")?.textContent ?? "";

const posted = [];
const saves = () => posted.filter((m) => m.id === "consortLibrarySave").map((m) => m.payload);
let App;

beforeAll(async () => {
  localStorage.clear();
  window.__ENKERLI__ = { framework: "dpf", post: (s) => posted.push(JSON.parse(s.slice("enkerli ".length))) };
  ({ default: App } = await import("./App.jsx"));
});

async function mount() {
  window.innerWidth = 1440; window.innerHeight = 900;
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root"));
  await act(async () => { root.render(<App />); });
  await until(() => posted.some((m) => m.id === "uiReady"));
  await act(async () => { window.__ENKERLI__.receive("state", null); await sleep(50); });
  return root;
}

describe("Consort keeps its picks in the suite library (plugin)", () => {
  it("a melody pick sends one choice record", async () => {
    const root = await mount();
    await click(byText(".ar-start button", "Write a melody"));
    await until(() => /melodies over these chords/.test(status()));
    const picks = () => [...document.querySelectorAll(".ar-version button")].filter((b) => b.textContent.startsWith("This one"));
    await click((await until(() => picks()[1] && picks()))[1]);
    await until(() => saves().length === 1);

    const { file, text } = saves()[0];
    expect(file).toMatch(/^melody-b-picked-[A-Za-z0-9]{8}\.json$/);
    const item = JSON.parse(text);
    expect(item).toMatchObject({ envelope: "enkerli-library-item", kind: "choice-log", app: "consort", facets: { localOnly: true } });
    const [c] = item.payload.choices;
    expect(c).toMatchObject({ app: "consort", dimension: "melody", signal: "pick", context: { key: { tonic: 0, mode: "major" }, meter: "4/4" } });
    expect(c.offered.length).toBeGreaterThan(1);
    expect(c.offered.some((o) => o.traits && Object.keys(o.traits).length)).toBe(true);
    expect(c.kept).toBe(c.offered[1].id);

    // A save the shell refused is said once.
    await act(async () => { window.__ENKERLI__.receive("consortLibrarySaved", { file, ok: false, error: "the library already has it" }); await sleep(20); });
    expect(status()).toMatch(/couldn't be kept in the suite library \(the library already has it\)/);
    act(() => root.unmount());
  });

  it("the preference turns it off", async () => {
    localStorage.setItem("consort.preferences", JSON.stringify({ keepChoices: false }));
    const root = await mount();
    const before = saves().length;
    await click(byText(".ar-start button", "Write a melody"));
    await until(() => /melodies over these chords/.test(status()));
    const pick = await until(() => [...document.querySelectorAll(".ar-version button")].find((b) => b.textContent.startsWith("This one")));
    await click(pick);
    await act(async () => { await sleep(100); });
    expect(saves().length).toBe(before);
    act(() => root.unmount());
  });
});
