/**
 * Learning from a part of a line (docs/ARRANGE.md §15, "span marks").
 *
 * A pick says "this whole melody over those": but a meh line can hold two
 * great bars, and a line you like can have a bar you'd cut. A span mark says
 * "keep this bit" or "not this bit", and the taste learns from the bit set
 * against the rest of the same line: same chords, same register, same form,
 * so what differs is what the span does locally.
 *
 * Only local features are compared. A span has no form, no cadence of its own
 * and no single high point that means anything for the whole line, so form@,
 * cadence@, climax@, climaxRepeated and outOfRange are left out. Counts become
 * rates (per interval), so a two-bar span and a six-bar rest compare fairly.
 */
import { recordChoice, type Frame, type MelodyNote, type PreferenceModel } from "@enkerli/arrange";
import { defaultMelodyWeights, melodyFeatures, MELODY_RATE } from "./generate.js";

/** A stretch of a line, in ticks: notes starting at or after `start` and before `end`. */
export interface Span { start: number; end: number }

export type SpanVerdict = "keep" | "cut";

const RATE_KEYS = ["bigLeaps", "unfilled", "strongNonChord", "strongTension", "chromatic", "surprise", "repeats"] as const;
const LOCAL_GROUPS = ["steps@", "density@", "sync@", "span@", "contour@"];

/** The local features of some notes of a line (a span, or the rest of it).
 *  `bars` is how long the stretch is, for notes per bar. */
function localFeatures(
  notes: readonly MelodyNote[], frames: readonly Frame[], bars: number,
  opts: { ticksPerBeat?: number; beatsPerBar?: number },
): Record<string, number> {
  const all = melodyFeatures(notes, frames, opts);
  const out: Record<string, number> = { leaps: all.leaps ?? 0 };
  const intervals = Math.max(1, notes.length - 1);
  for (const k of RATE_KEYS) out[k] = (all[k] ?? 0) / intervals;
  const perBar = notes.length / Math.max(0.5, bars);
  out.perBar = perBar;
  for (const k in all) if (LOCAL_GROUPS.some((g) => k.startsWith(g)) && !k.startsWith("density@")) out[k] = all[k]!;
  out[perBar < 2.5 ? "density@sparse" : perBar <= 4.5 ? "density@medium" : "density@busy"] = 1;
  return out;
}

/** The span's notes and the rest of the line, each with its local features.
 *  Returns undefined when either side has fewer than two notes (nothing to compare). */
export function spanFeatures(
  notes: readonly MelodyNote[], frames: readonly Frame[], span: Span,
  opts: { ticksPerBeat?: number; beatsPerBar?: number } = {},
): { span: Record<string, number>; rest: Record<string, number> } | undefined {
  if (!(span.end > span.start)) throw new Error("span: end must come after start");
  const barTicks = (opts.ticksPerBeat ?? 480) * (opts.beatsPerBar ?? 4);
  const inside = (n: MelodyNote) => n.startTick >= span.start && n.startTick < span.end;
  const a = notes.filter(inside), b = notes.filter((n) => !inside(n));
  if (a.length < 2 || b.length < 2) return undefined;
  const lineEnd = Math.max(...notes.map((n) => n.startTick + n.durationTicks));
  const lineStart = Math.min(...notes.map((n) => n.startTick));
  const spanBars = (span.end - span.start) / barTicks;
  const restBars = Math.max(0, (lineEnd - lineStart) / barTicks - spanBars);
  return { span: localFeatures(a, frames, spanBars, opts), rest: localFeatures(b, frames, restBars, opts) };
}

/** Learn from a span mark: "keep" prefers the span over the rest of its line,
 *  "cut" prefers the rest over the span. The model is unchanged when the span
 *  or the rest has fewer than two notes. */
export function learnSpan(
  model: PreferenceModel, notes: readonly MelodyNote[], frames: readonly Frame[], span: Span, verdict: SpanVerdict,
  opts: { ticksPerBeat?: number; beatsPerBar?: number } = {},
): PreferenceModel {
  const f = spanFeatures(notes, frames, span, opts);
  if (!f) return model;
  const [chosen, rejected] = verdict === "keep" ? [f.span, f.rest] : [f.rest, f.span];
  return recordChoice(model, chosen, [rejected], { base: defaultMelodyWeights(), rate: MELODY_RATE });
}

/** A span of whole bars, counted from 1 like the bar numbers on screen.
 *  `pickup` is the length of a pickup before bar 1, in ticks (default none). */
export function barSpan(
  fromBar: number, toBar: number, opts: { ticksPerBeat?: number; beatsPerBar?: number; pickup?: number } = {},
): Span {
  const barTicks = (opts.ticksPerBeat ?? 480) * (opts.beatsPerBar ?? 4);
  const lo = Math.min(fromBar, toBar), hi = Math.max(fromBar, toBar);
  const at = opts.pickup ?? 0;
  return { start: at + (lo - 1) * barTicks, end: at + hi * barTicks };
}
