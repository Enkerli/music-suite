/**
 * The engine contract (Consort Next refactor brief §5): the one API the page,
 * the CLI and the plugin call. Everything in and out is plain JSON, so it
 * crosses a Worker, a process or a QuickJS boundary unchanged.
 *
 * Schema 1 is stage E0: the two engines Consort already has (block voicing
 * and counterlines), behind one request shape. Recipes (ARL) arrive in E1;
 * until then a request carrying one is answered `unsupportedRule`, never
 * half-honoured.
 *
 * Channel conventions: every channel here is 0–15 (the engine's Part.channel).
 * The page's clips use 1–16; convert in the page, not here.
 */

import type { Part } from "@enkerli/arrange";

export const SCHEMA_VERSION = 1 as const;
export const ENGINE_VERSION = "0.0.1-e0";

/** A note as the engine reads and writes it: integer ticks, MIDI pitch. */
export interface EngineNote {
  startTick: number;
  durationTicks: number;
  pitch: number;
  velocity?: number;
}

/** The harmony: lead-sheet bar text, as the page and lead-sheet files carry it. */
export interface LeadsheetHarmony {
  kind: "leadsheet";
  /** "Cm7 | F7 | Bbmaj7 Gm7": bars separated by |, chords in a bar split it evenly. */
  text: string;
  tonic?: string;
  mode?: "major" | "minor";
  beatsPerBar?: number;
}

export interface Material {
  ticksPerBeat: number;
  /** The lead line, fixed: the engine never changes these notes. */
  melody: EngineNote[];
  harmony: LeadsheetHarmony;
}

/** Block voicing: a section voices the melody chord by chord (sax soli, SATB, barbershop). */
export interface BlockTexture {
  kind: "block";
  /** The ensemble. Channels 0–15. */
  parts: Part[];
  /** Passed to @enkerli/arrange as is (style, voicings allowed, …). */
  candidates?: Record<string, unknown>;
  weights?: Record<string, number>;
  fitLead?: boolean;
  anticipation?: boolean;
}

/** Independent lines against the melody. */
export interface CounterTexture {
  kind: "counter";
  lines: { name?: string; position?: "below" | "above"; range?: [number, number]; channel?: number }[];
  /** Slot length in beats: 1, 0.5 or 1/3. */
  grid?: number;
  beam?: number;
  weights?: Record<string, number>;
}

export interface Budget {
  /** Stop after this long and answer searchExhausted (checked between versions in E0). */
  maxMillis?: number;
}

export interface EngineRequest {
  schemaVersion: typeof SCHEMA_VERSION;
  material: Material;
  texture: BlockTexture | CounterTexture;
  /** E1+: an Arranging Recipe Language document. E0 answers unsupportedRule. */
  recipe?: unknown;
  seed: number;
  versions: number;
  budget?: Budget;
}

export type Status = "ok" | "invalidInput" | "unsupportedRule" | "provenInfeasible" | "searchExhausted" | "cancelled";

export interface Diagnostic {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  /** JSON path into the request, when the problem is there ("material.melody[3].pitch"). */
  path?: string;
}

export interface EnginePart {
  id: string;
  name: string;
  channel: number;
  notes: EngineNote[];
}

export interface EngineVersion {
  index: number;
  /** What this version leans toward, in words. */
  lean: string;
  parts: EnginePart[];
  cost: number;
  features: Record<string, number>;
}

export interface EngineResult {
  schemaVersion: typeof SCHEMA_VERSION;
  status: Status;
  versions: EngineVersion[];
  diagnostics: Diagnostic[];
  engine: { name: "consort-engine"; version: string; kernel: "arrange" | "counterpoint" | null };
  /** FNV-1a of the canonical request: same hash, same request. */
  requestHash: string;
}

/** Cooperative hooks. Not part of the JSON; optional in every runtime. */
export interface RunHooks {
  /** Polled between units of work; true stops with status "cancelled". */
  shouldCancel?: () => boolean;
  /** A clock for the budget, injected so the engine itself reads no clock (determinism, brief §5.3). */
  now?: () => number;
}
