/**
 * Reading material from elsewhere (docs/ARRANGE.md §9, §15): a MIDI file
 * with a tune and its accompaniment becomes a line plus harmonic frames, so
 * it can teach the melody and arrangement models. The line is the top voice;
 * the chords are detected from everything under it, span by span (half a bar
 * by default). Only features are kept from it, never the notes.
 */

import { detectChordFromPcs, mod12 } from "@enkerli/theory";
import { monophonic, type Frame, type MelodyNote } from "./arrange.js";

export interface IngestOptions {
  ticksPerBeat?: number;
  /** Beats per chord span (default 2: half a 4/4 bar). */
  spanBeats?: number;
}

/** The top line, and the chords under it when there's enough to detect them (null otherwise). */
export function lineAndChords(notes: readonly MelodyNote[], opts: IngestOptions = {}): { line: MelodyNote[]; frames: Frame[] | null } {
  const tpb = opts.ticksPerBeat ?? 480;
  const span = (opts.spanBeats ?? 2) * tpb;
  const line = monophonic(notes);
  const inLine = new Set(line.map((n) => `${n.startTick}:${n.pitch}`));
  const under = notes.filter((n) => !inLine.has(`${n.startTick}:${n.pitch}`));
  if (under.length < 3) return { line, frames: null };
  const end = Math.max(...notes.map((n) => n.startTick + n.durationTicks));
  const frames: Frame[] = [];
  for (let t = 0; t < end; t += span) {
    const pcs = [...new Set(under
      .filter((n) => n.startTick < t + span && n.startTick + n.durationTicks > t)
      .map((n) => mod12(n.pitch)))];
    const m = pcs.length >= 2 ? detectChordFromPcs(pcs) : null;
    const prev = frames[frames.length - 1];
    if (m) {
      const chord = { symbol: m.symbol, rootPc: m.root, pcs: m.templatePcs };
      if (prev && prev.chord.symbol === chord.symbol) prev.end = t + span;
      else frames.push({ start: t, end: t + span, chord });
    } else if (prev) prev.end = t + span;
  }
  if (!frames.length) return { line, frames: null };
  frames[0]!.start = 0;
  return { line, frames };
}
