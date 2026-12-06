// D09 (refactor brief §11): the same requests through Node and QuickJS must
// give byte-identical canonical results. Usage:
//   node scripts/compare-runtimes.mjs /path/to/qjs
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { generate, canonicalJson } from "../dist/index.js";

const qjs = process.argv[2];
const here = new URL("..", import.meta.url).pathname;
const files = readdirSync(here + "fixtures").filter((f) => f.endsWith(".request.json")).map((f) => here + "fixtures/" + f);

const lines = execFileSync(qjs, ["--std", "-I", here + "dist-bundle/consort-engine.js", here + "scripts/qjs-run.js", ...files], { encoding: "utf8", maxBuffer: 1 << 28 })
  .trim().split("\n").map((l) => JSON.parse(l));
let failures = 0;
for (const q of lines) {
  const req = JSON.parse(readFileSync(q.file, "utf8"));
  const t0 = performance.now();
  const nodeCanonical = canonicalJson(generate(req));
  const nodeMs = performance.now() - t0;
  const same = nodeCanonical === q.canonical;
  if (!same) failures++;
  const name = q.file.split("/").pop().replace(".request.json", "");
  console.log(`${same ? "same" : "DIFFERENT"}  ${name.padEnd(18)} node ${nodeMs.toFixed(0).padStart(5)} ms   quickjs ${String(q.ms).padStart(6)} ms   x${(q.ms / nodeMs).toFixed(1)}   ${nodeCanonical.length} bytes`);
  if (!same) {
    let i = 0; while (nodeCanonical[i] === q.canonical[i]) i++;
    console.log(`  first difference at ${i}: node …${nodeCanonical.slice(i - 40, i + 40)}…\n                      qjs  …${q.canonical.slice(i - 40, i + 40)}…`);
  }
}
process.exit(failures ? 1 : 0);
