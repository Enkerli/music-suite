/**
 * Consort's picks as choice records (packages/learner/src/choice.ts), kept in the suite library so the
 * small local model, MTILT, can learn from them beside GloriArp's taps and ProgGenie's likes
 * (docs/SMALL_LOCAL_MODEL.md, "One choice record for the whole suite"; docs/LIBRARY_SPEC.md §4, choice-log).
 *
 * Consort already learns from each pick: its four tastes (preference models in localStorage) move toward
 * the version chosen. Those tastes are Consort's own and stay as they are. What this adds is the record
 * underneath them, in the suite's shape: what was offered, what was kept, and where, so another piece
 * (or a later model) can read the same evidence instead of Consort's weights.
 *
 *   pickChoice()     one pick as a Choice: the dimension it decides, every version offered with its
 *                    features as traits, the one kept, and the context (key, metre, tune, texture…)
 *   spanChoice()     a mark on part of the picked version ("keep this bit", "not this bit"): the stretch
 *                    with its own features as traits, the rest of the line's beside it
 *   choiceItem()     that choice as a library item (kind "choice-log", local only, license NOASSERTION)
 *   keepChoice()     where it goes: in the plugin, a new file in the suite library folder through the
 *                    shell (enkerliLibrarySave); in a browser, a running log on this device, which the
 *                    Keep menu's "everything" zip carries as a library item
 *   browserChoiceLog() / browserChoiceItem()   that running log, and the log as one item
 *
 * Why one item per pick in the plugin: the folder's rule is one file per item, never replaced
 * (SuiteLibrary.hpp), so a log can't grow in place; and a log held back until the window closes would be
 * lost whenever a host kills the page first. A pick is a deliberate act, a few a session, so the files
 * stay few and small (about a kilobyte each).
 *
 * Chords follow the suite's stored spelling (canonicalChordText: "D-7 | G7" is kept as "Dm7 | G7"), so a
 * chord pick here and a progression saved by ProgGenie can be matched by the same text.
 */
import { fromVersionPick, fromSpanMark, emptyLog, wrapChoiceLog, unwrapChoiceLog, itemFileName, serializeItem } from "@enkerli/learner";
import { canonicalChordText } from "@enkerli/theory";

/** What each of the stage's picks decides, in the choice record's words (choice.ts DIMENSIONS). */
export const PICK_DIMENSION = Object.freeze({
  chords: "progression",   // a whole set of chords for the line, as ProgGenie offers progressions
  melody: "line",          // which melody over the bars
  arrangement: "voicing",  // a sax soli, quartet or choir: where the parts sit around the melody
  counterlines: "line",    // counterlines are lines too, against the melody
});

/** How each pick is named in the library, in plain words. */
const PICK_WORDS = { chords: "chords", melody: "melody", arrangement: "arrangement", counterlines: "counterlines" };

const LETTER = (i) => String.fromCharCode(65 + i);

