// @vitest-environment happy-dom
// Consort's picks, rendered: picking a melody waits as a choice, and the Keep menu keeps it as a choice log.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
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
const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text);
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const status = () => document.querySelector(".ar-status [role=status]")?.textContent ?? "";
const keep = () => [...document.querySelectorAll(".ar-keep button")].find((b) => b.textContent.startsWith("Keep these choices"));

describe("Consort: picks become choices to keep", () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = '<div id="root"></div>'; });

  it("a melody pick waits; keeping it saves one choice-log file and empties the wait", async () => {
    const saved = [];
    const realCreate = URL.createObjectURL;
    URL.createObjectURL = (blob) => { saved.push(blob); return "blob:x"; };
    const root = createRoot(document.getElementById("root"));
    await act(async () => { root.render(<App />); });
    expect(keep().disabled).toBe(true);

    await click(byText(".ar-start button", "Write a melody"));
    await until(() => /melodies over these chords/.test(status()));
    const pick = await until(() => [...document.querySelectorAll(".ar-version button")].find((b) => b.textContent.startsWith("This one")));
    await click(pick);
    await until(() => keep().textContent === "Keep these choices (1)");
    const waiting = JSON.parse(localStorage.getItem("consort.pending-choices.v1"));
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ app: "consort", dimension: "line", signal: "pick" });
    expect(waiting[0].offered.length).toBeGreaterThan(1);

    await click(keep());
    expect(keep().disabled).toBe(true);
    expect(localStorage.getItem("consort.pending-choices.v1")).toBeNull();
    expect(status()).toMatch(/^Kept 1 choice as/);
    const item = JSON.parse(await saved[saved.length - 1].text());
    expect(item).toMatchObject({ envelope: "enkerli-library-item", kind: "choice-log", app: "consort", facets: { localOnly: true, choices: 1 } });
    URL.createObjectURL = realCreate;
    await act(async () => { root.unmount(); });
  });
});
