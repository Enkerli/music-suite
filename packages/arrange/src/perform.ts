/**
 * Playing what was written (docs/CONSORT_EXPRESSION.md): the parts as the
 * arranger wrote them in, the notes as a section might play them out, with
 * per-voice controller curves (pitch bend, CC74 "slide", channel pressure).
 *
 * A separate, pure step after arranging: the written notes are never changed,
 * so files, scores and the taste learning see the score, and only what is
 * heard is played. Seeded: the same parts and options give the same take.
 *
 * Every piece is its own function: swing, metric weight and accents, the
 * phrase, the timing and dynamics walks (Serpe's microtiming model), the
 * vibrato and pressure curves, MPE channels, and the MIDI they become.
 */

import type { MidiNote } from "@enkerli/midi";
import { rng } from "./preference.js";
import { adaptiveTuning, tuningCurve, DEFAULT_TUNING, type AdaptiveTuningOptions } from "./tune.js";

export interface PerformNote {
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity?: number;
  /** The note's own tuning (a singer's, from a converted take), in cents from its pitch: it rides on the note's bend. */
  cents?: number;
  /** Where the note was sung, in ticks on the same grid (fractional): `asSung` plays it there. */
  sung?: { startTick: number; durationTicks: number };
}

/** One part: its notes (a line: no two at once), whether it carries the melody, its channel (0-15). */
export interface PerformPart {
  notes: readonly PerformNote[];
  lead?: boolean;
  channel: number;
}

export interface VibratoOptions {
  /** Full depth, in cents either side. */
  depth: number;
  /** Rate it settles at, in Hz. */
  rate: number;
  /** Seconds before it starts. */
  delay: number;
  /** Seconds it takes to grow to full depth. */
  grow: number;
  /** 0-1: how much slower it starts and how far it wanders. */
  drift: number;
}

export interface PerformOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** A tick where a bar begins (a pickup's length; default 0): the metre, swing and accents count from it. */
  barStart?: number;
  bpm?: number;
  seed?: number;
  /** Long-short ratio of eighth pairs: 1 straight, 2 a triplet's 2:1, 3 a dotted eighth and sixteenth. */
  swing?: number;
  /** 0-1: the swing moves a little from beat to beat, every part together, as singers' lilt does
   *  (1: the offbeat wanders about ±6% of the beat around its swing point). */
  lilt?: number;
  /** 0-1: the tempo breathes, a percent or two a bar, pulled back to the set tempo so it never
   *  wanders off the host's grid (1: as much as the turlutte singers, at most ±80 ms). */
  drift?: number;
  /** 0-1: velocity follows the metre. */
  accents?: number;
  /** 0-1: the line's own accents (top notes, syncopations, after rests) and ghosted notes. */
  jazzAccents?: number;
  /** 0-1: the lead forward, the inner voices beneath it. */
  blend?: number;
  /** 0-1: microtiming (1 is about ±25 ms). */
  timing?: number;
  /** 0-1: phrase arcs and a slow walk in the dynamics. */
  dynamics?: number;
  vibrato?: Partial<VibratoOptions>;
  /** 0-1: pressure moving with the vibrato. */
  tremolo?: number;
  /** 0-1: accented notes and upward leaps bend up into the pitch (1: from 60 cents flat, over 80 ms). */
  scoop?: number;
  /** "section": a channel per part. "mpe": a channel per note (member channels 2-15). */
  output?: "section" | "mpe";
  /** Pitch-bend range in semitones (default 2 for a section, 48 for MPE). */
  bendRange?: number;
  /** Curves are sampled about this often, in milliseconds. */
  controlStepMs?: number;
  /**
   * The lead as it was sung: its notes where their `sung` places are, and every part with it (a
   * written tick goes where the lead's sung places put it, between them in proportion). No swing,
   * lilt, drift or timing walk: the singer's own timing replaces them; the other parts keep their
   * small leads and lags.
   */
  asSung?: boolean;
  /**
   * Adaptive tuning (tune.ts): voices tune to one another. Off when absent (equal temperament).
   * Each note's cents ride on its bend: from its melodic pitch, settling into the chord over `glideMs`.
   */
  tuning?: (Omit<AdaptiveTuningOptions, "ticksPerBeat" | "beatsPerBar" | "bpm"> & { glideMs?: number }) | null;
}

