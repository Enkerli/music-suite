#!/usr/bin/env node
// Build the GloriArp page (../page) into one self-contained WebUI/index.html,
// which the plugin's bundles carry. The rules are Consort's (its build.mjs):
//  * a classic script, not an ES module (WKWebView under a custom scheme);
//  * esbuild's IIFE, inlined at the END of <body> (classic scripts aren't deferred);
//  * an error overlay, so a blank page is never silent;
//  * a smoke render in headless Chromium when Playwright is installed.
//
// The page inlines @enkerli/ui's tokens and components at <!-- suite tokens -->.
// The page imports @enkerli/learner's built dist/, so the packages are built
// first (tsc -b is incremental: a no-op when current).
//
// Usage: node WebUI/build.mjs   (from anywhere)
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const here = import.meta.dirname;               // plugins/gloriarp-dpf/WebUI
const pageDir = resolve(here, "../page");
const monorepo = [process.env.MTILT_SUITE, process.env.MUSIC_SUITE, resolve(here, "../../..")]
  .filter(Boolean).map((p) => resolve(p)).find((p) => existsSync(join(p, "packages/learner/package.json")));
if (!monorepo) {
  console.error("build.mjs: cannot find the MTILT Suite checkout (packages/learner). Set MTILT_SUITE.");
  process.exit(1);
}

if (!process.env.SKIP_PACKAGES) {
  console.log("building the packages (npm run build-packages)");
  execSync("npm run -s build-packages", { cwd: monorepo, stdio: "inherit" });
}

const { build } = await import(join(monorepo, "node_modules/esbuild/lib/main.js"));
const out = await build({
  entryPoints: [join(pageDir, "main.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "safari16",
  minify: !process.env.GLORIARP_DEBUG,
  write: false,
  nodePaths: [join(monorepo, "node_modules")],
  logLevel: "warning",
});
const js = out.outputFiles[0].text.replaceAll("</script", "<\\/script");

const prelude = `<script>
window.addEventListener("error", function (e) {
  var d = document.createElement("pre");
  d.style.cssText = "position:fixed;inset:8px;z-index:99999;background:#300;color:#fcc;padding:12px;overflow:auto;font:12px monospace;white-space:pre-wrap";
  d.textContent = "UI error: " + e.message + "\\n" + (e.filename || "") + ":" + (e.lineno || "") +
    (e.error && e.error.stack ? "\\n" + e.error.stack.slice(0, 600) : "");
  document.body ? document.body.appendChild(d) : addEventListener("DOMContentLoaded", function(){ document.body.appendChild(d); });
});
<\/script>`;

let html = readFileSync(join(pageDir, "index.html"), "utf8");
// The suite's design tokens and components (light paper, warm dark), inlined
// where the page marks them: the page's own styles come after and use them.
const uiDir = join(monorepo, "packages/ui/tokens");
const suiteCss = ["tokens.css", "components.css"].map((f) => readFileSync(join(uiDir, f), "utf8")).join("\n");
if (!html.includes("<!-- suite tokens -->")) throw new Error("page/index.html has no <!-- suite tokens --> marker");
html = html.replace("<!-- suite tokens -->", () => `<style>\n${suiteCss.replaceAll("</style", "<\\/style")}\n</style>`);
const stamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
html = html.replace("<head>", () => "<head>" + prelude);
html = html.replace("</body>", () => `<div id="build" style="position:fixed;right:6px;bottom:3px;font:10px ui-monospace,monospace;opacity:.45;pointer-events:none">UI ${stamp}</div>\n<script>${js}</script>\n</body>`);
if (/<script[^>]*type="module"/.test(html)) throw new Error("module script in the page");

const outFile = join(here, "index.html");
writeFileSync(outFile, html);
console.log("wrote", outFile, (html.length / 1024).toFixed(0) + " KB");

// Smoke render: the exact file, in headless Chromium, if Playwright is here.
let playwright = null;
for (const from of [join(monorepo, "package.json"), import.meta.url]) {
  try { playwright = createRequire(from)("playwright"); break; } catch { /* not installed */ }
}
if (!playwright) {
  console.log("skipping the smoke render: Playwright isn't installed");
} else {
  let browser;
  try { browser = await playwright.chromium.launch(); }
  catch { console.log("skipping the smoke render: Playwright has no Chromium here (npx playwright install chromium)"); process.exit(0); }
  const page = await browser.newPage();
  const errors = [];
  const posted = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => { window.__posted = []; window.__ENKERLI__ = { framework: "test", post: (s) => window.__posted.push(s) }; });
  await page.goto("file://" + outFile);
  await page.waitForTimeout(500);
  const ok = await page.evaluate(() => document.querySelectorAll("#modes button").length === 4
    && window.__posted.some((s) => s.includes('"uiReady"')));
  await browser.close();
  if (!ok || errors.length) throw new Error("smoke render failed: " + (ok ? errors.join("; ") : "no mode buttons or no uiReady"));
  console.log("smoke render (Chromium): ok");
}
