/**
 * Settings the engines already take (docs/ARRANGE.md, docs/HARMONIZE.md), the
 * person's preferences, and the names files are saved under.
 *
 * Settings are the session's (docs/CONSORT_DESIGN_ANSWERS.md §10): how this
 * piece is made, layer by layer (layers.js), kept with the plugin's session.
 * Preferences are the person's (versions per batch, degrees, voice leading),
 * kept on the device only. The setups of earlier versions become profiles
 * (profiles.js); loadSetups stays to read them once.
 */
import { SECTIONS, DEFAULT_PERFORM, DEFAULT_VIBRATO, ROLE_MODES, sanitizeRoles, SPICE_IDS, COLOUR_IDS, colourAmounts, spiceAmounts, tensionPlain } from "@enkerli/arrange";
import { TUNINGS } from "./audio.js";

/** What the Section layer can be: a section to voice the melody for, or lines written against it. */
export const SECTION_IDS = ["sax-soli", "barbershop", "satb", "counter-below", "counter-above", "counter-two", "counter-custom"];
/** The harmonic languages (packages/harmonize, docs/CONSORT_DESIGN_ANSWERS.md §3.1). */
export const LANGUAGES = {
  plain: "plain: trad chords, I IV V, ii, vi, no added notes",
  modal: "modal trad: the tune's own mode, its triads only, the double tonic",
  functional: "functional: the corpus's chords and moves",
  contemporary: "contemporary: colour chords, Lydian, roots moving freely",
};
/** How the parts spell chords: as tension says (triads in the consonant zone), or always one way. */
export const SPELLINGS = { follow: "follow tension", triads: "always triads", rich: "always rich (6ths, 9ths, approaches)" };

/** Techniques each kind of section can use, with what they are on the page. */
export const TECHNIQUE_CHOICES = {
  soli: [
    ["close", "close"], ["drop2", "drop 2"], ["drop3", "drop 3"], ["drop24", "drop 2 & 4"], ["five", "five-note"],
    ["spread", "spread"], ["quartal", "fourths"], ["four", "four-note (one resting)"], ["trio", "three-note"], ["unison", "unison"],
    ["approach-chromatic", "chromatic approach"], ["approach-diatonic", "diatonic approach"],
    ["approach-dominant", "dominant approach"], ["approach-diminished", "diminished approach"],
  ],
  barbershop: [["bb-root", "root in the bass"], ["bb-fifth", "fifth in the bass"], ["bb-dominant", "barbershop seventh"]],
  satb: [["satb-root", "root position"], ["satb-inv1", "first inversion"], ["satb-inv2", "second inversion"], ["satb-inv3", "third inversion"]],
};

export const RHYTHM_CHOICES = { figures: "figures: triplets, dotted, syncopations", eighths: "straight eighths" };

/** Swing presets, as long-short ratios. */
export const SWING_PRESETS = [[1, "straight"], [1.5, "1.5"], [2, "2:1"], [2.5, "2.5"], [3, "3:1"]];

export const FORM_CHOICES = { auto: "the taste chooses", aaba: "AABA", abab: "ABAB'", sentence: "sentence (a a' fragment cadence)", abac: "ABAC" };

