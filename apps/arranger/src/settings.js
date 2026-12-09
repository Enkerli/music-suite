/**
 * Settings the engines already take (docs/ARRANGE.md, docs/HARMONIZE.md),
 * named setups to reuse them, and the names files are saved under.
 *
 * A setup is the settings plus the page's choices that shape a result (the
 * section, busier lines, chords under it, tuning, harmony style). Setups are
 * kept on the device (like tastes) and in the plugin's session.
 */
import { SECTIONS, DEFAULT_PERFORM, DEFAULT_VIBRATO, ROLE_MODES, sanitizeRoles, SPICE_IDS, COLOUR_IDS } from "@enkerli/arrange";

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
  versions: 3,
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
    plain: "auto",        // harmony in the voices: "plain" (triads stay triads, parts hold under passing notes),
                          // "jazz" (added 6ths and 9ths, tensions, approaches), "auto" (plain for ABC tunes)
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
  degrees: true,          // under each grid: every note's degree over its chord, and its non-chord-tone kind
  voiceLeading: false,    // on each grid: each part's move at every chord change (packages/arrange/src/voiceleading.ts)
  roles: {},              // { [sectionId]: { [partId]: role } }: what a part does with its notes (voiced when absent)
  roleScale: "key",       // the scale diatonic roles move in: "key" (the chords' major or minor) or a mode on the tonic
  // The shape controls (docs/ARRANGING_SPEC.md §2.5): tension (0.5 = as the taste has it), and space,
  // independence from the melody's motion and holds (0 = off). Sections and quartets; not counterlines.
  shape: { tension: 0.5, space: 0, independence: 0, holds: 0 },
  chordColours: [],       // the chord colours on, step 1 (packages/arrange/src/colours.ts): they choose chords
  spices: [],             // the spices on (packages/arrange/src/spices.ts, docs/SPICES.md): soli sections only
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
export function sanitizeSettings(s) {
  const d = clone(DEFAULT_SETTINGS);
  if (!s || typeof s !== "object") return d;
  const m = s.melody ?? {}, v = s.voicing ?? {}, c = s.counter ?? {}, p = s.perform ?? {}, vib = p.vibrato ?? {};
  const sv = s.synthv ?? {};
  const dp = d.perform, dv = dp.vibrato;
  const low = num(m.low, 36, 96, d.melody.low), high = num(m.high, 36, 96, d.melody.high);
  return {
    versions: Math.round(num(s.versions, 2, 6, d.versions)),
    degrees: s.degrees !== false,
    voiceLeading: s.voiceLeading === true,
    roles: sanitizeRoles(s.roles),
    mutes: sanitizeMutes(s.mutes),
    shape: {
      tension: num(s.shape?.tension, 0, 1, 0.5), space: num(s.shape?.space, 0, 1, 0),
      independence: num(s.shape?.independence, 0, 1, 0), holds: num(s.shape?.holds, 0, 1, 0),
    },
    chordColours: Array.isArray(s.chordColours) ? COLOUR_IDS.filter((id) => s.chordColours.includes(id)) : [],
    spices: Array.isArray(s.spices) ? SPICE_IDS.filter((id) => s.spices.includes(id)) : [],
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
      plain: ["auto", "plain", "jazz"].includes(v.plain) ? v.plain : "auto",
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

/** The engines' candidate options from the settings, for a section of a style. */
/** Whether the voices keep to plain harmony: chosen, or "auto" and the tune came from ABC (docs/ARRANGING_SPEC.md §3.4). */
export function plainHarmony(v, fromAbc = false) {
  return v.plain === "plain" || (v.plain !== "jazz" && fromAbc);
}

export function candidateOptions(v, style, fromAbc = false) {
  return {
    ...(plainHarmony(v, fromAbc) && { plain: true }),
    ...(v.exclude.length && { exclude: v.exclude }),
    ...(v.minHz !== 30 && { minHz: v.minHz }),
    ...(v.quartalDiatonic && { quartalDiatonic: true }),
    ...(v.ring !== "auto" ? { ring: v.ring === "on" } : style === "barbershop" ? { ring: true } : {}),
  };
}

// ── Named setups, kept on this device ──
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
