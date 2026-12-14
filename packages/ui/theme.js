/**
 * Theme machinery: light is the default design target, dark is a
 * first-class variant, and the OS preference is respected until the
 * person chooses. Works in browsers, JUCE WebViews, and SSR (no-ops
 * without a DOM).
 *
 * The choice now lives in the suite's Display and play record
 * (prefs.js, "enkerli.prefs.v1") as its colour scheme option; this module
 * keeps the older API every app already calls. initTheme() applies all of
 * the Display and play options, so an app that calls it gets them without
 * other changes.
 */

import { getPrefs, setPrefs, resolvedColorScheme, initPrefs } from "./prefs.js";

/** "light" | "dark" | "auto" */
export function getTheme() {
  const scheme = getPrefs().colorScheme;
  return scheme === "light" || scheme === "dark" ? scheme : "auto";
}

export function setTheme(theme) {
  setPrefs({ colorScheme: theme === "light" || theme === "dark" ? theme : "system" });
}

/** The theme actually in effect right now ("light" | "dark"). */
export function resolvedTheme() {
  return resolvedColorScheme();
}

/** Flip between light and dark (an explicit choice, persisted). */
export function toggleTheme() {
  const next = resolvedTheme() === "dark" ? "light" : "dark";
  setTheme(next);
  return next;
}

/** Call once at startup: applies the theme and the other Display and play options. */
export function initTheme() {
  initPrefs();
}
