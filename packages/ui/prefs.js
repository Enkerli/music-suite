/**
 * Display and play preferences — the suite's one record of how each
 * musicker wants the apps to look and move on this device.
 *
 * Stored in localStorage "enkerli.prefs.v1" (the same record keyboard.js
 * keeps singleKeyShortcuts in). Applied as data attributes on <html>, which
 * tokens.css reads:
 *
 *   colorScheme  system | light | dark      → [data-theme]
 *   textSize     system | large | larger    → [data-es-text-size]
 *   spacing      comfortable | compact | spacious → [data-es-spacing]
 *   motion       system | reduced | still   → [data-es-motion]
 *
 * Rules from the Universal Design plan:
 *  - System comes first: each option follows the device until the person
 *    picks something, and Reset returns to it. (Spacing has no device
 *    setting, so its first choice is Comfortable, today's look.)
 *  - One option, one dimension: no choice changes another.
 *  - Only the chosen values are kept, on this device, and nothing is sent.
 *
 * The colour scheme used to live in "enkerli.theme". That key is still
 * written as a mirror, and still read first, because Vane, Twirl and
 * DrawnQurve read and write it directly from their own pages. A choice made
 * in any of them therefore still holds everywhere.
 *
 * Works in browsers, JUCE WebViews and without a DOM (every call no-ops).
 */

export const PREFS_KEY = "enkerli.prefs.v1";
const LEGACY_THEME_KEY = "enkerli.theme";
const CHANGE_EVENT = "enkerli:prefs";

/** Each option's choices; the first is the default. */
export const PREF_CHOICES = Object.freeze({
  colorScheme: Object.freeze(["system", "light", "dark"]),
  textSize: Object.freeze(["system", "large", "larger"]),
  spacing: Object.freeze(["comfortable", "compact", "spacious"]),
  motion: Object.freeze(["system", "reduced", "still"]),
});

/** The four options' defaults ("follow the device", or today's look). */
export const DEFAULT_PREFS = Object.freeze(
  Object.fromEntries(Object.entries(PREF_CHOICES).map(([k, v]) => [k, v[0]])),
);

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

// Where there is no working storage (a WebView with no localStorage, private
// mode, a page with an opaque origin), the record lives here for as long as
// the page does. Without it setPrefs() wrote nothing, read the defaults back
// and applied those: GloriArp's page set "light" and was left with no
// data-theme at all (found 2026-12-14 when its WebUI was rebuilt).
let memoryRecord = null;
let memoryLegacy = null;

function readRecord() {
  try {
    const s = storage();
    if (!s) return memoryRecord ? { ...memoryRecord } : {};
    const raw = s.getItem(PREFS_KEY);
    const p = raw ? JSON.parse(raw) : {};
    return p && typeof p === "object" && !Array.isArray(p) ? p : {};
  } catch { return memoryRecord ? { ...memoryRecord } : {}; }
}

function writeRecord(rec) {
  memoryRecord = { ...rec };
  try { storage()?.setItem(PREFS_KEY, JSON.stringify(rec)); } catch { /* private mode, full storage */ }
}

function readLegacyTheme() {
  try {
    const s = storage();
    const t = s ? s.getItem(LEGACY_THEME_KEY) : memoryLegacy;
    return t === "light" || t === "dark" ? t : null;
  } catch { return memoryLegacy; }
}

function writeLegacyTheme(scheme) {
  memoryLegacy = scheme === "light" || scheme === "dark" ? scheme : null;
  try {
    if (memoryLegacy) storage()?.setItem(LEGACY_THEME_KEY, scheme);
    else storage()?.removeItem(LEGACY_THEME_KEY);
  } catch { /* storage unavailable */ }
}

const valid = (key, value) => PREF_CHOICES[key]?.includes(value) ?? false;

/**
 * The four options as they stand now, every one filled in. Unknown or
 * damaged values read as the default rather than as an error.
 * @returns {{colorScheme:string, textSize:string, spacing:string, motion:string}}
 */
export function getPrefs() {
  const rec = readRecord();
  const out = { ...DEFAULT_PREFS };
  for (const key of Object.keys(PREF_CHOICES)) if (valid(key, rec[key])) out[key] = rec[key];
  // The older key wins when present: pages that still write only
  // "enkerli.theme" (Vane, Twirl, DrawnQurve) must be able to change it.
  const legacy = readLegacyTheme();
  if (legacy) out.colorScheme = legacy;
  return out;
}

