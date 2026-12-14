/**
 * The suite library folder's file-name rule, as the shells apply it
 * (native/SuiteLibrary.hpp, safeFileName): a plain name in `items/`, letters,
 * digits, '.', '-' and '_', ending in .json, with no leading dot and no "..".
 * A page can check a name before asking its shell to save it; the shell
 * refuses any other. The cases both sides must agree on are in
 * native/vectors.json.
 */
export function isLibraryFileName(name: string): boolean {
  return name.length >= 6 && name.length <= 120 && !name.startsWith(".")
    && name.endsWith(".json") && /^[A-Za-z0-9._-]+$/.test(name) && !name.includes("..");
}
