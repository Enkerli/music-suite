/**
 * Live learning: what a plugin (or a Web MIDI page) hears, bar by bar.
 *
 * The host side captures notes against the host's bars and hands each bar
 * over whole, in quarter notes from the bar's start (CapturedBar). This
 * module turns those bars into clips, learns them into one model per mode,
 * and plays a take back as a loop the host side can schedule (LoopClip).
 *
 * Harmony for a live bar comes, in order, from:
 *   1. chords typed in ("Learn over"), as `given`;
 *   2. a chord channel: notes on that channel are read as the chords being
 *      played against, split wherever new chord notes start (`channel`);
 *   3. the bar's own notes (`detected`).
 * The same chord channel, when followed, is also the progression a take is
 * played over, so a DAW's chord track can steer the output.
 */

import { MODEL_TPB, barTicks } from "./cells.js";
import { generate, type GenerateResult } from "./generate.js";
import { chordFromSymbol, clipFromNotes, detectPerBar } from "./ingest.js";
import { Learner, type LearnerModel } from "./model.js";
import type { ChordSpan, Clip, Meter, Mode, Note } from "./types.js";
import { MODES } from "./types.js";

/** One note of a captured bar. Times in quarter notes from the bar's start; channel 1–16. */
export interface CapturedNote {
  start: number;
  len: number;
  pitch: number;
  vel: number;
  ch: number;
}

/** One bar as the host heard it. */
export interface CapturedBar {
  /** The host's bar number (0-based): consecutive numbers make one phrase. */
  index: number;
  num: number;
  den: number;
  /** The pattern: what is being learned. */
  notes: CapturedNote[];
  /** Notes on the chord channel, if one is set. */
  chordNotes: CapturedNote[];
}

/** A take as the host schedules it: quarter notes, channels 1–16, looping. */
/**
 * A note of a loop the host plays. `glide`, on a take through GloriArp's
 * engine with slides on (shaping.ts): the portamento time in ms the note
 * slides in with, 0 for none; the plugin sends it as CC65 (and CC5) before
 * the note. Absent: the plugin sends no portamento.
 */
export type LoopNote = CapturedNote & { glide?: number };

export interface LoopClip {
  notes: LoopNote[];
  lengthQ: number;
}

export interface LiveOptions {
  /** Chords to learn over, in bar notation ("E♭7", "Dm7 | G7"). Overrides the chord channel. */
  learnOver?: string;
}

const meterOf = (b: { num: number; den: number }): Meter => ({ numerator: b.num, denominator: b.den });
/** Model ticks per quarter note in a meter whose beat is 1/den. */
const ticksPerQuarter = (den: number) => (MODEL_TPB * den) / 4;

function toNotes(notes: CapturedNote[], den: number): Note[] {
  const k = ticksPerQuarter(den);
  return notes.map((n) => ({
    pitch: n.pitch, vel: n.vel, channel: n.ch - 1,
    start: Math.max(0, Math.round(n.start * k)),
    dur: Math.max(1, Math.round(n.len * k)),
  }));
}

/**
 * Chords from a chord channel: a new chord wherever new notes start (within a
 * 32nd of each other), named from the notes sounding there.
 */
export function chordSpansFromNotes(notes: Note[], barLen: number): ChordSpan[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const near = MODEL_TPB / 8;
  const onsets: number[] = [];
  for (const n of sorted)
    if (!onsets.length || n.start - onsets[onsets.length - 1]! > near) onsets.push(n.start);
  const out: ChordSpan[] = [];
  onsets.forEach((t, i) => {
    const end = i + 1 < onsets.length ? onsets[i + 1]! : barLen;
    // Sounding at the onset: started near it, or held over from before.
    const sounding = sorted.filter((n) => n.start <= t + near && n.start + n.dur > t + near / 2)
      .map((n) => ({ ...n, start: 0 }));
    const chord = detectPerBar(sounding, barLen, 1, "comping")[0]?.chord;
    if (!chord) return;
    const prev = out[out.length - 1];
    if (prev && prev.chord.symbol === chord.symbol) prev.end = end;
    else out.push({ start: i === 0 ? 0 : t, end, chord });
  });
  if (out.length) out[out.length - 1]!.end = barLen;
  return out;
}

