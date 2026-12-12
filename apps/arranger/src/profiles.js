/**
 * Arrangement profiles (docs/CONSORT_DESIGN_ANSWERS.md §4): a named setting of the four how-layers,
 * Harmony, Section, Texture and Feel. Never the tune, the picks or the edits: those are the session's.
 *
 * A profile may leave a layer out: it then leaves that layer as it is, so profiles stack ("Barbershop tag",
 * then "Turlutte feel"). A layer it holds is set whole: keys it leaves out take the defaults (layers.js).
 *
 *   { schemaVersion: 1, id, name, about, source, layers: { harmony?, section?, texture?, feel? } }
 *
 * The built-ins are starting points, to be tuned by ear (**Alex**, §13.5). The person's own are kept on
 * this device (and with the plugin's session), and travel as .consort-profile.json files. The setups of
 * earlier versions become the person's profiles, once.
 */
import { LAYERS, LAYER_IDS, layerOf, layerDiff, withLayer, same } from "./layers.js";
import { sanitizeSettings, loadSetups } from "./settings.js";

export const PROFILE_SCHEMA = 1;
export const PROFILE_EXT = ".consort-profile.json";

const T = 1 / 3, O = 2 / 3;
/** The built-ins: first in the menu. Each `about` is what the menu shows under its name. */
export const BUILT_IN = [
  {
    id: "trad-reel-saxes", name: "Trad reel for saxes",
    about: "The tune's own mode, moving to the chord a step below where it does (the double tonic); the saxes calm and close, the lower parts moving a little against the tune.",
    layers: {
      harmony: { language: "modal", colours: { double: 1, alternate: T } },
      section: { section: "sax-soli" },
      texture: { tension: 0.2, independence: 0.4, holds: 0.2, smooth: 1.5 },
      feel: { on: true, swing: 1.5 },
    },
  },
  {
    id: "barbershop-tag", name: "Barbershop tag",
    about: "Chords as barbershop tags use them, with a dominant leading into each change; the quartet ringing, voices tuning to one another.",
    layers: {
      harmony: { language: "functional", colours: { approach: O } },
      section: { section: "barbershop" },
      texture: { tension: 0.5, holds: 0.3, smooth: 1.5 },
      feel: { on: true, swing: 1, tuning: "adaptive" },
    },
  },
  {
    id: "cinematic-choir", name: "Cinematic choir",
    about: "Chromatic mediants, augmented passing chords and octatonic dominants, for a choir holding long lines.",
    layers: {
      harmony: { language: "contemporary", colours: { mediant: O, augmented: T, octatonic: O } },
      section: { section: "satb" },
      texture: { tension: 0.5, holds: 0.4, smooth: 2 },
      feel: { on: true, swing: 1 },
    },
  },
  {
    id: "plain-hymn", name: "Plain hymn",
    about: "Plain chords, a choir in triads, smooth inner parts, sung straight in just intonation.",
    layers: {
      harmony: { language: "plain", colours: {} },
      section: { section: "satb" },
      texture: { tension: 0.1, smooth: 2.5 },
      feel: { on: true, swing: 1, tuning: "dominant" },
    },
  },
  {
    id: "soli-jazz", name: "Soli, jazz",
    about: "Functional changes with approach dominants and a few substitutes; five saxes, rich and swinging.",
    layers: {
      harmony: { language: "functional", colours: { approach: T, substitute: T } },
      section: { section: "sax-soli" },
      texture: { tension: 0.6, independence: 0.2 },
      feel: { on: true, swing: 2, jazzAccents: 0.6 },
    },
  },
  {
    id: "line-against-it", name: "A line against it",
    about: "A countermelody below the tune in eighths, moving while the tune holds.",
    layers: {
      harmony: { language: "functional", colours: {} },
      section: { section: "counter-below", busy: true },
      feel: { on: true, swing: 1.5 },
    },
  },
  {
    id: "turlutte-feel", name: "Turlutte feel",
    about: "Only the Feel: the singers' lilt, the tempo breathing. Choose it after another profile, on top of it.",
    layers: { feel: { on: true, swing: 1.38, lilt: 1, drift: 1, timing: 0.6 } },
  },
].map((p) => ({ schemaVersion: PROFILE_SCHEMA, source: "built in", ...p }));

const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const slug = (name) => name.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "profile";

