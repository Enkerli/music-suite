/**
 * The gesture layer: one bar of incoming MIDI → one CELL.
 *
 * A cell is what a player does in a bar, with the harmony taken out:
 *
 *   hits   — the moments something sounds (a stab, a ghost dyad, a bass note),
 *            each on a grid STEP plus its MICRO-timing offset in ticks
 *   tones  — inside a hit, bottom to top: the remembered function (harmony.ts),
 *            the source pitch (so the voicing's SHAPE survives), velocity,
 *            duration, and a small spread (a strum or a rolled chord)
 *
 * Keeping the whole bar together, instead of averaging each step on its own,
 * is the point: a funk comp is a gesture, and a stab on the "e" of 2 belongs
 * with the ghost before it. Averages are kept too (model.ts) for variation.
 *
 * Every time value inside a cell is at the model's own time base, MODEL_TPB
 * ticks per beat, whatever the source file used.
 */

import { encodeTone, mod12, chordShape, type Tone } from "./harmony.js";
import type { Chord, ChordSpan, Clip, Meter, Mode, Note } from "./types.js";

/** The learner's internal resolution: 480 ticks per beat, like GloriArp. */
export const MODEL_TPB = 480;

export interface CellTone {
  tone: Tone;
  /** Source pitch, kept for the voicing shape and the contour. */
  pitch: number;
  vel: number;
  /** Duration, model ticks. */
  dur: number;
  /** Onset relative to the hit's own onset, model ticks (≥ 0): strum/roll spread. */
  spread: number;
}

export interface Hit {
  /** Grid step within the bar, 0-based. */
  step: number;
  /** Signed offset of the hit's first onset from its step, model ticks. */
  micro: number;
  /** Root pitch class of the source chord this hit was heard over (−1: none). */
  srcRootPc: number;
  /** Bottom → top. */
  tones: CellTone[];
}

export interface Cell {
  hits: Hit[];
  /** Where it came from: file and bar (1-based). */
  source: string;
  bar: number;
  /** The chord(s) it was heard over, for inspect and traces. */
  chords: string[];
}

/** Steps per beat: 4 = sixteenths, 3 = triplet eighths, 6 = sextuplets, 2 = eighths. */
export type Grid = 2 | 3 | 4 | 6;

/**
 * Pick the grid that explains the onsets best. Ties (and sparse clips) go to
 * sixteenths, the common case. A forced grid always wins.
 */
export function detectGrid(clips: Clip[]): Grid {
  const err = (g: Grid) => {
    let sum = 0, n = 0;
    for (const c of clips) {
      const step = c.context.ticksPerBeat / g;
      for (const note of c.notes) {
        const r = note.start / step;
        sum += Math.abs(r - Math.round(r)); // in steps of this grid
        n++;
      }
    }
    // Normalise to beats so grids with smaller steps are not favoured for free.
    return n ? sum / n / g : 0;
  };
  const e4 = err(4), e3 = err(3), e6 = err(6);
  if (e3 < e4 * 0.6 && e3 <= e6 * 1.1) return 3;
  if (e6 < e4 * 0.6 && e6 < e3 * 0.8) return 6;
  return 4;
}

/** Bar length in the source's ticks. A "beat" is one denominator unit. */
export function barTicks(tpb: number, meter: Meter): number {
  return Math.round((tpb * 4 * meter.numerator) / meter.denominator);
}

/** The chord in effect at a tick, or null. */
export function chordAt(spans: ChordSpan[] | undefined, tick: number): Chord | null {
  if (!spans?.length) return null;
  for (const s of spans) if (tick >= s.start && tick < s.end) return s.chord;
  // Past the last span (a clip that rings over): keep the last chord.
  const last = spans[spans.length - 1]!;
  return tick >= last.end ? last.chord : spans[0]!.chord;
}

export interface CellOptions {
  mode: Mode;
  grid: Grid;
  /** Notes starting within this fraction of a step of each other form one hit. */
  simultaneity?: number;
}

/**
 * Cut a clip into bars and turn each bar into a cell. Empty bars are kept
 * (a rest is part of the gesture) except trailing ones.
 */
