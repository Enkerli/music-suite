/**
 * The second phrase source: replay what was just heard, GloriArp's way.
 *
 * Where a take from the model (live.ts, generate.ts) is new material in the
 * feel of everything learned, a replay keeps the bars themselves: the last few
 * bars heard become one source phrase, each note remembered as what it was
 * over the chord under it (accompaniment's extractPhrase), and GloriArp's
 * pipeline (accompaniment's groove) plays that phrase again over the chords
 * the take is played over. Same contour and rhythm, new harmony.
 *
 * The chords the bars were heard over come from the same places learning
 * takes them from (barToClip): "Learn over", the chord channel, or a guess
 * from the notes. Drums have no harmony, so a drum replay is the bars as heard.
 */
import { extractPhrase, groove, type HarmonicFrame } from "@enkerli/accompaniment";
import { barTicks, MODEL_TPB } from "./cells.js";
import { barToClip, type CapturedBar, type LiveOptions, type LoopClip } from "./live.js";
import type { ChordSpan, Meter, Mode, Note } from "./types.js";

/** A run of heard bars as one phrase: notes and chords on one timeline. */
export interface HeardPhrase {
  notes: Note[];
  /** Contiguous over [0, lengthTicks). Empty in drum mode. */
  frames: ChordSpan[];
  meter: Meter;
  ticksPerBeat: number;
  lengthTicks: number;
  bars: number;
}

/**
 * The last run of consecutive bars in one meter (at most `maxBars`), with the
 * chords each bar was heard over. Bars with no notes still count, so a rest
 * stays a rest; they carry the chord before them. Null when nothing was played.
 */
export function heardPhrase(bars: CapturedBar[], mode: Mode, opts: LiveOptions & { maxBars?: number } = {}): HeardPhrase | null {
  const max = Math.max(1, opts.maxBars ?? 4);
  // Walk back from the newest bar while the bars are consecutive and in one meter.
  const run: CapturedBar[] = [];
  for (let i = bars.length - 1; i >= 0 && run.length < max; i--) {
    const b = bars[i]!;
    const next = run[0];
    if (next && (b.index !== next.index - 1 || b.num !== next.num || b.den !== next.den)) break;
    run.unshift(b);
  }
  // Leading empty bars add nothing to a phrase.
  while (run.length && !run[0]!.notes.length) run.shift();
  if (!run.length) return null;

  const meter: Meter = { numerator: run[0]!.num, denominator: run[0]!.den };
  const len = barTicks(MODEL_TPB, meter);
  const notes: Note[] = [];
  const frames: ChordSpan[] = [];
  run.forEach((b, k) => {
    const off = k * len;
    const clip = barToClip(b, mode, opts.learnOver ? { learnOver: opts.learnOver } : {});
    if (clip) for (const n of clip.notes) if (n.start < len) notes.push({ ...n, start: n.start + off, dur: Math.min(n.dur, len - n.start) });
    if (mode === "drums") return;
    const spans = clip?.context.chords ?? [];
    if (!spans.length) {
      const last = frames[frames.length - 1];
      if (last) frames.push({ start: off, end: off + len, chord: last.chord });
      return;
    }
    // Make the bar's spans tile it: the first starts at the bar line, each ends where the next starts.
    const sorted = [...spans].sort((a, b) => a.start - b.start);
    sorted.forEach((s, i) => {
      const start = off + (i === 0 ? 0 : Math.max(0, s.start));
      const end = off + (i + 1 < sorted.length ? Math.max(0, sorted[i + 1]!.start) : len);
      if (end > start) frames.push({ start, end, chord: s.chord });
    });
  });
  if (mode !== "drums") {
    if (!frames.length) return null;
    // A first bar with no chords borrows the first chord found.
    if (frames[0]!.start > 0) frames.unshift({ start: 0, end: frames[0]!.start, chord: frames[0]!.chord });
  }
  return { notes, frames, meter, ticksPerBeat: MODEL_TPB, lengthTicks: run.length * len, bars: run.length };
}