export const DEFAULT_SETTINGS = Object.freeze({
  profile: "",            // the profile the layers were set from (profiles.js), "" for none
  language: "contemporary", // the Harmony layer's language: every chord the page makes (suggested or made up)
  section: "sax-soli",    // the Section layer: a section, or lines against the melody
  busy: false,            // lines: quarters (false), eighths (true) or "triplets"
  pad: true,              // the chords heard under it (and sent on the chord channel)
  chordChannel: 16,       // the suite's chord channel (SUITE_MAP §4): 16, or 1 (which the first part also uses)
  tuning: "equal",        // the Feel layer's tuning (audio.js TUNINGS)
  melody: { form: "auto", density: 3.5, chromatic: 0.25, low: 62, high: 79, rhythm: "figures", recordGrid: "sixteenths" },
  // How it is played (docs/CONSORT_EXPRESSION.md): on = "Played", off = "As written".
  perform: {
    on: true,
    swing: DEFAULT_PERFORM.swing, lilt: DEFAULT_PERFORM.lilt, drift: DEFAULT_PERFORM.drift, accents: DEFAULT_PERFORM.accents, jazzAccents: DEFAULT_PERFORM.jazzAccents,
    blend: DEFAULT_PERFORM.blend, timing: DEFAULT_PERFORM.timing, dynamics: DEFAULT_PERFORM.dynamics,
    vibrato: { ...DEFAULT_VIBRATO }, tremolo: DEFAULT_PERFORM.tremolo, scoop: DEFAULT_PERFORM.scoop,
    output: "section",      // plugin MIDI out: "section" (a channel per part) or "mpe" (a channel per note)
    bendRange: 0,           // 0: the usual for the output (2 for a section, 48 for MPE)
    take: 1,                // the humanizing's seed: another take, another seed
    singerTuning: true,     // a converted take's own tuning (its notes' detune) on the melody's bends
    asSung: false,          // a converted take's melody where it was sung, every part with it
  },
  voicing: {
    exclude: [],          // techniques left out
    minHz: 30,            // two notes closer than this many Hz crowd each other (theory's crowding)
    quartalDiatonic: false,
    spelling: "follow",   // how the parts spell chords: "follow" tension (triads, parts holding under passing notes,
                          // in the consonant zone), always "triads", or always "rich" (6ths, 9ths, approaches)
    ring: "auto",         // "auto" (barbershop only), "on", "off"
    fitLead: true,        // move the melody by octaves into the lead's range
    anticipation: true,   // a note just before a chord change takes the new chord
    smooth: 1,            // × the weights on motion and leaps under the lead
    comfort: 1,           // × the weight on leaving the comfortable ranges
    spacing: 1,           // × the weight on crowding low in the spectrum
  },
  ranges: {},             // { [sectionId]: { [partId]: [low, high] } }: comfortable ranges
  leaveOut: {},           // { [sectionId]: [partId, …] }: parts left out (saxes only)
  counter: { lines: [{ position: "above" }, { position: "below" }], beam: 96 },
  roles: {},              // { [sectionId]: { [partId]: role } }: what a part does with its notes (voiced when absent)
  roleScale: "key",       // the scale diatonic roles move in: "key" (the chords' major or minor) or a mode on the tonic
  // The shape controls (docs/ARRANGING_SPEC.md §2.5): tension (0.5 = as the taste has it), and space,
  // independence from the melody's motion and holds (0 = off). Sections and quartets; not counterlines.
  // planing: parts moved as blocks (spices.ts planingWeights), with the pedal, the Texture layer's Motion row.
  shape: { tension: 0.5, space: 0, independence: 0, holds: 0, planing: 0 },
  chordColours: {},       // { [colour]: amount 0-1 } (packages/arrange/src/colours.ts): they choose chords
  spices: {},             // { [spice]: amount 0-1 } (packages/arrange/src/spices.ts, docs/SPICES.md): soli sections only
  mutes: {},              // { [sectionId]: { [part name]: "mute" | "solo" } }: what is heard (no note changes)
  // Synthesizer V projects (.svp): the voice database every part sings with, and any part's own (by part name).
  synthv: { voice: "Choir Voices #1", parts: {} },
});

const clone = (o) => JSON.parse(JSON.stringify(o));
/** A voice database's name as typed: trimmed, at most 64 characters, "" if not a string. */
const voiceName = (v) => (typeof v === "string" ? v.trim().slice(0, 64) : "");
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);

/** Mutes and solos from anything: section ids to part names to "mute" or "solo"; anything else dropped. */
export function sanitizeMutes(m) {
  const out = {};
  if (!m || typeof m !== "object" || Array.isArray(m)) return out;
  for (const [sec, parts] of Object.entries(m)) {
    if (!parts || typeof parts !== "object" || Array.isArray(parts)) continue;
    const kept = {};
    for (const [name, st] of Object.entries(parts)) if (st === "mute" || st === "solo") kept[String(name).slice(0, 64)] = st;
    if (Object.keys(kept).length) out[String(sec).slice(0, 64)] = kept;
  }
  return out;
}

/** Whether a part is heard: with any part soloed, only the soloed ones; otherwise all but the muted. */
export function partHeard(name, states = {}) {
  const st = states[name];
  if (Object.values(states).includes("solo")) return st === "solo";
  return st !== "mute";
}

/** The notes that are heard: a note of a part (its `part` name) only if that part is heard. Notes with no part (a melody alone) always are. */
export function heardNotes(notes, states = {}) {
  if (!Object.keys(states).length) return notes;
  return notes.filter((n) => n.part === undefined || partHeard(n.part, states));
}

