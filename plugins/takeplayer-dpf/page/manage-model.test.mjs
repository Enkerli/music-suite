// page/manage-model.mjs: the library manager's words and payloads (the rules for what a change does are the
// library's own, packages/library/src/changes.ts, and checked there).
import { describe, it, expect } from "vitest";
import { changeFor, curationChange, describeItem, doneText, emptiedText, emptyQuestion, filterItems, kindName, kindsIn, tagsFromLine } from "./manage-model.mjs";

const items = [
  { id: "1", kind: "clip", format: "mtilt-take", title: "Two rings", app: "twirl", savedAt: "2026-12-19T12:00:00Z", tags: ["Été"] },
  { id: "2", kind: "clip", format: "learner-take", title: "Funk take", app: "gloriarp", savedAt: "2026-12-18T12:00:00Z" },
  { id: "3", kind: "style-model", format: "gloriarp-style-model", title: "Funk", app: "gloriarp", savedAt: "2026-12-17T12:00:00Z" },
  { id: "4", kind: "clip", format: "midicurator-clip", title: "Loop B♭", app: "midicurator", savedAt: "2026-12-16T12:00:00Z" },
];

describe("the library manager, in plain words", () => {
  it("names kinds as a musicker would, takes apart from other clips", () => {
    expect(items.map(kindName)).toEqual(["Take", "Take", "Learned style", "Take or clip"]);
    expect(kindsIn(items).map((k) => `${k.name} ${k.count}`)).toEqual(["Take 2", "Learned style 1", "Take or clip 1"]);
  });
  it("finds by every word, whatever the case or accents, and by kind", () => {
    expect(filterItems(items, { q: "funk" }).map((i) => i.id)).toEqual(["2", "3"]);
    expect(filterItems(items, { q: "ete" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterItems(items, { q: "bb" }).map((i) => i.id)).toEqual(["4"]);
    expect(filterItems(items, { kind: "take" }).map((i) => i.id)).toEqual(["1", "2"]);
    expect(filterItems(items, { kind: "clip" }).map((i) => i.id)).toEqual(["4"]);
  });
  it("describes an item, and says when it went in the trash", () => {
    expect(describeItem(items[0])).toBe("Take · from twirl · 2026-12-19");
    expect(describeItem({ ...items[2], trashed: true, trashedAt: "2026-12-19T13:00:00.000Z" })).toBe("Learned style · from gloriarp · 2026-12-17 · in the trash since 2026-12-19");
  });
  it("tidies typed tags", () => {
    expect(tagsFromLine(" #warm,  bridge   idea , Warm,,")).toEqual(["warm", "bridge idea"]);
  });
});

describe("what a press asks the shell for", () => {
  it("one record for every item chosen", () => {
    expect(changeFor("addTags", ["1", "2", "1"], "warm, bass")).toEqual({ items: ["1", "2"], app: "take-player", addTags: ["warm", "bass"] });
    expect(changeFor("rate", ["1"], "0")).toEqual({ items: ["1"], app: "take-player", rating: 0 });
    expect(changeFor("trash", ["1", "2"])).toEqual({ items: ["1", "2"], app: "take-player", trash: true });
    expect(changeFor("restore", ["1"])).toEqual({ items: ["1"], app: "take-player", trash: false });
  });
  it("says what is missing instead of sending nothing useful", () => {
    expect(changeFor("trash", []).error).toMatch(/Choose/);
    expect(changeFor("addTags", ["1"], " , ").error).toMatch(/tag/);
    expect(changeFor("title", ["1", "2"], "x").error).toMatch(/one item/);
    expect(changeFor("rate", ["1"], "7").error).toMatch(/1 to 5/);
  });
  it("never asks for a removal: only emptying the trash does that", () => {
    for (const a of ["addTags", "removeTags", "rate", "title", "trash", "restore"]) expect(changeFor(a, ["1"], "3")).not.toHaveProperty("remove");
  });
  it("turns the rating panel's edit into the difference only", () => {
    expect(curationChange("1", { rating: 0, tags: ["warm"] }, { rating: 4, tags: ["Warm", "bass"] })).toEqual({ items: ["1"], app: "take-player", rating: 4, addTags: ["bass"] });
    expect(curationChange("1", { rating: 4, tags: ["warm"] }, { rating: 4, tags: [] })).toEqual({ items: ["1"], app: "take-player", removeTags: ["warm"] });
    expect(curationChange("1", { rating: 4, tags: [] }, { rating: 4, tags: [] })).toBeNull();
    expect(curationChange("", { rating: 0, tags: [] }, { rating: 4, tags: [] })).toBeNull();
  });
});

describe("what it says afterwards", () => {
  it("in full sentences, with the number of items", () => {
    expect(doneText("addTags", { items: ["1", "2"], addTags: ["warm"] })).toBe("Tagged 2 items warm.");
    expect(doneText("rate", { items: ["1"], rating: 1 })).toBe("Rated 1 item 1 star.");
    expect(doneText("trash", { items: ["1"] })).toMatch(/still whole/);
    expect(emptyQuestion(3)).toMatch(/^Remove 3 items for good\? This can't be undone\./);
    expect(emptiedText({ ok: true, items: 2, takeFolders: 1, takeFoldersInSystemTrash: 1, kept: [] })).toBe("Removed 2 items, with 1 take folder (in your computer's Trash).");
    expect(emptiedText({ ok: true, items: 0 })).toBe("The trash was already empty.");
    expect(emptiedText({ ok: false, error: "disk full" })).toBe("The trash wasn't emptied: disk full.");
  });
});
