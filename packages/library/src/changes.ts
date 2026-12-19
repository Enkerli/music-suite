/**
 * Managing the library without rewriting it: change records (LIBRARY_SPEC §11).
 *
 * Items are never replaced (§7): one file per item, written once. That rule
 * is what lets two plugins save at the same moment and two devices sync
 * through a plain folder without losing anything. So a musicker who retitles
 * an item, tags forty of them at once, rates one, or moves some to the trash
 * does not change any item. Each of those acts writes one small file of its
 * own, a *change record*, in the library's `changes/` folder:
 *
 *   changes/20261219T130512345Z-a1b2c3d4.json
 *   { "format": "enkerli-library-change", "formatVersion": 1,
 *     "at": "2026-12-19T13:05:12.345Z", "app": "take-player",
 *     "items": ["<id>", "<id>", …],
 *     "addTags": ["walking"], "removeTags": ["draft"], "rating": 4,
 *     "title": "…", "facets": { "mood": "calm", "old": null },
 *     "trash": true, "remove": true }
 *
 * What an item looks like now is its envelope with every change that names
 * it applied, oldest first (`applyChanges`). Change records sync the same
 * way items do, by copying the files the other side lacks, so two devices
 * that edited offline end up agreeing once both have every record: the order
 * is the records' own times, not the order they arrived in.
 *
 * Why records and not edits in place, beyond the never-replace rule: the
 * history stays. A tag removed by a bulk edit can be seen and put back; an
 * item moved to the trash is still whole until the musicker empties it. The
 * only act that loses anything is emptying the trash (`remove`), and even
 * then the record that says so stays, so a copy of the item that comes back
 * from a device that was offline is taken out again rather than reappearing.
 *
 * The same rules are in C++ for the shells (native/SuiteLibraryChanges.hpp);
 * both are checked against native/changes-vectors.json.
 */
import type { FacetValue, LibraryItem } from "./index.js";

export const CHANGE_FORMAT = "enkerli-library-change";
export const CHANGE_FORMAT_VERSION = 1;

/** One change record, as stored. Every field but the first five is optional; a record says only what it changes. */
export interface LibraryChange {
  format: typeof CHANGE_FORMAT;
  formatVersion: number;
  /** When, as ISO 8601 with milliseconds: the order changes are applied in. */
  at: string;
  /** What wrote it (a piece's app id, "take-player", "mtilt-library" for the command-line tool). */
  app: string;
  /** The ids of the items it applies to (the envelope `id`, never a file name). */
  items: string[];
  title?: string;
  /** 1 to 5, or 0 to clear a rating. */
  rating?: number;
  addTags?: string[];
  removeTags?: string[];
  /** Facets to set; null takes one away. `localOnly` can be set to true and never taken away (below). */
  facets?: Record<string, FacetValue | null>;
  /** true moves to the trash, false takes out of it. */
  trash?: boolean;
  /** Emptied from the trash: gone for good. Written only by emptying the trash, and final. */
  remove?: boolean;
}

/** What an edit may say, without the record's own bookkeeping. */
export type LibraryEdit = Omit<LibraryChange, "format" | "formatVersion" | "at" | "app" | "items">;

/** An item as it is now: its envelope with its changes applied, and what the changes say beyond the envelope. */
export interface CurrentItem extends LibraryItem {
  /** 1 to 5 when rated. Items carry no rating of their own; only changes give one. */
  rating?: number;
  trashed?: boolean;
  /** When it went to the trash, the last time it did. */
  trashedAt?: string;
  /** Emptied from the trash. A listing leaves these out; a shell deletes their files. */
  removed?: boolean;
  /** The time of the last change that named it. */
  changedAt?: string;
}

// ── Tags ──────────────────────────────────────────────────────────────────────

/**
 * Two tags are the same when they differ only by case or accents ("Été" and
 * "ete"), or by ♭/♯ against b/#. The Take Player's own rule (take-library.mjs
 * `fold`), so a tag typed in one place matches the same tag typed in another.
 */