/**
 * Change one or more options, keep them, and apply them at once. Values that
 * aren't a known choice are ignored. Other fields in the record
 * (singleKeyShortcuts and anything later) are left as they are.
 * @param {Partial<{colorScheme:string, textSize:string, spacing:string, motion:string}>} changes
 * @returns the options as they stand after the change
 */
export function setPrefs(changes = {}) {
  const rec = readRecord();
  const applied = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!valid(key, value)) continue;
    rec[key] = value;
    applied[key] = value;
  }
  if ("colorScheme" in applied) writeLegacyTheme(applied.colorScheme);
  writeRecord(rec);
  const now = getPrefs();
  applyPrefs(now);
  announceChange(applied);
  return now;
}

/** Every option back to its default (System, or Comfortable for spacing). */
export function resetPrefs() {
  return setPrefs({ ...DEFAULT_PREFS });
}

/**
 * Copy an older "enkerli.theme" choice into the record, once. Safe to call
 * on every start; it never overwrites a choice made in the panel.
 */
export function migratePrefs() {
  const rec = readRecord();
  if (valid("colorScheme", rec.colorScheme)) return false;
  const legacy = readLegacyTheme();
  if (!legacy) return false;
  rec.colorScheme = legacy;
  writeRecord(rec);
  return true;
}

const matches = (query) => {
  try { return !!globalThis.matchMedia?.(query).matches; } catch { return false; }
};

/** "light" | "dark" — the colour scheme in effect, System resolved. */
export function resolvedColorScheme(prefs = getPrefs()) {
  if (prefs.colorScheme === "light" || prefs.colorScheme === "dark") return prefs.colorScheme;
  return matches("(prefers-color-scheme: dark)") ? "dark" : "light";
}

/**
 * "full" | "reduced" | "still" — how much may move, System resolved. Apps
 * with JS-driven motion (playheads, morphs, scrolling views) read this:
 * reduced drops decorative movement; still means nothing glides on its own,
 * so a playhead steps from position to position instead.
 */
export function motionLevel(prefs = getPrefs()) {
  if (prefs.motion === "reduced" || prefs.motion === "still") return prefs.motion;
  return matches("(prefers-reduced-motion: reduce)") ? "reduced" : "full";
}

function setAttr(root, name, value) {
  if (value == null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

/**
 * Put the options on the page. Defaults leave no attribute, so the page
 * looks exactly as it did before the panel existed.
 */
export function applyPrefs(prefs = getPrefs(), root = globalThis.document?.documentElement) {
  if (!root) return;
  setAttr(root, "data-theme",
    prefs.colorScheme === "light" || prefs.colorScheme === "dark" ? prefs.colorScheme : null);
  setAttr(root, "data-es-text-size", prefs.textSize === "system" ? null : prefs.textSize);
  setAttr(root, "data-es-spacing", prefs.spacing === "comfortable" ? null : prefs.spacing);
  setAttr(root, "data-es-motion", prefs.motion === "system" ? null : prefs.motion);
}

function announceChange(detail) {
  try {
    globalThis.dispatchEvent?.(new CustomEvent(CHANGE_EVENT, { detail: { ...detail } }));
  } catch { /* no CustomEvent (old WebView) */ }
}

let listening = false;

/**
 * Call once at startup (initTheme does). Applies the saved options and
 * follows changes made in another tab or app of the suite on this device.
 */
export function initPrefs() {
  migratePrefs();
  applyPrefs();
  if (listening || typeof globalThis.addEventListener !== "function") return;
  listening = true;
  globalThis.addEventListener("storage", (e) => {
    if (e.key !== PREFS_KEY && e.key !== LEGACY_THEME_KEY && e.key !== null) return;
    applyPrefs();
    announceChange(getPrefs());
  });
}

/**
 * Listen for option changes (from this page's panel or another tab).
 * @param {(prefs:ReturnType<typeof getPrefs>)=>void} fn
 * @returns {() => void} stop listening
 */
export function onPrefsChange(fn) {
  const handler = () => fn(getPrefs());
  globalThis.addEventListener?.(CHANGE_EVENT, handler);
  return () => globalThis.removeEventListener?.(CHANGE_EVENT, handler);
}
