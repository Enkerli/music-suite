// One self-contained script of the engine, for QuickJS inside the plugin
// (refactor brief §5.2). Fails the build if the bundle can read a clock,
// randomness or the host environment (brief §5.3).
//   node scripts/bundle.mjs  →  dist-bundle/consort-engine.js (sets globalThis.ConsortEngine)
import { build } from "esbuild";
import { readFileSync, mkdirSync } from "node:fs";

const out = new URL("../dist-bundle/consort-engine.js", import.meta.url).pathname;
mkdirSync(new URL("../dist-bundle/", import.meta.url), { recursive: true });
await build({
  entryPoints: [new URL("../dist/index.js", import.meta.url).pathname],
  bundle: true, format: "iife", globalName: "ConsortEngine", platform: "neutral",
  mainFields: ["module", "main"], target: "es2020", outfile: out, legalComments: "none", logLevel: "warning",
});

const code = readFileSync(out, "utf8");
const forbidden = [
  [/\bMath\.random\b/, "Math.random"], [/\bDate\.now\b|\bnew Date\b/, "the clock (Date)"],
  [/\bperformance\.now\b/, "performance.now"], [/\bIntl\./, "Intl"], [/\bcrypto\./, "crypto"],
  [/\b(window|document|navigator|localStorage|fetch)\b\s*[.(]/, "a browser API"], [/\brequire\(|\bprocess\./, "Node APIs"],
];
const found = forbidden.filter(([re]) => re.test(code)).map(([, what]) => what);
if (found.length) {
  console.error(`consort-engine bundle uses ${found.join(", ")}: the engine must be seeded and environment-free (brief §5.3).`);
  process.exit(1);
}
console.log(`dist-bundle/consort-engine.js: ${(code.length / 1024).toFixed(0)} KB, no clock, randomness or host APIs`);