export function foldTag(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/♭/g, "b").replace(/♯/g, "#");
}

/** Tags tidied the Take Player's way: trimmed, spaces folded, no leading "#", 40 characters at most, none twice. */
export function tidyTags(list: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== "string") continue;
    const t = raw.replace(/\s+/g, " ").trim().replace(/^#+\s*/, "").slice(0, 40).trim();
    const k = foldTag(t);
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}

// ── Making and checking records ───────────────────────────────────────────────

let lastChangeMs = 0;

/**
 * ISO 8601 with milliseconds, so two changes made in the same second still have an order, and never
 * the same time twice from one page: a trash then a restore inside one millisecond would tie, and a tie
 * is decided by the records' random names. Each time is at least a millisecond after the one before.
 * Pass a date to get exactly that time.
 */
export function changeTime(d?: Date): string {
  if (d) return d.toISOString();
  const ms = Math.max(Date.now(), lastChangeMs + 1);
  lastChangeMs = ms;
  return new Date(ms).toISOString();
}

/**
 * A change record for these items. Leaves out what the edit doesn't say, tidies tags and
 * refuses what no change may say: an edit that says nothing, a rating out of range, a
 * `remove` (only emptying the trash writes one), or taking `localOnly` away.
 */
export function makeChange(
  items: readonly string[],
  edit: LibraryEdit,
  opts: { app: string; at?: string; allowRemove?: boolean },
): LibraryChange {
  const c: LibraryChange = {
    format: CHANGE_FORMAT, formatVersion: CHANGE_FORMAT_VERSION,
    at: opts.at ?? changeTime(), app: opts.app, items: [...new Set(items)],
  };
  if (edit.title !== undefined) c.title = edit.title.trim();
  if (edit.rating !== undefined) c.rating = edit.rating;
  if (edit.addTags !== undefined) c.addTags = tidyTags(edit.addTags);
  if (edit.removeTags !== undefined) c.removeTags = tidyTags(edit.removeTags);
  if (edit.facets !== undefined) c.facets = { ...edit.facets };
  if (edit.trash !== undefined) c.trash = edit.trash;
  if (edit.remove) {
    if (!opts.allowRemove) throw new Error("only emptying the trash removes items");
    c.remove = true;
  }
  const problems = changeProblems(c);
  if (problems.length) throw new Error(problems.join("; "));
  return c;
}

const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** What is wrong with a value that claims to be a change record; empty when nothing is. */
export function changeProblems(x: unknown): string[] {
  const p: string[] = [];
  if (!x || typeof x !== "object") return ["not an object"];
  const c = x as Record<string, unknown>;
  if (c.format !== CHANGE_FORMAT) p.push("format is not " + CHANGE_FORMAT);
  if (c.formatVersion !== CHANGE_FORMAT_VERSION) p.push("formatVersion is not 1");
  if (typeof c.at !== "string" || !ISO_MS.test(c.at)) p.push("at is not an ISO 8601 UTC time");
  if (typeof c.app !== "string" || !c.app) p.push("app is missing");
  if (!Array.isArray(c.items) || c.items.length === 0 || !c.items.every((i) => typeof i === "string" && i))
    p.push("items is not a list of ids");
  if (c.title !== undefined && (typeof c.title !== "string" || !c.title.trim())) p.push("title is empty");
  if (c.rating !== undefined && !(Number.isInteger(c.rating) && (c.rating as number) >= 0 && (c.rating as number) <= 5))
    p.push("rating is not 0 to 5");
  for (const k of ["addTags", "removeTags"] as const)
    if (c[k] !== undefined && !(Array.isArray(c[k]) && (c[k] as unknown[]).every((t) => typeof t === "string")))
      p.push(k + " is not a list of tags");
  if (c.facets !== undefined) {
    if (!c.facets || typeof c.facets !== "object" || Array.isArray(c.facets)) p.push("facets is not an object");
    else for (const [k, v] of Object.entries(c.facets as Record<string, unknown>)) {
      if (v !== null && !["string", "number", "boolean"].includes(typeof v)) p.push(`facet ${k} is not a plain value`);
      if (k === "localOnly" && v !== true) p.push("localOnly can be set and not taken away");
    }
  }
  if (c.trash !== undefined && typeof c.trash !== "boolean") p.push("trash is not true or false");
  if (c.remove !== undefined && c.remove !== true) p.push("remove is only ever true");
  const says = ["title", "rating", "addTags", "removeTags", "facets", "trash", "remove"].some((k) => c[k] !== undefined);
  if (!says) p.push("it changes nothing");
  return p;
}

