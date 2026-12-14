import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isLibraryFileName } from "@enkerli/library";
import { itemFileName } from "./library.js";
import type { LibraryItem } from "@enkerli/library";

// The names a page gives its saves (itemFileName), against the cases the C++
// shells are checked against too (packages/library/native/vectors.json).
const vectors = JSON.parse(readFileSync(new URL("../../library/native/vectors.json", import.meta.url), "utf8")) as {
  itemFileNames: { title: string; id: string; file: string }[];
};

describe("itemFileName, against the shared cases", () => {
  it("names each item as the vectors say, and the shells accept it", () => {
    for (const c of vectors.itemFileNames) {
      const file = itemFileName({ title: c.title, id: c.id } as LibraryItem);
      expect(file, c.title).toBe(c.file);
      expect(isLibraryFileName(file), file).toBe(true);
    }
  });
});
