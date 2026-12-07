#!/usr/bin/env node
/**
 * Build Breath Router into one self-contained file, examples/breath-router/index.html
 * (esbuild bundle + @enkerli/ui tokens inlined into src/template.html).
 *
 *   node examples/breath-router/build.mjs [--fragment <out.html>]
 *
 * --fragment also writes the page without its doctype/html/head/body wrapper,
 * for hosts that supply their own skeleton.
 */
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const result = await build({
  entryPoints: [join(HERE, "src/main.ts")], bundle: true, format: "esm", target: "es2022",
  minify: true, write: false, logLevel: "warning",
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const tokens = readFileSync(join(ROOT, "packages/ui/tokens/tokens.css"), "utf8");
const html = readFileSync(join(HERE, "src/template.html"), "utf8")
  .replace("/*__TOKENS__*/", () => tokens).replace("/*__SCRIPT__*/", () => js);
writeFileSync(join(HERE, "index.html"), html);
console.log(`wrote examples/breath-router/index.html (${(html.length / 1024).toFixed(1)} KB)`);
const at = process.argv.indexOf("--fragment");
if (at > 0 && process.argv[at + 1]) {
  const head = html.match(/<head>([\s\S]*)<\/head>/)[1]
    .replace(/<meta charset[^>]*>\s*/, "").replace(/<meta name="viewport"[^>]*>\s*/, "");
  const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
  writeFileSync(process.argv[at + 1], head.trim() + "\n" + body.trim() + "\n");
  console.log(`wrote fragment ${process.argv[at + 1]}`);
}