export function isChange(x: unknown): x is LibraryChange {
  return changeProblems(x).length === 0;
}

/**
 * The file name for a record: its time without punctuation and eight random hex digits,
 * `20261219T130512345Z-a1b2c3d4.json`. Sorting names sorts by time; the random part keeps
 * two records of the same millisecond, on two devices, from ever sharing a name.
 */
export function changeFileName(c: Pick<LibraryChange, "at">, random?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?Z$/.exec(c.at);
  if (!m) throw new Error("not an ISO 8601 UTC time: " + c.at);
  const stamp = `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}${m[6]}${(m[7] ?? "").padEnd(3, "0").slice(0, 3)}Z`;
  const r = random ?? Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${stamp}-${r}.json`;
}

// ── Applying them ─────────────────────────────────────────────────────────────

interface Stamped { file: string; change: LibraryChange }

/** Records in the order they apply: by time, then by file name (which only decides between equal times). */
export function orderChanges(list: readonly Stamped[]): Stamped[] {
  return [...list].sort((a, b) => (a.change.at < b.change.at ? -1 : a.change.at > b.change.at ? 1
    : a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** One item with every record that names it applied. Records that aren't valid are skipped, not trusted. */
export function applyToItem(item: LibraryItem, ordered: readonly Stamped[]): CurrentItem {
  const out: CurrentItem = { ...item };
  if (item.facets) out.facets = { ...item.facets };
  if (item.tags) out.tags = [...item.tags];
  for (const { change: c } of ordered) {
    if (!c.items.includes(item.id) || !isChange(c)) continue;
    out.changedAt = c.at;
    if (out.removed) continue; // nothing brings an emptied item back
    if (c.title !== undefined) out.title = c.title.trim();
    if (c.rating !== undefined) { if (c.rating > 0) out.rating = c.rating; else delete out.rating; }
    if (c.removeTags?.length || c.addTags?.length) {
      const drop = new Set((c.removeTags ?? []).map(foldTag));
      const tags = (out.tags ?? []).filter((t) => !drop.has(foldTag(t)));
      out.tags = tidyTags([...tags, ...(c.addTags ?? [])]);
    }
    if (c.facets) {
      const f: Record<string, FacetValue> = { ...(out.facets ?? {}) };
      for (const [k, v] of Object.entries(c.facets)) {
        if (k === "localOnly" && v !== true) continue; // private stays private
        if (v === null) delete f[k]; else f[k] = v;
      }
      out.facets = f;
    }
    if (c.trash === true) { out.trashed = true; out.trashedAt = c.at; }
    if (c.trash === false) { delete out.trashed; delete out.trashedAt; }
    if (c.remove) out.removed = true;
  }
  return out;
}

/** Every item as it is now, in the order given. */
export function applyChanges(items: readonly LibraryItem[], changes: readonly Stamped[]): CurrentItem[] {
  const ordered = orderChanges(changes);
  return items.map((it) => applyToItem(it, ordered));
}

/** What a library shows by default: neither in the trash nor emptied from it. */
export const isShown = (it: CurrentItem): boolean => !it.trashed && !it.removed;
/** What the trash shows. */
export const isInTrash = (it: CurrentItem): boolean => !!it.trashed && !it.removed;
