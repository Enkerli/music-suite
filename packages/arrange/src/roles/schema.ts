/**
 * Roles as data (docs/ROLES.md): what one part does with the harmony and the lead,
 * as a JSON object: when it sounds (rhythm), how long each note lasts (duration),
 * which pitches it takes (pitch). Validation rejects unknown fields and kinds with
 * the field's path, never ignoring them (docs/CONSORT_NEXT_BRIEF.md §5).
 */

import { FEELS, type FeelId } from "../perform.js";

export const ROLE_SCHEMA_VERSION = 1;

export type RoleRhythm =
  | { kind: "voiced" }
  | { kind: "changes" }
  | { kind: "lead" }
  | { kind: "beats"; every?: number; swing?: number }
  | { kind: "answer"; swing?: number; push?: boolean }
  | { kind: "pattern"; upi: string; cycleBeats: number; phase?: number; reset?: "bar" | "none" };

export type RoleDuration =
  | { kind: "gate"; fraction: number }
  | { kind: "beats"; beats: number }
  | { kind: "untilNext" }
  | { kind: "untilChord" }
  | { kind: "hold" };

export type RolePitch =
  | { kind: "voiced" }
  | { kind: "degrees"; cycle: string[] }
  | { kind: "walk"; approach?: "chromatic" | "scale" | "dominant"; tones?: string[] }
  | { kind: "parallel"; interval: number; scale?: "diatonic" | "chromatic" }
  | { kind: "pcs"; mask: number; relative?: "chord" | "tonic" | "absolute" };

export interface RoleSpec {
  schemaVersion: number;
  id: string;
  name: string;
  about?: string;
  /** Where it comes from: a practice, a recording, a person. */
  source?: string;
  rhythm: RoleRhythm;
  duration: RoleDuration;
  pitch: RolePitch;
  register?: "comfortable" | "range";
  /** How it is played when picked: a feel from FEELS (perform.ts), e.g. "turlutte". */
  feel?: FeelId;
}

/** Chord degrees a role may name: R, 3, 5 and 7 are the chord's own (a minor chord's 3 is its ♭3). */
export const DEGREES = ["R", "♭2", "2", "9", "♭3", "3", "4", "11", "♯11", "♭5", "5", "♯5", "♭6", "6", "13", "♭7", "7", "8"] as const;

export interface RoleError { path: string; message: string }

type Fields = Record<string, (v: unknown, path: string, errs: RoleError[]) => void>;

const num = (lo: number, hi: number, int = false) => (v: unknown, path: string, errs: RoleError[]) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v)))
    errs.push({ path, message: `a ${int ? "whole " : ""}number from ${lo} to ${hi}` });
};
const str = (v: unknown, path: string, errs: RoleError[]) => {
  if (typeof v !== "string" || !v.trim()) errs.push({ path, message: "a non-empty string" });
};
const bool = (v: unknown, path: string, errs: RoleError[]) => {
  if (typeof v !== "boolean") errs.push({ path, message: "true or false" });
};
const oneOf = (...xs: string[]) => (v: unknown, path: string, errs: RoleError[]) => {
  if (!xs.includes(v as string)) errs.push({ path, message: `one of ${xs.join(", ")}` });
};
const degreeList = (min: number) => (v: unknown, path: string, errs: RoleError[]) => {
  if (!Array.isArray(v) || v.length < min) { errs.push({ path, message: `a list of at least ${min} degree${min > 1 ? "s" : ""}` }); return; }
  v.forEach((d, i) => { if (!(DEGREES as readonly string[]).includes(d)) errs.push({ path: `${path}[${i}]`, message: `a degree: ${DEGREES.join(" ")}` }); });
};

