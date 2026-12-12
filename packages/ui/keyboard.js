/**
 * Keyboard access, shared across the suite's play surfaces.
 *
 * Every surface that answers a pointer (a wheel, a pad grid, a step lane, a
 * drawing canvas, a list of chords) follows one contract, so a musicker who
 * learns it once can play every app the same way:
 *
 *   1. The surface is ONE tab stop (a roving tabindex). Tab lands on the item
 *      you were last on; Tab again leaves the surface.
 *   2. The arrow keys move between items. Home and End jump to the ends.
 *   3. Enter or Space does what a tap does.
 *   4. Every item has a spoken name and, where it toggles, aria-pressed.
 *   5. Focus survives a re-render: the item you were on keeps focus.
 *   6. Nothing needs a timed gesture (long press, double tap) that has no
 *      keyboard equivalent.
 *   7. No single-letter shortcut fires unless it can be turned off
 *      (WCAG 2.1.4); shortcuts never act on a focused button or field.
 *   8. Changes you can't see are announced once, through one status region.
 *
 * This module holds the pieces of that contract that are the same
 * everywhere. It has no framework dependency, so the React apps, the vanilla
 * components and the plugin WebViews can all use it.
 */

/** Keys that activate an item, as a tap would. */
export function isActivateKey(e) {
  return e.key === "Enter" || e.key === " " || e.key === "Spacebar";
}

/**
 * The index the arrow keys move to, or null when the key isn't a move.
 *
 * @param {string} key  KeyboardEvent.key
 * @param {number} i    current index
 * @param {number} n    number of items
 * @param {object} [opts]
 * @param {boolean} [opts.wrap=true]   wrap past the ends (cycles, wheels)
 * @param {number}  [opts.cols=0]      grid width; Up/Down move a whole row.
 *                                     0 = a single line: Up/Down act like
 *                                     Left/Right.
 * @param {"both"|"horizontal"|"vertical"} [opts.axis="both"]
 *        which arrow pair moves in a single line; the other pair is left to
 *        the item (a slider in a list, say)
 * @returns {number|null}
 */
export function nextIndex(key, i, n, { wrap = true, cols = 0, axis = "both" } = {}) {
  if (n <= 0) return null;
  const clamp = (j) => (wrap ? ((j % n) + n) % n : Math.max(0, Math.min(n - 1, j)));
  const fwdH = key === "ArrowRight", backH = key === "ArrowLeft";
  const fwdV = key === "ArrowDown", backV = key === "ArrowUp";
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  if (cols > 0) {
    if (fwdH) return clamp(i + 1);
    if (backH) return clamp(i - 1);
    if (fwdV) return i + cols < n ? i + cols : wrap ? i % cols : i;
    if (backV) return i - cols >= 0 ? i - cols : wrap ? lastInColumn(i % cols, cols, n) : i;
    return null;
  }
  const h = axis !== "vertical", v = axis !== "horizontal";
  if ((h && fwdH) || (v && fwdV)) return clamp(i + 1);
  if ((h && backH) || (v && backV)) return clamp(i - 1);
  return null;
}

function lastInColumn(col, cols, n) {
  let j = col;
  while (j + cols < n) j += cols;
  return j;
}

/**
 * Give one item the tab stop and take it from the rest.
 * @param {ArrayLike<Element>} items
 * @param {number} current
 */
export function setRovingTabindex(items, current) {
  Array.from(items).forEach((el, k) => el.setAttribute("tabindex", k === current ? "0" : "-1"));
}

/**
 * Wire a roving-tabindex group in one call, for vanilla DOM surfaces.
 * The caller keeps rendering items however it likes; call `refresh()` after
 * each render so the tab stop and focus are restored.
 *
 * @param {Element} container
 * @param {object} opts
 * @param {() => Element[]} opts.items          current items, in order
 * @param {(i:number, e:KeyboardEvent) => void} [opts.onActivate]
 * @param {number} [opts.cols]                   grid width (see nextIndex)
 * @param {boolean} [opts.wrap]
 * @returns {{ current: () => number, focus: (i:number) => void, refresh: () => void, destroy: () => void }}
 */
export function createRovingGroup(container, { items, onActivate, cols = 0, wrap = true } = {}) {
  let current = 0;
  let hadFocus = false;

  const focus = (i) => {
    const list = items();
    if (!list.length) return;
    current = Math.max(0, Math.min(list.length - 1, i));
    setRovingTabindex(list, current);
    list[current].focus();
  };

  const onKey = (e) => {
    const list = items();
    const i = list.indexOf(e.target);
    if (i < 0) return;
    if (isActivateKey(e)) {
      e.preventDefault();
      current = i;
      onActivate?.(i, e);
      return;
    }
    const j = nextIndex(e.key, i, list.length, { cols, wrap });
    if (j === null) return;
    e.preventDefault();
    focus(j);
  };
  const onFocusIn = (e) => {
    const i = items().indexOf(e.target);
    if (i >= 0) current = i;
  };

  container.addEventListener("keydown", onKey);
  container.addEventListener("focusin", onFocusIn);

  return {
    current: () => current,
    focus,
    /** Call before a render that replaces items, then `refresh()` after. */
    remember() { hadFocus = container.contains(document.activeElement); },
    refresh() {
      const list = items();
      if (current >= list.length) current = 0;
      setRovingTabindex(list, current);
      if (hadFocus) list[current]?.focus();
      hadFocus = false;
    },
    destroy() {
      container.removeEventListener("keydown", onKey);
      container.removeEventListener("focusin", onFocusIn);
    },
  };
}

