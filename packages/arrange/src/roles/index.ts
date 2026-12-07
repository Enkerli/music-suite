/**
 * Roles: what each part does with the pitches the voicing gave it. The voicing
 * (arrange.ts) picks a chord tone per part per melody note; a role then sets
 * that part's rhythm, and sometimes its pitches, without touching the others.
 *
 * A role is data (docs/ROLES.md): schema.ts says what one may hold, library.ts
 * holds the shipped ones, realize.ts plays one. The lead part always stays
 * "voiced": it carries the melody.
 */
import type { MidiNote } from "@enkerli/midi";
import { parseUPI } from "@enkerli/upi";
import type { ArrangeResult, Frame } from "../arrange.js";
import { leadIndex } from "../section.js";
import { ROLE_LIBRARY, type Role } from "./library.js";
import { realizeRole, type RoleKey } from "./realize.js";
import { validateRole, type RoleError, type RoleSpec } from "./schema.js";

export * from "./schema.js";
export { ROLE_LIBRARY, type Role } from "./library.js";
export { realizeRole, degreePc, modeScale, ROLE_MODES, type RealizeContext, type RoleKey, type RoleMode } from "./realize.js";

export const ROLES: readonly Role[] = ROLE_LIBRARY.map((r) => r.id);

export const ROLE_WORDS = Object.fromEntries(ROLE_LIBRARY.map((r) => [r.id, r.name])) as Record<Role, string>;

const BY_ID: ReadonlyMap<string, RoleSpec> = new Map(ROLE_LIBRARY.map((r) => [r.id, r]));

/** A role from a file or a host, checked: UPI patterns are parsed too. */
export function readRole(x: unknown): { ok: true; role: RoleSpec } | { ok: false; errors: RoleError[] } {
  return validateRole(x, parseUPI);
}

export interface RoleOptions {
  frames: readonly Frame[];
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Swing for roles that give none: 2/3 a triplet swing (default), 0.5 straight. */
  swing?: number;
  /** The key, for diatonic roles (default C major): major, minor or a church mode on the tonic. */
  key?: RoleKey;
  /** Roles beyond the library, by id (imported ones); they win over the library's. */
  extra?: readonly RoleSpec[];
}

/** The parts of `result`, each played in its role (by part id; a part without one stays voiced). */
export function applyRoles<R extends Pick<ArrangeResult, "parts">>(
  result: R, roles: Readonly<Record<string, string | undefined>>, opts: RoleOptions,
): R {
  const parts = result.parts;
  if (!parts.length || !parts.some(({ part }) => (roles[part.id] ?? "voiced") !== "voiced")) return result;
  const specs = opts.extra?.length ? new Map([...BY_ID, ...opts.extra.map((r) => [r.id, r] as const)]) : BY_ID;
  const tpb = opts.ticksPerBeat ?? 480;
  const li = leadIndex(parts.map((p) => p.part));
  const lead = parts[li]?.notes ?? [];
  return {
    ...result,
    parts: parts.map((p, i) => {
      const spec = specs.get(roles[p.part.id] ?? "voiced");
      if (i === li || !spec || spec.id === "voiced" || !p.notes.length) return p;
      const channel = p.notes[0]!.channel;
      const notes = realizeRole(spec, p.notes, {
        frames: opts.frames, part: p.part, lead, ticksPerBeat: tpb, beatsPerBar: opts.beatsPerBar ?? 4,
        ...(opts.swing !== undefined ? { swing: opts.swing } : {}),
        ...(opts.key ? { key: opts.key } : {}),
      });
      return { ...p, notes: notes.map((n): MidiNote => ({ ...n, ...(channel !== undefined ? { channel } : {}) })) };
    }),
  };
}

/** Only known roles, for settings read back from storage. */
export function sanitizeRoles(x: unknown, known: readonly string[] = ROLES): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  if (!x || typeof x !== "object") return out;
  for (const [section, byPart] of Object.entries(x as Record<string, unknown>)) {
    if (!byPart || typeof byPart !== "object") continue;
    const clean: Record<string, string> = {};
    for (const [part, role] of Object.entries(byPart as Record<string, unknown>)) {
      if (typeof role === "string" && known.includes(role) && role !== "voiced") clean[part] = role;
    }
    if (Object.keys(clean).length) out[section] = clean;
  }
  return out;
}
