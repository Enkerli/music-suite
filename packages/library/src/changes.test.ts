import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  applyChanges, changeFileName, changeProblems, changeTime, foldTag, isInTrash, isShown, makeChange,
  type LibraryChange, type CurrentItem,
} from "./changes.js";
import type { LibraryItem } from "./index.js";

// The same cases native/test.cpp checks SuiteLibraryChanges.hpp against.
interface Case {
  name: string;
  items: Partial<LibraryItem>[];
  changes: { file: string; change: LibraryChange }[];
  expect: Record<string, Partial<CurrentItem>>;
}
const vectors = JSON.parse(readFileSync(new URL("../native/changes-vectors.json", import.meta.url), "utf8")) as {
  fileNames: { at: string; random: string; file: string }[];
  invalid: { why: string; change: unknown }[];
  cases: Case[];
};

/** Only what a case states, so a field it leaves out must be absent. */
const COMPARED = ["title", "tags", "rating", "trashed", "trashedAt", "removed", "changedAt"] as const;

describe("change records, against the shared cases", () => {
  for (const c of vectors.cases) {
    it(c.name, () => {
      const now = applyChanges(c.items as LibraryItem[], c.changes);
      for (const item of now) {
        const want = c.expect[item.id];
        if (!want) continue;
        for (const k of COMPARED) expect(item[k], `${item.id}.${k}`).toEqual(want[k]);
        if (want.facets) expect(item.facets, `${item.id}.facets`).toEqual(want.facets);
      }
    });
  }
  it("names files by their time, with milliseconds, then the random part", () => {
    for (const f of vectors.fileNames) expect(changeFileName({ at: f.at }, f.random)).toBe(f.file);
  });
  it("refuses the records that aren't valid", () => {
    for (const x of vectors.invalid) expect(changeProblems(x.change).length, x.why).toBeGreaterThan(0);
  });
});

describe("making a change", () => {
  it("keeps what the edit says, tidies tags and drops repeated ids", () => {
    const c = makeChange(["a", "a", "b"], { addTags: [" #Walking  bass ", "walking bass"] }, { app: "test", at: "2026-12-19T13:00:00.000Z" });
    expect(c).toEqual({ format: "enkerli-library-change", formatVersion: 1, at: "2026-12-19T13:00:00.000Z", app: "test", items: ["a", "b"], addTags: ["Walking bass"] });
  });
  it("refuses an edit that says nothing, and a removal anyone but the trash asks for", () => {
    expect(() => makeChange(["a"], {}, { app: "t" })).toThrow(/changes nothing/);
    expect(() => makeChange(["a"], { remove: true }, { app: "t" })).toThrow(/emptying the trash/);
    expect(makeChange(["a"], { remove: true }, { app: "t", allowRemove: true }).remove).toBe(true);
  });
  it("refuses taking privacy away", () => {
    expect(() => makeChange(["a"], { facets: { localOnly: null } }, { app: "t" })).toThrow(/localOnly/);
  });
  it("its file name passes the shells' rule", () => {
    const c = makeChange(["a"], { trash: true }, { app: "t" });
    expect(changeFileName(c)).toMatch(/^\d{8}T\d{9}Z-[0-9a-f]{8}\.json$/);
  });
});

describe("what a library shows", () => {
  it("hides the trash and the emptied, and the trash shows only what is in it", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }] as LibraryItem[];
    const at = (s: number) => `2026-12-19T13:00:0${s}.000Z`;
    const changes = [
      { file: "1.json", change: makeChange(["b", "c"], { trash: true }, { app: "t", at: at(1) }) },
      { file: "2.json", change: makeChange(["c"], { remove: true }, { app: "t", at: at(2), allowRemove: true }) },
    ];
    const now = applyChanges(items, changes);
    expect(now.filter(isShown).map((i) => i.id)).toEqual(["a"]);
    expect(now.filter(isInTrash).map((i) => i.id)).toEqual(["b"]);
  });
  it("folds tags the Take Player's way", () => {
    expect(foldTag("Été B♭")).toBe("ete bb");
  });
});

describe("change times", () => {
  it("never repeat, so records made in one millisecond keep their order", () => {
    const times = Array.from({ length: 50 }, () => changeTime());
    expect(new Set(times).size).toBe(50);
    expect([...times].sort()).toEqual(times);
  });
});
