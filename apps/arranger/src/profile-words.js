/**
 * Profiles in plain words (Consort experience review, rank 2): what a profile is, and what choosing it will
 * change, said before it applies, in a musician's words rather than the settings' ids.
 *
 * Three readings, all pure (no React, no storage), so the picker, the status line and the tests share them:
 *
 *   layerWords(id, values)          one layer's state:     "functional chords, approach dominants often"
 *   profileChanges(settings, p)     what choosing p would change, layer by layer, against the settings now
 *   appliedWords(p, changes)        the status line after choosing: "Barbershop tag is on: …"
 *
 * Choosing a profile applies at once (the rule of time, docs/CONSORT_WORKSPACE.md) and Undo takes it back
 * whole; the preview is what makes that safe to do without a confirm step.
 *
 * The section's label comes from the page (TEXTURES in SettingsPanel.jsx) through `opts.sectionLabel`, so
 * this module stays free of React; the fallback is the section's id.
 */
import { tensionZone, TENSION_WORDS } from "@enkerli/arrange";
import { LAYER_IDS, layerOf, withLayer, same, AMOUNT_WORDS } from "./layers.js";

/** The layers in the order the words read best: who plays first, then what they play and how. */
export const LAYER_ORDER = ["section", "harmony", "texture", "feel"];
/** Each layer's name as the page shows it. */
export const LAYER_TITLES = { harmony: "Harmony", section: "Section", texture: "Texture", feel: "Feel" };

/** The harmonic languages, said as what you'd hear (the Language menu keeps its longer descriptions). */
const LANGUAGE_WORDS = {
  plain: "plain chords",
  modal: "the tune's own mode",
  functional: "functional chords",
  contemporary: "colour chords",
};

/** The chord colours, said as what they do (packages/arrange colours.ts has the full descriptions). */
const COLOUR_WORDS = {
  double: "the double tonic",
  alternate: "two-chord alternation",
  approach: "approach dominants",
  octatonic: "octatonic dominants",
  augmented: "augmented passing chords",
  mediant: "chromatic mediants",
  substitute: "substitutes",
  constant: "parallel chords",
  modal: "modal colour",
};

/** The tunings, short (audio.js TUNINGS has the long names). */
const TUNING_WORDS = {
  equal: "equal temperament",
  all: "just intonation",
  dominant: "just intonation",
  none: "just intonation",
  adaptive: "voices tuning to one another",
  "adaptive-bass": "voices tuning to the bass",
};

const pct = (x) => `${Math.round(x * 100)}%`;
/** "a, b and c" */
export const listWords = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * One layer's values (a layerOf reading) in a few plain words. Only what a newcomer would hear goes in:
 * the expert keys (ranges, techniques left out, vibrato depth…) are summed up as "its own settings" when
 * they are all that differs.
 */
export function layerWords(id, v, { sectionLabel = (x) => x } = {}) {
  if (!v) return "";
  if (id === "harmony") {
    const on = Object.entries(v.colours ?? {}).filter(([, a]) => a > 0).sort((a, b) => b[1] - a[1]);
    const lang = LANGUAGE_WORDS[v.language] ?? v.language;
    return on.length ? `${lang}, ${listWords(on.map(([c, a]) => `${COLOUR_WORDS[c] ?? c} ${AMOUNT_WORDS(a)}`))}` : `${lang}, no added colours`;
  }
  if (id === "section") {
    const label = sectionLabel(v.section) ?? v.section;
    const isLines = String(v.section).startsWith("counter");
    const pace = isLines ? (v.busy === "triplets" ? "in triplet eighths" : v.busy ? "in eighths" : "in quarters") : "";
    const roles = Object.keys(v.roles ?? {}).length;
    return [label, pace, roles ? `${roles} part${roles === 1 ? "" : "s"} in a role of their own` : ""].filter(Boolean).join(", ");
  }
  if (id === "texture") {
    const bits = [`${TENSION_WORDS[tensionZone(v.tension ?? 0)]} tension`];
    if (v.holds > 0) bits.push(`${pct(v.holds)} held notes`);
    if (v.independence > 0) bits.push(`${pct(v.independence)} against the melody`);
    if (v.space > 0) bits.push(`${pct(v.space)} rests`);
    if (v.smooth > 1) bits.push("smoother lines");
    else if (v.smooth < 1) bits.push("freer leaps");
    const spices = Object.values(v.spices ?? {}).filter((a) => a > 0).length;
    if (spices) bits.push(`${spices} spice${spices === 1 ? "" : "s"}`);
    return bits.join(", ");
  }
  if (id === "feel") {
    if (!v.on) return `as written, ${TUNING_WORDS[v.tuning] ?? v.tuning}`;
    const bits = [v.swing > 1.01 ? "played with swing" : "played straight"];
    if (v.lilt > 0) bits.push("a lilt");
    if (v.drift > 0) bits.push("the tempo breathing");
    bits.push(TUNING_WORDS[v.tuning] ?? v.tuning);
    if (v.pad === false) bits.push("no chords underneath");
    return bits.join(", ");
  }
  return "";
}

/**
 * What choosing `profile` would change, against `settings` now: one entry per layer the profile sets and
 * that would differ, `{ id, title, from, to }` in words. Layers the profile leaves out are listed in
 * `leaves`; layers it sets that already match are in `same`.
 */
export function profileChanges(settings, profile, opts = {}) {
  const changes = [], kept = [], leaves = [];
  for (const id of LAYER_ORDER.filter((x) => LAYER_IDS.includes(x))) {
    if (!profile?.layers?.[id]) { leaves.push(id); continue; }
    const now = layerOf(settings, id);
    const then = layerOf(withLayer(settings, id, profile.layers[id]), id);
    if (same(now, then)) { kept.push(id); continue; }
    const from = layerWords(id, now, opts), to = layerWords(id, then, opts);
    // The words can agree while a deep key differs (a range, a vibrato depth): say so rather than show "x → x".
    changes.push({ id, title: LAYER_TITLES[id], from, to: to === from ? `${to}, with its own fine settings` : to });
  }
  return { changes, same: kept, leaves };
}

/** The preview line under a profile in the picker: "Section to Barbershop quartet · Harmony to …", or why nothing changes. */
export function previewWords({ changes, same: kept, leaves }) {
  const parts = changes.map((c) => `${c.title} to ${c.to}`);
  if (!parts.length) {
    return kept.length ? "Nothing changes: your layers already match it." : "It sets no layers.";
  }
  const tail = leaves.length ? ` Leaves ${listWords(leaves.map((id) => LAYER_TITLES[id]))} ${leaves.length === 1 ? "as it is" : "as they are"}.` : "";
  return `Changes ${parts.join(" · ")}.${tail}`;
}

/** The status line once a profile is chosen (no ids, no "+ 6 more"): what is now on, in the profile's words. */
export function appliedWords(profile, { changes }) {
  if (!profile) return "Your own settings: the layers stay as they are, yours to set.";
  if (!changes.length) return `${profile.name} is on; your layers already matched it.`;
  return `${profile.name} is on: ${changes.map((c) => c.to).join("; ")}.`;
}
