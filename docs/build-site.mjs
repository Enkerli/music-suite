#!/usr/bin/env node
/**
 * build-site — regenerate the site from the single source file `docs/site.md`.
 *
 * Reads docs/site.md (the one place all site copy lives) and writes:
 *   - docs/index.html            (the frontpage: hero, app cards, docs, note)
 *   - docs/content/<slug>.md      (each documentation page body)
 *
 * The HTML *structure* lives here in the template; the *words* live in
 * site.md. Edit prose there, run `npm run build-site`, commit docs/.
 *
 * site.md is a sequence of blocks, each introduced by an HTML-comment marker
 * `<!-- kind [id] [key=value …] -->`. Everything until the next marker is that
 * block's body (plain Markdown). Markers: meta, nav, hero, apps, card, docs,
 * doclink, note, footer, page.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "site.md");

// thread: a group of tools (embed=PATH puts that page in an iframe above its cards, height=PX) that work together (heading, a sentence, a `flow:` line); the cards after it are its own.
// sides / side: the side quests and supporting work, as compact rows.
const KINDS = "meta|nav|hero|thread|card|sides|side|docs|doclink|note|footer|page";
const MARKER = new RegExp(`^<!--\\s+(${KINDS})\\b([^>]*?)-->\\s*$`);

// ── Parse site.md into a flat list of blocks ──
function parse(text) {
  const blocks = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const m = line.match(MARKER);
    if (m) {
      cur = { kind: m[1], attrs: parseAttrs(m[2]), body: [] };
      blocks.push(cur);
    } else if (cur) {
      cur.body.push(line);
    }
  }
  for (const b of blocks) b.text = b.body.join("\n").trim();
  return blocks;
}

// "the-story link=apps/x/ app=exquisite" → { id, link, app }
function parseAttrs(spec) {
  const out = {};
  for (const tok of spec.trim().split(/\s+/).filter(Boolean)) {
    const eq = tok.indexOf("=");
    if (eq === -1) out.id = tok;
    else out[tok.slice(0, eq)] = tok.slice(eq + 1);
  }
  return out;
}

// ── Tiny inline Markdown → HTML (escape, then code / link / bold / italic) ──
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

// first non-empty line + the rest, for "heading / sub" style blocks
function headSub(text) {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  return { head: lines[0] ?? "", sub: lines.slice(1).join(" ") };
}

function parseKeyed(text) {
  const o = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) (o[m[1]] ??= []).push(m[2]);
  }
  return o; // values are arrays (a key may repeat, e.g. link / cta)
}

// ── Build ──
const blocks = parse(readFileSync(SRC, "utf8"));
const first = (k) => blocks.find((b) => b.kind === k);
const all = (k) => blocks.filter((b) => b.kind === k);

const meta = (() => { const k = parseKeyed(first("meta").text); return { title: k.title[0], description: k.description[0] }; })();

const nav = (() => {
  const k = parseKeyed(first("nav").text);
  const links = (k.link ?? []).map((s) => { const [label, href] = s.split("->").map((x) => x.trim()); return { label, href }; });
  return { brand: k.brand[0], links };
})();

const hero = (() => {
  const b = first("hero");
  const k = parseKeyed(b.text);
  const ctas = (k.cta ?? []).map((s) => {
    const primary = /\bprimary\s*$/.test(s);
    const m = s.replace(/\s*primary\s*$/, "").match(/\[([^\]]+)\]\(([^)]+)\)/);
    return { label: m[1], href: m[2], primary };
  });
  // lede = the prose lines (everything that isn't a known key:)
  const lede = b.text.split("\n").filter((l) => l.trim() && !/^(eyebrow|heading|cta):/.test(l)).join(" ");
  return { eyebrow: k.eyebrow[0], heading: k.heading[0], ctas, lede };
})();

const docs = headSub(first("docs").text);

const nameBlurb = (b) => {
  const lines = b.text.split("\n").filter((l) => l.trim() !== "");
  return { name: lines[0], blurb: lines.slice(1).join(" ") };
};
const toCard = (b) => ({
  id: b.attrs.id, app: b.attrs.app ?? b.attrs.id, link: b.attrs.link, docs: b.attrs.docs, repo: b.attrs.repo,
  kind: b.attrs.kind ?? "app", ...nameBlurb(b),
});

// Threads, each with the cards that follow it (up to the next thread or the side quests).
const threads = [];
for (const b of blocks) {
  if (b.kind === "thread") {
    const lines = b.text.split("\n").filter((l) => l.trim() !== "");
    const flow = lines.filter((l) => l.startsWith("flow:")).map((l) => l.slice(5).trim());
    const rest = lines.filter((l) => !l.startsWith("flow:"));
    threads.push({ id: b.attrs.id, head: rest[0] ?? "", sub: rest.slice(1).join(" "), flow, embed: b.attrs.embed, embedHeight: b.attrs.height, cards: [] });
  } else if (b.kind === "card") {
    if (!threads.length) throw new Error(`card ${b.attrs.id} comes before any thread`);
    threads[threads.length - 1].cards.push(toCard(b));
  } else if (b.kind === "sides") break;
}
const cards = threads.flatMap((t) => t.cards);
const sides = headSub(first("sides").text);
const sideRows = all("side").map((b) => ({ id: b.attrs.id, link: b.attrs.link, repo: b.attrs.repo, ...nameBlurb(b) }));

const doclinks = all("doclink").map((b) => {
  const lines = b.text.split("\n").filter((l) => l.trim() !== "");
  return { page: b.attrs.page ?? b.attrs.id, label: lines[0], blurb: lines.slice(1).join(" ") };
});

const note = first("note").text;
const footer = first("footer").text;
// A page's body is its block's text, or, with `src=FILE.md`, a file in docs/ (so a page kept in the repo
// for maintainers is the site's page too, with one copy to keep up). Relative links in such a file point at
// other repo files, which the site serves only as raw text: they go to GitHub instead, which renders them.
const REPO_DOCS = "https://github.com/Enkerli/music-suite/blob/main/docs/";
const siteLinks = (md) =>
  md.replace(/\]\(([^)\s]+)\)/g, (m, href) =>
    /^(https?:|mailto:|#|doc\.html|assets\/)/.test(href) ? m : `](${new URL(href, REPO_DOCS).href})`);
// (assets/ stays relative: the site serves docs/assets/, and doc.html sits beside it, as the .md files do)
const pages = all("page").map((b) => ({
  slug: b.attrs.id,
  body: b.attrs.src ? siteLinks(readFileSync(join(HERE, b.attrs.src), "utf8")) : b.text,
}));

// ── Render index.html ──
// What a card's main button says, by what it opens.
const OPEN = { app: "Open app ↗", page: "Open page ↗", repo: "Repository ↗", plugin: "About the plugin ↗" };
const has = (rel) => existsSync(join(HERE, rel));
const cardHtml = (c) => {
  const docsChip = c.docs ? `<a class="chip" href="${c.docs.includes("/") || c.docs.includes(".") ? c.docs : `doc.html?p=${c.docs}`}">Docs</a>` : "";
  const repoChip = c.repo ? `<a class="chip" href="${c.repo}">Code</a>` : "";
  if (!OPEN[c.kind]) throw new Error(`card ${c.id}: kind=${c.kind} (one of ${Object.keys(OPEN).join(", ")})`);
  if (!has(`assets/icons/${c.id}.svg`)) throw new Error(`card ${c.id}: no assets/icons/${c.id}.svg`);
  // A screenshot when there is one; otherwise the icon, large (a tool with no page to show).
  const shot = has(`assets/screenshots/${c.id}.png`)
    ? `<div class="shot"><img src="assets/screenshots/${c.id}.png" alt="${esc(c.name)}" onload="this.classList.add('ok')"><span class="ph">${esc(c.name)}</span></div>`
    : `<div class="shot shot-icon"><img class="ok" src="assets/icons/${c.id}.svg" alt=""></div>`;
  return `    <article class="card">
      ${shot}
      <div class="card-body">
        <div class="card-head"><img src="assets/icons/${c.id}.svg" alt=""><h3>${esc(c.name)}</h3></div>
        <p>${inline(c.blurb)}</p>
        <div class="card-links"><a class="chip open" data-app="${c.app}" href="${c.link}">${OPEN[c.kind]}</a>${docsChip}${repoChip}</div>
      </div>
    </article>`;
};
const threadHtml = (t) => `<section class="thread" id="${t.id}"><div class="wrap">
  <h2>${esc(t.head)}</h2>
  <p class="sub">${inline(t.sub)}</p>
${t.flow.map((f) => `  <p class="flow">${inline(f)}</p>`).join("\n")}
${t.embed ? `  <iframe class="embed" src="${t.embed}" title="${esc(t.head)}: an excerpt" height="${t.embedHeight ?? 600}" loading="lazy"></iframe>\n` : ""}  <div class="apps">

${t.cards.map(cardHtml).join("\n\n")}

  </div>
</div></section>`;
const sideHtml = (s) => {
  const icon = has(`assets/icons/${s.id}.svg`) ? `<img src="assets/icons/${s.id}.svg" alt="">` : `<span class="side-dot" aria-hidden="true"></span>`;
  const code = s.repo ? ` <a class="side-code" href="${s.repo}">code</a>` : "";
  return `    <li>${icon}<div><a class="side-name" href="${s.link}">${esc(s.name)}</a>${code}<span>${inline(s.blurb)}</span></div></li>`;
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(meta.title)}</title>
<meta name="description" content="${esc(meta.description)}">
<link rel="stylesheet" href="style.css">
<!-- GENERATED FROM site.md — do not edit this file directly.
     Edit docs/site.md and run \`npm run build-site\`. -->
</head>
<body>

<div class="topbar"><div class="wrap">
  <a class="brand" href="index.html">${esc(nav.brand).replace(/ /g, "&nbsp;")}</a>
  <nav class="topnav">
${nav.links.map((l) => `    <a href="${l.href}">${esc(l.label)}</a>`).join("\n")}
  </nav>
</div></div>

<header class="hero"><div class="wrap">
  <p class="eyebrow">${esc(hero.eyebrow)}</p>
  <h1>${inline(hero.heading)}</h1>
  <p class="lede">${inline(hero.lede)}</p>
  <div class="cta">
${hero.ctas.map((c) => `    <a class="btn${c.primary ? " primary" : ""}" href="${c.href}">${esc(c.label)}</a>`).join("\n")}
  </div>
</div></header>

<main>

<nav class="threads-nav wrap" aria-label="Threads">
${threads.map((t) => `  <a href="#${t.id}">${esc(t.head)}</a>`).join("\n")}
  <a href="#side-quests">${esc(sides.head)}</a>
</nav>

${threads.map(threadHtml).join("\n\n")}

<section id="side-quests"><div class="wrap">
  <h2>${esc(sides.head)}</h2>
  <p class="sub">${inline(sides.sub)}</p>
  <ul class="sides">
${sideRows.map(sideHtml).join("\n")}
  </ul>
</div></section>

<section><div class="wrap">
  <h2>${esc(docs.head)}</h2>
  <p class="sub">${inline(docs.sub)}</p>
  <div class="docs">
${doclinks.map((d) => `    <a class="doc" href="doc.html?p=${d.page}"><b>${esc(d.label)}</b><span>${esc(d.blurb)}</span></a>`).join("\n")}
  </div>
</div></section>

<section><div class="wrap">
  <p class="note">${inline(note)}</p>
</div></section>

</main>

<footer><div class="wrap">
  ${inline(footer)}
</div></footer>

</body>
</html>
`;

writeFileSync(join(HERE, "index.html"), html);
console.log("✓ docs/index.html");
for (const p of pages) {
  writeFileSync(join(HERE, "content", `${p.slug}.md`), p.body.trim() + "\n");
  console.log(`✓ docs/content/${p.slug}.md`);
}
console.log(`\nDone — ${cards.length} cards, ${pages.length} doc pages. Commit docs/ to publish.`);
