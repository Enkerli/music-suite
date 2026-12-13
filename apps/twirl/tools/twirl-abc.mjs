#!/usr/bin/env node
// Inlines @enkerli/abc (the suite's abc reader, Consort's too) into Twirl's
// page, for the Music box's tunes (section 9a): Twirl is one file, and the
// plugin copies only that file, so the reader rides inside it as
// <script id="twirl-abc">, a minified bundle defining the global ABC (listAbcTunes,
// abcTuneMatches, readAbcTune). Run after changing packages/abc; a test fails
// if the page's copy differs from a fresh build.
//
//   node apps/twirl/tools/twirl-abc.mjs           (writes the page)
//   node apps/twirl/tools/twirl-abc.mjs --check   (exit 1 if it would change it)
import { readFileSync, writeFileSync } from "node:fs";
import { buildSync } from "esbuild";

const PAGE = new URL("../index.html", import.meta.url);
const ENTRY = new URL("../../../packages/abc/src/index.ts", import.meta.url).pathname;

/** The bundle as the page holds it. */
export function bundle() {
  const out = buildSync({
    stdin: { contents: `export { listAbcTunes, abcTuneMatches, readAbcTune } from ${JSON.stringify(ENTRY)};`, resolveDir: "/", loader: "js" },
    bundle: true, minify: true, format: "iife", globalName: "ABC", legalComments: "none", write: false, target: "es2020",
  });
  return out.outputFiles[0].text.trim().replace(/<\//g, "<\\/");
}

const RE = /(<script id="twirl-abc">)[\s\S]*?(<\/script>)/;
export function inlined(src = readFileSync(PAGE, "utf8")) {
  const m = RE.exec(src);
  if (!m) throw new Error("no twirl-abc block in the page");
  return m[0].slice(m[1].length, -m[2].length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const src = readFileSync(PAGE, "utf8"), js = bundle();
  if (process.argv.includes("--check")) process.exit(inlined(src) === js ? 0 : 1);
  writeFileSync(PAGE, src.replace(RE, (_, a, b) => a + js + b));
  console.log(`@enkerli/abc inlined: ${js.length} bytes`);
}
