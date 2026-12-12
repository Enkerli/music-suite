/**
 * A Learner model as a GloriArp style model (`@enkerli/accompaniment`'s
 * StyleModel), so MIDIcurator's GloriArp and `msuite accompany` can play it.
 *
 * The two learn different things from the same bars. Learner keeps whole
 * bars (cells) and walks from one to the next; a StyleModel keeps, for each
 * grid slot of one bar, how often a note starts there and which notes,
 * velocities and timings it had, and samples a fresh bar from those each
 * pass. So the export folds every bar Learner heard into one bar of
 * statistics: each cell becomes a one-bar take, counted as often as it was
 * heard. What GloriArp plays back has the gestures' feel at every position,
 * recombined bar by bar, which is the semi-generative ("smidgen") side.
 *
 * A StyleModel is learned against one chord. The export uses the chord the
 * model heard most; a bar heard over another chord is moved onto it first,
 * each tone kept as the same chord function, near where it was played.
 *
 * Drums stay models: GloriArp styles are for pitched parts.
 */
import {
  addTake, createStyleModel, extractPhrase,
  type AccompanimentRole, type FrameChord, type InputNote, type StyleModel,
} from "@enkerli/accompaniment";
import { barTicks } from "./cells.js";
import { targetPc } from "./harmony.js";
import { chordFromSymbol } from "./ingest.js";
import { nearestWithPc } from "./realize.js";
import type { LearnerModel } from "./model.js";
import type { Mode } from "./types.js";

const ROLE: Partial<Record<Mode, AccompanimentRole>> = { comping: "comping", bass: "bass", melody: "melodic-fill" };

/** Each bar counts at most this many times, so a long vamp can't drown the rest. */
const MAX_TAKES_PER_CELL = 64;

export interface StyleExportOptions {
  /** The StyleModel's id. Default: the Learner model's id. */
  id?: string;
  /** Learn against this chord instead of the one heard most (a symbol, e.g. "C7"). */
  chord?: string;
  /** A note kept in the StyleModel's provenance (e.g. the model's name). */
  note?: string;
}

/** The chord a model heard most, by how often its bars were heard. */
export function mostHeardChord(model: LearnerModel): string | null {
  const w = new Map<string, number>();
  for (const c of model.cells) for (const ch of c.chords) w.set(ch, (w.get(ch) ?? 0) + c.weight / c.chords.length);
  let best: string | null = null, bw = -1;
  for (const [ch, x] of w) if (x > bw) { best = ch; bw = x; }
  return best;
}

/** A Learner model (comping, bass or melody) as a one-bar GloriArp StyleModel. */
export function toStyleModel(model: LearnerModel, opts: StyleExportOptions = {}): StyleModel {
  const role = ROLE[model.mode];
  if (!role) throw new Error("styles are for pitched parts, so a drum model stays a model");
  const symbol = opts.chord ?? mostHeardChord(model);
  if (!symbol) throw new Error("this model heard no chords, so there is nothing to relate its notes to");
  const chord: FrameChord = chordFromSymbol(symbol);

  const tpb = model.ticksPerBeat;
  const barLen = barTicks(tpb, model.meter);
  const stepTicks = tpb / model.grid;
  const line = model.mode !== "comping";
  const id = opts.id ?? model.id;
  const style = createStyleModel(chord, {
    id, role, ticksPerBeat: tpb, meter: model.meter, bars: 1, grid: model.grid,
    source: { note: opts.note ?? `Learner model "${model.id}"` },
  });

  for (const cell of model.cells) {
    const asHeard = cell.chords.length > 0 && cell.chords.every((c) => c === chord.symbol);
    const notes: InputNote[] = [];
    for (const h of cell.hits) {
      const keep = asHeard && h.srcRootPc === chord.rootPc;
      for (const t of h.tones) {
        const start = h.step * stepTicks + h.micro + t.spread;
        if (start < 0 || start >= barLen) continue;
        const pitch = keep || t.tone.role === "raw" ? t.pitch : nearestWithPc(targetPc(t.tone, chord, line), t.pitch);
        notes.push({ pitch, startTick: Math.round(start), durationTicks: Math.max(10, Math.min(t.dur, barLen)), velocity: t.vel });
      }
    }
    // An empty bar still counts: a rest at a slot is part of the style.
    const phrase = extractPhrase(notes, { id: `${id}-${cell.bar}`, role, meter: model.meter, ticksPerBeat: tpb, lengthTicks: barLen, frame: chord });
    for (let k = 0; k < Math.min(MAX_TAKES_PER_CELL, Math.max(1, Math.round(cell.weight))); k++) addTake(style, phrase);
  }
  if (!style.slots.some((x) => x.count > 0)) throw new Error("this model has no notes to learn a style from");
  return style;
}
