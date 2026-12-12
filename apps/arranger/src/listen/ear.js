/**
 * Listen and choose: the logic of the prototype (docs/CONSORT_LISTEN_AND_CHOOSE.md).
 *
 * The person's "ear" is a small, readable record of what they chose by listening: one ensemble and five
 * texture dimensions. Each pair they hear differs in exactly ONE of these, so the difference they hear is the
 * lesson (one change, one heard difference). Every choice also names the workbench control it corresponds to,
 * so the settings arrive as names for things already heard, never as prerequisites.
 *
 * Pure functions only: the page (ListenAndChoose.jsx) and the tests (ear.test.js) share them. Nothing here
 * touches the workbench's own tastes or settings on this device.
 *
 * Contents, in order:
 *   1. The ear: its neutral state and the ensembles it can name.
 *   2. The dimensions: what each pair asks, its two sides, and the workbench name.
 *   3. From an ear to Consort's settings, and to an arrangement (the real engine).
 *   4. Making a pair, and checking that its two sides really sound different.
 *   5. Choosing: updating the ear, and what to ask next.
 *   6. Words: the "Your ear" lines and the path of picks.
 *   7. The tunes the prototype offers.
 */
import {
  arrangeVersions, defaultWeights, sectionStyle, shapeWeights, shapeCandidateOptions, shapeTies,
  spiceWeights, spiceCandidateOptions, planingWeights,
} from "@enkerli/arrange";
import { DEFAULT_SETTINGS, sanitizeSettings, sectionFor, withEmphasis, candidateOptions } from "../settings.js";
import { headlineOf } from "../words.js";
import { readAbcSheet } from "../abc.js";
import { exactFrames } from "../musicxml.js";

export const TPB = 480;

// ─────────────────────────────────────────────────────────────────────────────
// 1. The ear
// ─────────────────────────────────────────────────────────────────────────────

/** The ensembles the prototype offers, in musicians' words. Ids are the workbench's own sections. */
export const ENSEMBLES = {
  satb: { name: "Choir", detail: "soprano, alto, tenor and bass" },
  barbershop: { name: "Barbershop quartet", detail: "tenor, lead, baritone and bass" },
  "sax-soli": { name: "Sax section", detail: "two altos, two tenors and a baritone" },
};

/**
 * Where every ear starts: a choir, and every texture control where the workbench leaves it ("as the taste has
 * it"). `decided` lists the dimensions the person has chosen on; the others are still open questions.
 */
export const NEUTRAL_EAR = Object.freeze({
  section: "satb", tension: 0.5, independence: 0, space: 0, holds: 0, smooth: 1, decided: [],
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The dimensions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Each dimension is one question the ear can answer. A pair sets the dimension to `sides[0].value` for
 * version 1 and `sides[1].value` for version 2, and leaves everything else as the ear has it.
 *
 * - `ask`: the question, shown small above the pair (the pair itself leads with sound, not words).
 * - `sides[i].headline`: one line under each version's play button.
 * - `sides[i].ear`: the line in "Your ear" once that side is chosen.
 * - `workbench`: the control's name in the full workbench, revealed after the choice.
 *
 * The ensemble dimension is special: its two sides are the current ensemble and another one (see pairFor).
 */
export const DIMENSIONS = [
  {
    id: "tension", ask: "Plainer or richer chords?",
    sides: [
      { value: 0.15, headline: "Plainer: triads, every voice on a chord note", ear: "You like plain chords" },
      { value: 0.7, headline: "Richer: sixths, ninths and passing notes", ear: "You like richer, jazzier chords" },
    ],
    workbench: "Tension, in the Texture layer",
  },
  {
    id: "independence", ask: "Should the voices follow the tune, or go their own way?",
    sides: [
      { value: 0, headline: "The voices move with the tune", ear: "You like the voices moving with the tune" },
      { value: 0.9, headline: "The voices move on their own", ear: "You like voices that go their own way" },
    ],
    workbench: "Independence, in the Texture layer",
  },
  {
    id: "smooth", ask: "Smooth inner voices, or freer ones?",
    sides: [
      { value: 2.5, headline: "Smoother: the inner voices move by small steps", ear: "You like smooth inner voices" },
      { value: 0.3, headline: "Freer: the inner voices leap more", ear: "You like freer inner voices that leap" },
    ],
    workbench: "Smooth, in the Texture layer",
  },
  {
    id: "space", ask: "Everyone all the time, or some air?",
    sides: [
      { value: 0, headline: "Full: every voice sings throughout", ear: "You like everyone singing throughout" },
      { value: 0.8, headline: "More air: some voices rest at times", ear: "You like some air, with voices resting" },
    ],
    workbench: "Space, in the Texture layer",
  },
  {
    id: "holds", ask: "Moving parts, or held notes?",
    sides: [
      { value: 0, headline: "The parts keep moving", ear: "You like the parts moving" },
      { value: 0.9, headline: "The parts hold their notes longer", ear: "You like held notes under the tune" },
    ],
    workbench: "Holds, in the Texture layer",
  },
  {
    id: "section", ask: "Which ensemble suits this tune?",
    sides: null, // made from the current ensemble and another (pairFor)
    workbench: "The ensemble, in the Section layer",
  },
];
const DIM = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d]));
export const dimensionOf = (id) => DIM[id];

