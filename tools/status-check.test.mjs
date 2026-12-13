/**
 * The status ledger's citations, as a test: a row in docs/STATUS.md that
 * points at code which moved or changed fails a run, instead of quietly
 * becoming one more drifted roadmap.
 *
 * Citations into plugin repos are checked only when those repos are checked
 * out beside music-suite ($STATUS_SIBLINGS or $BRIDGE_SIBLINGS, else the
 * parent folder); in a plain clone they are "not here" and pass. In-repo
 * citations and SUITE_MAP's plugin codes are always checked.
 */
import { describe, it, expect } from "vitest";
import { tables, parseCitation, citations, identities, ledgerIdentities, run } from "./status-check.mjs";

describe("status-check parsing", () => {
  const md = [
    "| Piece | Identity | Evidence |",
    "|---|---|---|",
    "| A | `aumi Abcd`; probe `aumi Wxyz` | `docs/A.md`, `repo:src/x.h#CODE Abcd` |",
    "| B | none | |",
    "",
    "| Other | Note |",
    "|---|---|",
    "| C | `not/evidence.md` |",
  ].join("\n");

  it("finds tables and their rows", () => {
    const t = tables(md);
    expect(t).toHaveLength(2);
    expect(t[0].rows).toHaveLength(2);
  });

  it("reads citations only from Evidence columns", () => {
    expect(citations(md).map((c) => c.raw)).toEqual(["docs/A.md", "repo:src/x.h#CODE Abcd"]);
  });

  it("splits a citation into repo, path and text", () => {
    expect(parseCitation("repo:src/x.h#CODE Abcd")).toEqual({ repo: "repo", path: "src/x.h", text: "CODE Abcd" });
    expect(parseCitation("docs/a.md#x: y")).toEqual({ repo: null, path: "docs/a.md", text: "x: y" });
    expect(parseCitation("docs/a.md")).toEqual({ repo: null, path: "docs/a.md", text: null });
  });

  it("reads plugin identities", () => {
    expect([...identities("plugin `aumi Prst` and `aumu VAne`")]).toEqual(["aumi Prst", "aumu VAne"]);
    expect([...ledgerIdentities(md)].sort()).toEqual(["aumi Abcd", "aumi Wxyz"]);
  });
});

describe("docs/STATUS.md against the code", () => {
  const out = run();

  it("cites something", () => {
    expect(out.results.length).toBeGreaterThan(10);
  });

  it("has no failing in-repo citation, and knows every SUITE_MAP plugin code", () => {
    expect(out.failures.map((f) => `${f.raw}: ${f.result}`)).toEqual([]);
  });
});