export const DEFAULT_VIBRATO: VibratoOptions = Object.freeze({ depth: 15, rate: 5.3, delay: 0.28, grow: 0.45, drift: 0.4 });

/** Where to start; the page shows these as the defaults. */
export const DEFAULT_PERFORM = Object.freeze({
  swing: 1, lilt: 0, drift: 0, accents: 0.5, jazzAccents: 0.4, blend: 0.5, timing: 0.35, dynamics: 0.4,
  tremolo: 0.25, scoop: 0.3, output: "section" as const, controlStepMs: 12,
});

/**
 * Feels: settings that go together, learned from players or singers. A role may name one
 * (`RoleSpec.feel`), and the page applies it when the role is picked.
 */
export const FEELS = Object.freeze({
  /** The lead singer of a *Turlutte des 33 voleurs* recording (turlutte-sketches analysis, 2026-12):
   *  the offbeat eighth at 0.58 of the beat (1.38:1) and moving from beat to beat (IQR 0.085 of a beat),
   *  the tempo a few percent faster or slower from bar to bar (about 1.5%), onsets within about 23 ms. */
  turlutte: { swing: 1.38, lilt: 1, drift: 1, timing: 0.6 },
} as const);
export type FeelId = keyof typeof FEELS;

/** Sampled curves of one note, from its start: one value per `stepTicks`. */
export interface NoteCurve {
  stepTicks: number;
  /** Cents from the note's pitch. */
  bend: number[];
  /** 0-1. */
  pressure: number[];
  /** 0-1 (CC74). */
  slide: number[];
}

export interface PlayedNote extends MidiNote {
  velocity: number;
  channel: number;
  /** Index of the part it belongs to. */
  part: number;
  /** 0-1: how accented the line makes it (drives scoops and brightness). */
  accent: number;
  curve: NoteCurve;
  /** The note's own tuning (PerformNote.cents) is in its bend, and in `cents`. */
  singer?: boolean;
  /** Adaptive tuning or the singer's own: where the note settles, in cents from equal temperament (already in its bend). */
  cents?: number;
}

/** The member channels of an MPE lower zone used here (0-based: MIDI channels 2-15); 16 stays for the chords. */
export const MPE_MEMBERS = Array.from({ length: 14 }, (_, i) => i + 1);

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// ─── Swing ───────────────────────────────────────────────────────────────────

/** Is a tick on the binary grid (thirty-seconds), as against a tuplet? */
export function onBinaryGrid(tick: number, tpb: number): boolean {
  const p = ((tick % tpb) + tpb) % tpb;
  return Math.abs((p * 8) / tpb - Math.round((p * 8) / tpb)) < 1e-9;
}

/**
 * Where a written tick is heard at a swing ratio: the offbeat eighth moves to r/(1+r)
 * of the beat and everything on the binary grid moves proportionally within its half.
 * Tuplets are already uneven: they stay where they are.
 */
export function swingTick(tick: number, ratio: number, tpb: number, shift = 0): number {
  if (!(ratio > 1) && !shift) return tick;
  if (!onBinaryGrid(tick, tpb)) return tick;
  const beat = Math.floor(tick / tpb) * tpb, p = tick - beat, half = tpb / 2;
  const s = clamp((Math.max(1, ratio) / (1 + Math.max(1, ratio)) + shift), 0.4, 0.8) * tpb;
  return beat + (p <= half ? (p / half) * s : s + ((p - half) / half) * (tpb - s));
}