// ─────────────────────────────────────────────────────────────────────────────
// 3. From an ear to Consort's settings, and to an arrangement
// ─────────────────────────────────────────────────────────────────────────────

/** The workbench settings an ear stands for: the defaults, with its ensemble and its texture controls. */
export function settingsOf(ear) {
  return sanitizeSettings({
    ...DEFAULT_SETTINGS,
    section: ear.section,
    shape: { ...DEFAULT_SETTINGS.shape, tension: ear.tension, independence: ear.independence, space: ear.space, holds: ear.holds },
    voicing: { ...DEFAULT_SETTINGS.voicing, smooth: ear.smooth },
  });
}

/**
 * One arrangement of a tune for an ear, from Consort's own engine, made the way the workbench makes a version
 * (App.jsx makeVersions, sections only). `variant` 0 is the taste itself; another variant is a second version
 * leaning toward a technique, for "Neither: play me others".
 */
export function arrangeFor(tune, ear, variant = 0) {
  const st = settingsOf(ear);
  const parts = sectionFor(st.section, st);
  const style = sectionStyle(parts);
  const soli = style === "soli";
  const w = withEmphasis(defaultWeights(), st.voicing);
  const vs = arrangeVersions(tune.notes, tune.frames, {
    count: variant ? 2 : 1, seed: 1 + variant, ticksPerBeat: TPB, section: parts,
    weights: soli ? planingWeights(spiceWeights(shapeWeights(w, st.shape), st.spices), st.shape.planing) : shapeWeights(w, st.shape),
    candidates: {
      style, ...candidateOptions(st.voicing, style, st.shape.tension), ...shapeCandidateOptions(st.shape),
      ...(soli ? spiceCandidateOptions(st.spices) : {}),
    },
    tie: shapeTies(st.shape), fitLead: st.voicing.fitLead, anticipation: st.voicing.anticipation,
  });
  return vs[vs.length - 1].result;
}