/** The numeric features a version was scored by, rounded, as traits a learner can share across options. */
function traitsOf(features) {
  if (!features || typeof features !== "object") return undefined;
  const out = {};
  for (const [k, v] of Object.entries(features)) if (Number.isFinite(v)) out[k] = Math.round(v * 1e4) / 1e4;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Each version as an option. Chords are named by what they are (in the stored spelling), so the same set
 * offered twice is recognisably the same; melodies and arrangements by their letter or number on the page,
 * which means nothing outside this pick, so their features carry what a learner can compare.
 */
function optionsOf(kind, versions) {
  const seen = new Map();
  return versions.map((v, i) => {
    let id, features;
    if (kind === "chords") { id = canonicalChordText(v.suggestion?.leadsheet ?? "") || `chords ${LETTER(i)}`; features = v.suggestion?.features; }
    else if (kind === "melody") { id = `melody ${LETTER(i)}`; features = v.melody?.features; }
    else { id = `version ${i + 1}`; features = v.result?.features; }
    // Two versions can land on the same chords: keep the ids apart, or "kept" would be ambiguous.
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id} (${LETTER(i)})`;
    const traits = traitsOf(features);
    return traits ? { id, traits } : { id };
  });
}

const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "E♭", "Eb", "F♯" → pitch class 0–11, or null. */
export function tonicPitchClass(name) {
  const m = /^([A-Ga-g])([♭b♯#]*)$/.exec(String(name ?? "").trim());
  if (!m) return null;
  let pc = PCS[m[1].toUpperCase()];
  for (const a of m[2]) pc += a === "♭" || a === "b" ? -1 : 1;
  return ((pc % 12) + 12) % 12;
}

/**
 * Where the pick was made, in the record's context fields (choice.ts ChoiceContext). Only what Consort
 * knows: the tune it is working on (the strongest grouping), the key and mode, the metre, and as tags the
 * texture, the harmony language and where the chords came from.
 */
export function pickContext({ tune, tonic, mode, modal, texture, language, chordsFrom } = {}) {
  const pc = tonicPitchClass(tonic);
  const tags = [texture, language && `${language} language`, chordsFrom && `chords ${chordsFrom}`].filter(Boolean);
  const meter = tune?.time ? `${tune.time.beats}/${tune.time.beatType}` : "4/4";
  return {
    ...(tune?.title ? { idea: tune.title } : {}),
    ...(pc !== null && mode ? { key: { tonic: pc, mode: modal || mode } } : {}),
    meter,
    ...(tags.length ? { tags } : {}),
  };
}

/**
 * One pick on the stage as a choice record, or null when there was nothing to choose between (a single
 * version teaches nothing, which is also the rule Consort's tastes follow).
 */
export function pickChoice(kind, versions, picked, context = {}, at = new Date().toISOString()) {
  const dimension = PICK_DIMENSION[kind];
  if (!dimension || !Array.isArray(versions) || versions.length < 2 || !(picked >= 0 && picked < versions.length)) return null;
  const offered = optionsOf(kind, versions);
  return fromVersionPick("consort", dimension, offered, offered[picked].id, context, at);
}

/**
 * A mark on part of one version as a choice record: `span` is { start, end, ticksPerBeat, label } in the
 * version's ticks, `keep` true for "keep this bit" and false for "not this bit", and `features` the
 * { span, rest } that @enkerli/melody's spanFeatures gives (the stretch's own, and the rest of the line's).
 * Null when there is no such version or the stretch is empty.
 */
export function spanChoice(kind, versions, picked, span, keep, features, context = {}, at = new Date().toISOString()) {
  const dimension = PICK_DIMENSION[kind];
  if (!dimension || !Array.isArray(versions) || !(picked >= 0 && picked < versions.length)) return null;
  if (!span || !(span.end > span.start)) return null;
  const of = optionsOf(kind, versions)[picked].id;
  const traits = traitsOf(features?.span), rest = traitsOf(features?.rest);
  return fromSpanMark("consort", dimension, of, span, !!keep, { ...(traits ? { traits } : {}), ...(rest ? { rest } : {}), context, at });
}

/** One choice as a library item: a choice log of one, named for what was picked and in which tune. */
export function choiceItem(choice, kind) {
  const what = PICK_WORDS[kind] ?? choice.dimension;
  const name = `Consort ${what} ${choice.span ? "mark" : "pick"}${choice.context?.idea ? `, ${choice.context.idea}` : ""}`;
  return wrapChoiceLog({ ...emptyLog(choice.context?.idea), choices: [choice] }, { name, app: "consort", savedAt: choice.at });
}

// ── In a browser: a running log on this device ──────────────────────────────

export const BROWSER_LOG = "consort.choices";
/** The most picks the browser keeps; the oldest go first. A few thousand picks is years of playing. */
export const BROWSER_LOG_MAX = 2000;

function storageOf(storage) {
  if (storage) return storage;
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
}

/** The choices kept on this device by the browser page, oldest first. */
export function browserChoiceLog(storage) {
  const s = storageOf(storage);
  try {
    const log = JSON.parse(s?.getItem(BROWSER_LOG) ?? "null");
    return Array.isArray(log?.choices) ? log.choices : [];
  } catch { return []; }
}

/** The browser's log as one library item (for the Keep menu's zip), or null when it is empty. */
export function browserChoiceItem(storage, savedAt = new Date().toISOString()) {
  const choices = browserChoiceLog(storage);
  if (!choices.length) return null;
  return wrapChoiceLog({ ...emptyLog(), choices }, { name: "Consort picks", app: "consort", savedAt });
}

/**
 * Keeps one pick. In the plugin it becomes a new file in the suite library folder (the shell answers with
 * enkerliLibrarySaved); in a browser it joins the log on this device. Returns where it went, for the
 * page's message: "library", "device" or null when it could be kept nowhere (storage blocked).
 */
export function keepChoice(choice, kind, { bridge, inPlugin, storage } = {}) {
  if (!choice) return null;
  if (inPlugin && bridge) {
    const item = choiceItem(choice, kind);
    bridge.send("enkerliLibrarySave", { file: itemFileName(item), text: serializeItem(item) });
    return "library";
  }
  const s = storageOf(storage);
  if (!s) return null;
  try {
    const choices = [...browserChoiceLog(s), choice].slice(-BROWSER_LOG_MAX);
    s.setItem(BROWSER_LOG, JSON.stringify({ ...emptyLog(), choices }));
    return "device";
  } catch { return null; }
}

/** The choices inside a choice-log item's text, for tests and for reading a zip back. */
export function choicesFromItemText(text) {
  try { return unwrapChoiceLog(JSON.parse(text))?.choices ?? []; } catch { return []; }
}