/**
 * The lilt: for each beat, how far its offbeat moves from the swing point, as a fraction of the
 * beat. A correlated walk (a beat leans like the one before it), the same for every part.
 */
export function liltShifts(beats: number, lilt: number, rand: () => number): number[] {
  let x = 0; const out: number[] = [];
  for (let b = 0; b < beats; b++) {
    const g = (rand() + rand() + rand() - 1.5) * 2;          // about N(0, 1)
    x = 0.6 * x + 0.8 * g;
    out.push(clamp(x, -2.5, 2.5) * 0.06 * lilt);
  }
  return out;
}

/**
 * The drift: for each bar start, how far (ms) the ensemble is ahead (-) or behind (+) the set
 * tempo. The tempo moves by about 1.5% from bar to bar at full drift, and the offset is pulled back each
 * bar, so it stays within ±80 ms.
 */
export function driftOffsets(bars: number, barSeconds: number, drift: number, rand: () => number): number[] {
  let tempo = 0, off = 0; const out: number[] = [0];
  for (let b = 0; b < bars; b++) {
    const g = (rand() + rand() + rand() - 1.5) * 2;
    tempo = 0.75 * tempo + 0.011 * drift * g;
    off = clamp(0.8 * off + tempo * barSeconds * 1000, -80 * drift, 80 * drift);
    out.push(off);
  }
  return out;
}

// ─── Metre, accents, phrases ─────────────────────────────────────────────────

/** 0-1: how strong a position is. The bar's downbeat 1, the middle beat 0.75, other beats 0.5,
 *  offbeat eighths 0.25, the rest 0.15. */
export function metricWeight(tick: number, tpb: number, bpb: number): number {
  const inBar = ((tick % (tpb * bpb)) + tpb * bpb) % (tpb * bpb);
  if (inBar === 0) return 1;
  if (inBar % tpb === 0) return bpb % 2 === 0 && inBar === (bpb / 2) * tpb ? 0.75 : 0.5;
  return inBar % tpb === tpb / 2 ? 0.25 : 0.15;
}

/**
 * The line's own accents, -1 to 1 per note: its top notes (above the note before, not below
 * the one after), syncopations (an offbeat note held across the next beat), the first note
 * after a rest; an offbeat short note lower than both neighbours in a run of short notes is
 * ghosted (negative).
 */
export function lineAccents(line: readonly PerformNote[], tpb: number): number[] {
  return line.map((n, i) => {
    const prev = line[i - 1], next = line[i + 1];
    let a = 0;
    if (prev && n.pitch > prev.pitch && (!next || n.pitch >= next.pitch)) a += 0.7;
    const off = n.startTick % tpb !== 0;
    const nextBeat = Math.ceil(n.startTick / tpb) * tpb;
    if (off && n.startTick + n.durationTicks > nextBeat) a += 0.8;
    if (!prev || prev.startTick + prev.durationTicks < n.startTick - tpb / 4) a += 0.4;
    const short = (x?: PerformNote) => !!x && x.durationTicks <= tpb / 2;
    if (off && short(n) && short(prev) && short(next) && n.pitch < prev!.pitch && n.pitch < next!.pitch) a -= 0.8;
    return clamp(a, -1, 1);
  });
}

/** Phrases of a line, as [first, last] note indices: a rest of an eighth or more, or a note
 *  of two beats or more, ends one. */
export function phrases(line: readonly PerformNote[], tpb: number): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  line.forEach((n, i) => {
    const next = line[i + 1];
    if (!next || next.startTick - (n.startTick + n.durationTicks) >= tpb / 2 || n.durationTicks >= 2 * tpb) {
      out.push([start, i]);
      start = i + 1;
    }
  });
  return out;
}

/** 0-1 through a phrase: rising to its high point (the first highest note; 0.6 of the way when
 *  that is at an end), falling after it, not all the way. */
