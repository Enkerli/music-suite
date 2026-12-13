/**
 * curationChoices.js — ProgGenie's likes and cuts as choice records
 * (docs/SMALL_LOCAL_MODEL.md, "One choice record for the whole suite";
 * docs/LANDSCAPE_2026-12.md §8.2, item 1).
 *
 * ProgGenie's curation already changes its own taste (the multipliers on
 * transitions). This module writes the same moments in the suite's shared
 * choice record, so the small local model can learn from them beside
 * GloriArp's taps and Consort's picks:
 *
 *   ▲ / 👍 on a transition   "this change sounds good"   → a like  (chord)
 *   ▼ / 👎 on a transition   "de-emphasize it"           → a cut   (chord)
 *   👍 More like this         the whole progression       → a like  (progression)
 *   👎 Bit meh                the whole progression       → a cut   (progression)
 *
 * Transitions are written in the functional labels the curation ledger
 * uses ("IIm7 → V7"), so a like in C and a like in E♭ are the same choice.
 *
 * Choices wait on this device (localStorage) until the musicker keeps them,
 * as tap to play's do: "Keep these choices" puts them in the library as one
 * local-only `choice-log` item. Pure apart from the storage helpers.
 */
import { fromProgGenieTransition, fromProgGenieRating, emptyLog, wrapChoiceLog } from "@enkerli/learner";

const KEY = "proggenie.pending-choices.v1";

/**
 * The context of a curation choice: the key (a pitch class and mode), where
 * on the page it was made (a tag), and the idea when the progression has a
 * title. `ctx` is { tonicPc, mode, where, idea? }.
 */
export function curationContext({ tonicPc, mode, where, idea } = {}) {
  return {
    ...(Number.isFinite(tonicPc) ? { key: { tonic: tonicPc, mode: mode ?? "major" } } : {}),
    tags: ["curation", ...(where ? [where] : [])],
    ...(idea && idea.trim() ? { idea: idea.trim() } : {}),
  };
}

/** One transition emphasized (liked) or de-emphasized (cut). Null when it isn't a move between two chords. */
export function transitionChoice(from, to, liked, ctx = {}, at) {
  if (!from || !to || from === to) return null;
  return fromProgGenieTransition(from, to, liked, curationContext(ctx), at);
}

/** A whole progression rated "More like this" (liked) or "Bit meh" (cut). Null when it has no chords. */
export function ratingChoice(labels, liked, ctx = {}, at) {
  const numerals = (labels ?? []).filter(Boolean);
  if (!numerals.length) return null;
  return fromProgGenieRating(numerals, liked, curationContext(ctx), at);
}

/** The choices waiting to be kept, from this device. Never throws. */
export function loadPendingChoices() {
  try {
    const a = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null");
    return Array.isArray(a) ? a.filter((c) => c && typeof c === "object" && typeof c.at === "string") : [];
  } catch {
    return [];
  }
}

/** Keeps the waiting choices on this device (quietly in memory only when storage is blocked). */
export function savePendingChoices(choices) {
  try {
    if (choices.length) globalThis.localStorage?.setItem(KEY, JSON.stringify(choices));
    else globalThis.localStorage?.removeItem(KEY);
  } catch { /* private mode or quota: the choices last this visit */ }
}

/** The choices as a library item (kind "choice-log", local only), named for the idea and the day. */
export function curationLogItem(choices, { idea = "", now = new Date() } = {}) {
  const day = now.toISOString().slice(0, 10);
  const name = `${idea.trim() || "Likes and cuts"}, ${day}`;
  const log = { ...emptyLog(idea.trim() || undefined), choices };
  return wrapChoiceLog(log, { name, app: "proggenie" });
}
