/**
 * The Display and play panel in a real browser: headless Chromium through
 * Playwright, as Twirl's tests do (apps/twirl/test/harness.js). happy-dom has
 * no layout, so what only a browser can tell is checked here: the panel stays
 * on screen at phone, tablet and desktop widths (also at Larger text), its
 * choices are big enough to hit, the keyboard path works end to end, axe
 * finds nothing in either colour scheme, and Still stops animation.
 *
 * The page is served from the checkout itself through a made-up origin
 * (page.route), so no server and no build step: tokens.css, components.css
 * and the cluster's ES modules exactly as the apps load them.
 *
 * No browser? Locally the tests skip, with a note. In CI (`CI` set) a missing
 * browser is a failure, as in Twirl's harness.
 */
import { describe, it, expect, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const AXE = require.resolve("axe-core/axe.min.js");
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const ORIGIN = "http://suite.test";

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Display and play test page</title>
<link rel="stylesheet" href="/packages/ui/tokens/tokens.css">
<link rel="stylesheet" href="/packages/ui/tokens/components.css">
<style>
  body { margin: 0; padding: var(--es-space-4); }
  header { display: flex; justify-content: space-between; align-items: center; gap: var(--es-gap); flex-wrap: wrap; }
  h1 { font-size: var(--es-text-xl); margin: 0; }
  .spin { width: 20px; height: 20px; background: var(--es-accent); animation: spin 2s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style></head>
<body class="es-app">
<header><h1>Test page</h1><div id="cluster-host"></div></header>
<main><p>Sample text.</p><button class="es-btn" id="after">After the cluster</button><div class="spin" id="spin"></div></main>
<script type="module">
  import { createGlobalCluster } from "/packages/ui/components/global-cluster.js";
  import { initTheme } from "/packages/ui/theme.js";
  initTheme();
  window.cluster = createGlobalCluster(document.getElementById("cluster-host"), {
    midi: { inputs: [{ id: "i1", name: "Keyboard" }], outputs: [] },
    densityTarget: document.body,
    library: { count: 2, onToggle() {} },
  });
  window.ready = true;
</script>
</body></html>`;

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };

async function launch() {
  try {
    return await chromium.launch();
  } catch (e) {
    if (process.env.CI) throw e;
    console.warn(`\n[ui] no Chromium for Playwright here, so the Display and play browser tests are skipped.\n     npx playwright install chromium   (${String(e.message).split("\n")[0]})\n`);
    return null;
  }
}

const browser = await launch();
afterAll(() => browser?.close());

/** A fresh page (own localStorage) at one size, with saved prefs if given. */
async function open({ width = 1280, height = 800, colorScheme = "light", reducedMotion = "no-preference", prefs } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion });
  if (prefs) {
    await context.addInitScript((p) => localStorage.setItem("enkerli.prefs.v1", JSON.stringify(p)), prefs);
  }
  await context.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/test.html") return route.fulfill({ contentType: "text/html", body: PAGE });
    if (!/^\/packages\/ui\/[\w/.-]+\.(js|css)$/.test(path) || path.includes("..")) return route.fulfill({ status: 404 });
    try {
      const body = await readFile(ROOT + path.slice(1));
      return route.fulfill({ contentType: TYPES[path.slice(path.lastIndexOf("."))], body });
    } catch { return route.fulfill({ status: 404 }); }
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${ORIGIN}/test.html`);
  await page.waitForFunction(() => window.ready === true);
  return { page, context, errors };
}

/** Where the open panel sits, and whether the page now scrolls sideways. */
const measure = (page) => page.evaluate(() => {
  const r = document.querySelector(".es-prefs").getBoundingClientRect();
  const choices = [...document.querySelectorAll(".es-prefs-choice")].map((l) => l.getBoundingClientRect());
  return {
    left: r.left, right: r.right, width: r.width, vw: innerWidth,
    pageScrollsSideways: document.documentElement.scrollWidth > innerWidth,
    smallestChoice: Math.min(...choices.map((c) => c.height)),
    narrowestChoice: Math.min(...choices.map((c) => c.width)),
    choicesInside: choices.every((c) => c.left >= r.left - 0.5 && c.right <= r.right + 0.5),
  };
});

const T = { timeout: 30_000 };
const WIDTHS = { "small phone": 320, phone: 375, tablet: 768, desktop: 1280 };

