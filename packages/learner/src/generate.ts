/**
 * Generation: a model + a chord progression → a new take.
 *
 * Per bar:
 *
 *   1. CHOOSE a cell — following the learned transitions when the source had
 *      multi-bar clips, otherwise by weight (how often the gesture was heard).
 *      `wander` (0…1) is how often it leaves the learned order for any bar it
 *      heard: a take learned from one long performance has almost one
 *      successor per bar, so without wandering it replays the performance.
 *   2. VARY it — `variation` (0…1) drops a few weak hits, borrows a few hits
 *      other cells played on empty steps, and loosens velocity and timing by
 *      the amounts the source itself varied. 0 replays cells as heard.
 *   3. PLACE each hit on the chord sounding at its grid position. A hit on the
 *      last sixteenth before a change (or a held one on the "and") ANTICIPATES:
 *      it takes the next chord, the funk push.
 *   4. REALIZE the tones (realize.ts) and clip notes so stale harmony does not
 *      ring into the next chord.
 *
 * Randomness is the suite's: `morpher(seed, pass, morph)`. The seed names the
 * take; each pass is the next time round the loop, where a `morph` fraction of
 * the decisions re-roll, so a groove drifts instead of jumping.
 */

import { morpher } from "@enkerli/upi";
import { parseSpelled, transposeSpelled, formatSpelled, spellInChordContext } from "@enkerli/theory";
import { framesFromProgression } from "@enkerli/accompaniment";
import { toneLabel, mod12, type Tone } from "./harmony.js";
import { voiceCompHit, voiceLineNote, type CompState, type LineState } from "./realize.js";
import type { Hit } from "./cells.js";
import type { LearnerModel } from "./model.js";
import type { Chord, ChordSpan, Note } from "./types.js";

export interface GenerateOptions {
  /** Bar notation, e.g. "Dm7 | G7 | Cmaj7 | A7♭9". Not needed for drums. */
  progression?: string;
  /** Or explicit frames, model ticks (480 per beat). */
  frames?: ChordSpan[];
  /** Bars to generate. Default: the progression's length (4 for drums without one). */
  bars?: number;
  /** Names the take. Default 1. */
  seed?: number;
  /** The loop round. 0 = the take itself. */
  pass?: number;
  /** How much each pass re-rolls (0…1). Default 0.3. */
  morph?: number;
  /** How far from the cells as heard (0…1). Default 0.25. */
  variation?: number;
  /** How often to leave the learned bar order (0…1). Default 0.25. */
  wander?: number;
  /** Let late hits take the next chord. Default true. */
  anticipate?: boolean;
  /** Key for Roman-numeral progressions. */
  tonic?: string;
  keyMode?: "major" | "minor";
}

export interface GenerateResult {
  notes: Note[];
  frames: ChordSpan[];
  ticksPerBeat: number;
  bars: number;
  /** One line per bar and per hit: what was chosen and why. */
  trace: string[];
}

