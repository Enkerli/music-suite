/**
 * Learner models as suite library items (docs/LIBRARY_SPEC.md).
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
import { MODEL_KIND, MODEL_V, parseModel, type LearnerModel } from "./model.js";
import type { Mode } from "./types.js";

export const MODEL_FORMAT = MODEL_KIND;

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
    app: "learner",
    savedAt: opts.savedAt ?? nowIso(),
    provenance: {
      license: "NOASSERTION",
      generator: { app: "learner", ...(opts.generatorVersion ? { version: opts.generatorVersion } : {}) },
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
      throw new Error(`this library item is a ${item.kind} (${item.format}), not a Learner model`);
    }
    if (!item.payload) throw new Error("this library item keeps its model in another file, which Learner can't follow yet");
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
