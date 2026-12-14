/**
 * The suite library's C++ is one source (packages/library/native). The DPF
 * shells include it from here; each JUCE plugin repo carries copies in its
 * Source/ folder, because those repos don't include music-suite. This test
 * checks that every copy is byte-identical to the source, so a fix made in
 * one place can't quietly leave another plugin on the old rules.
 *
 *   midicurator-plugin         Source/SuiteLibrary.hpp, Source/SuiteLibraryJuce.h,
 *                              Source/SuiteLibraryCloud.h, Source/SuiteLibraryCloud.mm
 *   progression-studio-plugin  the same four
 *   Vane                       Source/SuiteLibrary.hpp, Source/SuiteLibraryCloud.h,
 *                              Source/SuiteLibraryCloud.mm
 *   rnd-companion              Source/SuiteLibrary.hpp (its takes' library items)
 *
 * To update a copy, from the plugin repo's folder:
 *   cp ../music-suite/packages/library/native/SuiteLibrary{.hpp,Cloud.h,Cloud.mm} Source/
 *
 * Like the bridge audit, it reads the plugin repos as siblings of this one
 * ($BRIDGE_SIBLINGS overrides) and skips when they aren't there; the `bridge`
 * job in .github/workflows/tests.yml clones them, on a branch of the same
 * name when one exists.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NATIVE = resolve(HERE, "../packages/library/native");
const SIBLINGS = process.env.BRIDGE_SIBLINGS ? resolve(process.env.BRIDGE_SIBLINGS) : resolve(HERE, "../..");

const COPIES = {
  "midicurator-plugin": ["SuiteLibrary.hpp", "SuiteLibraryJuce.h", "SuiteLibraryCloud.h", "SuiteLibraryCloud.mm"],
  "progression-studio-plugin": ["SuiteLibrary.hpp", "SuiteLibraryJuce.h", "SuiteLibraryCloud.h", "SuiteLibraryCloud.mm"],
  Vane: ["SuiteLibrary.hpp", "SuiteLibraryCloud.h", "SuiteLibraryCloud.mm"],
  "rnd-companion": ["SuiteLibrary.hpp"],
};

describe("the suite library's C++ copies in the plugin repos", () => {
  for (const [repo, files] of Object.entries(COPIES)) {
    const source = join(SIBLINGS, repo, "Source");
    it.skipIf(!existsSync(source))(`${repo} carries the same files as packages/library/native`, () => {
      for (const file of files) {
        const copy = join(source, file);
        expect(existsSync(copy), `${repo}/Source/${file} is there`).toBe(true);
        expect(readFileSync(copy, "utf8") === readFileSync(join(NATIVE, file), "utf8"),
          `${repo}/Source/${file} matches packages/library/native/${file}`).toBe(true);
      }
    });
  }
});