/** True when the target is a text field, a menu or anything editable. */
export function isTypingTarget(target) {
  if (!target || typeof target !== "object") return false;
  const el = /** @type {Element} */ (target);
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return false;
}

const KEY_USING_ROLES = new Set([
  "button", "link", "slider", "spinbutton", "checkbox", "radio", "switch",
  "option", "listbox", "menuitem", "menuitemcheckbox", "menuitemradio",
  "tab", "gridcell", "row", "treeitem", "textbox", "combobox", "application",
]);

/**
 * True when the focused element uses keys of its own (a field, a button, a
 * slider, a list item). App-wide single-key shortcuts check this first, so
 * Backspace on a focused button never deletes a clip and Space on a button
 * presses the button rather than starting playback.
 */
export function usesOwnKeys(target) {
  if (isTypingTarget(target)) return true;
  const el = /** @type {Element} */ (target);
  if (!el || typeof el.getAttribute !== "function") return false;
  const tag = el.tagName;
  if (tag === "BUTTON" || tag === "A") return true;
  const role = el.getAttribute("role");
  return !!role && KEY_USING_ROLES.has(role);
}

const ARROW_USING_ROLES = new Set([
  "slider", "spinbutton", "listbox", "option", "radio", "radiogroup", "tab",
  "tablist", "menu", "menuitem", "menuitemcheckbox", "menuitemradio", "grid",
  "gridcell", "tree", "treeitem", "combobox", "textbox", "application", "toolbar",
]);

/**
 * True when the focused element uses the arrow keys itself (a field, a
 * slider, a list, tabs, a roving group). A plain button doesn't, so app-wide
 * arrow navigation can still run from one.
 */
export function usesArrowKeys(target) {
  if (isTypingTarget(target)) return true;
  const el = /** @type {Element} */ (target);
  if (!el || typeof el.getAttribute !== "function") return false;
  const role = el.getAttribute("role");
  if (role && ARROW_USING_ROLES.has(role)) return true;
  // An item in a roving group (tabindex -1 siblings) moves with arrows.
  const group = el.closest?.('[role="group"],[role="toolbar"],[role="radiogroup"]');
  return !!(group && el.hasAttribute("tabindex") && group.querySelector('[tabindex="-1"]'));
}

/** True when a key event has a modifier other than Shift. */
export function hasCommandModifier(e) {
  return !!(e.metaKey || e.ctrlKey || e.altKey);
}

// ── Single-key shortcuts can be turned off (WCAG 2.1.4) ─────────────────
// A letter that fires a command is a trap for speech input (saying a word
// types its letters) and for anyone who slips onto the keyboard. Every app
// that has single-letter shortcuts checks this before acting, and offers a
// switch that calls setSingleKeyShortcuts. Stored in the suite's shared
// preferences record, so turning them off in one app turns them off in all.

const PREFS_KEY = "enkerli.prefs.v1";

function readPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(PREFS_KEY);
    const p = raw ? JSON.parse(raw) : {};
    return p && typeof p === "object" && !Array.isArray(p) ? p : {};
  } catch { return {}; }
}

/** Are single-letter shortcuts on? On unless the musicker turned them off. */
export function singleKeyShortcutsEnabled() {
  return readPrefs().singleKeyShortcuts !== false;
}