export function phraseArc(line: readonly PerformNote[], [a, b]: [number, number]): number[] {
  const n = b - a + 1;
  if (n <= 1) return [0.5];
  let top = a;
  for (let i = a; i <= b; i++) if (line[i]!.pitch > line[top]!.pitch) top = i;
  let peak = (top - a) / (n - 1);
  if (peak < 0.15 || peak > 0.9) peak = 0.6;
  return Array.from({ length: n }, (_, k) => {
    const x = k / (n - 1);
    return x <= peak ? x / peak : 1 - ((x - peak) / (1 - peak)) * 0.8;
  });
}

// ─── Walks (Serpe's microtiming model, @enkerli/upi microtiming.js) ──────────

/** How hard a position is pulled back to zero, by its metric weight (Serpe's anchors). */
const anchorOf = (w: number) => (w >= 1 ? 0.85 : w >= 0.75 ? 0.55 : w >= 0.5 ? 0.4 : 0.15);

/**
 * A correlated, mean-reverting walk over onsets, -1 to 1: it leans and settles, pulled home
 * hardest where the metre is strongest, and the bar's downbeat is the reference (0). Not
 * cumulative: each value is a displacement from the written position, so nothing drifts.
 * The same model as Serpe's microtiming (MAX_SHIFT 0.45, WALK_SCALE 0.75), normalized.
 */
export function walk(weights: readonly number[], depth: number, rand: () => number, pinDownbeats = true): number[] {
  let drift = 0;
  return weights.map((w) => {
    drift = drift * (1 - anchorOf(w)) + (rand() * 2 - 1) * depth * 0.75;
    const d = clamp(drift, -0.45, 0.45) / 0.45;
    return pinDownbeats && w >= 1 ? 0 : d;
  });
}

// ─── Curves ──────────────────────────────────────────────────────────────────

export interface CurveInput {
  seconds: number;
  velocity: number;
  accent: number;
  lead: boolean;
  /** Cents to start below the pitch (0: no scoop). */
  scoopCents: number;
  vibrato: VibratoOptions;
  tremolo: number;
  /** Seed for this note's wander and rate. */
  seed: number;
}

/**
 * One note's curves, sampled every `stepSeconds` from its start.
 * Vibrato: nothing for `delay`, then it grows (smoothly) to full depth over `grow`; its rate
 * starts slower by up to 12% × drift and settles, with a slow wander; the phase is integrated,
 * so the rate can move without a jump. Notes too short for it get none. Inner parts get 60% of
 * the depth and their own rate, so they don't lock together.
 * Pressure: from the velocity; a short rise at the start, long notes dip and swell a little;
 * the tremolo moves it in phase with the vibrato. Slide (CC74) follows pressure and accent.
 */
export function noteCurves(c: CurveInput, stepSeconds: number): { bend: number[]; pressure: number[]; slide: number[] } {
  const r = rng(c.seed);
  const v = c.vibrato;
  const depth = v.depth * (c.lead ? 1 : 0.6);
  const rate = v.rate * (1 + (r() - 0.5) * 0.08);
  const wanderHz = 0.5 + r() * 0.5, wanderPhase = r() * Math.PI * 2;
  const vib = depth > 0 && c.seconds >= v.delay + 0.15;
  const base = clamp(c.velocity / 127, 0.15, 1);
  const long = c.seconds >= 0.6;
  const steps = Math.max(1, Math.ceil(c.seconds / stepSeconds));
  const bend: number[] = [], pressure: number[] = [], slide: number[] = [];
  let phase = 0;
  for (let k = 0; k <= steps; k++) {
    const t = Math.min(c.seconds, k * stepSeconds);
    const env = vib ? smooth((t - v.delay) / Math.max(0.01, v.grow)) : 0;
    const hz = rate * (1 - v.drift * 0.12 * (1 - env)) * (1 + v.drift * 0.04 * Math.sin(2 * Math.PI * wanderHz * t + wanderPhase));
    if (k > 0) phase += 2 * Math.PI * hz * stepSeconds;
    const osc = Math.sin(phase);
    const scoop = c.scoopCents > 0 && t < 0.08 ? -c.scoopCents * (1 - t / 0.08) ** 2 : 0;
    bend.push(scoop + depth * env * osc);
    const x = t / c.seconds;
    let p = base * (0.7 + 0.3 * smooth(t / 0.03));
    if (long) p *= 1 - 0.12 * Math.sin(Math.PI * x) + 0.08 * x;
    p *= 1 + c.tremolo * 0.25 * env * osc;
    p = clamp(p, 0, 1);
    pressure.push(p);
    slide.push(clamp(0.3 + 0.45 * p + 0.15 * c.accent, 0, 1));
  }
  return { bend, pressure, slide };
}

