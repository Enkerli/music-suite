/**
 * Sharing a take as one .zip, and opening one (LIBRARY_SPEC §8.3). Pure: no DOM, no files. The lab page
 * (lab-library.mjs) reads the take's files, zips the entries this module lists with the player's zip(),
 * and reads a zip with zip-read.mjs before handing its entries here.
 *
 * A shared take's zip has the layout Twirl's and Serpe's Keep already hand over from a web page:
 *
 *   Takes/<Piece>/<folder>/take.json, take.mid, …, lanes/, state/, curation.json
 *   Library/items/<id>.json      (the take's item, and Serpe's pattern items)
 *   views.json                   (optional: the views chosen when it was shared)
 *
 * The take's item has its `payload.folder` rewritten to the path inside the zip, so no home path (a
 * folder under /Users/…, ~ or $HOME) leaves the computer. Its `localOnly` stays as it was.
 *
 * Opening reads that layout, a zip a Keep made, and a take folder compressed by the Finder (no library
 * item there: one is made from take.json so the take still lists).
 */
import { folderNameOf, pieceName, curationText, isCurated } from "./take-library.mjs";

const enc = new TextEncoder(), dec = new TextDecoder();
const str = (v) => (typeof v === "string" ? v : "");
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

/** A shared take's file name: "<take name>.mtilt-take.zip", with what file systems refuse taken out. */
export function shareName(title) {
  const base = str(title).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 120).trim();
  return `${base || "Take"}.mtilt-take.zip`;
}

/** Where a take's folder goes in a shared zip: "Takes/<Piece>/<folder>". */
export const takeDirIn = (piece, folderName) => `Takes/${pieceName(piece) || "Other"}/${folderName}`;

// ── The views (views.json) ──
// What the player keeps in a download about how the take is shown (the views beside the lanes, their place
// and options, and which sound is heard), the same keys the player's exportData() gives.
const VIEW_KEYS = ["views", "gridPlace", "grid", "tubsStep", "brightness", "hear"];

/** The views to keep in views.json, from the player's exportData() (or null: nothing chosen). */
export function viewsOf(data) {
  if (!data || typeof data !== "object") return null;
  const v = {};
  if (Array.isArray(data.views)) v.views = data.views.filter((x) => typeof x === "string");
  if (data.gridPlace === "side" || data.gridPlace === "lane") v.gridPlace = data.gridPlace;
  if (str(data.grid)) v.grid = data.grid;
  if (data.tubsStep != null && str(String(data.tubsStep))) v.tubsStep = String(data.tubsStep);
  if (typeof data.brightness === "boolean") v.brightness = data.brightness;
  if (str(data.hear)) v.hear = data.hear;
  return Object.keys(v).length ? v : null;
}

/** The text of views.json. */
export const viewsText = (v) => JSON.stringify({ format: "mtilt-take-views", formatVersion: 1, ...viewsOf(v) }, null, 2) + "\n";

/** views.json, read: the keys to hand the player, or null when it isn't one. */
export function readViews(text) {
  const o = parse(text);
  return o && typeof o === "object" && o.format === "mtilt-take-views" ? viewsOf(o) : null;
}

// ── Sharing ──

/** A library item's text with its folder made the path inside the zip. Its other fields stay as they were. */
export function sharedItemText(text, dir) {
  const o = parse(text);
  if (!o || typeof o !== "object") throw new Error("its library item is unreadable");
  if (o.payload && typeof o.payload === "object" && "folder" in o.payload) o.payload = { ...o.payload, folder: dir };
  return JSON.stringify(o, null, 2) + "\n";
}

/** A name a file may have in a take's folder: plain names, or one level into lanes/ or state/. */
const safeName = (n) => /^(?:(?:lanes|state)\/)?[^/\\]+$/.test(n) && !/^\.\.?$|\/\.\.?$/.test(n) && !/^\./.test(n.split("/").pop());

/**
 * The entries of a shared take's zip: [{ name, data: Uint8Array }].
 *  - take: the take as listed (take-library.mjs: piece, folderName, id);
 *  - itemText: its library item's text; patternItems: [{ id, text }] items that point back at it (Serpe's);
 *  - files: [{ name, data }] the take folder's files, named as takeFiles() names them ("lanes/cushion.json");
 *  - curation: its rating and tags as the page has them now (written as curation.json when there are any);
 *  - views: the player's exportData(), or null.
 */
