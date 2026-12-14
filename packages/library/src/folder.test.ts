import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isLibraryFileName } from "./folder.js";

// The same cases native/test.cpp checks SuiteLibrary.hpp against.
const vectors = JSON.parse(readFileSync(new URL("../native/vectors.json", import.meta.url), "utf8")) as {
  safeNames: string[]; unsafeNames: string[]; itemFileNames: { file: string }[];
};

describe("the library folder's file names, as the shells check them", () => {
  it("accepts the plain names", () => {
    for (const n of vectors.safeNames) expect(isLibraryFileName(n), n).toBe(true);
  });
  it("refuses the rest", () => {
    for (const n of vectors.unsafeNames) expect(isLibraryFileName(n), n).toBe(false);
  });
  it("accepts every name a page makes", () => {
    for (const c of vectors.itemFileNames) expect(isLibraryFileName(c.file), c.file).toBe(true);
  });
});
