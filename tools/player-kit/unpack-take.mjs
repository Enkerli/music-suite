#!/usr/bin/env node
/**
 * Unpack a shared take (LIBRARY_SPEC §8.3) on a computer: its folder into ~/Music/MTILT/Takes/<Piece>/, its
 * library items into the suite library folder's items/, with each item's folder made the real path again.
 * Opens what the lab page opens: a shared take, a zip a piece's Keep made in a browser (Twirl, Serpe), or a
 * take folder the Finder compressed. A take folder or an item already there is left as it is (a piece never
 * writes over a take); views.json is a viewing choice, for the Take Player, and isn't written.
 *
 *   node tools/player-kit/unpack-take.mjs "Twirl, Two rings.mtilt-take.zip"
 *   node tools/player-kit/unpack-take.mjs take.zip --dry-run
 *   node tools/player-kit/unpack-take.mjs take.zip --music ~/Music/MTILT --library "~/Library/Application Support/Enkerli/Library"
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "../../docs/excerpts/zip-read.mjs";
import { takesInZip } from "../../docs/excerpts/take-zip.mjs";
import { folderNameOf, pieceName } from "../../docs/excerpts/take-library.mjs";

const enc = new TextEncoder(), dec = new TextDecoder();
const plain = (n) => typeof n === "string" && n !== "" && n !== "." && n !== ".." && !/[\\/\u0000]/.test(n);
const fileOk = (n) => { const p = n.split("/"); return (p.length === 1 || (p.length === 2 && (p[0] === "lanes" || p[0] === "state"))) && p.every(plain); };

/** Where the suite library folder is on this computer (as the lab page's hint says). */
export function defaultLibrary(home = homedir(), os = platform(), env = process.env) {
  if (os === "darwin") return join(home, "Library/Application Support/Enkerli/Library");
  if (os === "win32") return join(env.APPDATA || join(home, "AppData/Roaming"), "Enkerli/Library");
  return join(env.XDG_DATA_HOME || join(home, ".local/share"), "enkerli/library");
}

/**
 * What unpacking these zip entries writes: { write: [{ path, data }], skip: [{ path, why }] }. `music` is the
 * MTILT folder (Takes/ goes in it), `library` the suite library folder; `exists(path)` says what's there.
 */
export function unpackPlan(entries, { music, library, exists = () => false }) {
  const got = takesInZip(entries), write = [], skip = [], where = new Map();
  for (const [folder, files] of got.folders) {
    if (!plain(folder)) { skip.push({ path: folder, why: "not a folder name" }); continue; }
    let piece = "";
    try { piece = String(JSON.parse(dec.decode(files.get("take.json"))).piece || ""); } catch { /* no take.json: Other */ }
    const pieceDir = plain(pieceName(piece)) ? pieceName(piece) : "Other";
    const dir = join(music, "Takes", pieceDir, folder);
    where.set(folder, dir);
    if (exists(dir)) { skip.push({ path: dir, why: "a take is already there" }); continue; }
    for (const [name, data] of files) {
      if (fileOk(name)) write.push({ path: join(dir, ...name.split("/")), data });
      else skip.push({ path: `${folder}/${name}`, why: "not a file of the take" });
    }
  }
  for (const it of got.items) {
    let o;
    try { o = JSON.parse(it.text); } catch { continue; }
    const leaf = it.name.split("/").pop();
    if (!plain(leaf)) continue;
    const path = join(library, "items", leaf);
    if (exists(path)) { skip.push({ path, why: "the library already has this item" }); continue; }
    const folder = o.payload && typeof o.payload.folder === "string" ? folderNameOf(o.payload.folder) : "";
    if (folder && where.has(folder)) o.payload = { ...o.payload, folder: where.get(folder) };
    write.push({ path, data: enc.encode(JSON.stringify(o, null, 2) + "\n") });
  }
  return { write, skip };
}

async function main(argv) {
  const args = argv.slice(2), flag = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const dry = args.includes("--dry-run"); if (dry) args.splice(args.indexOf("--dry-run"), 1);
  const tilde = (p) => (p && p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);
  const music = resolve(tilde(flag("--music")) || join(homedir(), "Music/MTILT"));
  const library = resolve(tilde(flag("--library")) || defaultLibrary());
  if (!args.length) { console.error("Usage: unpack-take.mjs <take.zip> [--dry-run] [--music <MTILT folder>] [--library <library folder>]"); process.exit(2); }
  for (const zipPath of args) {
    const plan = unpackPlan(await readZip(new Uint8Array(readFileSync(zipPath))), { music, library, exists: existsSync });
    console.log(`${zipPath}:`);
    for (const w of plan.write) {
      console.log(`  ${dry ? "would write" : "wrote"} ${w.path}`);
      if (!dry) { mkdirSync(dirname(w.path), { recursive: true }); writeFileSync(w.path, w.data, { flag: "wx" }); }
    }
    for (const s of plan.skip) console.log(`  left ${s.path}: ${s.why}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv).catch((e) => { console.error(`Couldn't unpack it: ${e.message}`); process.exit(1); });