export function generate(model: LearnerModel, opts: GenerateOptions = {}): GenerateResult {
  const tpb = model.ticksPerBeat;
  const beatsPerBar = (model.meter.numerator * 4) / model.meter.denominator;
  const barLen = Math.round(beatsPerBar * tpb);
  const stepTicks = tpb / model.grid;
  const pitched = model.mode !== "drums";

  let frames: ChordSpan[] = opts.frames ?? [];
  if (!frames.length && opts.progression) {
    frames = framesFromProgression(opts.progression, {
      ticksPerBeat: tpb, beatsPerBar,
      ...(opts.tonic ? { tonic: opts.tonic } : {}),
      ...(opts.keyMode ? { mode: opts.keyMode } : {}),
      ...(opts.bars ? { bars: opts.bars } : {}),
    }) as ChordSpan[];
  }
  if (pitched && !frames.length)
    throw new Error(`generate: a ${model.mode} model needs a progression, e.g. --progression "Dm7 | G7 | Cmaj7"`);
  const bars = opts.bars ?? (frames.length ? Math.round(frames[frames.length - 1]!.end / barLen) : 4);

  const variation = clamp01(opts.variation ?? 0.25);
  const wander = clamp01(opts.wander ?? 0.25);
  const R = morpher(opts.seed ?? 1, opts.pass ?? 0, clamp01(opts.morph ?? 0.3));
  const anticipate = opts.anticipate ?? true;

  const notes: Note[] = [];
  const trace: string[] = [];
  const comp: CompState = { prev: null };
  const line: LineState = { lastSrc: null, lastOut: null, frame: -1 };
  let prevCell: number | null = null;

  for (let b = 0; b < bars; b++) {
    const barStart = b * barLen;
    // 1. Choose. Draw both numbers every bar so the stream stays aligned.
    const useTransition = R(), pickR = R();
    const row: Record<string, number> | undefined = prevCell !== null ? model.transitions[prevCell] : undefined;
    const ci: number = row && useTransition < 1 - wander ? weightedPick(row, pickR) : weightedPick(weightsOf(model), pickR);
    prevCell = ci;
    const cell = model.cells[ci]!;

    // 2. Vary.
    const { hits, changes } = vary(cell.hits, model, variation, R);
    const heard = cell.chords.length ? ` heard over ${cell.chords.join(" ")}` : "";
    trace.push(`bar ${b + 1}: cell ${ci} (${cell.source} bar ${cell.bar}${heard})${changes ? `, varied: ${changes}` : ""}`);

    // 3 + 4. Place and realize, hit by hit.
    for (const h of hits) {
      const grid = barStart + h.step * stepTicks;
      let fi = frameIndex(frames, grid);
      const nextFi = fi + 1;
      if (pitched && anticipate && fi >= 0 && nextFi < frames.length) {
        const toChange = frames[nextFi]!.start - grid;
        const held = Math.max(...h.tones.map((t) => t.dur));
        const differs = frames[nextFi]!.chord.symbol !== frames[fi]!.chord.symbol;
        if (differs && (toChange <= stepTicks || (toChange <= 2 * stepTicks && held > toChange))) fi = nextFi;
      }
      const span = fi >= 0 ? frames[fi]! : null;
      const chord = span?.chord ?? null;

      let pitches: number[];
      if (!pitched) pitches = h.tones.map((t) => (t.tone.role === "raw" ? t.tone.pitch : t.pitch));
      else if (!chord) continue; // past the end of the frames
      else if (model.mode === "comping") pitches = voiceCompHit(h.tones, h.srcRootPc, chord, model, comp);
      else pitches = h.tones.map((t) => voiceLineNote(t, h.srcRootPc, chord, fi, model, line));

      const labels: string[] = [];
      h.tones.forEach((t, j) => {
        const start = Math.max(0, grid + h.micro + t.spread);
        let dur = t.dur;
        // Do not let a chord tone ring into a different chord.
        if (span && pitched) {
          const next = frames[fi + 1];
          if (next && next.chord.symbol !== span.chord.symbol) dur = Math.min(dur, Math.max(15, span.end - start - 5));
        }
        notes.push({
          pitch: pitches[j]!, start, dur: Math.max(15, dur), vel: clampVel(t.vel),
          ...(model.mode === "drums" ? { channel: 9 } : {}),
        });
        labels.push(`${toneLabel(t.tone)}:${spell(pitches[j]!, t.tone, chord)}`);
      });
      trace.push(`  ${position(h.step, model.grid)}${chord ? ` ${chord.symbol}` : ""}  ${labels.join(" ")}`);
    }
  }

  return { notes: fixOverlaps(notes), frames, ticksPerBeat: tpb, bars, trace };
}

