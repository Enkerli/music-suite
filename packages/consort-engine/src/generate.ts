/**
 * generate(): stage E0 of the engine contract. Validates the request, runs
 * the existing kernel (@enkerli/arrange's arrangeVersions or counterVersions)
 * unchanged, and answers in the contract's shape. With no recipe, the
 * versions are exactly what the page gets today for the same settings
 * (the T01 baseline).
 */

import { arrangeVersions, counterVersions, framesFromLeadsheet, type ArrangeOptions, type Frame } from "@enkerli/arrange";
import { canonicalJson, fnv1a } from "./canonical.js";
import {
  ENGINE_VERSION, SCHEMA_VERSION,
  type Diagnostic, type EnginePart, type EngineRequest, type EngineResult, type EngineVersion, type RunHooks, type Status,
} from "./contract.js";

/** Drop undefined fields (the repo compiles with exactOptionalPropertyTypes). */
function defined<T extends Record<string, unknown>>(o: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out as { [K in keyof T]: Exclude<T[K], undefined> };
}

const isInt = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Every problem in a request, with a path. [] = runnable. */
export function validateRequest(r: unknown): Diagnostic[] {
  const d: Diagnostic[] = [];
  const err = (code: string, message: string, path?: string) => d.push(defined({ severity: "error" as const, code, message, path }));
  if (r === null || typeof r !== "object") { err("request.notObject", "The request must be an object."); return d; }
  const q = r as Partial<EngineRequest>;
  if (q.schemaVersion !== SCHEMA_VERSION) err("request.schemaVersion", `Schema ${String(q.schemaVersion)} is not supported (this engine reads ${SCHEMA_VERSION}).`, "schemaVersion");
  if (!isInt(q.seed, 0, 2 ** 32 - 1)) err("request.seed", "seed must be an integer 0 to 2^32-1.", "seed");
  if (!isInt(q.versions, 1, 12)) err("request.versions", "versions must be an integer 1 to 12.", "versions");
  const m = q.material;
  if (!m || typeof m !== "object") err("material.missing", "material is required.", "material");
  else {
    if (!isInt(m.ticksPerBeat, 24, 15360)) err("material.ticksPerBeat", "ticksPerBeat must be an integer 24 to 15360.", "material.ticksPerBeat");
    if (!Array.isArray(m.melody) || m.melody.length === 0) err("material.melody", "The melody needs at least one note.", "material.melody");
    else m.melody.forEach((n, i) => {
      const p = `material.melody[${i}]`;
      if (!isInt(n?.startTick, 0, Number.MAX_SAFE_INTEGER)) err("note.startTick", "startTick must be an integer ≥ 0.", `${p}.startTick`);
      if (!isInt(n?.durationTicks, 1, Number.MAX_SAFE_INTEGER)) err("note.durationTicks", "durationTicks must be an integer ≥ 1.", `${p}.durationTicks`);
      if (!isInt(n?.pitch, 0, 127)) err("note.pitch", "pitch must be an integer 0 to 127.", `${p}.pitch`);
      if (n?.velocity !== undefined && !isInt(n.velocity, 1, 127)) err("note.velocity", "velocity must be an integer 1 to 127.", `${p}.velocity`);
    });
    if (m.harmony?.kind !== "leadsheet" || typeof m.harmony.text !== "string" || !m.harmony.text.trim())
      err("material.harmony", "harmony must be { kind: \"leadsheet\", text } with at least one chord.", "material.harmony");
  }
  const t = q.texture;
  if (!t || (t.kind !== "block" && t.kind !== "counter")) err("texture.kind", "texture.kind must be \"block\" or \"counter\".", "texture.kind");
  else if (t.kind === "block") {
    if (!Array.isArray(t.parts) || t.parts.length === 0) err("texture.parts", "A block texture needs at least one part.", "texture.parts");
    else {
      const ids = new Set<string>();
      t.parts.forEach((p, i) => {
        const at = `texture.parts[${i}]`;
        if (typeof p?.id !== "string" || !p.id) err("part.id", "Each part needs an id.", `${at}.id`);
        else if (ids.has(p.id)) err("part.idDuplicate", `Part id "${p.id}" is used twice.`, `${at}.id`);
        else ids.add(p.id);
        if (!isInt(p?.channel, 0, 15)) err("part.channel", "channel must be 0 to 15 (engine convention; the page's 1–16 is converted before).", `${at}.channel`);
        if (!Array.isArray(p?.range) || p.range.length !== 2 || !(p.range[0] <= p.range[1])) err("part.range", "range must be [low, high].", `${at}.range`);
      });
    }
  } else if (!Array.isArray(t.lines) || t.lines.length === 0) err("texture.lines", "A counter texture needs at least one line.", "texture.lines");
  else t.lines.forEach((l, i) => {
    if (l?.channel !== undefined && !isInt(l.channel, 0, 15)) err("line.channel", "channel must be 0 to 15.", `texture.lines[${i}].channel`);
  });
  return d;
}

function answer(req: unknown, status: Status, versions: EngineVersion[], diagnostics: Diagnostic[], kernel: EngineResult["engine"]["kernel"]): EngineResult {
  let requestHash = "invalid";
  try { requestHash = fnv1a(canonicalJson(req)); } catch { /* not JSON: stays "invalid" */ }
  return { schemaVersion: SCHEMA_VERSION, status, versions, diagnostics, engine: { name: "consort-engine", version: ENGINE_VERSION, kernel }, requestHash };
}

