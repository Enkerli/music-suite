/**
 * Roles: what each part does with the pitches the voicing gave it. The voicing
 * (arrange.ts) picks a chord tone per part per melody note; a role then sets
 * that part's rhythm, and sometimes its pitches, without touching the others.
 *
 *  - "voiced": as voiced, a note with every melody note (the homophony).
 *  - "held": one note per run of one pitch, held (a pad, a drone).
 *  - "pulse": the barbershop bass's swung "dm-dm", answering the lead (pulse.ts).
 *  - "root-fifth": the same pulse, root and fifth taking turns.
 *  - "steady": the same pitch on every beat, whatever the lead does.
 *
 * The lead part always stays "voiced": it carries the melody.
 */
import type { MidiNote } from "@enkerli/midi";
import type { ArrangeResult, Frame } from "./arrange.js";
import { leadIndex } from "./section.js";
import { pitchSpans, pulseLine } from "./pulse.js";

export type Role = "voiced" | "held" | "pulse" | "root-fifth" | "steady";

export const ROLES: readonly Role[] = ["voiced", "held", "pulse", "root-fifth", "steady"];

export const ROLE_WORDS: Record<Role, string> = {
  voiced: "voiced (with the melody)",
  held: "held",
  pulse: "pulse (dm-dm)",
  "root-fifth": "root and fifth pulse",
  steady: "steady beat",
};

export interface RoleOptions {
  frames: readonly Frame[];
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Swing for the pulse roles: 2/3 a triplet swing (default), 0.5 straight. */
  swing?: number;
}

/** The parts of `result`, each played in its role (by part id; a part without one stays voiced). */
export function applyRoles<R extends Pick<ArrangeResult, "parts">>(
  result: R, roles: Readonly<Record<string, Role | undefined>>, opts: RoleOptions,
): R {
  const parts = result.parts;
  if (!parts.length || !parts.some(({ part }) => (roles[part.id] ?? "voiced") !== "voiced")) return result;
  const tpb = opts.ticksPerBeat ?? 480;
  const li = leadIndex(parts.map((p) => p.part));
  const lead = parts[li]?.notes ?? [];
  return {
    ...result,
    parts: parts.map((p, i) => {
      const role = roles[p.part.id] ?? "voiced";
      if (i === li || role === "voiced" || !p.notes.length) return p;
      const channel = p.notes[0]!.channel;
      const withChannel = (ns: { startTick: number; durationTicks: number; pitch: number; velocity?: number }[]): MidiNote[] =>
        ns.map((n) => ({ ...n, ...(channel !== undefined ? { channel } : {}) }));
      if (role === "held") {
        return { ...p, notes: withChannel(pitchSpans(p.notes, tpb).map((s) => ({ startTick: s.start, durationTicks: s.end - s.start, pitch: s.pitch, velocity: s.velocity }))) };
      }
      const notes = pulseLine(p.notes, lead, {
        ticksPerBeat: tpb,
        beatsPerBar: opts.beatsPerBar ?? 4,
        mode: role === "steady" ? "steady" : "answer",
        ...(opts.swing !== undefined ? { swing: opts.swing } : {}),
        ...(role === "root-fifth" ? { alternate: { frames: opts.frames, range: p.part.comfortable } } : {}),
      });
      return { ...p, notes: withChannel(notes) };
    }),
  };
}

/** Only known roles, for settings read back from storage. */
export function sanitizeRoles(x: unknown): Record<string, Record<string, Role>> {
  const out: Record<string, Record<string, Role>> = {};
  if (!x || typeof x !== "object") return out;
  for (const [section, byPart] of Object.entries(x as Record<string, unknown>)) {
    if (!byPart || typeof byPart !== "object") continue;
    const clean: Record<string, Role> = {};
    for (const [part, role] of Object.entries(byPart as Record<string, unknown>)) {
      if (ROLES.includes(role as Role) && role !== "voiced") clean[part] = role as Role;
    }
    if (Object.keys(clean).length) out[section] = clean;
  }
  return out;
}
