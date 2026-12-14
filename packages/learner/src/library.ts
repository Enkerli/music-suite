/**
 * What Learner saves, as suite library items (docs/LIBRARY_SPEC.md). Three
 * things, in the library's own words:
 *
 * - a **model** (kind `style-model`, format `enkerli.learner`): what Learner
 *   learned of a way of playing, bar cells and how they follow each other;
 * - a **GloriArp style** (kind `style-model`, format `gloriarp-style-model`):
 *   the same model folded into GloriArp's one-bar, per-slot statistics;
 * - a **take** (kind `clip`, format `learner-take`): notes Learner played
 *   from a model (or the bars it heard, played again) over some chords.
 *
 * Every save in the plugin writes one of these to the shared folder, so the
 * rest of the suite can find it there.
 *
 * A model you keep gets a name, and the name travels with it: the plugin
 * suggests one from the mode and the time ("Comping 2026-12-12 08:54"), you
 * can type your own, and saving never replaces a model that already has that
 * name. In the library a model is a `style-model` item: the envelope says
 * what it is, who made it and when, and carries facets to find it by (mode,
 * meter, chords, bars); the model itself rides along verbatim as the payload,
 * as the spec asks (adoption means wrapping, not migrating).
 *
 * Models stay local (INTENT D7): the item's license is NOASSERTION and it
 * carries `localOnly: true`, so nothing downstream mistakes it for something
 * to share.
 *
 * Reading accepts both shapes: a library item, or a bare model as Learner
 * saved it before items existed.
 */
import { newId, nowIso, validateEnvelope, type LibraryItem } from "@enkerli/library";
import type { StyleModel } from "@enkerli/accompaniment";
import { MODEL_KIND, MODEL_V, parseModel, type LearnerModel } from "./model.js";
import type { Mode } from "./types.js";

export const MODEL_FORMAT = MODEL_KIND;
/** A GloriArp StyleModel, verbatim, as the payload of a `style-model` item. */
export const STYLE_FORMAT = "gloriarp-style-model";
/** A take Learner played, as the payload of a `clip` item. */
export const TAKE_FORMAT = "learner-take";
export const TAKE_V = 1;

const MODE_NAMES: Record<Mode, string> = { comping: "Comping", bass: "Bass", melody: "Melody", drums: "Drums" };

const pad = (n: number): string => String(n).padStart(2, "0");

/** A name from the mode and the local time, to the minute: "Comping 2026-12-12 08:54". */
export function defaultModelName(mode: Mode, at: Date = new Date()): string {
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return `${MODE_NAMES[mode] ?? mode} ${day} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** A file-safe form of a name: lower case, letters and digits joined by hyphens. */
export function slugify(name: string): string {
  const s = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/ø/g, "o")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s.slice(0, 60) || "model";
}

/**
 * `name`, or `name 2`, `name 3`… : the first that no model in `taken` has
 * already (compared without regard to case or spacing at the ends).
 */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const base = name.trim() || "Model";
  const used = new Set([...taken].map((t) => t.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const n = `${base} ${i}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

export interface WrapModelOptions {
  name: string;
  id?: string;
  savedAt?: string;
  generatorVersion?: string;
}

/** A model as a `style-model` library item, named `name`. */
export function wrapLearnerModel(model: LearnerModel, opts: WrapModelOptions): LibraryItem {
  const name = opts.name.trim() || "Model";
  const chords = [...new Set(model.sources.map((s) => s.chords).filter(Boolean))].join(" · ");
  const bars = model.sources.reduce((n, s) => n + (s.bars || 0), 0);
  const item: LibraryItem = {
    envelope: "enkerli-library-item",
    envelopeVersion: 1,
    id: opts.id ?? newId(),
    kind: "style-model",
    format: MODEL_FORMAT,
    formatVersion: MODEL_V,
    title: name,
    app: "gloriarp",
    savedAt: opts.savedAt ?? nowIso(),
    provenance: {
      license: "NOASSERTION",
      generator: { app: "gloriarp", ...(opts.generatorVersion ? { version: opts.generatorVersion } : {}) },
    },
    facets: {
      mode: model.mode,
      meter: `${model.meter.numerator}/${model.meter.denominator}`,
      bars,
      cells: model.cells.length,
      ...(chords ? { chords } : {}),
      localOnly: true,
    },
    tags: [model.mode, "local-only"],
    payload: { ...model, id: slugify(name) } as unknown as Record<string, unknown>,
  };
  return item;
}

export interface ReadModel {
  model: LearnerModel;
  /** The item's title, or for a bare model its id. */
  name: string;
  /** The library item it came from, when it came from one. */
  item?: LibraryItem;
}

/** A model from a library item (or a bare model), checked. */
export function unwrapLearnerModel(x: unknown): ReadModel {
  if (x && typeof x === "object" && (x as { envelope?: unknown }).envelope === "enkerli-library-item") {
    const v = validateEnvelope(x);
    if (!v.ok) throw new Error(`not a valid library item: ${v.errors[0]}`);
    const item = x as LibraryItem;
    if (item.kind !== "style-model" || item.format !== MODEL_FORMAT) {
      throw new Error(`this library item is a ${item.kind} (${item.format}), not a GloriArp model`);
    }
    if (!item.payload) throw new Error("this library item keeps its model in another file, which GloriArp can't follow yet");
    return { model: parseModel(JSON.stringify(item.payload)), name: item.title, item };
  }
  const model = parseModel(JSON.stringify(x));
  return { model, name: model.id };
}

/** A saved file's text: a library item or a bare model. */
export function readModelText(text: string): ReadModel {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error("not JSON"); }
  return unwrapLearnerModel(parsed);
}