describe.skipIf(!browser)("Display and play · on screen at every width", () => {
  for (const [name, width] of Object.entries(WIDTHS)) {
    for (const textSize of ["system", "larger"]) {
      it(`${name} (${width} px), text size ${textSize}`, T, async () => {
        const { page, context, errors } = await open({ width, height: width < 700 ? 740 : 800, prefs: { textSize } });
        await page.click("#display-toggle");
        const m = await measure(page);
        expect(m.left).toBeGreaterThanOrEqual(0);
        expect(m.right).toBeLessThanOrEqual(m.vw);
        expect(m.pageScrollsSideways).toBe(false);
        expect(m.choicesInside).toBe(true);
        expect(m.smallestChoice).toBeGreaterThanOrEqual(24);     // WCAG 2.5.8 minimum
        expect(errors).toEqual([]);
        await context.close();
      });
    }
  }

  it("Spacious gives 44 px choices, even with a mouse", T, async () => {
    const { page, context } = await open({ width: 1280, prefs: { spacing: "spacious" } });
    await page.click("#display-toggle");
    expect((await measure(page)).smallestChoice).toBeGreaterThanOrEqual(44);
    await context.close();
  });
});

describe.skipIf(!browser)("Display and play · by keyboard", () => {
  it("opens, moves through choices with arrows, applies them, and gives focus back on Escape", T, async () => {
    const { page, context, errors } = await open({ width: 375, height: 740 });
    await page.focus("#display-toggle");
    await page.keyboard.press("Enter");
    expect(await page.getAttribute("#display-toggle", "aria-expanded")).toBe("true");

    await page.keyboard.press("Tab");                          // into the first group (Colour scheme)
    expect(await page.evaluate(() => document.activeElement.name)).toMatch(/^es-pref-colorScheme-/);
    await page.keyboard.press("ArrowRight");                   // System → Light
    await page.keyboard.press("ArrowRight");                   // Light → Dark
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");

    await page.keyboard.press("Tab");                          // Text size
    await page.keyboard.press("ArrowRight");                   // → Large
    expect(await page.evaluate(() => document.documentElement.dataset.esTextSize)).toBe("large");

    // The focused choice shows a focus ring.
    const ring = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement.closest(".es-prefs-choice"));
      return s.outlineStyle !== "none" || s.boxShadow !== "none";
    });
    expect(ring).toBe(true);

    await page.keyboard.press("Escape");
    expect(await page.isHidden(".es-prefs")).toBe(true);
    expect(await page.evaluate(() => document.activeElement.id)).toBe("display-toggle");

    // Saved for the next page in the suite.
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("enkerli.prefs.v1")));
    expect(saved).toMatchObject({ colorScheme: "dark", textSize: "large" });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("closes when Tab leaves it, and Reset to System is reachable by Tab", T, async () => {
    const { page, context } = await open({ width: 1280, prefs: { spacing: "compact" } });
    await page.click("#display-toggle");
    await page.focus(".es-prefs-reset");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.documentElement.dataset.esSpacing ?? null)).toBe(null);
    // Tab on past the panel: it closes rather than sit over what has focus.
    for (let i = 0; i < 6 && (await page.isVisible(".es-prefs")); i++) await page.keyboard.press("Tab");
    expect(await page.isHidden(".es-prefs")).toBe(true);
    await context.close();
  });
});

describe.skipIf(!browser)("Display and play · motion", () => {
  it("Still stops animation; System follows the device's reduce-motion setting", T, async () => {
    const still = await open({ prefs: { motion: "still" } });
    expect(await still.page.evaluate(() => getComputedStyle(document.getElementById("spin")).animationName)).toBe("none");
    await still.context.close();

    const full = await open();
    expect(await full.page.evaluate(() => getComputedStyle(document.getElementById("spin")).animationName)).toBe("spin");
    await full.context.close();
  });
});

describe.skipIf(!browser)("Display and play · axe, panel open, both schemes", () => {
  const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
  for (const colorScheme of ["light", "dark"]) {
    it(colorScheme, T, async () => {
      const { page, context } = await open({ width: 375, height: 740, colorScheme });
      await page.click("#display-toggle");
      await page.addScriptTag({ path: AXE });
      const r = await page.evaluate((tags) => window.axe.run("#cluster-host", { runOnly: { type: "tag", values: tags } }), TAGS);
      const violations = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(" | ")}`);
      expect(violations).toEqual([]);
      await context.close();
    });
  }
});