// ─── Channels ────────────────────────────────────────────────────────────────

/** A channel per note from the MPE members: a free one, the one released longest ago first
 *  (so a release tail is left alone as long as possible); if all are busy, the one ending soonest. */
export function assignMpeChannels<T extends { startTick: number; durationTicks: number; channel: number }>(
  notes: readonly T[], members: readonly number[] = MPE_MEMBERS,
): T[] {
  const freeAt = new Map(members.map((m) => [m, -Infinity]));
  return [...notes].sort((a, b) => a.startTick - b.startTick).map((n) => {
    let pick = members[0]!, best = Infinity, soonest = Infinity, busyPick = members[0]!;
    for (const m of members) {
      const f = freeAt.get(m)!;
      if (f <= n.startTick && f < best) { best = f; pick = m; }
      if (f < soonest) { soonest = f; busyPick = m; }
    }
    const ch = best === Infinity ? busyPick : pick;
    freeAt.set(ch, n.startTick + n.durationTicks);
    return { ...n, channel: ch };
  });
}

// ─── The whole step ──────────────────────────────────────────────────────────

/** Play the parts: swing, accents, blend, microtiming and dynamics, and each note's curves. */
export function perform(parts: readonly PerformPart[], opts: PerformOptions = {}): PlayedNote[] {
  const tpb = opts.ticksPerBeat ?? 480;
  const bpb = opts.beatsPerBar ?? 4;
  // Bars that don't start at 0 (a pickup): move everything so they do, play, move it back.
  const bar = tpb * bpb;
  const shift = opts.barStart ? ((bar - (opts.barStart % bar)) % bar + bar) % bar : 0;
  if (shift) {
    const moved = parts.map((p) => ({ ...p, notes: p.notes.map((n) => ({ ...n, startTick: n.startTick + shift })) }));
    const { barStart: _, ...rest } = opts;
    return perform(moved, rest).map((n) => ({ ...n, startTick: Math.max(0, n.startTick - shift) }));
  }
  const bpm = opts.bpm ?? 120;
  const seed = opts.seed ?? 1;
  const o = { ...DEFAULT_PERFORM, ...opts };
  const vibrato: VibratoOptions = { ...DEFAULT_VIBRATO, ...(opts.vibrato ?? {}) };
  const msToTicks = (ms: number) => (ms / 1000) * (bpm / 60) * tpb;
  const secPerTick = 60 / bpm / tpb;
  if (!parts.length) return [];
  const li = Math.max(0, parts.findIndex((p) => p.lead));
  const lines = parts.map((p) => [...p.notes].sort((a, b) => a.startTick - b.startTick));
  const lead = lines[li]!;
  const tune = opts.tuning ? adaptiveTuning(lines, li, { ...opts.tuning, ticksPerBeat: tpb, beatsPerBar: bpb, bpm }) : null;
  const glide = (opts.tuning?.glideMs ?? DEFAULT_TUNING.glideMs) / 1000;

  // Accents: the lead's, where a part starts with the lead (a section phrases together); its own elsewhere.
  const leadAccent = new Map<number, number>();
  lineAccents(lead, tpb).forEach((a, i) => leadAccent.set(lead[i]!.startTick, a));
  const accents = lines.map((line, pi) => {
    const own = lineAccents(line, tpb);
    return line.map((n, i) => (pi !== li && leadAccent.has(n.startTick) ? leadAccent.get(n.startTick)! : own[i]!));
  });

  // Phrases and arcs, from the lead: by tick, for every part.
  const arcAt = new Map<number, { arc: number; x: number }>();
  for (const ph of phrases(lead, tpb)) {
    const arc = phraseArc(lead, ph);
    const n = ph[1] - ph[0] + 1;
    for (let i = ph[0]; i <= ph[1]; i++) arcAt.set(lead[i]!.startTick, { arc: arc[i - ph[0]]!, x: n > 1 ? (i - ph[0]) / (n - 1) : 0.5 });
  }
  const arcFor = (tick: number) => {
    if (arcAt.has(tick)) return arcAt.get(tick)!;
    let best: { arc: number; x: number } = { arc: 0.5, x: 0.5 }, bt = -Infinity;
    for (const [t, v] of arcAt) if (t <= tick && t > bt) { bt = t; best = v; }
    return best;
  };

  // Walks over every onset of the ensemble, so parts starting together move together.
  const onsets = [...new Set(lines.flat().map((n) => n.startTick))].sort((a, b) => a - b);
  const weights = onsets.map((t) => metricWeight(t, tpb, bpb));
  const timeWalk = walk(weights, o.timing, rng(seed * 7 + 1));
  const velWalk = walk(weights, o.dynamics, rng(seed * 7 + 2), false);
  const at = new Map(onsets.map((t, i) => [t, i]));
  const MAX_MS = 25;

  // The lilt and the drift: the whole ensemble's, so parts stay together.
  const lastTick = Math.max(...lines.flat().map((x) => x.startTick + x.durationTicks), 0);
  const lilts = o.lilt > 0 ? liltShifts(Math.ceil(lastTick / tpb) + 2, o.lilt, rng(seed * 7 + 3)) : [];
  const drifts = o.drift > 0 ? driftOffsets(Math.ceil(lastTick / bar) + 2, bar * secPerTick, o.drift, rng(seed * 7 + 4)) : [];
  const warp = opts.asSung ? sungWarp(lead) : null;
  const heard = warp ?? ((t: number) => swingTick(t, o.swing, tpb, lilts[Math.floor(t / tpb)] ?? 0));
  const driftMs = (t: number) => {
    if (!drifts.length) return 0;
    const b = Math.floor(t / bar), f = t / bar - b;
    return (drifts[b] ?? 0) * (1 - f) + (drifts[b + 1] ?? drifts[b] ?? 0) * f;
  };

  // Each player is a little early or late of the others, and a little loose (not the lead: the reference).
  const players = parts.map((_, pi) => {
    const r = rng(seed * 31 + pi * 977 + 5);
    return { bias: pi === li ? 0 : (r() * 2 - 1) * 4 * o.timing, r };
  });

  const n = parts.length;
  const out: PlayedNote[] = [];
  lines.forEach((line, pi) => {
    const pl = players[pi]!;
    const starts = line.map((nt) => {
      const k = at.get(nt.startTick)!;
      const arc = arcFor(nt.startTick);
      const lean = o.timing * (arc.x - 0.4) * 10; // pushes into the phrase, lays back at its end (ms)
      const loose = pi === li ? 0 : (pl.r() * 2 - 1) * 3 * o.timing;
      if (warp) return Math.max(0, (pi === li && nt.sung ? nt.sung.startTick : warp(nt.startTick)) + msToTicks(pl.bias + loose));
      const ms = timeWalk[k]! * MAX_MS * o.timing + lean + pl.bias + loose + driftMs(nt.startTick);
      return Math.max(0, heard(nt.startTick) + msToTicks(ms));
    });
    const blendOffset = pi === li ? 10 : n >= 3 && pi === n - 1 ? -6 : -14;
    line.forEach((nt, i) => {
      const next = line[i + 1];
      const writtenEnd = nt.startTick + nt.durationTicks;
      let end = next && writtenEnd >= next.startTick ? starts[i + 1]! : heard(writtenEnd) + (starts[i]! - heard(nt.startTick));
      if (warp && pi === li && nt.sung) end = nt.sung.startTick + nt.sung.durationTicks;
      if (next) end = Math.min(end, starts[i + 1]!);
      const start = starts[i]!;
      const dur = Math.max(tpb / 64, end - start);
      const k = at.get(nt.startTick)!;
      const m = metricWeight(nt.startTick, tpb, bpb);
      const a = accents[pi]![i]!;
      const arc = arcFor(nt.startTick).arc;
      const vel = (nt.velocity ?? 96)
        + o.accents * (m - 0.5) * 24
        + o.jazzAccents * a * 18
        + o.dynamics * ((arc - 0.5) * 14 + velWalk[k]! * 6)
        + o.blend * blendOffset;
      const accent = clamp(a * o.jazzAccents * 1.5, 0, 1);
      const prev = line[i - 1];
      const leapUp = !!prev && nt.pitch - prev.pitch >= 3;
      const seconds = dur * secPerTick;
      const scoopCents = o.scoop > 0 && seconds >= 0.12 && (a >= 0.5 || leapUp) ? o.scoop * 60 * (0.5 + 0.5 * Math.max(accent, leapUp ? 0.5 : 0)) : 0;
      const stepSeconds = Math.max(0.004, o.controlStepMs / 1000);
      const curves = noteCurves({
        seconds, velocity: vel, accent, lead: pi === li, scoopCents, vibrato, tremolo: o.tremolo,
        seed: seed * 7919 + pi * 104729 + i * 31,
      }, stepSeconds);
      // The singer's own tuning (a converted take) rides on the bend; adaptive tuning leaves those notes alone.
      const own = nt.cents ?? 0;
      if (own) curves.bend = curves.bend.map((b) => b + own);
      let cents: number | undefined;
      if (tune && !own) {
        cents = tune.cents[pi]![i]!;
        const t = tuningCurve(tune.melodic[pi]![i]!, cents, seconds, stepSeconds, glide);
        curves.bend = curves.bend.map((b, k) => b + t[k]!);
      }
      out.push({
        pitch: nt.pitch, startTick: start, durationTicks: dur,
        velocity: Math.round(clamp(vel, 1, 127)), channel: parts[pi]!.channel, part: pi, accent,
        curve: { stepTicks: stepSeconds / secPerTick, ...curves },
        ...(own ? { singer: true, cents: own } : cents !== undefined ? { cents } : {}),
      });
    });
  });
  const sorted = out.sort((x, y) => x.startTick - y.startTick || x.part - y.part);
  return o.output === "mpe" ? assignMpeChannels(sorted) : sorted;
}

