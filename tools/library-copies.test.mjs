/**
 * The suite library's C++ is one source (packages/library/native). The DPF
 * shells include it from here; each JUCE plugin repo carries copies in its
 * Source/ folder, because those repos don't include music-suite. This test
 * checks that every copy is byte-identical to the source, so a fix made in
 * one place can't quietly leave another plugin on the old rules.
 *
 *   midicurator-plugin         Source/SuiteLibrary.hpp, Source/SuiteLibraryJuce.h,
 *                              Source/SuiteLibraryCloud.h, Source/SuiteLibraryCloud.mm,
 *                              Source/SuiteLibraryChanges.hpp (the edits and the trash),
 *                              Source/Json.hpp (which the changes need; its source is
 *                              plugins/consort-dpf/core/Json.hpp, not packages/library/native)
 *   progression-studio-plugin  the same six
 *   Vane                       Source/SuiteLibrary.hpp, Source/SuiteLibraryCloud.h,
 *                              Source/SuiteLibraryCloud.mm
 *   rnd-companion              Source/SuiteLibrary.hpp (its takes' library items)
 *
 * To update a copy, from the plugin repo's folder:
 *   cp ../mtilt-suite/packages/library/native/SuiteLibrary{.hpp,Cloud.h,Cloud.mm} Source/
 * and, for the two with pages, SuiteLibraryJuce.h, SuiteLibraryChanges.hpp and
 *   cp ../mtilt-suite/plugins/consort-dpf/core/Json.hpp Source/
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

const JUCE_PAGES = ["SuiteLibrary.hpp", "SuiteLibraryJuce.h", "SuiteLibraryCloud.h", "SuiteLibraryCloud.mm",
  "SuiteLibraryChanges.hpp", "Json.hpp"];
const COPIES = {
  "midicurator-plugin": JUCE_PAGES,
  "progression-studio-plugin": JUCE_PAGES,
  Vane: ["SuiteLibrary.hpp", "SuiteLibraryCloud.h", "SuiteLibraryCloud.mm"],
  "rnd-companion": ["SuiteLibrary.hpp"],
};

/** Copies whose source is not in packages/library/native. */
const SOURCE_OF = { "Json.hpp": resolve(HERE, "../plugins/consort-dpf/core/Json.hpp") };

describe("the suite library's C++ copies in the plugin repos", () => {
  for (const [repo, files] of Object.entries(COPIES)) {
    const source = join(SIBLINGS, repo, "Source");
    it.skipIf(!existsSync(source))(`${repo} carries the same files as packages/library/native`, () => {
      for (const file of files) {
        const copy = join(source, file);
        expect(existsSync(copy), `${repo}/Source/${file} is there`).toBe(true);
        const original = SOURCE_OF[file] ?? join(NATIVE, file);
        expect(readFileSync(copy, "utf8") === readFileSync(original, "utf8"),
          `${repo}/Source/${file} matches ${original.slice(resolve(HERE, "..").length + 1)}`).toBe(true);
      }
    });
  }
});
