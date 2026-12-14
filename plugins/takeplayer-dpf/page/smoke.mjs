// The built page (WebUI/index.html) in headless Chromium, behind a pretend shell that answers from
// docs/excerpts/samples (a copy, in a temporary folder) the way core/TakePlayerCore.hpp does. Checks the
// whole round: the takes listed, one played, rated (curation.json written through the shell), shared as a
// .zip and as one HTML file (both through the save dialog's message), and the open take remembered.
// The C++ side of the same messages is checked by tests/core_test.cpp; this checks the page.
//
// Run by WebUI/build.mjs after a build when Playwright is installed, or: node page/smoke.mjs
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename } from "node:path";
import { pathToFileURL } from "node:url";

export async function smoke(playwright, pageFile, monorepo) {
  const samples = join(monorepo, "docs/excerpts/samples");
  const tmp = mkdtempSync(join(tmpdir(), "takeplayer-smoke-"));
  cpSync(join(samples, "Takes"), join(tmp, "Takes"), { recursive: true });
  const items = join(samples, "Library/items");
  const folders = [];
  const walk = (d, depth) => {
    const names = readdirSync(d);
    if (names.includes("take.json") || names.includes("take.mid")) {
      const files = [];
      for (const n of names) {
        const p = join(d, n);
        if (n.startsWith(".")) continue;
        if (statSync(p).isDirectory()) { if (n === "lanes" || n === "state") for (const m of readdirSync(p)) files.push(`${n}/${m}`); }
        else files.push(n);
      }
      folders.push({ path: d, name: basename(d), files: files.sort() });
      return;
    }
    if (depth < 3) for (const n of names.sort()) if (statSync(join(d, n)).isDirectory()) walk(join(d, n), depth + 1);
  };
  walk(join(tmp, "Takes"), 0);

  const posted = [], saved = [];
  const answer = (msg) => {
    const { id, payload: p } = JSON.parse(msg.slice("enkerli ".length));
    posted.push(id);
    switch (id) {
      case "takePlayerHello": return ["takePlayerSession", { take: session }];
      case "takePlayerRemember": session = p.take; return null;
      case "enkerliLibraryList": return ["enkerliLibrary", { dir: items, items: readdirSync(items).map((file) => ({ file })) }];
      case "enkerliLibraryLoad": return ["enkerliLibraryItem", { file: p.file, text: readFileSync(join(items, p.file), "utf8") }];
      case "enkerliTakesList": return ["enkerliTakes", { roots: [join(tmp, "Takes")], folders }];
      case "enkerliTakeRead": {
        const f = folders.find((x) => x.path === p.path);
        if (!f || !f.files.includes(p.file)) return ["enkerliTakeFile", { path: p.path, file: p.file, error: "no such file" }];
        return ["enkerliTakeFile", { path: p.path, file: p.file, b64: readFileSync(join(p.path, p.file)).toString("base64") }];
      }
      case "enkerliTakeWrite":
        if (p.file !== "curation.json") return ["enkerliTakeWritten", { path: p.path, file: p.file, ok: false, error: "no" }];
        writeFileSync(join(p.path, p.file), p.text);
        return ["enkerliTakeWritten", { path: p.path, file: p.file, ok: true }];
      case "enkerliSaveFile": saved.push({ name: p.name, bytes: Buffer.from(p.b64, "base64") }); return null;
      default: return null;
    }
  };
  let session = "";

  const browser = await playwright.chromium.launch();
  const fail = [];
  const check = (ok, what) => { if (!ok) fail.push(what); else console.log("  ok:", what); };
  try {
    const run = async (expectTake) => {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.exposeFunction("__shell", async (msg) => {
        const a = answer(msg);
        if (a) await page.evaluate(([id, pl]) => window.__ENKERLI__.receive(id, pl), a);
      });
      await page.addInitScript(() => { window.__ENKERLI__ = { framework: "test", post: (s) => window.__shell(s) }; });
      await page.goto(pathToFileURL(pageFile).href);
      await page.waitForFunction(() => document.querySelectorAll("#lib-list button").length > 0, null, { timeout: 15000 });
      return { page, errors };
    };

    console.log("the Take Player page, behind a pretend shell");
    let { page, errors } = await run();
    if (process.env.SHOT) await page.setViewportSize({ width: 900, height: 680 });
    const rows = await page.$$eval("#lib-list button b", (bs) => bs.map((b) => b.textContent));
    check(rows.some((t) => /Two rings/.test(t)) && rows.length >= 2, `the sample takes listed (${rows.join(", ")})`);
    await page.click("#lib-list button:has-text('Two rings')");
    await page.waitForSelector("#player .vp-views, #player canvas", { timeout: 15000 });
    check(true, "the Twirl take plays in the player");
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
    check(posted.includes("enkerliTakeRead") && posted.includes("takePlayerRemember"), "its files read through the shell, and the take remembered");
    await page.click("label[for='cur-star-4']");
    await page.waitForTimeout(300);
    const twirl = folders.find((f) => /Two rings/.test(f.name)).path;
    const cur = existsSync(join(twirl, "curation.json")) ? JSON.parse(readFileSync(join(twirl, "curation.json"), "utf8")) : {};
    check(cur.format === "mtilt-take-curation" && cur.rating === 4, "four stars written to the take's curation.json");

    await page.click("#share-zip");   // the sample takes are private: the first press asks
    check(/marked private/.test(await page.textContent("#share-out")) && !saved.length, "a private take asks before it is shared");
    await page.click("#share-zip");
    await page.waitForFunction(() => /MB/.test(document.getElementById("share-out").textContent), null, { timeout: 15000 });
    const zip = saved.find((s) => s.name.endsWith(".mtilt-take.zip"));
    check(!!zip, "Share this take as .zip goes to the save dialog");
    if (zip) {
      const { readZip } = await import(pathToFileURL(join(monorepo, "docs/excerpts/zip-read.mjs")).href);
      const entries = await readZip(new Uint8Array(zip.bytes));
      const names = entries.map((e) => e.name);
      check(names.some((n) => /^Takes\/Twirl\/.+\/take\.json$/.test(n)) && names.some((n) => /cushion-wet\.wav$/.test(n)) && names.some((n) => /^Library\/items\//.test(n)),
        "the zip holds the take, its add-on sound and its item");
      const text = new TextDecoder().decode(zip.bytes);
      check(!text.includes(tmp), "no path of this computer in the zip");
      check(names.some((n) => /curation\.json$/.test(n)), "with its rating");
    }

    await page.click("#player details summary:has-text('Details')").catch(() => {});
    const html = page.locator("#player button", { hasText: /One HTML file/ }).first();
    await html.click();
    await page.waitForTimeout(100);
    check(!saved.some((s) => s.name.endsWith(".html")), "and so does the player's own download");
    await html.click();
    await page.waitForFunction(() => /MB/.test(document.querySelector("#player .vp-dl-out, #player [role=status]")?.textContent || "") || true);
    for (let i = 0; i < 50 && !saved.some((s) => s.name.endsWith(".html")); i++) await page.waitForTimeout(100);
    const one = saved.find((s) => s.name.endsWith(".html"));
    check(!!one, "One HTML file goes to the save dialog");
    if (one) {
      const t = one.bytes.toString("utf8");
      check(t.includes("data-vane-player") && t.includes("data:audio/midi;base64") && !t.includes("enkerliTakesList"),
        "the HTML file holds the player and the take, and none of the plugin's own code");
    }
    check(!errors.length, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
    await page.close();

    console.log("a host project reopened");
    ({ page, errors } = await run());
    await page.waitForFunction(() => document.querySelector("#lib-list button[aria-current='true']"), null, { timeout: 15000 }).catch(() => {});
    const currentRow = await page.$eval("#lib-list button[aria-current='true'] b", (b) => b.textContent).catch(() => "");
    check(/Two rings/.test(currentRow), "opens on the take that was open");
    await page.close();
  } finally {
    await browser.close();
    rmSync(tmp, { recursive: true, force: true });
  }
  if (fail.length) throw new Error("smoke run failed:\n  " + fail.join("\n  "));
  console.log("smoke run (Chromium): ok");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createRequire } = await import("node:module");
  const here = import.meta.dirname, monorepo = resolve(here, "../../..");
  const playwright = createRequire(import.meta.url)("playwright");
  await smoke(playwright, resolve(here, "../WebUI/index.html"), monorepo);
}
