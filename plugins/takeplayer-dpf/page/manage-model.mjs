// The Take Player's "Manage the library" panel, the part without a page: what an item is called in plain
// words, which items a search and a kind show, what an edit asks the shell for, and what to say afterwards.
// The page half is manage.mjs; the rules for what an edit does to an item are the library's own
// (packages/library/src/changes.ts, LIBRARY_SPEC §11), applied by the shell. Tested in manage-model.test.mjs.

/** What each kind of item is, as a musicker would say it. A kind not listed shows its own name. */
export const KIND_NAMES = {
  clip: "Take or clip",
  "style-model": "Learned style",
  "choice-log": "Choices you made",
  progression: "Chord progression",
  "curation-profile": "Progression weights",
  patch: "Settings",
  preset: "Sound",
  pattern: "Rhythm pattern",
  phrase: "Phrase",
  wavetable: "Wavetable",
  qurve: "Drawn curve",
  collection: "Collection",
  "control-map": "Controller map",
  "controller-profile": "Controller",
  "derived-table": "Table",
};

/** The formats that are takes (take-library.mjs reads these), so a take says "Take" rather than "Take or clip". */
const TAKE_FORMATS = new Set(["mtilt-take", "vane-take", "learner-take"]);

export const kindName = (it) => (TAKE_FORMATS.has(it.format) ? "Take" : KIND_NAMES[it.kind] || it.kind || "Item");

/** Which kinds are in a listing, in plain words, most common first: [{ kind, name, count }]. */
export function kindsIn(items) {
  const n = new Map();
  for (const it of items) {
    const key = TAKE_FORMATS.has(it.format) ? "take" : it.kind;
    const e = n.get(key);
    if (e) e.count++; else n.set(key, { kind: key, name: key === "take" ? "Take" : KIND_NAMES[key] || key, count: 1 });
  }
  return [...n.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const fold = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/♭/g, "b").replace(/♯/g, "#");

/** The items a search and a kind keep. Every word of the search must be in the title, tags, app, kind or date. */
export function filterItems(items, { q = "", kind = "" } = {}) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return items.filter((it) => {
    if (kind && (kind === "take" ? !TAKE_FORMATS.has(it.format) : it.kind !== kind || TAKE_FORMATS.has(it.format))) return false;
    const hay = fold([it.title, kindName(it), it.app, (it.savedAt || "").slice(0, 10), ...(it.tags || [])].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** One line under an item's title: what it is, what made it, when, and its stars. */
export function describeItem(it) {
  const parts = [kindName(it)];
  if (it.app) parts.push(`from ${it.app}`);
  if (it.savedAt) parts.push(it.savedAt.slice(0, 10));
  if (it.trashed && it.trashedAt) parts.push(`in the trash since ${it.trashedAt.slice(0, 10)}`);
  return parts.join(" · ");
}

/** Several tags from one line of typing, split at commas, tidied as the library tidies them. */
export function tagsFromLine(line) {
  const out = [], seen = new Set();
  for (const raw of String(line ?? "").split(",")) {
    const t = raw.replace(/\s+/g, " ").trim().replace(/^#+\s*/, "").slice(0, 40).trim();
    if (t && !seen.has(fold(t))) { seen.add(fold(t)); out.push(t); }
  }
  return out;
}

/**
 * What one press of a button asks the shell for (enkerliLibraryChange's payload), or { error } in plain words.
 * action: "addTags" | "removeTags" | "rate" | "title" | "trash" | "restore"; value: the typed line, the rating, the title.
 */
export function changeFor(action, ids, value) {
  if (!ids.length) return { error: "Choose one or more items first." };
  const items = [...new Set(ids)];
  switch (action) {
    case "addTags":
    case "removeTags": {
      const tags = tagsFromLine(value);
      return tags.length ? { items, app: "take-player", [action]: tags } : { error: "Type a tag first (several, separated by commas)." };
    }
    case "rate": {
      const r = Number(value);
      return Number.isInteger(r) && r >= 0 && r <= 5 ? { items, app: "take-player", rating: r } : { error: "A rating is 1 to 5 stars, or none." };
    }
    case "title": {
      if (items.length !== 1) return { error: "Choose one item to rename." };
      const t = String(value ?? "").trim();
      return t ? { items, app: "take-player", title: t } : { error: "Type the new name first." };
    }
    case "trash": return { items, app: "take-player", trash: true };
    case "restore": return { items, app: "take-player", trash: false };
    default: return { error: `Unknown action ${action}.` };
  }
}

const n = (k, what) => `${k} ${what}${k === 1 ? "" : "s"}`;

/** What to say once the shell has done it. */
export function doneText(action, change) {
  const k = change.items.length, items = n(k, "item");
  switch (action) {
    case "addTags": return `Tagged ${items} ${change.addTags.join(", ")}.`;
    case "removeTags": return `Took ${change.removeTags.join(", ")} off ${items}.`;
    case "rate": return change.rating ? `Rated ${items} ${n(change.rating, "star")}.` : `Took the rating off ${items}.`;
    case "title": return `Renamed it "${change.title}".`;
    case "trash": return `Moved ${items} to the trash. They are still whole: Show the trash to put them back.`;
    case "restore": return `Put ${items} back in the library.`;
    default: return "Done.";
  }
}

/** The question asked before emptying, and what to say after (enkerliLibraryEmptied's answer). */
export const emptyQuestion = (k) =>
  `Remove ${n(k, "item")} for good? This can't be undone. It happens on every device your library syncs with; a take's own folder goes to your computer's Trash.`;
export function emptiedText(r) {
  if (!r.ok) return `The trash wasn't emptied: ${r.error || "the player couldn't say why"}.`;
  if (!r.items) return "The trash was already empty.";
  let s = `Removed ${n(r.items, "item")}`;
  if (r.takeFolders) s += `, with ${n(r.takeFolders, "take folder")}` + (r.takeFoldersInSystemTrash === r.takeFolders ? " (in your computer's Trash)" : "");
  s += ".";
  if (r.kept?.length) s += ` Left where ${r.kept.length === 1 ? "it was" : "they were"}: ${r.kept.join("; ")}.`;
  return s;
}

/**
 * A rating or tags given in the rating panel, as one change record's payload for that take: the new rating
 * when it changed, the tags added and taken away. null when nothing changed. `before` and `after` are the
 * panel's { rating, tags }.
 */
export function curationChange(id, before, after) {
  if (!id) return null;
  const was = new Set((before?.tags || []).map(fold)), now = new Set((after?.tags || []).map(fold));
  const addTags = (after?.tags || []).filter((t) => !was.has(fold(t)));
  const removeTags = (before?.tags || []).filter((t) => !now.has(fold(t)));
  const p = { items: [id], app: "take-player" };
  if ((before?.rating || 0) !== (after?.rating || 0)) p.rating = after?.rating || 0;
  if (addTags.length) p.addTags = addTags;
  if (removeTags.length) p.removeTags = removeTags;
  return Object.keys(p).length > 2 ? p : null;
}