/**
 * A profile from anything (a file, a session, storage): its layers read through the settings (so only known
 * keys, in their limits, survive) and kept as their differences from the defaults; null if it isn't one.
 */
export function sanitizeProfile(x) {
  if (!isObj(x) || typeof x.name !== "string" || !x.name.trim() || !isObj(x.layers)) return null;
  const layers = {};
  for (const id of LAYER_IDS) {
    if (!isObj(x.layers[id])) continue;
    const s = withLayer(sanitizeSettings(null), id, x.layers[id]);
    layers[id] = layerDiff(id, layerOf(s, id));
  }
  if (!Object.keys(layers).length) return null;
  const name = x.name.trim().slice(0, 80);
  return {
    schemaVersion: PROFILE_SCHEMA,
    id: typeof x.id === "string" && x.id.trim() ? x.id.trim().slice(0, 80) : slug(name),
    name, about: typeof x.about === "string" ? x.about.slice(0, 400) : "",
    source: typeof x.source === "string" ? x.source.slice(0, 80) : "yours",
    layers,
  };
}

/** The settings with a profile's layers set (the others left as they are), and the profile named as the one in use. */
export function applyProfile(settings, profile) {
  let s = settings;
  for (const id of LAYER_IDS) if (profile.layers[id]) s = withLayer(s, id, profile.layers[id]);
  return { ...s, profile: profile.id };
}

/** Whether a layer differs from what the profile sets it to; false for a layer the profile leaves out. */
export function layerChanged(settings, profile, id) {
  if (!profile?.layers[id]) return false;
  return !same(layerOf(settings, id), layerOf(withLayer(settings, id, profile.layers[id]), id));
}

/** Which of a profile's layers have been changed since. */
export const changedLayers = (settings, profile) => LAYER_IDS.filter((id) => layerChanged(settings, profile, id));

/** A profile of the settings as they are: the layers chosen (all four by default), each as its differences from the defaults. */
export function profileOf(settings, name, { layers = LAYER_IDS, about = "", id, source = "yours" } = {}) {
  return sanitizeProfile({
    id: id ?? slug(name), name, about, source,
    layers: Object.fromEntries(layers.map((l) => [l, layerOf(settings, l)])),
  });
}

/** A profile as a file's text (.consort-profile.json). */
export const profileFile = (p) => `${JSON.stringify(p, null, 2)}\n`;

/** A profile read from a file's text: the profile, or an error in words. */
export function readProfile(text) {
  let x;
  try { x = JSON.parse(text); } catch { return { error: "it isn't JSON" }; }
  const p = sanitizeProfile(x);
  return p ? { profile: p } : { error: "it isn't a Consort profile (a name, and layers: harmony, section, texture or feel)" };
}

/** The person's profiles over the built-ins: one list, by id, the person's own winning a clash with each other (never a built-in's id). */
export function mergeProfiles(base, over) {
  const byId = new Map(base.map((p) => [p.id, p]));
  for (const p of over ?? []) {
    const q = sanitizeProfile(p);
    if (q && !BUILT_IN.some((b) => b.id === q.id)) byId.set(q.id, { ...q, source: q.source === "built in" ? "yours" : q.source });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A setup of before (settings and the page's choices beside them) as a profile with all four layers. */
export function setupToProfile(su) {
  const s = sanitizeSettings(su?.settings, su);
  return profileOf(s, String(su?.name ?? "A setup"), { about: "Was a setup.", source: "setup" });
}

// ── The person's profiles, kept on this device ──
const PROFILES = "consort.profiles", MIGRATED = "consort.setups-migrated";

/** The person's profiles; the first time, their setups become profiles (the setups stay stored, unread after). */
export function loadProfiles() {
  let list = [];
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILES) ?? "[]");
    list = Array.isArray(raw) ? raw.map(sanitizeProfile).filter(Boolean) : [];
    if (localStorage.getItem(MIGRATED) !== "1") {
      list = mergeProfiles(loadSetups().map(setupToProfile).filter(Boolean), list);
      localStorage.setItem(PROFILES, JSON.stringify(list));
      localStorage.setItem(MIGRATED, "1");
    }
  } catch { /* storage blocked: the built-ins only */ }
  return list;
}

export function saveProfiles(list) {
  try { localStorage.setItem(PROFILES, JSON.stringify(list)); } catch { /* storage blocked: they last this visit */ }
}

export { LAYERS };
