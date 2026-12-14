// @vitest-environment happy-dom
// Consort's page in its plugin shell (DPF, as in Consort.app): the playhead keeps showing while a version
// plays and the person changes direction. A stand-in shell answers as Consort's core does.
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { describe, expect, it } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000) {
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

describe("Consort in its plugin shell", () => {
  it("keeps the playhead when the direction changes while playing", async () => {
    window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
    window.cancelAnimationFrame = (h) => clearTimeout(h);
    const sent = [];
    window.__ENKERLI__ = { framework: "dpf", post: (s) => sent.push(JSON.parse(s.slice("enkerli ".length))) };
    localStorage.clear();
    window.innerWidth = 1440; window.innerHeight = 900;
    const { default: App } = await import("./App.jsx");
    document.body.innerHTML = '<div id="root"></div>';
    const root = createRoot(document.getElementById("root"));
    await act(async () => { root.render(<App />); });
    await act(async () => { window.__ENKERLI__.receive("state", null); await sleep(50); });

    await click(byText(".ar-start button", "Write a melody"));
    const pick = await until(() => [...document.querySelectorAll(".ar-version button")].find((b) => b.textContent.startsWith("This one")));
    await click(pick);
    await until(() => document.querySelectorAll("[data-card]").length > 0);

    // A stand-in for the core: it plays from the seek, the way the page asked, and reports each "block".
    let dir = "forward", travel = 0, L = 4;
    const report = () => {
      const beat = dir === "forward" ? travel % L : dir === "reverse" ? (travel % L <= 0 ? 0 : L - (travel % L))
        : (travel % (2 * L) < L ? travel % (2 * L) : 2 * L - (travel % (2 * L)));
      window.__ENKERLI__.receive("transport", { bpm: 120, playing: false, beat, travel: travel % (dir === "pingpong" ? 2 * L : L), direction: dir, audition: "free" });
    };
    const play = document.querySelector('.ar-transport .es-transport-btn[data-dir="forward"]');
    await click(play);
    const clip = [...sent].reverse().find((m) => m.id === "enkerliSetClip");
    expect(clip).toBeTruthy();
    L = clip.payload.lengthBeats;
    // Whole bars of what the grid shows: a note ringing a hair past the last bar line adds no bar of silence.
    const last = Math.max(...clip.payload.notes.map((n) => n.startBeat + n.lengthBeats));
    expect(L % 4).toBe(0);
    expect(L - last).toBeGreaterThan(-0.125);
    expect(L - last).toBeLessThan(4);
    const playing = await until(() => document.querySelector(".ar-grid-playhead"));
    expect(playing).toBeTruthy();
    for (let i = 0; i < 5; i++) { travel += 0.1; await act(async () => { report(); await sleep(20); }); }
    expect(document.querySelector(".ar-grid-playhead")).not.toBeNull();

    for (const to of ["reverse", "pingpong", "forward"]) {
      const btn = document.querySelector(`.ar-transport .es-transport-btn[data-dir="${to}"]`);
      expect(btn, to).toBeTruthy();
      await click(btn);
      expect(sent.at(-1)?.id === "consortDirection" || sent.some((m) => m.id === "consortDirection" && m.payload.direction === to), to).toBe(true);
      dir = to;
      for (let i = 0; i < 5; i++) { travel += 0.1; await act(async () => { report(); await sleep(20); }); }
      expect(document.querySelector(".ar-grid-playhead"), `after ${to}`).not.toBeNull();
      expect(sent.filter((m) => m.id === "consortAudition").at(-1)?.payload.on, `still playing after ${to}`).toBe(true);
    }
    root.unmount();
  }, 30000);
});