/** Turn single-letter shortcuts on or off, for every suite app on this device. */
export function setSingleKeyShortcuts(on) {
  const p = readPrefs();
  p.singleKeyShortcuts = !!on;
  try { globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  globalThis.dispatchEvent?.(new CustomEvent("enkerli:prefs", { detail: { singleKeyShortcuts: !!on } }));
}

/**
 * Should an app-wide single-letter shortcut act on this key press? No when
 * shortcuts are off, a modifier is held, or the user is typing.
 */
export function singleKeyShortcutAllowed(e) {
  return singleKeyShortcutsEnabled() && !hasCommandModifier(e) && !isTypingTarget(e.target);
}

// ── Status announcements ─────────────────────────────────────────────────
// One polite live region per document, created on first use. Several
// regions talking over each other is worse than none.

let statusEl = null;

/**
 * Say a short message to screen readers, once. Visible text that already
 * changed needs no announcement; this is for state you can't otherwise hear
 * (a toggle on a canvas, a note added, "Lock on").
 * @param {string} message
 */
export function announce(message) {
  if (typeof document === "undefined") return;
  if (!statusEl || !statusEl.isConnected) {
    statusEl = document.querySelector("[data-es-status]");
    if (!statusEl) {
      statusEl = document.createElement("div");
      statusEl.setAttribute("role", "status");
      statusEl.setAttribute("data-es-status", "");
      // Visually hidden, still read (the .vh pattern, inlined so no CSS is needed).
      statusEl.style.cssText =
        "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";
      document.body.appendChild(statusEl);
    }
  }
  // Clear first so the same message twice is still spoken twice.
  statusEl.textContent = "";
  statusEl.textContent = message;
}

// ── The shared check ─────────────────────────────────────────────────────

const INTERACTIVE_ROLES = new Set([
  "button", "link", "slider", "spinbutton", "checkbox", "radio", "switch",
  "option", "menuitem", "menuitemcheckbox", "menuitemradio", "tab",
  "gridcell", "treeitem", "textbox", "combobox",
]);
const NATIVE_FOCUSABLE = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA"]);

function accessibleName(el) {
  const label = el.getAttribute("aria-label");
  if (label && label.trim()) return label.trim();
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const doc = el.ownerDocument;
    const text = by.split(/\s+/).map((id) => doc.getElementById(id)?.textContent ?? "").join(" ").trim();
    if (text) return text;
  }
  const title = el.getAttribute("title")
    || [...el.children].find((c) => c.tagName.toLowerCase() === "title")?.textContent;
  if (title && title.trim()) return title.trim();
  const text = (el.textContent || "").trim();
  if (text) return text;
  if (el.tagName === "INPUT") {
    const id = el.getAttribute("id");
    if (id && el.ownerDocument.querySelector(`label[for="${id}"]`)) return "label";
  }
  return "";
}

function isFocusable(el) {
  if (el.hasAttribute("tabindex")) return true;
  if (NATIVE_FOCUSABLE.has(el.tagName) && !el.hasAttribute("disabled")) return true;
  if (el.tagName === "A" && el.hasAttribute("href")) return true;
  return false;
}

/**
 * List what a keyboard or screen-reader user can't reach or can't name in a
 * rendered surface. Meant for tests:
 *
 *   expect(keyboardProblems(host)).toEqual([]);
 *
 * Something counts as interactive when it has an interactive role, is a
 * native control, or is drawn with a pointer cursor (the usual sign of a
 * click handler on a div or an SVG shape). Each must be focusable and have a
 * name. A roving group (role="group", "listbox", "grid", "radiogroup",
 * "toolbar") whose items all have tabindex must give exactly one of them
 * tabindex="0" — otherwise Tab skips the group or stops on every item.
 *
 * @param {Element} root
 * @returns {string[]} one line per problem, empty when all is well
 */
export function keyboardProblems(root) {
  const problems = [];
  const describe = (el) => {
    const bits = [el.tagName.toLowerCase()];
    const role = el.getAttribute("role");
    if (role) bits.push(`[role=${role}]`);
    for (const a of ["data-pc", "data-midi", "data-cell", "data-index", "class"]) {
      const v = el.getAttribute(a);
      if (v) { bits.push(`[${a}="${v}"]`); break; }
    }
    return bits.join("");
  };

  const all = [root, ...root.querySelectorAll("*")];
  for (const el of all) {
    if (el.closest("[aria-hidden='true']") && !el.matches("[tabindex]")) continue;
    if (el.hasAttribute("hidden")) continue;
    const role = el.getAttribute("role");
    const style = el.getAttribute("style") || "";
    const pointer = /cursor\s*:\s*pointer/.test(style);
    const native = NATIVE_FOCUSABLE.has(el.tagName) && el.getAttribute("type") !== "hidden";
    const interactive = (role && INTERACTIVE_ROLES.has(role)) || native || pointer;
    if (!interactive) continue;
    if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") continue;
    if (!isFocusable(el)) problems.push(`${describe(el)} can't be reached by keyboard`);
    if (!accessibleName(el)) problems.push(`${describe(el)} has no name`);
    if (pointer && !role && !native && el.tagName !== "A")
      problems.push(`${describe(el)} answers the pointer but has no role`);
  }

  for (const group of root.querySelectorAll('[role="group"],[role="listbox"],[role="grid"],[role="radiogroup"],[role="toolbar"]')) {
    const items = [...group.querySelectorAll("[tabindex]")].filter(
      (el) => el.closest('[role="group"],[role="listbox"],[role="grid"],[role="radiogroup"],[role="toolbar"]') === group,
    );
    if (items.length < 2) continue;
    // Only judge groups that rove: some -1s mean the author chose a roving stop.
    if (!items.some((el) => el.getAttribute("tabindex") === "-1")) continue;
    const stops = items.filter((el) => el.getAttribute("tabindex") === "0").length;
    if (stops !== 1) problems.push(`${describe(group)} has ${stops} tab stops among its items; it needs exactly 1`);
  }
  return problems;
}