/** Checks one object against its kind's fields: required ones present, unknown ones reported. */
function checkKind(x: unknown, path: string, kinds: Record<string, { required: Fields; optional?: Fields }>, errs: RoleError[]): void {
  if (!x || typeof x !== "object" || Array.isArray(x)) { errs.push({ path, message: "an object with a kind" }); return; }
  const o = x as Record<string, unknown>;
  const k = kinds[o.kind as string];
  if (!k) { errs.push({ path: `${path}.kind`, message: `one of ${Object.keys(kinds).join(", ")}` }); return; }
  for (const [f, check] of Object.entries(k.required)) {
    if (!(f in o)) errs.push({ path: `${path}.${f}`, message: "required" });
    else check(o[f], `${path}.${f}`, errs);
  }
  for (const [f, v] of Object.entries(o)) {
    if (f === "kind" || f in k.required) continue;
    const check = k.optional?.[f];
    if (!check) errs.push({ path: `${path}.${f}`, message: `unknown field for kind "${String(o.kind)}"` });
    else check(v, `${path}.${f}`, errs);
  }
}

const RHYTHMS = {
  voiced: { required: {} },
  changes: { required: {} },
  lead: { required: {} },
  beats: { required: {}, optional: { every: num(0.25, 8), swing: num(0.5, 0.8) } },
  answer: { required: {}, optional: { swing: num(0.5, 0.8), push: bool } },
  pattern: { required: { upi: str, cycleBeats: num(0.25, 32) }, optional: { phase: num(0, 255, true), reset: oneOf("bar", "none") } },
};
const DURATIONS = {
  gate: { required: { fraction: num(0.05, 1) } },
  beats: { required: { beats: num(0.0625, 32) } },
  untilNext: { required: {} },
  untilChord: { required: {} },
  hold: { required: {} },
};
const PITCHES = {
  voiced: { required: {} },
  degrees: { required: { cycle: degreeList(1) } },
  walk: { required: {}, optional: { approach: oneOf("chromatic", "scale", "dominant"), tones: degreeList(1) } },
  parallel: { required: { interval: num(-24, 24, true) }, optional: { scale: oneOf("diatonic", "chromatic") } },
  pcs: { required: { mask: num(1, 4095, true) }, optional: { relative: oneOf("chord", "tonic", "absolute") } },
};

const TOP: Fields = {
  schemaVersion: num(1, ROLE_SCHEMA_VERSION, true),
  id: (v, p, e) => { str(v, p, e); if (typeof v === "string" && !/^[a-z0-9][a-z0-9-]*$/.test(v)) e.push({ path: p, message: "lowercase letters, digits and dashes" }); },
  name: str,
  rhythm: (v, p, e) => checkKind(v, p, RHYTHMS, e),
  duration: (v, p, e) => checkKind(v, p, DURATIONS, e),
  pitch: (v, p, e) => checkKind(v, p, PITCHES, e),
};
const TOP_OPTIONAL: Fields = { about: str, source: str, register: oneOf("comfortable", "range"), feel: oneOf(...Object.keys(FEELS)) };

/** A role from anything (a file, a host, an agent): the spec, or every problem with its path. */
export function validateRole(x: unknown, parse?: (upi: string) => { ok: boolean; steps: number[]; error?: string }):
  { ok: true; role: RoleSpec } | { ok: false; errors: RoleError[] } {
  const errs: RoleError[] = [];
  if (!x || typeof x !== "object" || Array.isArray(x)) return { ok: false, errors: [{ path: "$", message: "a role object" }] };
  const o = x as Record<string, unknown>;
  for (const [f, check] of Object.entries(TOP)) {
    if (!(f in o)) errs.push({ path: `$.${f}`, message: "required" });
    else check(o[f], `$.${f}`, errs);
  }
  for (const [f, v] of Object.entries(o)) {
    if (f in TOP) continue;
    const check = TOP_OPTIONAL[f];
    if (!check) errs.push({ path: `$.${f}`, message: "unknown field" });
    else check(v, `$.${f}`, errs);
  }
  // A UPI pattern must parse and have an onset.
  const r = o.rhythm as Record<string, unknown> | undefined;
  if (parse && r?.kind === "pattern" && typeof r.upi === "string") {
    const u = parse(r.upi);
    if (!u.ok) errs.push({ path: "$.rhythm.upi", message: `not UPI: ${u.error ?? "unreadable"}` });
    else if (!u.steps.some((s) => s)) errs.push({ path: "$.rhythm.upi", message: "a pattern with at least one onset" });
  }
  return errs.length ? { ok: false, errors: errs } : { ok: true, role: x as RoleSpec };
}