/**
 * Written ticks to where a line was sung: through its notes' (written start, sung start) pairs,
 * in proportion between them, by the nearest pair's offset outside them. Null without sung places.
 */
export function sungWarp(line: readonly PerformNote[]): ((tick: number) => number) | null {
  const pts = line.filter((n) => n.sung).map((n) => [n.startTick, n.sung!.startTick] as const).sort((a, b) => a[0] - b[0]);
  if (!pts.length) return null;
  return (t: number) => {
    if (t <= pts[0]![0]) return t + pts[0]![1] - pts[0]![0];
    const last = pts[pts.length - 1]!;
    if (t >= last[0]) return t + last[1] - last[0];
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m]![0] <= t) lo = m; else hi = m; }
    const [a, sa] = pts[lo]!, [b, sb] = pts[hi]!;
    return sa + ((t - a) / (b - a)) * (sb - sa);
  };
}

// ─── MIDI ────────────────────────────────────────────────────────────────────

/** A controller event: when (ticks) and its raw bytes (status, data1[, data2]). */
export interface ControlEvent { tick: number; bytes: number[] }

/** 14-bit bend for cents at a range in semitones (8192 is none). */
export function bendValue(cents: number, rangeSemitones: number): number {
  return Math.round(clamp(8192 + (cents / (rangeSemitones * 100)) * 8192, 0, 16383));
}