/** A captured bar as a clip to learn from, or null when there is nothing in it. */
export function barToClip(bar: CapturedBar, mode: Mode, opts: LiveOptions = {}): Clip | null {
  if (!bar.notes.length) return null;
  const meter = meterOf(bar);
  const ctx = { ticksPerBeat: MODEL_TPB, meter };
  const notes = toNotes(bar.notes, bar.den);
  if (mode !== "drums" && !opts.learnOver && bar.chordNotes.length) {
    const spans = chordSpansFromNotes(toNotes(bar.chordNotes, bar.den), barTicks(MODEL_TPB, meter));
    if (spans.length) return clipFromNotes(notes, "live", { ...ctx, chords: spans, chordSource: "channel" }, { mode });
  }
  return clipFromNotes(notes, "live", ctx, { mode, ...(opts.learnOver ? { chords: opts.learnOver } : {}) });
}

/**
 * The progression a run of captured bars was played over (their chord
 * channel), as frames to generate on, and in bar notation for display.
 * Bars with no chord notes carry the last chord on.
 */
export function followedProgression(bars: CapturedBar[]): { frames: ChordSpan[]; text: string } {
  const frames: ChordSpan[] = [];
  const text: string[] = [];
  let offset = 0;
  for (const b of bars) {
    const len = barTicks(MODEL_TPB, meterOf(b));
    const spans = b.chordNotes.length ? chordSpansFromNotes(toNotes(b.chordNotes, b.den), len) : [];
    const last = frames[frames.length - 1];
    if (!spans.length && last) {
      frames.push({ start: offset, end: offset + len, chord: last.chord });
      text.push("%");
    } else if (spans.length) {
      for (const s of spans) frames.push({ start: offset + s.start, end: offset + s.end, chord: s.chord });
      text.push(spans.map((s) => s.chord.symbol).join(" "));
    }
    offset += len;
  }
  return { frames, text: text.join(" | ") };
}

/**
 * Passes of one take, one after the other: a take `rounds` times as long,
 * its frames and trace carried along (the trace marks where each round starts).
 */
export function chainPasses(passes: GenerateResult[], model: LearnerModel): GenerateResult {
  if (passes.length === 1) return passes[0]!;
  const beatsPerBar = (model.meter.numerator * 4) / model.meter.denominator;
  const notes: GenerateResult["notes"] = [];
  const frames: GenerateResult["frames"] = [];
  const trace: string[] = [];
  let offset = 0, bars = 0;
  passes.forEach((p, i) => {
    for (const n of p.notes) notes.push({ ...n, start: n.start + offset });
    for (const f of p.frames) frames.push({ ...f, start: f.start + offset, end: f.end + offset });
    trace.push(`round ${i + 1}`, ...p.trace.map((t) => `  ${t}`));
    offset += Math.round(p.bars * beatsPerBar * p.ticksPerBeat);
    bars += p.bars;
  });
  return { notes, frames, ticksPerBeat: passes[0]!.ticksPerBeat, bars, trace };
}

/** A take, converted for the host: quarter notes, channel 1–16 (drums keep 10 unless told). */
export function takeToLoop(take: GenerateResult, model: LearnerModel, channel?: number): LoopClip {
  const q = 4 / (model.meter.denominator * take.ticksPerBeat);
  const barQ = (model.meter.numerator * 4) / model.meter.denominator;
  const ch = channel ?? (model.mode === "drums" ? 10 : 1);
  return {
    lengthQ: take.bars * barQ,
    notes: take.notes.map((n) => ({
      start: n.start * q, len: Math.max(1 / 64, n.dur * q),
      pitch: n.pitch, vel: n.vel, ch,
    })),
  };
}

export interface TakeOptions {
  /** Bar notation; ignored when `frames` are given. */
  progression?: string;
  frames?: ChordSpan[];
  bars?: number;
  seed?: number;
  pass?: number;
  variation?: number;
  morph?: number;
  /** How often to leave the learned bar order (0…1). */
  wander?: number;
  /**
   * Times round the progression in one loop (1–16). Each round is the next
   * pass of the same take, so the loop drifts and only repeats after this
   * many rounds; the host keeps looping it with the window closed. Default 1.
   */
  rounds?: number;
  /** Output channel 1–16. Default: 10 for drums, 1 otherwise. */
  channel?: number;
}