/** Sorted, so the answer doesn't depend on how a kernel happened to order notes. */
function partsOut(parts: readonly { part: { id: string; name: string; channel: number }; notes: readonly { startTick: number; durationTicks: number; pitch: number; velocity?: number }[] }[]): EnginePart[] {
  return parts.map(({ part, notes }) => ({
    id: part.id, name: part.name, channel: part.channel,
    notes: notes
      .map((n) => ({ startTick: n.startTick, durationTicks: n.durationTicks, pitch: n.pitch, ...(n.velocity !== undefined ? { velocity: n.velocity } : {}) }))
      .sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch || a.durationTicks - b.durationTicks),
  }));
}

/**
 * The first slice of the independent validator (engine brief §6): checks what
 * a kernel emitted against the request, whatever the kernel did. E0 checks the
 * hard limit Consort already promises: every note inside its part's full range.
 */
export function validateVersion(request: EngineRequest, v: EngineVersion): Diagnostic[] {
  const d: Diagnostic[] = [];
  const t = request.texture;
  const ranges = new Map<string, [number, number]>();
  if (t.kind === "block") for (const p of t.parts) ranges.set(p.id, p.range);
  for (const part of v.parts) {
    const r = ranges.get(part.id);
    if (!r) continue;
    const out = part.notes.filter((n) => n.pitch < r[0] || n.pitch > r[1]);
    if (out.length)
      d.push({
        severity: "error", code: "validator.outsideFullRange",
        path: `texture.parts[${t.kind === "block" ? t.parts.findIndex((p) => p.id === part.id) : -1}].range`,
        message: `Version ${v.index}: ${out.length} of ${part.notes.length} notes of ${part.name} fall outside its full range ${r[0]}–${r[1]} (lowest ${Math.min(...out.map((n) => n.pitch))}, highest ${Math.max(...out.map((n) => n.pitch))}).`,
      });
  }
  return d;
}

export function generate(request: EngineRequest, hooks: RunHooks = {}): EngineResult {
  const problems = validateRequest(request);
  if (problems.length) return answer(request, "invalidInput", [], problems, null);

  if (request.recipe !== undefined && request.recipe !== null)
    return answer(request, "unsupportedRule", [], [{
      severity: "error", code: "recipe.unsupported", path: "recipe",
      message: `Recipes arrive in engine stage E1; ${ENGINE_VERSION} runs without one. The request was not run rather than run without its rules.`,
    }], null);

  if (hooks.shouldCancel?.()) return answer(request, "cancelled", [], [], null);
  const started = hooks.now?.();

  const m = request.material;
  let frames: Frame[];
  try {
    frames = framesFromLeadsheet(m.harmony.text, defined({
      ticksPerBeat: m.ticksPerBeat, tonic: m.harmony.tonic, mode: m.harmony.mode, beatsPerBar: m.harmony.beatsPerBar,
    }));
  } catch (e) {
    return answer(request, "invalidInput", [], [{ severity: "error", code: "harmony.unreadable", path: "material.harmony.text", message: `The chords couldn't be read: ${(e as Error).message ?? e}` }], null);
  }

  const t = request.texture;
  const kernel = t.kind === "block" ? "arrange" : "counterpoint";
  let versions: EngineVersion[];
  try {
    const raw = t.kind === "block"
      ? arrangeVersions(m.melody, frames, defined({
        count: request.versions, seed: request.seed, ticksPerBeat: m.ticksPerBeat, section: t.parts,
        weights: t.weights, candidates: t.candidates as ArrangeOptions["candidates"], fitLead: t.fitLead, anticipation: t.anticipation,
      }))
      : counterVersions(m.melody, frames, defined({
        count: request.versions, seed: request.seed, ticksPerBeat: m.ticksPerBeat, lines: t.lines, grid: t.grid, beam: t.beam, weights: t.weights,
      }));
    versions = raw.map((v) => ({ index: v.index, lean: v.lean, parts: partsOut(v.result.parts), cost: v.result.cost, features: { ...v.result.features } }));
  } catch (e) {
    // The legacy kernels throw when nothing fits (ranges too narrow, no voicing allowed).
    // Their search is heuristic, so this is "not found", not "proven impossible".
    return answer(request, "searchExhausted", [], [{ severity: "error", code: `${kernel}.noSolution`, message: String((e as Error).message ?? e) }], kernel);
  }

  const diagnostics: Diagnostic[] = [];
  // Withhold what fails the validator; say so, never pass it on as a version.
  const valid: EngineVersion[] = [];
  for (const v of versions) {
    const problems = validateVersion(request, v);
    if (problems.length) diagnostics.push(...problems);
    else valid.push({ ...v, index: valid.length });
  }
  if (!valid.length)
    return answer(request, "searchExhausted", [], [...diagnostics, {
      severity: "error", code: `${kernel}.noValidVersion`,
      message: "The search found no arrangement that keeps every part in its full range. Widen a range, transpose the melody, or allow more voicings.",
    }], kernel);
  versions = valid;
  if (versions.length < request.versions)
    diagnostics.push({ severity: "info", code: "versions.fewerDistinct", message: `Asked for ${request.versions} versions; ${versions.length} were different enough to keep.` });
  const budget = request.budget?.maxMillis;
  if (budget !== undefined && started !== undefined && hooks.now && hooks.now() - started > budget)
    diagnostics.push({ severity: "warning", code: "budget.exceeded", message: `Took longer than ${budget} ms (E0 kernels can't stop midway; checked after).` });

  return answer(request, "ok", versions, diagnostics, kernel);
}