/** Settings from anything (a session, a file, an older version): defaults where missing or wrong. */
export function sanitizeSettings(s, legacy = null) {
  const d = clone(DEFAULT_SETTINGS);
  if (!s || typeof s !== "object") return d;
  const m = s.melody ?? {}, v = s.voicing ?? {}, c = s.counter ?? {}, p = s.perform ?? {}, vib = p.vibrato ?? {};
  const sv = s.synthv ?? {};
  const dp = d.perform, dv = dp.vibrato;
  const low = num(m.low, 36, 96, d.melody.low), high = num(m.high, 36, 96, d.melody.high);
  // Before the layers, the section, busier lines, chords under it, tuning and harmony style were the page's,
  // beside the settings (a setup or a session kept them there): `legacy` brings them in.
  const lg = legacy ?? {};
  const pick = (x, y) => (x !== undefined ? x : y);
  const section = pick(s.section, lg.sectionId), busy = pick(s.busy, lg.busy), pad = pick(s.pad, lg.withPad);
  const tuning = pick(s.tuning, lg.tuning), language = pick(s.language, lg.hStyle);
  // "Harmony in the parts" (auto, plain, jazz) is now a spelling override; auto follows tension.
  const spelling = v.spelling ?? { auto: "follow", plain: "triads", jazz: "rich" }[v.plain];
  return {
    profile: typeof s.profile === "string" ? s.profile.slice(0, 80) : "",
    language: LANGUAGES[language] ? language : d.language,
    section: SECTION_IDS.includes(section) ? section : d.section,
    busy: busy === "triplets" ? "triplets" : !!busy,
    pad: pad !== false,
    chordChannel: s.chordChannel === 1 ? 1 : 16,
    tuning: TUNINGS[tuning] ? tuning : d.tuning,
    roles: sanitizeRoles(s.roles),
    mutes: sanitizeMutes(s.mutes),
    shape: {
      tension: num(s.shape?.tension, 0, 1, 0.5), space: num(s.shape?.space, 0, 1, 0),
      independence: num(s.shape?.independence, 0, 1, 0), holds: num(s.shape?.holds, 0, 1, 0),
      planing: num(s.shape?.planing, 0, 1, 0),
    },
    // A list (before amounts) reads as everywhere.
    chordColours: colourAmounts(s.chordColours, COLOUR_IDS),
    spices: spiceAmounts(s.spices),
    roleScale: ROLE_MODES.includes(s.roleScale) && s.roleScale !== "major" && s.roleScale !== "minor" ? s.roleScale : "key",
    melody: {
      form: FORM_CHOICES[m.form] ? m.form : "auto",
      density: num(m.density, 1, 8, d.melody.density),
      chromatic: num(m.chromatic, 0, 1, d.melody.chromatic),
      low: Math.min(low, high - 7), high: Math.max(high, low + 7),
      rhythm: RHYTHM_CHOICES[m.rhythm] ? m.rhythm : d.melody.rhythm,
      recordGrid: ["eighths", "triplets"].includes(m.recordGrid) ? m.recordGrid : "sixteenths",
    },
    perform: {
      on: p.on !== false,
      swing: num(p.swing, 1, 3, dp.swing),
      lilt: num(p.lilt, 0, 1, dp.lilt), drift: num(p.drift, 0, 1, dp.drift),
      accents: num(p.accents, 0, 1, dp.accents), jazzAccents: num(p.jazzAccents, 0, 1, dp.jazzAccents),
      blend: num(p.blend, 0, 1, dp.blend), timing: num(p.timing, 0, 1, dp.timing), dynamics: num(p.dynamics, 0, 1, dp.dynamics),
      vibrato: {
        depth: num(vib.depth, 0, 60, dv.depth), rate: num(vib.rate, 2, 9, dv.rate),
        delay: num(vib.delay, 0, 2, dv.delay), grow: num(vib.grow, 0.05, 2, dv.grow), drift: num(vib.drift, 0, 1, dv.drift),
      },
      tremolo: num(p.tremolo, 0, 1, dp.tremolo), scoop: num(p.scoop, 0, 1, dp.scoop),
      output: p.output === "mpe" ? "mpe" : "section",
      bendRange: Math.round(num(p.bendRange, 0, 96, 0)),
      take: Math.round(num(p.take, 1, 1e6, 1)),
      singerTuning: p.singerTuning !== false, asSung: !!p.asSung,
    },
    voicing: {
      exclude: Array.isArray(v.exclude) ? v.exclude.filter((t) => typeof t === "string") : [],
      minHz: num(v.minHz, 5, 120, d.voicing.minHz),
      quartalDiatonic: !!v.quartalDiatonic,
      spelling: SPELLINGS[spelling] ? spelling : "follow",
      ring: ["auto", "on", "off"].includes(v.ring) ? v.ring : "auto",
      fitLead: v.fitLead !== false,
      anticipation: v.anticipation !== false,
      smooth: num(v.smooth, 0, 4, 1), comfort: num(v.comfort, 0, 4, 1), spacing: num(v.spacing, 0, 4, 1),
    },
    ranges: s.ranges && typeof s.ranges === "object" ? s.ranges : {},
    leaveOut: s.leaveOut && typeof s.leaveOut === "object" ? s.leaveOut : {},
    counter: {
      lines: Array.isArray(c.lines) && c.lines.length
        ? c.lines.slice(0, 3).map((l) => ({ position: l?.position === "above" ? "above" : "below" }))
        : d.counter.lines,
      beam: Math.round(num(c.beam, 16, 256, d.counter.beam)),
    },
    synthv: {
      voice: voiceName(sv.voice) || d.synthv.voice,
      parts: Object.fromEntries(Object.entries(sv.parts && typeof sv.parts === "object" ? sv.parts : {})
        .map(([k, x]) => [k, voiceName(x)]).filter(([, x]) => x)),
    },
  };
}

