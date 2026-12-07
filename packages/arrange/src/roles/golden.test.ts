/**
 * Golden tests: the four roles that were code (#104) give the same notes as data.
 * The old implementation is kept here, verbatim but for its imports, as the reference.
 */
import { describe, expect, it } from "vitest";
import type { MidiNote } from "@enkerli/midi";
import { applyRoles, arrange, framesFromLeadsheet, BARBERSHOP, SATB, type ArrangeResult, type Frame, type MelodyNote } from "../index.js";
import { leadIndex } from "../section.js";
import { pitchSpans, pulseLine } from "../pulse.js";

type OldRole = "voiced" | "held" | "pulse" | "root-fifth" | "steady";




interface OldOptions {
  frames: readonly Frame[];
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Swing for the pulse roles: 2/3 a triplet swing (default), 0.5 straight. */
  swing?: number;
}

/** The parts of `result`, each played in its role (by part id; a part without one stays voiced). */
function oldApplyRoles<R extends Pick<ArrangeResult, "parts">>(
  result: R, roles: Readonly<Record<string, OldRole | undefined>>, opts: OldOptions,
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

const T = 480;
// A tune with held notes and moving ones, in 4/4 and in 3/4, so every path of the pulse is taken.
const tune = (beatsPerBar: number): { mel: MelodyNote[]; frames: Frame[] } => {
  const pitches = [67, 67, 69, 71, 72, 72, 71, 69, 67, 64, 65, 67, 69, 67, 66, 67];
  const lens = [1, 1, 1, 1, 2, 1, 0.5, 0.5, 3, 1, 1, 1, 2, 1, 1, 4];
  let t = 0;
  const mel = pitches.map((pitch, i) => { const n = { pitch, startTick: t, durationTicks: lens[i]! * T, velocity: 90 }; t += lens[i]! * T; return n; });
  const bars = Math.ceil(t / (beatsPerBar * T));
  const chords = ["C", "Am7", "Dm7", "G7", "C", "F", "D7", "G7", "C"];
  const frames = framesFromLeadsheet(chords.slice(0, bars).join(" | "), { beatsPerBar });
  return { mel, frames };
};

describe("golden: today's roles as data give the same notes", () => {
  for (const beatsPerBar of [4, 3]) {
    for (const section of [BARBERSHOP, SATB]) {
      const { mel, frames } = tune(beatsPerBar);
      const result = arrange(mel, frames, { section, ticksPerBeat: T });
      const others = result.parts.map((p) => p.part.id).filter((_, i) => i !== leadIndex(result.parts.map((p) => p.part)));
      for (const role of ["held", "pulse", "root-fifth", "steady"] as const) {
        for (const swing of [undefined, 0.5]) {
          it(`${role}, ${beatsPerBar}/4, ${section[0]!.id} section, swing ${swing ?? "default"}`, () => {
            const roles = Object.fromEntries(others.map((id) => [id, role]));
            const opts = { frames, ticksPerBeat: T, beatsPerBar, ...(swing !== undefined ? { swing } : {}) };
            const before = oldApplyRoles(result, roles, opts).parts.map((p) => p.notes);
            const after = applyRoles(result, roles, opts).parts.map((p) => p.notes);
            expect(after).toEqual(before);
            expect(after.flat().length).toBeGreaterThan(0);
          });
        }
      }
    }
  }
});
