/**
 * Consort's picks as choice records (docs/SMALL_LOCAL_MODEL.md, "One choice record for the whole suite").
 *
 * Each pick on the stage, chords, a melody or an arrangement, already teaches one of Consort's tastes. Here
 * the same pick also becomes a choice record (`@enkerli/learner`'s choice.ts): what was offered, what was
 * kept, and the context it was kept in. The plugin keeps each one in the suite library folder as a
 * `choice-log` item, local only, so the small local model can learn from Consort beside GloriArp and
 * ProgGenie.
 *
 * Each option carries the version's feature totals as `traits`, the same numbers the taste learns from, so
 * a learner can generalize past "version B" to what made B different. Its id is the version in Consort's
 * own words: the chords themselves for a set of chords, the version's lean ("leaning toward wider") for a
 * melody or an arrangement.
 *
 * Pure: building the item is here, sending it is the page's (App.jsx), saving it the shell's.
 */
import { fromVersionPick, wrapChoiceLog, emptyLog, itemFileName, serializeItem } from "@enkerli/learner";

/** The dimension each stage's pick decides (choice.ts DIMENSIONS). */
export const STAGE_DIMENSION = Object.freeze({ chords: "progression", melody: "melody", arrangement: "voicing" });

const LETTER = (i) => String.fromCharCode(65 + i);

/** Numbers only, rounded: a version's features as traits. */
function traitsOf(features) {
  if (!features || typeof features !== "object") return undefined;
  const out = {};
  for (const [k, v] of Object.entries(features)) if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(v * 1000) / 1000;
  return Object.keys(out).length ? out : undefined;
}

/** The features of one version, whichever stage it is from. */
function featuresOf(stage, v) {
  if (stage === "chords") return v?.suggestion?.features;
  if (stage === "melody") return v?.melody?.features;
  return v?.result?.features;
}

/** A version's name on the stage: a letter for chords and melodies, a number for arrangements. */
function labelOf(stage, i) {
  return stage === "arrangement" ? String(i + 1) : LETTER(i);
}

/** What a version is, in Consort's words; unique within its batch. */
function wordsOf(stage, v, i) {
  if (stage === "chords") {
    const ls = v?.suggestion?.leadsheet;
    const text = Array.isArray(ls) ? ls.join(" | ") : typeof ls === "string" ? ls : "";
    return text.trim() || labelOf(stage, i);
  }
  return typeof v?.lean === "string" && v.lean.trim() ? v.lean.trim() : labelOf(stage, i);
}

/**
 * The options a batch offered. Two versions with the same words keep them apart by their names
 * ("B, the current taste"), since a choice has to say which one was kept.
 */
export function optionsOf(stage, versions) {
  const words = versions.map((v, i) => wordsOf(stage, v, i));
  const count = new Map();
  for (const w of words) count.set(w, (count.get(w) ?? 0) + 1);
  return versions.map((v, i) => {
    const w = words[i];
    const id = count.get(w) > 1 && w !== labelOf(stage, i) ? `${labelOf(stage, i)}, ${w}` : w;
    const traits = traitsOf(featuresOf(stage, v));
    return { id, ...(traits && { traits }) };
  });
}

/**
 * The context of a pick, from what the page knows: the tune (as the idea), the batch (as the take), the
 * key, the metre, the section that plays it (as the sound) and the Harmony layer's language.
 */
export function pickContext({ tune, source, batch, tonicPc, mode, beatsPerBar, sectionId, language, lines } = {}) {
  const idea = (typeof tune?.title === "string" && tune.title.trim()) || (typeof source === "string" && source.trim()) || "";
  const meter = tune?.time?.beats && tune?.time?.beatType ? `${tune.time.beats}/${tune.time.beatType}`
    : Number.isInteger(beatsPerBar) && beatsPerBar > 0 ? `${beatsPerBar}/4` : "";
  const tags = [language, lines ? "counterpoint" : null].filter((t) => typeof t === "string" && t);
  return {
    ...(idea && { idea }),
    ...(typeof batch === "string" && batch && { take: batch }),
    ...(Number.isInteger(tonicPc) && tonicPc >= 0 && tonicPc < 12 && typeof mode === "string" && mode && { key: { tonic: tonicPc, mode } }),
    ...(meter && { meter }),
    ...(typeof sectionId === "string" && sectionId && { sound: `consort:${sectionId}` }),
    ...(tags.length && { tags }),
  };
}

/**
 * One pick as a library item: a `choice-log` holding that one choice, and the file it goes in.
 * Null when there was nothing to choose between (a single version is not a choice).
 */
export function pickItem(stage, versions, picked, context = {}, at = new Date().toISOString()) {
  const dimension = STAGE_DIMENSION[stage];
  if (!dimension || !Array.isArray(versions) || versions.length < 2 || !(picked >= 0 && picked < versions.length)) return null;
  const offered = optionsOf(stage, versions);
  const choice = fromVersionPick("consort", dimension, offered, offered[picked].id, context, at);
  const what = { chords: "Chords", melody: "Melody", arrangement: "Version" }[stage];
  const name = `${what} ${labelOf(stage, picked)} picked${context.idea ? ` for ${context.idea}` : ""}`;
  const item = wrapChoiceLog({ ...emptyLog(context.idea), choices: [choice] }, { name, app: "consort", savedAt: at });
  return { item, file: itemFileName(item), text: serializeItem(item) };
}