/** Variation, drawing a fixed number of randoms per step so takes are reproducible. */
function vary(src: Hit[], model: LearnerModel, v: number, R: () => number): { hits: Hit[]; changes: string } {
  const byStep = new Map(src.map((h) => [h.step, h]));
  const out: Hit[] = [];
  let dropped = 0, added = 0;
  for (let step = 0; step < model.stepsPerBar; step++) {
    const rDrop = R(), rAdd = R(), rDonor = R(), rVel = R(), rMicro = R();
    const stats = model.steps[step]!;
    let h = byStep.get(step);
    if (h && step !== 0 && rDrop < v * (1 - stats.onset) * 0.7) { h = undefined; dropped++; }
    else if (!h && rAdd < v * stats.onset * 0.5) {
      const donors = model.cells.flatMap((c) => c.hits.filter((x) => x.step === step));
      if (donors.length) { h = donors[Math.floor(rDonor * donors.length)]!; added++; }
    }
    if (!h) continue;
    const dv = Math.round((rVel * 2 - 1) * v * stats.velSd);
    const dm = Math.round((rMicro * 2 - 1) * v * stats.microSd * 0.5);
    out.push({
      ...h,
      micro: h.micro + dm,
      tones: h.tones.map((t) => ({ ...t, vel: clampVel(t.vel + dv) })),
    });
  }
  const parts = [dropped && `−${dropped} hit${dropped > 1 ? "s" : ""}`, added && `+${added} borrowed`].filter(Boolean);
  return { hits: out, changes: parts.join(", ") };
}

function weightsOf(model: LearnerModel): Record<string, number> {
  return Object.fromEntries(model.cells.map((c, i) => [i, c.weight]));
}

function weightedPick(w: Record<string, number>, r: number): number {
  const entries = Object.entries(w).sort((a, b) => Number(a[0]) - Number(b[0]));
  const total = entries.reduce((s, [, x]) => s + x, 0);
  let acc = 0;
  for (const [k, x] of entries) { acc += x / total; if (r < acc) return Number(k); }
  return Number(entries[entries.length - 1]![0]);
}

function frameIndex(frames: ChordSpan[], tick: number): number {
  for (let i = 0; i < frames.length; i++) if (tick >= frames[i]!.start && tick < frames[i]!.end) return i;
  return -1;
}

/** Same pitch twice at once: end the earlier note where the later one starts. */
function fixOverlaps(notes: Note[]): Note[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  const open = new Map<string, Note>();
  const out: Note[] = [];
  for (const n of sorted) {
    const key = `${n.channel ?? 0}:${n.pitch}`;
    const o = open.get(key);
    if (o && o.start + o.dur > n.start) {
      if (n.start - o.start < 10) continue;      // a true duplicate: keep the first
      o.dur = n.start - o.start;
    }
    open.set(key, n);
    out.push(n);
  }
  return out;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const clampVel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));

const LETTER_PCS = [0, 2, 4, 5, 7, 9, 11];

/**
 * A pitch's proper name in its chord (CONVENTIONS.md): the function's degree
 * fixes the letter, the semitones fix the accidental, so the 3rd of G♯7 is B♯.
 * Approach notes and drums have no degree, so they take the context-free
 * heuristic the theory package reserves for exactly that.
 */
export function spell(pitch: number, tone: Tone, chord: Chord | null): string {
  let name: string | undefined;
  const rootText = chord?.symbol.match(/^[A-G](𝄪|𝄫|##|bb|♯|♭|#|b)?/)?.[0];
  const root = rootText ? parseSpelled(rootText) : undefined;
  if (chord && root && (tone.role === "chord" || tone.role === "tension")) {
    const degree = Number(tone.fn);
    const n = transposeSpelled(root, (degree - 1) % 7, mod12(pitch - chord.rootPc));
    const octave = Math.floor((pitch - n.alteration - LETTER_PCS[n.letterIndex]!) / 12) - 1;
    name = `${formatSpelled(n)}${octave}`;
  }
  if (!name) {
    const pc = mod12(pitch);
    name = `${chord ? spellInChordContext(pc, chord.rootPc) : spellInChordContext(pc, 0)}${Math.floor(pitch / 12) - 1}`;
  }
  return name;
}

/** "beat.subdivision", 1-based: step 6 at grid 4 is "2.3" (the "and" of 2). */
function position(step: number, grid: number): string {
  return `${Math.floor(step / grid) + 1}.${(step % grid) + 1}`;
}