/** What a library listing says about an item: enough to tell two items apart on screen. */
export interface ListedItem {
  kind?: string;
  format?: string;
  title: string;
  savedAt: string;
  facets?: Record<string, unknown>;
}

/**
 * The listing with repeats folded together: items that would look the same on
 * screen (same kind, format and title, and the same role, bars and chords)
 * show once, as the newest of them, with `copies` saying how many there are.
 *
 * Why: one file per item, never replaced, means the same style kept twice
 * (from GloriArp and again from MIDIcurator, or copied in from an earlier
 * folder under another name) is two files. On the iPad that showed every
 * GloriArp style twice in both apps' lists, with nothing to choose between
 * them. Nothing is deleted here; the files stay, and only the lists fold.
 * Order is kept: each group stands where its newest item stood.
 */
export function distinctItems<T extends ListedItem>(items: readonly T[]): (T & { copies: number })[] {
  const keyOf = (e: T) => {
    const f = e.facets ?? {};
    return JSON.stringify([e.kind ?? "", e.format ?? "", e.title.trim(), f.role ?? f.mode ?? "", f.bars ?? "", f.chords ?? ""]);
  };
  const groups = new Map<string, { best: T; copies: number }>();
  for (const e of items) {
    const k = keyOf(e);
    const g = groups.get(k);
    if (!g) groups.set(k, { best: e, copies: 1 });
    else {
      g.copies += 1;
      if (e.savedAt > g.best.savedAt) g.best = e;
    }
  }
  const seen = new Set<string>();
  const out: (T & { copies: number })[] = [];
  for (const e of items) {
    const k = keyOf(e);
    const g = groups.get(k)!;
    if (seen.has(k) || g.best !== e) continue;
    seen.add(k);
    out.push({ ...e, copies: g.copies });
  }
  return out;
}

/** The file an item is kept in: its name, then the start of its id so two of one name never clash. */
export function itemFileName(item: LibraryItem): string {
  return `${slugify(item.title)}-${item.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8)}.json`;
}

/** True when a library item is a Learner model (what the plugin lists). */
export function isLearnerItem(x: unknown): x is LibraryItem {
  const i = x as LibraryItem | null;
  return !!i && typeof i === "object" && i.envelope === "enkerli-library-item"
    && i.kind === "style-model" && i.format === MODEL_FORMAT;
}

export function serializeItem(item: LibraryItem): string {
  return JSON.stringify(item, null, 1);
}

// ── GloriArp styles ─────────────────────────────────────────────────────────

export interface WrapStyleOptions {
  name: string;
  id?: string;
  savedAt?: string;
  /** The library id of the Learner model it was made from, when that is saved. */
  fromModel?: string;
  generatorVersion?: string;
  /** Which piece made it: GloriArp (the default) or MIDIcurator, which learns styles from clips. */
  app?: "gloriarp" | "midicurator";
}

