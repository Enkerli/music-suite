/**
 * Consort's picks as choice records (docs/SMALL_LOCAL_MODEL.md, "One choice record for the whole suite";
 * docs/LANDSCAPE_2026-12.md §8.2, item 1).
 *
 * Each pick on the stage already teaches one of Consort's four tastes. This module writes the same pick
 * in the suite's shared choice record, so the small local model can learn from it beside ProgGenie's likes
 * and GloriArp's taps:
 *
 *   Chords for a melody (harmonize)   a set of chords picked  → dimension "progression", tagged "harmonize"
 *   Melodies over the bars            a melody picked          → dimension "line"
 *   Arrangements, as a section        a voicing picked         → dimension "voicing"
 *   Arrangements, as counterpoint     counterlines picked      → dimension "line", tagged "counterpoint"
 *
 * Every version offered goes in the record with its feature totals as traits (the same numbers the taste
 * learns from), so the record says "this one over those", not only "this one".
 *
 * Choices wait on this device until the musicker keeps them from the Keep menu, as one local-only
 * `choice-log` library item. Pure apart from the storage helpers.
 */
import { fromVersionPick, versionOption, emptyLog, wrapChoiceLog } from "@enkerli/learner";

const KEY = "consort.pending-choices.v1";
const LETTER = (i) => String.fromCharCode(65 + i);

/**
 * Where a pick was made: the key (a pitch class and mode), the tune as the idea, the ensemble as the
 * sound, and tags for the stage, the ensemble and the harmony language. Fields Consort doesn't know are
 * left out. `ctx` is { tonicPc, mode, idea?, sectionId?, language?, tags? }.
 */
export function consortContext({ tonicPc, mode, idea, sectionId, language, tags = [] } = {}) {
  const t = [...tags, ...(sectionId ? [sectionId] : []), ...(language ? [language] : [])];
  return {
    ...(Number.isFinite(tonicPc) ? { key: { tonic: tonicPc, mode: mode ?? "major" } } : {}),
    ...(idea && idea.trim() ? { idea: idea.trim() } : {}),
    ...(sectionId ? { sound: `consort:${sectionId}` } : {}),
    ...(t.length ? { tags: [...new Set(t)] } : {}),
  };
}

/** Options with ids made unique (two versions can share a name: the second gets " (2)"). */
function options(list) {
  const seen = new Map();
  return list.map(({ id, features }) => {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return versionOption(n > 1 ? `${id} (${n})` : id, features);
  });
}

/** A pick of `i` among `offered`, or null when there was nothing to choose between. */
function pick(dimension, offered, i, context, at) {
  if (offered.length < 2 || !(i >= 0 && i < offered.length)) return null;
  return fromVersionPick("consort", dimension, offered, offered[i].id, context, at);
}

/** Chords for a melody (harmonize's versions): each version is its bar notation. */
export function chordPick(versions, i, ctx = {}, at) {
  const offered = options(versions.map((v) => ({ id: v.suggestion.leadsheet, features: v.suggestion.features })));
  return pick("progression", offered, i, consortContext({ ...ctx, tags: ["chords", "harmonize", ...(ctx.tags ?? [])] }), at);
}

/** A melody over the bars: each version by its letter, its form and what it leaned toward. */
export function melodyPick(versions, i, ctx = {}, at) {
  const offered = options(versions.map((v, k) => ({ id: `${LETTER(k)}: ${v.melody.form}, ${v.lean}`, features: v.melody.features })));
  return pick("line", offered, i, consortContext({ ...ctx, tags: ["melody", ...(ctx.tags ?? [])] }), at);
}

/** An arrangement: a section's voicing, or counterlines when `counter` is true. */
export function arrangementPick(versions, i, ctx = {}, { counter = false } = {}, at) {
  const offered = options(versions.map((v, k) => ({ id: `${k + 1}: ${v.lean}`, features: v.result?.features })));
  const tags = [counter ? "counterpoint" : "arrangement", ...(ctx.tags ?? [])];
  return pick(counter ? "line" : "voicing", offered, i, consortContext({ ...ctx, tags }), at);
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

/** Keeps the waiting choices on this device (in memory only when storage is blocked). */
export function savePendingChoices(choices) {
  try {
    if (choices.length) globalThis.localStorage?.setItem(KEY, JSON.stringify(choices));
    else globalThis.localStorage?.removeItem(KEY);
  } catch { /* storage blocked: the choices last this visit */ }
}

/** The choices as a library item (kind "choice-log", local only), named for the tune and the day. */
export function choiceLogItem(choices, { idea = "", now = new Date() } = {}) {
  const day = now.toISOString().slice(0, 10);
  const name = `${idea.trim() || "Consort picks"}, ${day}`;
  return wrapChoiceLog({ ...emptyLog(idea.trim() || undefined), choices }, { name, app: "consort" });
}