/** A section's parts with the settings' ranges and the parts left out (the lead always stays). */
export function sectionFor(id, settings) {
  const ranges = settings.ranges?.[id] ?? {};
  const out = new Set(settings.leaveOut?.[id] ?? []);
  return SECTIONS[id]
    .filter((p, i) => !out.has(p.id) || p.lead || (i === 0 && !SECTIONS[id].some((q) => q.lead)))
    .map((p) => {
      const r = ranges[p.id];
      if (!Array.isArray(r) || r.length !== 2) return p;
      const lo = Math.min(r[0], r[1]), hi = Math.max(r[0], r[1]);
      return { ...p, comfortable: [lo, hi], range: [Math.min(p.range[0], lo), Math.max(p.range[1], hi)] };
    });
}

/** The weights with the settings' emphases on top of a taste's. */
export function withEmphasis(w, v) {
  const out = { ...w };
  const scale = (k, f) => { if (out[k] !== undefined) out[k] *= f; };
  for (const k of ["motion", "leap", "innerLeap", "bassMotion"]) scale(k, v.smooth);
  scale("range", v.comfort);
  scale("crowd", v.spacing);
  return out;
}

/**
 * Whether the parts spell chords plainly (triads stay triads, parts hold under passing notes): in tension's
 * consonant zone, unless the spelling is set to one way (docs/CONSORT_DESIGN_ANSWERS.md §3.3).
 */
export function plainHarmony(v, tension = 0.5) {
  return v.spelling === "triads" || (v.spelling !== "rich" && tensionPlain(tension));
}

/** The engines' candidate options from the settings, for a section of a style, at a tension. */
export function candidateOptions(v, style, tension = 0.5) {
  return {
    ...(plainHarmony(v, tension) && { plain: true }),
    ...(v.exclude.length && { exclude: v.exclude }),
    ...(v.minHz !== 30 && { minHz: v.minHz }),
    ...(v.quartalDiatonic && { quartalDiatonic: true }),
    ...(v.ring !== "auto" ? { ring: v.ring === "on" } : style === "barbershop" ? { ring: true } : {}),
  };
}

// ── Preferences: the person's, on this device, never in a session (docs/CONSORT_DESIGN_ANSWERS.md §10) ──
export const DEFAULT_PREFERENCES = Object.freeze({
  versions: 3,            // versions in a batch
  degrees: true,          // under each grid: every note's degree over its chord, and its non-chord-tone kind
  voiceLeading: false,    // on each grid: each part's move at every chord change (packages/arrange/src/voiceleading.ts)
  keepChoices: true,      // plugin: each pick kept as a choice record in the suite library, on this computer (choices.js)
});

/** Preferences from anything: an older settings object carried them, so it is read too. */
export function sanitizePreferences(p) {
  const d = DEFAULT_PREFERENCES;
  if (!p || typeof p !== "object") return { ...d };
  return {
    versions: Math.round(num(p.versions, 2, 6, d.versions)),
    degrees: p.degrees !== false,
    voiceLeading: p.voiceLeading === true,
    keepChoices: p.keepChoices !== false,
  };
}

// ── Named setups (before profiles), kept on this device: read once, to become profiles ──
const SETUPS = "consort.setups";

export function loadSetups() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETUPS) ?? "[]");
    return Array.isArray(raw) ? raw.filter((s) => s && typeof s.name === "string") : [];
  } catch { return []; }
}

