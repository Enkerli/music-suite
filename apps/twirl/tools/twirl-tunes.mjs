#!/usr/bin/env node
// Copies Twirl's own tunes (tunes/twirl-tunes.abc: public-domain melodies from
// many places, their sources and rights in tunes/TUNES.md) into the page, as
// <script type="text/vnd.abc" id="twirl-tunes">: Twirl is one file, and the
// plugin copies only that file. The Tunes tab lists them until a tune book is
// opened. Run after changing the tunes; a test fails if the page's copy differs.
//
//   node apps/twirl/tools/twirl-tunes.mjs           (writes the page)
//   node apps/twirl/tools/twirl-tunes.mjs --check   (exit 1 if it would change it)
import { readFileSync, writeFileSync } from "node:fs";

const PAGE = new URL("../index.html", import.meta.url);
const BOOK = new URL("../tunes/twirl-tunes.abc", import.meta.url);

/** The tune book as the page holds it: line ends made plain, no "</" to end the script early. */
export function book() {
  return "\n" + readFileSync(BOOK, "utf8").replace(/\r\n?/g, "\n").trim().replace(/<\//g, "<\\/") + "\n";
}

const RE = /(<script type="text\/vnd\.abc" id="twirl-tunes">)[\s\S]*?(<\/script>)/;
export function inlined(src = readFileSync(PAGE, "utf8")) {
  const m = RE.exec(src);
  if (!m) throw new Error("no twirl-tunes block in the page");
  return m[0].slice(m[1].length, -m[2].length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const src = readFileSync(PAGE, "utf8"), abc = book();
  if (process.argv.includes("--check")) process.exit(inlined(src) === abc ? 0 : 1);
  writeFileSync(PAGE, src.replace(RE, (_, a, b) => a + abc + b));
  console.log(`Twirl's own tunes copied in: ${(abc.match(/^X:/gm) || []).length} tunes`);
}