export interface ReplayOptions {
  /** Chords to play over, bar notation. A followed chord channel comes in the same way, as text. */
  progression?: string;
  /** Bars in the loop. Default: the progression's own length, tiled to at least the phrase. */
  bars?: number;
  seed?: number;
  /** Loop pass, for morph. */
  pass?: number;
  /** 0..1, GloriArp's variety: octave moves, other chord tones, passing tones. */
  variety?: number;
  /** 0..1, GloriArp's pocket: push and pull in time, with dynamics. */
  pocket?: number;
  /** 0..1, how much of the variety re-rolls on each pass. */
  morph?: number;
  /** Times round the progression in one loop, each the next pass (1–16). Default 1. */
  rounds?: number;
  /** Output channel 1–16. Default: 10 for drums, 1 otherwise. */
  channel?: number;
}

export interface ReplayResult {
  loop: LoopClip;
  /** The notes in model ticks (MODEL_TPB per beat), for saving as .mid. */
  notes: Note[];
  bars: number;
  meter: Meter;
  ticksPerBeat: number;
  notices: string[];
}

/** The heard phrase played over `progression`, as a loop the host can schedule. */
export function replay(heard: HeardPhrase, mode: Mode, opts: ReplayOptions = {}): ReplayResult {
  const { meter, ticksPerBeat: tpb } = heard;
  const q = 4 / (meter.denominator * tpb);
  const barQ = (meter.numerator * 4) / meter.denominator;
  const ch = opts.channel ?? (mode === "drums" ? 10 : 1);
  const toLoop = (notes: Note[], bars: number): LoopClip => ({
    lengthQ: bars * barQ,
    notes: notes.map((n) => ({ start: n.start * q, len: Math.max(1 / 64, n.dur * q), pitch: n.pitch, vel: n.vel, ch })),
  });

  if (mode === "drums" || !opts.progression?.trim()) {
    // No harmony to move to: the bars as heard, tiled out to the bars asked for.
    const bars = Math.max(1, opts.bars ?? heard.bars);
    const notes: Note[] = [];
    const total = bars * (heard.lengthTicks / heard.bars);
    for (let off = 0; off < total; off += heard.lengthTicks)
      for (const n of heard.notes) if (n.start + off < total) notes.push({ ...n, start: n.start + off });
    return { loop: toLoop(notes, bars), notes, bars, meter, ticksPerBeat: tpb, notices: [] };
  }

  const source = extractPhrase(
    heard.notes.map((n) => ({ pitch: n.pitch, startTick: n.start, durationTicks: n.dur, velocity: n.vel })),
    {
      id: "heard", role: mode === "bass" ? "bass" : mode === "comping" ? "comping" : "melodic-fill",
      meter, ticksPerBeat: tpb, lengthTicks: heard.lengthTicks,
      frames: heard.frames as HarmonicFrame[],
    },
  );
  // Keep to the register it was played in, with a little room.
  const pitches = heard.notes.map((n) => n.pitch);
  let low = Math.min(...pitches) - 2;
  let high = Math.max(...pitches) + 2;
  if (high - low < 14) { const mid = Math.round((low + high) / 2); low = mid - 7; high = mid + 7; }
  // Each round is GloriArp's next pass over the same source, laid end to end.
  const rounds = Math.max(1, Math.min(16, Math.round(opts.rounds ?? 1)));
  const notes: Note[] = [];
  const notices = new Set<string>();
  let offset = 0, bars = 0;
  for (let r = 0; r < rounds; r++) {
    const out = groove(source, {
      progression: opts.progression,
      ...(opts.bars !== undefined ? { bars: opts.bars } : {}),
      seed: opts.seed ?? 1,
      pass: (opts.pass ?? 0) + r,
      range: { low: Math.max(0, low), high: Math.min(127, high) },
      ...(opts.variety !== undefined ? { variety: opts.variety } : {}),
      ...(opts.pocket !== undefined ? { pocket: opts.pocket } : {}),
      ...(opts.morph !== undefined ? { morph: opts.morph } : {}),
      traceLevel: "summary",
    });
    const totalTicks = out.frames[out.frames.length - 1]!.end;
    for (const e of out.phrase.events) {
      if (e.note === undefined || e.onset >= totalTicks) continue;
      notes.push({ pitch: e.note, start: offset + e.onset, dur: Math.max(1, Math.min(e.duration, totalTicks - e.onset)), vel: e.velocity });
    }
    out.notices.forEach((n) => notices.add(n));
    offset += totalTicks;
    bars += Math.max(1, Math.round(totalTicks / barTicks(tpb, meter)));
  }
  return { loop: toLoop(notes, bars), notes, bars, meter, ticksPerBeat: tpb, notices: [...notices] };
}
