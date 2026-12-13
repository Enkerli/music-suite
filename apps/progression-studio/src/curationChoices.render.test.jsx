// @vitest-environment happy-dom
// ProgGenie's likes and cuts, rendered: rating the progression waits as a
// choice, and "Keep these choices" puts one choice log in the library.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, beforeEach } from "vitest";
import App from "./App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const keepButton = () => document.querySelector('button[title^="Keep your likes and cuts"]');
const byText = (text) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text));
const click = async (el) => { await act(async () => { el.click(); }); };

describe("ProgGenie: likes and cuts become choices to keep", () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = '<div id="root"></div>'; });

  it("a rating waits as a choice, and keeping it adds a local-only choice log to the library", async () => {
    const root = createRoot(document.getElementById("root"));
    await act(async () => { root.render(<App />); });
    expect(keepButton().disabled).toBe(true);
    await click(byText("New take")); // a progression to rate
    await click(byText("👍 More like this"));
    await click(byText("👎 Bit meh"));
    expect(keepButton().textContent).toBe("Keep these choices (2)");
    expect(JSON.parse(localStorage.getItem("proggenie.pending-choices.v1"))).toHaveLength(2);
    await click(keepButton());
    expect(keepButton().disabled).toBe(true);
    expect(localStorage.getItem("proggenie.pending-choices.v1")).toBeNull();
    const lib = JSON.parse(localStorage.getItem("proggenie.library.v1"));
    const log = lib.find((i) => i.kind === "choice-log");
    expect(log).toMatchObject({ app: "proggenie", facets: { choices: 2, localOnly: true, dimensions: "progression" } });
    expect(log.payload.choices.map((c) => c.signal)).toEqual(["like", "cut"]);
    await act(async () => { root.unmount(); });
  });
});