export function shareEntries({ take, itemText, patternItems = [], files, curation = null, views = null }) {
  const dir = takeDirIn(take.piece, take.folderName), out = [];
  for (const f of files) {
    if (!safeName(f.name) || f.name === "curation.json") continue;   // the page's own copy of the rating and tags is written below
    out.push({ name: `${dir}/${f.name}`, data: f.data instanceof Uint8Array ? f.data : enc.encode(String(f.data)) });
  }
  const had = files.find((f) => f.name === "curation.json");
  if (curation && (isCurated(curation) || curation.updatedAt)) out.push({ name: `${dir}/curation.json`, data: enc.encode(curationText(curation)) });
  else if (had) out.push({ name: `${dir}/curation.json`, data: had.data instanceof Uint8Array ? had.data : enc.encode(String(had.data)) });
  const idName = (id, fallback) => `Library/items/${str(id).replace(/[\\/:*?"<>|]/g, "_") || fallback}.json`;
  out.push({ name: idName(take.id, take.folderName), data: enc.encode(sharedItemText(itemText, dir)) });
  for (const p of patternItems) out.push({ name: idName(p.id, "pattern"), data: enc.encode(sharedItemText(p.text, dir)) });
  const v = viewsOf(views);
  if (v) out.push({ name: "views.json", data: enc.encode(viewsText(v)) });
  return out;
}

/** The ids of the items that belong with a take (Serpe's pattern items: `payload.patterns`). */
export function patternIdsOf(itemText) {
  const o = parse(itemText);
  const ids = o && o.payload && Array.isArray(o.payload.patterns) ? o.payload.patterns : [];
  return ids.filter((x) => typeof x === "string");
}

// ── Opening ──

/**
 * What a zip holds, for the lab page: { items: [{ name, text }] (for takesFrom), folders: Map<folder name,
 * Map<file name, Uint8Array>> (file names as takeFiles() takes them), views (the keys for the player, or
 * null) }. A take folder is one holding take.json or take.mid; its lanes/ and state/ files come with it.
 * A take folder no item points at gets an item made from its take.json (a folder the Finder compressed).
 */
export function takesInZip(entries) {
  const byDir = new Map();
  for (const e of entries) {
    const i = e.name.lastIndexOf("/");
    const dir = i < 0 ? "" : e.name.slice(0, i), leaf = e.name.slice(i + 1);
    if (!byDir.has(dir)) byDir.set(dir, new Map());
    byDir.get(dir).set(leaf, e.data);
  }
  // A take folder: one holding take.json or take.mid, named as a folder can be (not "." or "..").
  const isTake = (dir) => { const m = byDir.get(dir); return !!m && (m.has("take.json") || m.has("take.mid")) && !/^\.\.?$/.test(folderNameOf(dir)); };
  const folders = new Map(), paths = new Map(), items = [];
  let views = null;
  for (const [dir, files] of byDir) {
    if (isTake(dir)) {
      const name = folderNameOf(dir) || "Take";
      if (!folders.has(name)) { folders.set(name, new Map()); paths.set(name, dir); }
      for (const [leaf, data] of files) folders.get(name).set(leaf, data);
      continue;
    }
    const parts = dir.split("/"), sub = parts.pop(), parent = parts.join("/");
    if ((sub === "lanes" || sub === "state") && isTake(parent)) {
      const name = folderNameOf(parent) || "Take";
      if (!folders.has(name)) { folders.set(name, new Map()); paths.set(name, parent); }
      for (const [leaf, data] of files) folders.get(name).set(`${sub}/${leaf}`, data);
      continue;
    }
    for (const [leaf, data] of files) {
      if (!/\.json$/i.test(leaf)) continue;
      if (leaf === "views.json") { views = views || readViews(dec.decode(data)); continue; }
      if (sub === "items" || dir === "") {
        const text = dec.decode(data), o = parse(text);
        if (o && o.envelope === "enkerli-library-item") items.push({ name: leaf, text });
      }
    }
  }
  // Take folders no item points at: an item from take.json, so the take lists (a Finder zip of the folder).
  const covered = new Set(items.map((it) => { const o = parse(it.text); return folderNameOf(o && o.payload && o.payload.folder); }).filter(Boolean));
  for (const [name, files] of folders) {
    if (covered.has(name) || !files.has("take.json")) continue;
    const take = parse(dec.decode(files.get("take.json")));
    if (!take || take.format !== "mtilt-take") continue;
    const item = {
      envelope: "enkerli-library-item", envelopeVersion: 1, id: `zip-${name}`, kind: "clip", format: "mtilt-take", formatVersion: 1,
      title: "", creator: "user", app: str(take.piece), savedAt: str(take.when),
      facets: { piece: str(take.piece), localOnly: true }, payload: { folder: paths.get(name), take },
    };
    items.push({ name: `${item.id}.json`, text: JSON.stringify(item) });
  }
  return { items, folders, views };
}

/** The text entries (JSON, text) whose text holds a home path (a folder under /Users/, /home/, ~/ or $HOME). */
export function homePathsIn(entries) {
  const re = /\/Users\/|\/home\/|\$HOME|(^|["'\s])~\//;
  return entries.filter((e) => /\.(json|txt|md|html?)$/i.test(e.name) && re.test(dec.decode(e.data))).map((e) => e.name);
}