export function clipToCells(clip: Clip, opts: CellOptions): Cell[] {
  const { ticksPerBeat: tpb, meter } = clip.context;
  const bar = barTicks(tpb, meter);
  const scale = MODEL_TPB / tpb;
  const beatsPerBar = (meter.numerator * 4) / meter.denominator;
  const stepsPerBar = Math.round(beatsPerBar * opts.grid);
  const stepSrc = tpb / opts.grid;
  const simul = stepSrc * (opts.simultaneity ?? 0.3);
  const mono = opts.mode === "bass" || opts.mode === "melody";

  const lastEnd = clip.notes.reduce((m, n) => Math.max(m, n.start), 0);
  const length = clip.lengthTicks ?? Math.max(bar, Math.ceil((lastEnd + 1) / bar) * bar);
  const nBars = Math.max(1, Math.round(length / bar));

  // 1. Group into hits over the whole clip (a hit near a barline belongs to
  //    the bar its grid step lands in, so pushes and drags stay where heard).
  const sorted = [...clip.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  const groups: Note[][] = [];
  for (const n of sorted) {
    const g = groups[groups.length - 1];
    if (!mono && g && n.start - g[0]!.start <= simul) g.push(n);
    else groups.push([n]);
  }

  const cells: Cell[] = Array.from({ length: nBars }, (_, b) => ({
    hits: [], source: clip.source, bar: b + 1, chords: [],
  }));

  for (const g of groups) {
    const t0 = g[0]!.start;
    const absStep = Math.round(t0 / stepSrc);
    const b = Math.min(nBars - 1, Math.floor(absStep / stepsPerBar));
    if (b < 0) continue;
    const step = absStep - b * stepsPerBar;
    if (step >= stepsPerBar) continue;
    // The chord a hit is heard against is the one at its GRID position, so a
    // push that lands a hair early still belongs to the chord it pushes into.
    const chord = opts.mode === "drums" ? null : chordAt(clip.context.chords, absStep * stepSrc);
    const byPitch = [...g].sort((x, y) => x.pitch - y.pitch);
    const tones: CellTone[] = byPitch.map((n) => ({
      tone: encodeTone(n.pitch, chord),
      pitch: n.pitch,
      vel: n.vel,
      dur: Math.max(1, Math.round(n.dur * scale)),
      spread: Math.round((n.start - t0) * scale),
    }));
    const cell = cells[b]!;
    cell.hits.push({
      step,
      micro: Math.round((t0 - absStep * stepSrc) * scale),
      srcRootPc: chord ? chord.rootPc : -1,
      tones,
    });
    if (chord && !cell.chords.includes(chord.symbol)) cell.chords.push(chord.symbol);
  }

  if (opts.mode !== "drums") markApproaches(cells, clip, stepsPerBar);

  // Drop trailing empty bars (a file padded out to 4 bars of nothing).
  while (cells.length > 1 && cells[cells.length - 1]!.hits.length === 0) cells.pop();
  return cells;
}

/**
 * Find the leaning notes. A tone is an APPROACH when it is short, is not a
 * chord tone of its own chord, and a chord tone one or two semitones away
 * sounds within the next two steps. Then it is remembered as "a half-step
 * below the 5th" rather than as an odd tension, and it will lean into the 5th
 * of whatever chord comes next. This is where funk clav chromaticism lives.
 */
function markApproaches(cells: Cell[], clip: Clip, stepsPerBar: number): void {
  const flat: { cellIdx: number; hit: Hit; abs: number }[] = [];
  cells.forEach((c, ci) => c.hits.forEach((h) => flat.push({ cellIdx: ci, hit: h, abs: ci * stepsPerBar + h.step })));
  flat.sort((a, b) => a.abs - b.abs);
  const shortLimit = (MODEL_TPB / 4) * 1.5; // a dotted sixteenth at most
  for (let i = 0; i < flat.length; i++) {
    const { hit, abs } = flat[i]!;
    for (const t of hit.tones) {
      if (t.tone.role === "raw" || t.dur > shortLimit) continue;
      const isChordTone = t.tone.role === "chord" && chordHas(clip, t, hit);
      if (isChordTone) continue;
      // Look ahead up to two steps for a chord tone a semitone or a whole tone away.
      for (let j = i + 1; j < flat.length && flat[j]!.abs - abs <= 2; j++) {
        const target = flat[j]!.hit.tones.find(
          (u) => u.tone.role === "chord" && Math.abs(u.pitch - t.pitch) >= 1 && Math.abs(u.pitch - t.pitch) <= 2,
        );
        if (target && target.tone.role === "chord") {
          t.tone = { role: "approach", fn: target.tone.fn, alt: t.pitch - target.pitch };
          break;
        }
      }
    }
  }
}

/** Is this "chord" tone actually in the source chord (not a borrowed 7th over a triad)? */
function chordHas(clip: Clip, t: CellTone, hit: Hit): boolean {
  if (hit.srcRootPc < 0 || t.tone.role !== "chord") return false;
  const spans = clip.context.chords ?? [];
  const chord = spans.find((s) => s.chord.rootPc === hit.srcRootPc)?.chord;
  if (!chord) return true;
  const s = chordShape(chord);
  return s[t.tone.fn] !== undefined && mod12(chord.rootPc + s[t.tone.fn]!) === mod12(t.pitch);
}

/** A rhythm-only fingerprint of a cell: which steps sound. For dedup and inspect. */
export function cellRhythm(cell: Cell, stepsPerBar: number): string {
  const on = new Array<string>(stepsPerBar).fill(".");
  for (const h of cell.hits) on[h.step] = h.tones.length > 1 ? String(Math.min(9, h.tones.length)) : "x";
  return on.join("");
}