/** The notes to hear for an arrangement: every part, each panned a little apart so the voices can be told. */
export function notesOf(result) {
  const n = result.parts.length;
  return result.parts.flatMap((p, i) => {
    const pan = n > 1 ? -0.6 + (1.2 * i) / (n - 1) : 0;
    return p.notes.map((x) => ({ ...x, pan, level: 0.06 }));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Making a pair
// ─────────────────────────────────────────────────────────────────────────────

/**
 * How different two arrangements are, 0 to 1: the share of moments where the chord as voiced differs.
 * Used to skip a question that this tune gives little room to (both sides would sound alike).
 */
export function difference(a, b) {
  const x = a.trace.notes, y = b.trace.notes;
  if (!x.length || x.length !== y.length) return 1;
  return x.filter((t, i) => t.notes.join() !== y[i].notes.join()).length / x.length;
}
/** Below this, a pair isn't worth asking about: fewer than one moment in eight changes. */
export const AUDIBLE = 0.12;

/** The ensemble to set against the current one: the next in ENSEMBLES' order. */
export function otherEnsemble(section, skip = 0) {
  const ids = Object.keys(ENSEMBLES);
  return ids[(ids.indexOf(section) + 1 + skip) % ids.length];
}

/**
 * The pair for a dimension: two ears that differ only on it, their arrangements, a headline for each, and how
 * different they sound. For the ensemble, side 1 is the current ensemble and side 2 another.
 */
export function pairFor(tune, ear, dimId, variant = 0) {
  const d = DIM[dimId];
  let sides;
  if (dimId === "section") {
    const other = otherEnsemble(ear.section, variant % 2);
    sides = [ear.section, other].map((id) => ({
      value: id, headline: `${ENSEMBLES[id].name}: ${ENSEMBLES[id].detail}`, ear: `This tune as a ${ENSEMBLES[id].name.toLowerCase()}`,
    }));
  } else sides = d.sides;
  const ears = sides.map((s) => ({ ...ear, [dimId]: s.value }));
  const results = ears.map((e) => arrangeFor(tune, e, dimId === "section" ? 0 : variant));
  return {
    dim: dimId, ask: d.ask, workbench: d.workbench, variant,
    options: sides.map((s, i) => ({ ...s, ear: ears[i], result: results[i], engineWords: headlineOf(results[i], tune.frames) })),
    difference: difference(results[0], results[1]),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Choosing
// ─────────────────────────────────────────────────────────────────────────────

/** The ear after choosing side i of a pair: that side's value, and the dimension marked decided. */
export function choose(ear, pair, i) {
  const opt = pair.options[i];
  return { ...opt.ear, decided: [...new Set([...ear.decided, pair.dim])], picks: { ...(ear.picks ?? {}), [pair.dim]: i } };
}

/** The ear with one dimension forgotten: back to neutral, and open again. */
export function forget(ear, dimId) {
  const { [dimId]: _gone, ...picks } = ear.picks ?? {};
  return { ...ear, [dimId]: NEUTRAL_EAR[dimId], decided: ear.decided.filter((d) => d !== dimId), picks };
}

/**
 * What to ask next: the first open dimension in DIMENSIONS' order after the one just asked, skipping the ones
 * this tune gives no room to (`quiet`). Null when every question has been answered or is quiet.
 */
export function nextDimension(ear, after = null, quiet = []) {
  const ids = DIMENSIONS.map((d) => d.id);
  const start = after ? ids.indexOf(after) + 1 : 0;
  for (let k = 0; k < ids.length; k++) {
    const id = ids[(start + k) % ids.length];
    if (!ear.decided.includes(id) && !quiet.includes(id)) return id;
  }
  return null;
}

/**
 * The first audible pair from `from` on: a dimension whose two sides differ enough to hear. Returns
 * { pair, quiet } where quiet lists the dimensions skipped for sounding alike. pair is null when none is left.
 */
export function nextPair(tune, ear, from = null, quiet = []) {
  const skipped = [...quiet];
  let dim = nextDimension(ear, from, skipped);
  while (dim) {
    const pair = pairFor(tune, ear, dim);
    if (pair.difference >= AUDIBLE) return { pair, quiet: skipped };
    skipped.push(dim);
    dim = nextDimension(ear, dim, skipped);
  }
  return { pair: null, quiet: skipped };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Words
// ─────────────────────────────────────────────────────────────────────────────

/** "Your ear": one line per decided dimension, in the order chosen, with the workbench name it stands for. */
export function earLines(ear) {
  return ear.decided.map((id) => {
    const d = DIM[id];
    const words = id === "section"
      ? `You chose the ${ENSEMBLES[ear.section].name.toLowerCase()} for this tune`
      : d.sides[ear.picks?.[id] ?? 0].ear;
    return { id, words, workbench: d.workbench };
  });
}

/** What a pick says right after it is made: what was noted, and its name in the workbench. */
export function pickWords(pair, i) {
  const opt = pair.options[i];
  const noted = pair.dim === "section" ? `the ${ENSEMBLES[opt.value].name.toLowerCase()}` : opt.headline.split(":")[0].toLowerCase();
  return `Noted: you chose ${noted}. In the full workbench, this is ${pair.workbench}.`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. The tunes
// ─────────────────────────────────────────────────────────────────────────────

/** Public-domain tunes with chord symbols, so the first sound needs no choices. */
export const TUNES = [
  {
    id: "ode", title: "Ode to Joy", text: `X:1
T:Ode to Joy
M:4/4
L:1/4
Q:1/4=100
K:D
"D"F F G A|"A"A G F E|"D"D D E F|"A"F3/2 E/ E2|
"D"F F G A|"A"A G F E|"D"D D E F|"A"E3/2 D/ "D"D2|]`,
  },
  {
    id: "grace", title: "Amazing Grace", text: `X:2
T:Amazing Grace
M:3/4
L:1/4
Q:1/4=84
K:G
D|"G"G2 B/G/|"G"B2 A|"C"G2 E|"G"D2 D|"G"G2 B/G/|"G"B2 A/B/|"D"d3|"D"d2 B/d/|
"G"d2 B/G/|"G"B2 A|"C"G2 E|"G"D2 D|"G"G2 B/G/|"D"B2 A|"G"G3|]`,
  },
  {
    id: "twinkle", title: "Twinkle, Twinkle", text: `X:3
T:Twinkle, Twinkle, Little Star
M:4/4
L:1/4
Q:1/4=100
K:C
"C"C C G G|"F"A A "C"G2|"F"F F "C"E E|"G"D D "C"C2|
"C"G G "F"F F|"C"E E "G"D2|"C"G G "F"F F|"C"E E "G"D2|
"C"C C G G|"F"A A "C"G2|"F"F F "C"E E|"G"D D "C"C2|]`,
  },
];

/**
 * A tune ready to arrange: its melody, its chords as frames, and its tempo. Throws with a plain reason when the
 * text can't be read or has no chord symbols (this prototype arranges over the tune's own chords).
 */
export function readTune(text, title = "Your tune") {
  const sheet = readAbcSheet({ text, title }, { ticksPerBeat: TPB });
  if (!sheet.notes.length) throw new Error("no melody notes in it");
  const frames = exactFrames(sheet);
  if (!frames?.length) throw new Error("no chord symbols in it (like \"G\" above the notes)");
  return { title: sheet.title || title, notes: sheet.notes, frames, bpm: Math.round(sheet.tempo || 100) };
}