/** What a session keeps between visits: the mode and one model per mode. */
export interface LiveState {
  mode: Mode;
  models: Partial<Record<Mode, LearnerModel>>;
}

/**
 * One learner per mode, fed bar by bar. Switching mode keeps each mode's
 * model: what was learned as bass stays bass.
 */
export class LiveSession {
  mode: Mode;
  private learners = new Map<Mode, Learner>();
  private lastIndex = new Map<Mode, number>();

  constructor(saved?: Partial<LiveState>) {
    this.mode = saved?.mode && MODES.includes(saved.mode) ? saved.mode : "comping";
    for (const [mode, m] of Object.entries(saved?.models ?? {}) as [Mode, LearnerModel | undefined][])
      if (m && MODES.includes(mode)) this.learners.set(mode, Learner.fromModel(m));
  }

  /**
   * Learn one bar into the current mode's model. Returns false when the bar
   * had nothing to learn, or is in another meter than the model (a meter
   * change mid-session is not folded in wrong; see Learner.observe).
   */
  learnBar(bar: CapturedBar, opts: LiveOptions = {}): boolean {
    const clip = barToClip(bar, this.mode, opts);
    if (!clip) return false;
    let l = this.learners.get(this.mode);
    if (!l) { l = new Learner({ id: `live-${this.mode}`, mode: this.mode }); this.learners.set(this.mode, l); }
    try {
      l.observe(clip, { continues: this.lastIndex.get(this.mode) === bar.index - 1 });
    } catch {
      return false;
    }
    this.lastIndex.set(this.mode, bar.index);
    return true;
  }

  /** Learn a whole clip (a file opened in the plugin) into its mode's model. */
  learnClip(clip: Clip, mode: Mode = this.mode): void {
    let l = this.learners.get(mode);
    if (!l) { l = new Learner({ id: `live-${mode}`, mode }); this.learners.set(mode, l); }
    l.observe(clip);
    this.lastIndex.delete(mode);
  }

  /** Load a model from elsewhere (a file the CLI learned) into its mode. */
  adopt(model: LearnerModel): void {
    this.learners.set(model.mode, Learner.fromModel(model));
    this.lastIndex.delete(model.mode);
  }

  forget(mode: Mode = this.mode): void {
    this.learners.delete(mode);
    this.lastIndex.delete(mode);
  }

  model(mode: Mode = this.mode): LearnerModel | null {
    const l = this.learners.get(mode);
    return l && l.bars > 0 ? l.model() : null;
  }

  bars(mode: Mode = this.mode): number {
    return this.learners.get(mode)?.bars ?? 0;
  }

  /** A take of the current mode's model, ready for the host; null until something is learned. */
  take(opts: TakeOptions = {}): { loop: LoopClip; take: GenerateResult } | null {
    const model = this.model();
    if (!model) return null;
    const rounds = Math.max(1, Math.min(16, Math.round(opts.rounds ?? 1)));
    const first = opts.pass ?? 0;
    const passes: GenerateResult[] = [];
    for (let r = 0; r < rounds; r++) {
      passes.push(generate(model, {
        ...(opts.frames?.length ? { frames: opts.frames } : opts.progression ? { progression: opts.progression } : {}),
        ...(opts.bars ? { bars: opts.bars } : {}),
        seed: opts.seed ?? 1, pass: first + r,
        ...(opts.variation !== undefined ? { variation: opts.variation } : {}),
        ...(opts.morph !== undefined ? { morph: opts.morph } : {}),
        ...(opts.wander !== undefined ? { wander: opts.wander } : {}),
      }));
    }
    const take = chainPasses(passes, model);
    return { loop: takeToLoop(take, model, opts.channel), take };
  }

  state(): LiveState {
    const models: LiveState["models"] = {};
    for (const mode of MODES) { const m = this.model(mode); if (m) models[mode] = m; }
    return { mode: this.mode, models };
  }
}

/** Parse a chord symbol, or null (for a text field the user is typing in). */
export function tryChord(symbol: string): ReturnType<typeof chordFromSymbol> | null {
  try { return chordFromSymbol(symbol); } catch { return null; }
}
