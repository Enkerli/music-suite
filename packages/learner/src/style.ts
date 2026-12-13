/**
 * The third phrase source: a GloriArp style from the suite library.
 *
 * A style (accompaniment's StyleModel) is the suite's shared answer to "how a
 * part plays": one bar of per-slot statistics against one chord. MIDIcurator
 * learns them from clips; Learner folds its own models into one (gloriarp.ts).
 * Playing one here makes Learner the live GloriArp on a track (SUITE_MAP.md §5):
 *
 *   1. SAMPLE bars from the style (accompaniment's samplePhrase), one per bar
 *      of the source. `wander` is how often a bar takes a fresh sample
 *      instead of the one before, so 0 is one sample tiled, the way a style
 *      plays in MIDIcurator, and 1 is a new sample every bar.
 *   2. PLAY that source over the chords with GloriArp's pipeline (groove), as
 *      a replay does, with `variation` as its variety and the shaping
 *      controls (shaping.ts): rhythm, pocket, gate and slides.
 *
 * Each round is the next pass: morpher(seed, pass, wander) keeps most of the
 * sampling decisions and re-rolls a `wander` fraction, so the loop drifts.
 */
import { groove, samplePhrase, type AccompanimentPhrase, type HarmonicFrame, type StyleModel } from "@enkerli/accompaniment";
import { morpher } from "@enkerli/upi";
import { barTicks } from "./cells.js";
import type { LoopClip } from "./live.js";
import { pushNotes, type ReplayResult, type ShapedNote } from "./replay.js";
import { shapingOptions, type Shaping } from "./shaping.js";
import type { Mode } from "./types.js";

export interface StyleTakeOptions extends Shaping {
  /** Chords to play over, bar notation. */
  progression: string;
  /** Bars in the loop. Default: the progression's own length. */
  bars?: number;
  seed?: number;
  pass?: number;
  /** 0..1, GloriArp's variety (and half as much pocket, unless `pocket` is given). */
  variation?: number;
  /** 0..1, how often a bar takes a fresh sample, and how much each round re-rolls. */
  wander?: number;
  /** Times round the progression in one loop, each the next pass (1–16). Default 1. */
  rounds?: number;
  /** Output channel 1–16. Default 1. */
  channel?: number;
}

/** Bars of the source phrase sampled from a style, before GloriArp tiles it over the chords. */
export const STYLE_SOURCE_BARS = 4;
/** Different samples a bar can take (passes of samplePhrase). */
const SAMPLES = 8;

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** The style played over `progression`, as a loop the host can schedule. */
export function playStyle(style: StyleModel, opts: StyleTakeOptions, mode?: Mode): ReplayResult {
  if (!opts.progression?.trim()) throw new Error("a style needs chords to play over");
  const tpb = style.ticksPerBeat;
  const meter = style.meter;
  const q = 4 / (meter.denominator * tpb);
  const barQ = (meter.numerator * 4) / meter.denominator;
  const ch = opts.channel ?? (mode === "drums" ? 10 : 1);
  const seed = opts.seed ?? 1;
  const variation = clamp01(opts.variation ?? 0.25);
  const wander = clamp01(opts.wander ?? 0);
  const rounds = Math.max(1, Math.min(16, Math.round(opts.rounds ?? 1)));

  const notes: ShapedNote[] = [];
  const notices = new Set<string>();
  let offset = 0, bars = 0;
  for (let r = 0; r < rounds; r++) {
    const pass = (opts.pass ?? 0) + r;
    const source = sampledSource(style, seed, wander, morpher(seed, pass, wander));
    const pitches = source.events.flatMap((e) => (e.note === undefined ? [] : [e.note]));
    const range = pitches.length ? registerOf(pitches) : undefined;
    const out = groove(source, {
      progression: opts.progression,
      ...(opts.bars !== undefined ? { bars: opts.bars } : {}),
      seed, pass,
      ...(range ? { range } : {}),
      ...shapingOptions(variation, opts, variation / 2), morph: wander,
      traceLevel: "summary",
    });
    pushNotes(notes, out, opts, offset);
    const totalTicks = out.frames[out.frames.length - 1]!.end;
    out.notices.forEach((n) => notices.add(n));
    offset += totalTicks;
    bars += Math.max(1, Math.round(totalTicks / barTicks(tpb, meter)));
  }
  const loop: LoopClip = {
    lengthQ: bars * barQ,
    notes: notes.map((n) => ({
      start: n.start * q, len: Math.max(1 / 64, n.dur * q), pitch: n.pitch, vel: n.vel, ch,
      ...(n.glide !== undefined ? { glide: n.glide } : {}),
    })),
  };
  return { loop, notes, bars, meter, ticksPerBeat: tpb, notices: [...notices] };
}

/**
 * STYLE_SOURCE_BARS style-lengths of samples, end to end: each bar keeps the
 * sample before it or (as often as `wander`) takes another. Two draws per
 * bar whatever happens, so morpher's passes drift bar by bar.
 */
export function sampledSource(style: StyleModel, seed: number, wander: number, R: () => number): AccompanimentPhrase {
  const cache = new Map<number, AccompanimentPhrase>();
  const sample = (k: number) => {
    let p = cache.get(k);
    if (!p) { p = samplePhrase(style, { seed, pass: k }); cache.set(k, p); }
    return p;
  };
  const len = sample(0).lengthTicks;
  const events: AccompanimentPhrase["events"] = [];
  const frames: HarmonicFrame[] = [];
  let which = 0;
  for (let b = 0; b < STYLE_SOURCE_BARS; b++) {
    const leave = R(), pick = R();
    if (leave < wander) which = Math.min(SAMPLES - 1, Math.floor(pick * SAMPLES));
    const p = sample(which);
    const off = b * len;
    for (const e of p.events) events.push({ ...e, onset: e.onset + off });
    for (const f of p.harmonicFrames ?? []) frames.push({ ...f, start: f.start + off, end: f.end + off });
  }
  const first = sample(0);
  return { ...first, id: `${style.id}-source`, lengthTicks: len * STYLE_SOURCE_BARS, events, harmonicFrames: frames };
}

/** The register a part was played in, with a little room, at least an octave and a bit. */
function registerOf(pitches: number[]): { low: number; high: number } {
  let low = Math.min(...pitches) - 2;
  let high = Math.max(...pitches) + 2;
  if (high - low < 14) { const mid = Math.round((low + high) / 2); low = mid - 7; high = mid + 7; }
  return { low: Math.max(0, low), high: Math.min(127, high) };
}
