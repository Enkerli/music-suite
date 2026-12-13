/**
 * GloriArp's shaping controls, for the two sources that play through its
 * engine (replay.ts, style.ts): the rhythm the notes are played on, the
 * pocket, the gate and the slides. A take from the model (generate.ts) has
 * its own way of moving and uses none of these.
 *
 * Each one is off unless asked for, so a replay or a style take with none of
 * them set comes out exactly as before.
 *
 *   rhythm   a UPI rhythm ("E(3,8)", "10010010") to play the notes on, in
 *            place of the rhythm they were heard or sampled in. The pattern is
 *            spread once across the source phrase (the bars heard, or the
 *            style's phrase), so E(3,8) over one bar steps in eighths and
 *            over two bars in quarters. One voice has one rhythm: a pattern
 *            with lanes plays its first lane, and says so.
 *   pocket   0..1, push and pull in time, with dynamics (accompaniment's
 *            express stage), apart from Variation. Left out, each source keeps
 *            what it did before: a replay has none, a style half its variety.
 *   gate     how long the notes sound: staccato, tenuto or legato for all of
 *            them, or mixed (each note its own, from what comes next).
 *            "as-played" (or nothing) keeps the lengths heard.
 *   slide    0..1, how many of the joined steps in a line glide into the next
 *            note (accompaniment's inflect stage). A slide needs a slur: two
 *            notes in one line, connected, a few semitones apart. Chords
 *            struck together never slide. Each note then carries `glide`, the
 *            portamento time in ms (0 for a note that doesn't glide), and the
 *            plugin sends it as standard MIDI portamento (CC65 on or off, CC5
 *            for the time) just before the note, as the suite's .mid writer
 *            and `msuite play` do.
 */
import type { GrooveOptions, GrooveResult } from "@enkerli/accompaniment";
import { parsePolyUPI } from "@enkerli/upi";

export const GATES = ["as-played", "staccato", "tenuto", "legato", "mixed"] as const;
export type Gate = (typeof GATES)[number];

export interface Shaping {
  /** UPI rhythm to play the notes on; blank keeps the rhythm heard. */
  rhythm?: string;
  /** 0..1, GloriArp's pocket. Default: the source's own (shapingOptions). */
  pocket?: number;
  gate?: Gate;
  /** 0..1, how many joined steps glide. Default 0 (none). */
  slide?: number;
  /** Portamento time for a slide, ms. Default 120, GloriArp's own. */
  glideMs?: number;
}

/** Portamento time for a slide when none is given (accompaniment's default). */
export const GLIDE_MS = 120;

/**
 * The inflect stage's intensity when it runs only for the slides. Inflect
 * also reshapes every note (accents, breath, lengths) in proportion to its
 * intensity; this keeps that reshaping out of earshot, while the slurs it
 * finds, and the slides on them, don't depend on it.
 */
export const SLIDES_ONLY = 0.001;

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** Whether a gate is one GloriArp knows. */
export const isGate = (g: unknown): g is Gate => typeof g === "string" && (GATES as readonly string[]).includes(g);

/**
 * The groove options for these controls, with the take's variety and the
 * pocket to use when none is given (`defaultPocket`; none: no pocket).
 */
export function shapingOptions(variety: number | undefined, s: Shaping, defaultPocket?: number): Partial<GrooveOptions> {
  const o: Partial<GrooveOptions> = {};
  const rhythm = s.rhythm?.trim();
  if (rhythm) o.rhythm = rhythm;
  if (variety !== undefined) o.variety = variety;
  const pocket = s.pocket ?? defaultPocket;
  if (pocket !== undefined) o.pocket = clamp01(pocket);
  if (s.gate && s.gate !== "as-played" && isGate(s.gate)) o.gate = s.gate;
  const slide = clamp01(s.slide ?? 0);
  if (slide > 0) {
    o.inflect = SLIDES_ONLY;
    o.slide = slide;
    o.glideMs = s.glideMs ?? GLIDE_MS;
  }
  return o;
}

/**
 * Each event's glide, by its index in the groove's phrase: the portamento
 * time in ms for a note that slides in, 0 for one that doesn't. Null when
 * slides are off, so the notes carry nothing and the plugin sends no
 * portamento at all.
 */
export function glidesOf(out: GrooveResult, s: Shaping): number[] | null {
  if (!(clamp01(s.slide ?? 0) > 0)) return null;
  const g = out.phrase.events.map(() => 0);
  for (const inf of out.inflections) if (inf.glideMs !== undefined) g[inf.index] = inf.glideMs;
  return g;
}

/**
 * Why a typed rhythm can't be played, in a sentence; null when it can (or is
 * blank). Read the way GloriArp reads it (16 steps), so the page can say so
 * and play on without it instead of stopping the take.
 */
export function rhythmProblem(rhythm: string | undefined): string | null {
  const r = rhythm?.trim();
  if (!r) return null;
  const poly = parsePolyUPI(r, { n: 16 });
  if (poly.ok && poly.lanes[0]?.steps.length) return null;
  return `The rhythm “${r}” isn't one GloriArp can read. Try a UPI rhythm such as E(3,8) or 10010010.`;
}
