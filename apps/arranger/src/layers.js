/**
 * The four how-layers of an arrangement (docs/CONSORT_DESIGN_ANSWERS.md §1): Harmony, Section, Texture
 * and Feel, each a view onto the settings. The Tune is the fifth layer on the page, but it is the
 * session's material, not a setting: profiles never hold it.
 *
 * A layer's `get` reads its values from the settings, in one canonical shape (what a profile file holds);
 * its `set` writes a layer whole: keys a profile leaves out take the layer's defaults, so a profile always
 * sounds the same (§4.1). `same` says whether two readings agree (rounding the sliders), which is what the
 * "changed" dot and per-layer revert lean on.
 */
import { DEFAULT_SETTINGS, sanitizeSettings, LANGUAGES, SPELLINGS, SECTION_IDS } from "./settings.js";

const clone = (o) => JSON.parse(JSON.stringify(o));

/** The Feel layer's performance keys (the MIDI routing, the take and the singer's options stay the session's). */
const FEEL_KEYS = ["on", "swing", "lilt", "drift", "accents", "jazzAccents", "blend", "timing", "dynamics", "vibrato", "tremolo", "scoop"];
/** The Texture layer's voicing keys, besides smooth (on its surface). */
const TEXTURE_VOICING = ["spelling", "exclude", "minHz", "comfort", "spacing", "quartalDiatonic", "ring", "anticipation"];

export const LAYERS = [
  {
    id: "harmony", title: "Harmony",
    get: (s) => ({ language: s.language, colours: { ...s.chordColours } }),
    set: (s, v) => { s.language = v.language; s.chordColours = { ...v.colours }; },
  },
  {
    id: "section", title: "Section",
    get: (s) => ({
      section: s.section, busy: s.busy,
      roles: { ...(s.roles[s.section] ?? {}) }, roleScale: s.roleScale,
      leaveOut: [...(s.leaveOut[s.section] ?? [])], ranges: clone(s.ranges[s.section] ?? {}),
      lines: clone(s.counter.lines), beam: s.counter.beam, fitLead: s.voicing.fitLead,
    }),
    set: (s, v) => {
      s.section = v.section; s.busy = v.busy; s.roleScale = v.roleScale;
      if (Object.keys(v.roles).length) s.roles[v.section] = { ...v.roles }; else delete s.roles[v.section];
      if (v.leaveOut.length) s.leaveOut[v.section] = [...v.leaveOut]; else delete s.leaveOut[v.section];
      if (Object.keys(v.ranges).length) s.ranges[v.section] = clone(v.ranges); else delete s.ranges[v.section];
      s.counter = { lines: clone(v.lines), beam: v.beam };
      s.voicing.fitLead = v.fitLead;
    },
  },
  {
    id: "texture", title: "Texture",
    get: (s) => ({
      tension: s.shape.tension, independence: s.shape.independence, space: s.shape.space, holds: s.shape.holds,
      planing: s.shape.planing, smooth: s.voicing.smooth, spices: { ...s.spices },
      ...Object.fromEntries(TEXTURE_VOICING.map((k) => [k, clone(s.voicing[k])])),
    }),
    set: (s, v) => {
      Object.assign(s.shape, { tension: v.tension, independence: v.independence, space: v.space, holds: v.holds, planing: v.planing });
      s.voicing.smooth = v.smooth;
      s.spices = { ...v.spices };
      for (const k of TEXTURE_VOICING) s.voicing[k] = clone(v[k]);
    },
  },
  {
    id: "feel", title: "Feel",
    get: (s) => ({ ...Object.fromEntries(FEEL_KEYS.map((k) => [k, clone(s.perform[k])])), tuning: s.tuning, pad: s.pad }),
    set: (s, v) => {
      for (const k of FEEL_KEYS) s.perform[k] = clone(v[k]);
      s.tuning = v.tuning; s.pad = v.pad;
    },
  },
];
export const LAYER_IDS = LAYERS.map((l) => l.id);
const BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l]));

/** A layer's values as the settings have them. */
export const layerOf = (settings, id) => BY_ID[id].get(settings);

/** A layer's defaults: the default settings' reading (the section's defaults for that section). */
export function layerDefaults(id, section = DEFAULT_SETTINGS.section) {
  const s = clone(DEFAULT_SETTINGS);
  s.section = section;
  return BY_ID[id].get(s);
}

/**
 * The settings with a layer set whole from `values` (keys left out take the defaults), checked by
 * sanitizeSettings so a damaged file can't set what the engines refuse. A copy: `settings` is untouched.
 */
export function withLayer(settings, id, values) {
  const section = id === "section" && SECTION_IDS.includes(values?.section) ? values.section : settings.section;
  const v = { ...layerDefaults(id, section), ...(values && typeof values === "object" ? values : {}) };
  const s = clone(settings);
  BY_ID[id].set(s, v);
  return sanitizeSettings(s);
}

/** A stable string of a value: keys sorted, numbers to 3 places (slider steps, thirds), for comparing readings. */
export function stable(x) {
  if (typeof x === "number") return String(Math.round(x * 1000) / 1000);
  if (Array.isArray(x)) return `[${x.map(stable).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${k}:${stable(x[k])}`).join(",")}}`;
  return JSON.stringify(x);
}
export const same = (a, b) => stable(a) === stable(b);

/** The keys of a layer's values that differ from its defaults: what a profile file needs to hold. */
export function layerDiff(id, values) {
  const d = layerDefaults(id, values.section);
  return Object.fromEntries(Object.entries(values).filter(([k, x]) => k === "section" || !same(x, d[k])));
}

/** Words for each layer's state, for its title row when closed (§1.1: "Harmony: functional · alternation often"). */
export const AMOUNT_WORDS = (a) => (a >= 0.99 ? "everywhere" : a >= 0.6 ? "often" : a > 0 ? "a touch" : "off");
export { LANGUAGES, SPELLINGS };