export function saveSetups(list) {
  try { localStorage.setItem(SETUPS, JSON.stringify(list)); } catch { /* storage blocked: they last this visit */ }
}

/** Two lists of setups as one, by name; `over` wins (a session's over the device's). */
export function mergeSetups(base, over) {
  const byName = new Map(base.map((s) => [s.name, s]));
  for (const s of over ?? []) if (s && typeof s.name === "string") byName.set(s.name, s);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ── File names ──
const pad2 = (n) => String(n).padStart(2, "0");

/** "2026-12-05 1432", local time: when a batch of versions was made. */
export function stampOf(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}

/** "Consort 2026-12-05 1432 - Five saxes v2 - Bb major, 132 bpm.mid": no characters a file system minds. */
export function fileName({ stamp, what, key, bpm, ext = "mid" }) {
  const bits = [`Consort ${stamp}`, what, [key, bpm ? `${Math.round(bpm)} bpm` : ""].filter(Boolean).join(", ")].filter(Boolean);
  return `${bits.join(" - ").replace(/[/\\:*?"<>|]/g, "-")}.${ext}`;
}

/**
 * A recorded time (ticks) on the written grid: sixteenths, or with "triplets" the nearer of a
 * sixteenth and a triplet eighth (ties go to the sixteenth). Swung eighths played in come out as
 * triplets that way: written swing, which "As written" plays straight-triplet; keep sixteenths and
 * the Swing setting to write them as eighths and play them swung.
 */
export function snapTick(tick, grid, tpb) {
  if (grid === "eighths") return Math.round(tick / (tpb / 2)) * (tpb / 2);
  const s = Math.round(tick / (tpb / 4)) * (tpb / 4);
  if (grid !== "triplets") return s;
  const t = Math.round(tick / (tpb / 3)) * (tpb / 3);
  return Math.abs(t - tick) < Math.abs(s - tick) ? t : s;
}

// ── What a change of settings did, in words (the undo buttons and the status line: UX test P1.4) ──
const SETTING_WORDS = {
  profile: "Profile", language: "Language", section: "Section", busy: "Busier lines", pad: "Chords under it", chordChannel: "Chord channel", tuning: "Tuning",
  "shape.tension": "Tension", "shape.space": "Rests", "shape.independence": "Move against the melody", "shape.holds": "Held notes",
  "shape.planing": "Planing", "voicing.smooth": "Smooth lines", "voicing.spelling": "Chord spelling", "perform.on": "Played",
  "perform.swing": "Swing", "perform.lilt": "Lilt",
};
const flat = (o, pre = "", out = {}) => {
  for (const [k, v] of Object.entries(o ?? {})) {
    const p = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flat(v, p, out); else out[p] = v;
  }
  return out;
};
const said = (v) => (v === undefined || v === false || v === "" ? "off" : v === true ? "on" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : Array.isArray(v) ? v.join(", ") || "none" : String(v));
const settingName = (p) => SETTING_WORDS[p]
  ?? (p.startsWith("chordColours.") ? `Colour ${p.slice(13)}` : p.startsWith("spices.") ? `Spice ${p.slice(7)}`
    : p.startsWith("mutes.") ? `Mute ${p.split(".").pop()}` : p.split(".").pop());
/**
 * What changes from settings `a` to `b`, in words: "Tension 0.20 → 0.60", "+ 2 more" when there are more.
 * A change of profile is said by the profiles' names, with the layers they set, never by their ids
 * (Consort experience review 2.2): `profileName(id)` gives a profile's name ("" is your own settings).
 */
export function settingsChange(a, b, { profileName } = {}) {
  const fa = flat(a), fb = flat(b);
  const keys = [...new Set([...Object.keys(fa), ...Object.keys(fb)])].filter((k) => JSON.stringify(fa[k]) !== JSON.stringify(fb[k]));
  if (!keys.length) return "nothing";
  if (profileName && keys.includes("profile")) {
    const name = (id) => (id ? profileName(id) ?? "a profile" : "your own settings");
    return `Profile ${name(fa.profile)} → ${name(fb.profile)}${keys.length > 1 ? ", with the layers it sets" : ""}`;
  }
  const first = keys.find((k) => SETTING_WORDS[k]) ?? keys[0];
  const one = `${settingName(first)} ${said(fa[first])} → ${said(fb[first])}`;
  return keys.length > 1 ? `${one} (+ ${keys.length - 1} more)` : one;
}