/**
 * The notes' curves as MIDI: pitch bend, CC74 and channel pressure on each note's channel,
 * only where a value changes. A note's first values come at its start (before its note-on,
 * where the player puts events first); a channel keeps its last values between notes.
 */
export function controlEvents(notes: readonly PlayedNote[], opts: { bendRange?: number; output?: "section" | "mpe" } = {}): ControlEvent[] {
  const range = opts.bendRange ?? (opts.output === "mpe" ? 48 : 2);
  const last = new Map<string, number>();
  const out: ControlEvent[] = [];
  const emit = (tick: number, ch: number, kind: "b" | "c" | "p", v: number) => {
    const key = `${ch}${kind}`;
    if (last.get(key) === v) return;
    last.set(key, v);
    if (kind === "b") out.push({ tick, bytes: [0xe0 | ch, v & 0x7f, v >> 7] });
    else if (kind === "c") out.push({ tick, bytes: [0xb0 | ch, 74, v] });
    else out.push({ tick, bytes: [0xd0 | ch, v] });
  };
  // Through time, so a channel's values follow one another (and the dedup is per channel).
  const order = [...notes].sort((a, b) => a.startTick - b.startTick);
  const samples: { tick: number; ch: number; b: number; c: number; p: number; first: boolean }[] = [];
  for (const nt of order) {
    const { stepTicks, bend, pressure, slide } = nt.curve;
    for (let k = 0; k < bend.length; k++) {
      const tick = nt.startTick + Math.min(k * stepTicks, nt.durationTicks);
      if (k > 0 && tick >= nt.startTick + nt.durationTicks) break;
      samples.push({ tick, ch: nt.channel, b: bendValue(bend[k]!, range), c: Math.round(slide[k]! * 127), p: Math.round(pressure[k]! * 127), first: k === 0 });
    }
  }
  samples.sort((a, b) => a.tick - b.tick || Number(b.first) - Number(a.first));
  for (const s of samples) { emit(s.tick, s.ch, "b", s.b); emit(s.tick, s.ch, "c", s.c); emit(s.tick, s.ch, "p", s.p); }
  return out;
}

const rpn = (ch: number, msb: number, lsb: number, value: number): number[][] => [
  [0xb0 | ch, 101, msb], [0xb0 | ch, 100, lsb], [0xb0 | ch, 6, value], [0xb0 | ch, 38, 0],
  [0xb0 | ch, 101, 127], [0xb0 | ch, 100, 127],
];

/**
 * What a synth needs to be told once: for MPE, the lower zone (the MPE configuration message
 * on channel 1, members 2-15) and the bend ranges (48 on the members, 2 on channel 1); for a
 * section, MPE off and the bend range on each part's channel.
 */
export function setupMessages(output: "section" | "mpe", channels: readonly number[], bendRange?: number): number[][] {
  if (output === "mpe") {
    const range = bendRange ?? 48;
    return [...rpn(0, 0, 6, MPE_MEMBERS.length), ...rpn(0, 0, 0, 2), ...MPE_MEMBERS.flatMap((m) => rpn(m, 0, 0, range))];
  }
  const range = bendRange ?? 2;
  return [...rpn(0, 0, 6, 0), ...[...new Set(channels)].sort((a, b) => a - b).flatMap((c) => rpn(c, 0, 0, range))];
}
