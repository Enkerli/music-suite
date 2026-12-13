#!/usr/bin/env node
/**
 * Status check — hold docs/STATUS.md to the code it cites.
 *
 * docs/STATUS.md is the suite's one status ledger (LANDSCAPE_2026-12 §7.1:
 * roadmaps drift, and doc-audit checks links and counts, not status). A
 * ledger drifts too, unless what it says can be checked. So each row may cite
 * evidence, and this tool checks every citation:
 *
 *   `path`            exists in music-suite
 *   `path#text`       exists and contains `text`
 *   `repo:path[#text]` the same, in a plugin repo checked out beside
 *                     music-suite; reported as "not here" when it isn't
 *
 * Only backticked entries in a table column headed "Evidence" count; other
 * backticks in the file are prose.
 *
 * It also checks SUITE_MAP.md's plugin identities (`aumi Prst` and the like)
 * against the ledger's Pieces table, since SUITE_MAP once kept a code the
 * plugin had already left behind (`aumi Lrnr`, after Learner became GloriArp).
 *
 * WHAT IT CANNOT CHECK: whether something is played or heard. Those rows name
 * who confirmed them.
 *
 * Usage: node tools/status-check.mjs [--json]
 * Siblings: $STATUS_SIBLINGS (or $BRIDGE_SIBLINGS), else music-suite's parent.
 * Exit: 1 when an in-repo citation fails or a SUITE_MAP code is missing from
 *       the ledger; 0 otherwise. Sibling repos that are absent never fail it.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SUITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Identity of a plugin as SUITE_MAP and the ledger write it: `aumi Prst`. */
const IDENTITY = /\b(aum[iu]|aufx)\s+([A-Za-z0-9]{4})\b/g;

/** Split one markdown table row into trimmed cells (no escaped pipes used). */
function cells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

const isRow = (line) => line.trim().startsWith("|");
const isRule = (line) => /^\|?[\s:|-]+\|?$/.test(line.trim()) && line.includes("-");

/**
 * Every table in a markdown text, as { header, rows, line } with rows of
 * cells. `line` is the 1-based line of the header.
 */
export function tables(text) {
  const lines = text.split("\n");
  const out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (!isRow(lines[i]) || !isRule(lines[i + 1])) continue;
    const t = { header: cells(lines[i]), rows: [], line: i + 1 };
    let j = i + 2;
    for (; j < lines.length && isRow(lines[j]); j++) t.rows.push({ cells: cells(lines[j]), line: j + 1 });
    out.push(t);
    i = j - 1;
  }
  return out;
}

/** The backticked entries of a cell. */
const ticks = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/** Parse one citation: { repo|null, path, text|null }. */
export function parseCitation(s) {
  const hash = s.indexOf("#");
  const head = hash < 0 ? s : s.slice(0, hash);
  const text = hash < 0 ? null : s.slice(hash + 1);
  const colon = head.indexOf(":");
  // A repo name never holds a slash; a path like `docs/a.md` has no colon.
  if (colon > 0 && !head.slice(0, colon).includes("/")) {
    return { repo: head.slice(0, colon), path: head.slice(colon + 1), text };
  }
  return { repo: null, path: head, text };
}

/** Every citation in the ledger's Evidence columns. */
export function citations(text) {
  const out = [];
  for (const t of tables(text)) {
    const col = t.header.findIndex((h) => /^evidence$/i.test(h.replace(/\*/g, "")));
    if (col < 0) continue;
    for (const r of t.rows) {
      for (const c of ticks(r.cells[col] ?? "")) out.push({ ...parseCitation(c), raw: c, line: r.line });
    }
  }
  return out;
}

/** Directories that may hold sibling repos, newest setting first. */
function siblingRoots() {
  const env = process.env.STATUS_SIBLINGS || process.env.BRIDGE_SIBLINGS;
  return [env, resolve(SUITE, "..")].filter(Boolean);
}

/** Find a sibling checkout by repo name, ignoring case (PitchFold, pitchfold). */
export function findSibling(repo, roots = siblingRoots()) {
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const e of readdirSync(root)) {
      if (e.toLowerCase() !== repo.toLowerCase()) continue;
      const p = join(root, e);
      try { if (statSync(p).isDirectory()) return p; } catch { /* unreadable */ }
    }
  }
  return null;
}

/** Check one citation: "ok", "not here", or a failure message. */
export function checkCitation(c, { roots } = {}) {
  let base = SUITE;
  if (c.repo) {
    base = findSibling(c.repo, roots);
    if (!base) return "not here";
  }
  const file = join(base, c.path);
  if (!existsSync(file)) return `missing: ${c.path}`;
  if (c.text == null) return "ok";
  let body;
  try { body = readFileSync(file, "utf8"); } catch { return `unreadable: ${c.path}`; }
  return body.includes(c.text) ? "ok" : `no "${c.text}" in ${c.path}`;
}

/** The identities a markdown text names, as a Set of "aumi Prst". */
export function identities(text) {
  return new Set([...text.matchAll(IDENTITY)].map((m) => `${m[1]} ${m[2]}`));
}

/** The identities in the ledger's Pieces table (its "Identity" column). */
export function ledgerIdentities(text) {
  const found = new Set();
  for (const t of tables(text)) {
    const col = t.header.findIndex((h) => /^identity$/i.test(h.replace(/\*/g, "")));
    if (col < 0) continue;
    for (const r of t.rows) for (const id of identities(r.cells[col] ?? "")) found.add(id);
  }
  return found;
}

/** The whole check, as data. */
export function run({ roots } = {}) {
  const ledger = readFileSync(join(SUITE, "docs/STATUS.md"), "utf8");
  const map = readFileSync(join(SUITE, "docs/SUITE_MAP.md"), "utf8");
  const results = citations(ledger).map((c) => ({ ...c, result: checkCitation(c, { roots }) }));
  const known = ledgerIdentities(ledger);
  const mapCodes = [...identities(map)].map((id) => ({ id, known: known.has(id) }));
  const failures = [
    ...results.filter((r) => r.result !== "ok" && r.result !== "not here"),
    ...mapCodes.filter((m) => !m.known).map((m) => ({ raw: m.id, result: "in SUITE_MAP, not in the ledger's Pieces table" })),
  ];
  return { results, mapCodes, failures };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = run();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(out, null, 2));
  } else {
    const ok = out.results.filter((r) => r.result === "ok").length;
    const away = out.results.filter((r) => r.result === "not here");
    console.log(`STATUS.md: ${out.results.length} citations, ${ok} ok, ${away.length} in repos not checked out here.`);
    console.log(`SUITE_MAP.md: ${out.mapCodes.length} plugin identities, ${out.mapCodes.filter((m) => m.known).length} in the ledger.`);
    if (away.length) console.log(`Not here: ${[...new Set(away.map((r) => r.repo))].join(", ")}`);
    for (const f of out.failures) console.log(`FAIL ${f.line ? `line ${f.line}: ` : ""}${f.raw} — ${f.result}`);
  }
  process.exit(out.failures.length ? 1 : 0);
}