/** A GloriArp style as a `style-model` item; the StyleModel rides verbatim. */
export function wrapGloriArpStyle(style: StyleModel, opts: WrapStyleOptions): LibraryItem {
  return {
    envelope: "enkerli-library-item",
    envelopeVersion: 1,
    id: opts.id ?? newId(),
    kind: "style-model",
    format: STYLE_FORMAT,
    formatVersion: style.v,
    title: opts.name.trim() || "Style",
    app: opts.app ?? "gloriarp",
    savedAt: opts.savedAt ?? nowIso(),
    provenance: {
      license: "NOASSERTION",
      generator: { app: opts.app ?? "gloriarp", ...(opts.generatorVersion ? { version: opts.generatorVersion } : {}) },
      ...(opts.fromModel ? { derivedFrom: [{ id: opts.fromModel, role: "model" }] } : {}),
    },
    facets: {
      role: style.role,
      chord: style.frame.symbol,
      meter: `${style.meter.numerator}/${style.meter.denominator}`,
      bars: style.takes,
      localOnly: true,
    },
    tags: [style.role, "gloriarp", "local-only"],
    payload: { ...style } as unknown as Record<string, unknown>,
  };
}

// ── Takes ───────────────────────────────────────────────────────────────────

/** Where a take came from: the model, the bars just heard, or a GloriArp style. */
export type TakeSource = "learned" | "replay" | "style";

/** A take as the plugin keeps it: notes in ticks, and how it was made. */
export interface LearnerTake {
  mode: Mode;
  source: TakeSource;
  notes: Array<{ pitch: number; start: number; dur: number; vel: number }>;
  ticksPerBeat: number;
  bars: number;
  meter: { numerator: number; denominator: number };
  bpm: number;
  /** The chords it was played over, bar notation. */
  chords: string;
  seed: number;
  rounds?: number;
  variation?: number;
  wander?: number;
  /** GloriArp's shaping, on a replay or a style take, when set (shaping.ts). */
  pocket?: number;
  rhythm?: string;
  gate?: string;
  slide?: number;
  /** The same notes as a standard MIDI file, base64, for apps that read SMF. */
  smf?: string;
}

const SOURCE_WORD: Record<TakeSource, string> = { learned: "take", replay: "replay", style: "take" };

/**
 * A name for a take that no take in `taken` has: the model's name, then
 * "take" (or "replay" for the bars heard played again) and the first free
 * number: "Funkastic take 1", "Funkastic take 2"…
 */
export function nextTakeName(modelName: string, taken: Iterable<string>, source: TakeSource = "learned"): string {
  const base = `${modelName.trim() || "GloriArp"} ${SOURCE_WORD[source]}`;
  const used = new Set([...taken].map((t) => t.trim().toLowerCase()));
  for (let i = 1; ; i++) {
    const n = `${base} ${i}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

export interface WrapTakeOptions {
  name: string;
  id?: string;
  savedAt?: string;
  /** The library id of the model it was played from, when that is saved. */
  fromModel?: string;
  generatorVersion?: string;
}

/** A take as a `clip` item, with what made it in its provenance and facets. */
export function wrapLearnerTake(take: LearnerTake, opts: WrapTakeOptions): LibraryItem {
  const name = opts.name.trim() || "Take";
  return {
    envelope: "enkerli-library-item",
    envelopeVersion: 1,
    id: opts.id ?? newId(),
    kind: "clip",
    format: TAKE_FORMAT,
    formatVersion: TAKE_V,
    title: name,
    app: "gloriarp",
    savedAt: opts.savedAt ?? nowIso(),
    provenance: {
      license: "NOASSERTION",
      generator: { app: "gloriarp", ...(opts.generatorVersion ? { version: opts.generatorVersion } : {}) },
      ...(opts.fromModel ? { derivedFrom: [{ id: opts.fromModel, role: "model" }] } : {}),
    },
    facets: {
      mode: take.mode,
      source: take.source,
      bars: take.bars,
      meter: `${take.meter.numerator}/${take.meter.denominator}`,
      bpm: take.bpm,
      seed: take.seed,
      ...(take.chords ? { chords: take.chords } : {}),
      localOnly: true,
    },
    tags: [take.mode, "take", "local-only"],
    payload: { name, ...take } as unknown as Record<string, unknown>,
  };
}

/** What a library item Learner wrote is, in the plugin's words; null for anything else. */
export function learnerSaveKind(x: { kind?: string; format?: string } | null | undefined): "model" | "style" | "take" | null {
  if (!x) return null;
  if (x.kind === "style-model" && x.format === MODEL_FORMAT) return "model";
  if (x.kind === "style-model" && x.format === STYLE_FORMAT) return "style";
  if (x.kind === "clip" && x.format === TAKE_FORMAT) return "take";
  return null;
}
