/**
 * Counterpoint: independent lines against a melody (docs/ARRANGE.md §17).
 *
 * The block techniques move every part with the lead. Here each new line
 * has its own rhythm and contour, chosen by a beam search over a grid of
 * slots (a beat each by default). At every slot a line may start a note,
 * hold the one it has, or rest. What a choice costs is a sum of named
 * features times weights, as in the arranger, so the same learner adjusts
 * them from your picks:
 *
 * - harmony: chord tones on strong slots; a non-chord tone is approached
 *   and left by step (passing, neighbour); a note held over a chord change
 *   becomes a suspension and resolves down by step; no minor-second clashes;
 * - motion against each line already written: contrary and oblique motion
 *   are free, similar motion costs a little, parallel fifths and octaves a
 *   lot, long runs of parallel thirds or sixths some;
 * - the line itself: steps are free, leaps cost, a big leap wants a step
 *   back, no tritone leaps, one high point;
 * - rhythm: starting a note together with the melody costs a little, and a
 *   slot where nothing starts costs a little, so the line tends to move
 *   while the melody holds and hold while it moves;
 * - imitation: a three-interval figure taken from the melody (or its
 *   inversion) earns a small reward, the surprise of an echo.
 *
 * Several lines are written one after the other: each later line treats
 * the melody and the earlier lines as fixed.
 */

import { chordScaleFor, mod12 } from "@enkerli/theory";
import { createMultiTrackSMF, type MidiNote } from "@enkerli/midi";
import type { Chord } from "./candidates.js";
import type { Part } from "./section.js";
import { dot, addInto, type Weights } from "./search.js";
import { jitter, recordChoice, rng, trySeed, type PreferenceModel } from "./preference.js";

export const COUNTER_ENGINE = "counterpoint";
export const COUNTER_ENGINE_VERSION = "0.1.0";

interface Note { startTick: number; durationTicks: number; pitch: number; velocity?: number }
interface Span { start: number; end: number; chord: Chord }

/** Where a new line goes, and its range (sounding MIDI). */
export interface CounterLineSpec {
  name?: string;
  /** Below the melody (the default) or above it, a descant. */
  position?: "below" | "above";
  range?: [number, number];
  channel?: number;
}

export interface CounterOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Slot length in beats: 1 (default) or 0.5 for a busier line. */
  grid?: number;
  /** The lines to write; default one line below the melody. */
  lines?: readonly CounterLineSpec[];
  weights?: Weights;
  /** Beam width of the search (default 96). */
  beam?: number;
}

/** The starting weights. Features are costs; a negative weight is a reward. */
export function defaultCounterWeights(): Weights {
  return {
    strongNCT: 2,      // a non-chord tone (not a tension) starting on a strong slot
    unresolved: 1.6,   // a non-chord tone not approached or left by step; a suspension not resolving down
    suspension: 0.1,   // a note held into a chord change where it no longer fits
    chromatic: 0.6,    // a pitch outside the chord-scale
    clash: 2.5,        // a minor second (or major seventh, minor ninth) against a fixed line
    unison: 1.5,       // the same pitch as a fixed line
    octave: 0.6,       // doubling a fixed line at the octave
    close: 0.4,        // within a whole step of a fixed line
    far: 0.15,         // per semitone more than a twelfth from the melody
    cross: 2,          // on the wrong side of a fixed line
    similar: 0.3,      // both lines moving the same way
    parallel: 4,       // parallel fifths, octaves or unisons
    hidden: 0.6,       // similar motion into a fifth or octave
    parallelRun: 0.5,  // a third parallel third or sixth in a row
    leap: 0.35,        // a move of more than a whole step
    bigLeap: 0.8,      // a move of more than a fifth
    tritone: 0.8,      // a tritone leap
    leapRecovery: 0.9, // a leap of more than a major third not followed by a step back
    repeat: 0.5,       // striking the same pitch again
    trill: 0.8,        // going back and forth between two pitches a third time
    cycle: 1,          // the last four moves repeating the four before them
    revisit: 0.2,      // a pitch struck again within the last four notes (circling, not going anywhere)
    range: 0.3,        // per semitone outside the comfortable part of the range
    together: 0.2,     // starting a note together with a fixed line (off the strong slots)
    idle: 0.35,        // per beat where no line starts a note
    rest: 0.7,         // per beat of silence in this line
    longHold: 0.25,    // per beat a note is held past two beats
    echo: -0.3,        // a figure of the melody's (with a leap in it), echoed or inverted
    climax: 0.4,       // each extra time the high point comes back
    ending: 1.5,       // the last note not the root or third of the last chord
    endStep: 0.5,      // the last note not reached by step
  };
}

/** One slot of a fixed line: what sounds at the slot's start, and whether a note starts in it. */
interface Fixed { pitch: (number | null)[]; onset: boolean[]; mean: number }

function fixedLine(notes: readonly Note[], slots: number, slotTicks: number): Fixed {
  const pitch: (number | null)[] = [], onset: boolean[] = [];
  for (let s = 0; s < slots; s++) {
    const t = s * slotTicks;
    const on = notes.find((n) => n.startTick <= t && t < n.startTick + n.durationTicks);
    pitch.push(on ? on.pitch : null);
    onset.push(notes.some((n) => n.startTick >= t && n.startTick < t + slotTicks));
  }
  const ps = notes.map((n) => n.pitch);
  return { pitch, onset, mean: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 60 };
}

/** A node of the beam: one choice at one slot, linked to the one before. */
interface Node {
  parent: Node | null;
  /** Sounding pitch at this slot (null = rest). */
  pitch: number | null;
  onset: boolean;
  cost: number;
  delta: Record<string, number>;
  /** The last pitch struck (survives rests). */
  last: number | null;
  /** Signed interval into the last note struck. */
  lastIv: number;
  /** The interval before lastIv, for echoes. */
  iv2: number;
  /** The last seven intervals, oldest first, for cycles. */
  hist: number[];
  held: number;
  /** Notes struck since the last echo (echoes don't overlap). */
  sinceEcho: number;
  pendingNCT: boolean;
  pendingSusp: boolean;
  parRun: number;
  max: number;
  maxCount: number;
  notes: number;
}

const HARSH = new Set([1, 11]);
const PERFECT = new Set([0, 7]);
const IMPERFECT = new Set([3, 4, 8, 9]);
const sign = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const bump = (d: Record<string, number>, k: string, v = 1) => { d[k] = (d[k] ?? 0) + v; };

/** Three-interval figures of a line, and their inversions, as keys. */
function figures(notes: readonly Note[]): Set<string> {
  const iv = notes.slice(1).map((n, i) => n.pitch - notes[i]!.pitch);
  const out = new Set<string>();
  for (let i = 0; i + 2 < iv.length; i++) {
    const f = [iv[i]!, iv[i + 1]!, iv[i + 2]!];
    // A motif has a leap in it; scale runs and repeated notes are too common to count as echoes.
    if (!f.some((x) => Math.abs(x) >= 3) || f.some((x) => x === 0)) continue;
    out.add(f.join(","));
    out.add(f.map((x) => -x).join(","));
  }
  return out;
}

/** Default range for the k-th line on a side, from the melody's middle. */
function defaultRange(mid: number, position: "below" | "above", k: number): [number, number] {
  if (position === "above") {
    const lo = Math.round(mid) + 3 + 9 * k;
    return [lo, lo + 16];
  }
  const hi = Math.round(mid) - 3 - 9 * k;
  return [Math.max(28, hi - 19), hi];
}

export interface CounterNote extends MidiNote {
  role: string;
  motion: string;
  against: number | null;
}

/** Write one line against fixed lines. Returns the notes, per-slot pitches and the features. */
function writeLine(
  fixed: readonly Fixed[], melodyFigures: Set<string>, spans: readonly Span[],
  spec: { range: [number, number] },
  o: { slots: number; slotTicks: number; barTicks: number; tpb: number; w: Weights; beam: number },
): { slots: (number | null)[]; onsets: boolean[]; features: Record<string, number>; cost: number } {
  const { slots, slotTicks, barTicks, w } = o;
  const [lo, hi] = spec.range;
  const comfy: [number, number] = [lo + 2, hi - 2];
  const mid = (lo + hi) / 2;
  const above = fixed.map((f) => f.mean > mid); // is the fixed line above this one?
  const chordAt = (t: number) => (spans.find((f) => t >= f.start && t < f.end) ?? spans[spans.length - 1]!).chord;
  const scaleCache = new Map<Chord, ReturnType<typeof chordScaleFor>>();
  const scaleOf = (c: Chord) => {
    if (!scaleCache.has(c)) scaleCache.set(c, chordScaleFor(c.rootPc, c.pcs));
    return scaleCache.get(c)!;
  };
  const maxHold = Math.max(1, Math.round(barTicks / slotTicks));
  const twoBeats = Math.max(1, Math.round((2 * o.tpb) / slotTicks));

  let beam: Node[] = [{
    parent: null, pitch: null, onset: false, cost: 0, delta: {}, last: null, lastIv: 0, iv2: 0, hist: [],
    held: 0, sinceEcho: 99, pendingNCT: false, pendingSusp: false, parRun: 0, max: -1, maxCount: 0, notes: 0,
  }];
  const g = slotTicks / o.tpb; // beats per slot: time-based costs are per beat
  // After the melody's last note starts, a held chord is the ending: holding costs nothing there.
  const lastOnset = fixed[0]!.onset.lastIndexOf(true);

  for (let s = 0; s < slots; s++) {
    const t = s * slotTicks;
    const chord = chordAt(t);
    const change = s > 0 && chordAt(t - slotTicks) !== chord;
    const strong = t % barTicks === 0 || change;
    const scale = scaleOf(chord);
    const chordPcs = new Set(chord.pcs.map(mod12));
    const tensions = new Set((scale?.tensions ?? []).map(mod12));
    const scalePcs = new Set((scale?.scalePcs ?? chord.pcs).map(mod12));
    const fixedOnset = fixed.some((f) => f.onset[s]);
    const next: Node[] = [];

    for (const n of beam) {
      const sounding = n.pitch !== null;
      // ── Hold the note that sounds ──
      if (sounding && n.held < maxHold) {
        const d: Record<string, number> = {};
        const p = n.pitch!;
        if (!fixedOnset && s <= lastOnset) bump(d, "idle", g);
        if (n.held >= twoBeats && s <= lastOnset) bump(d, "longHold", g);
        let susp = n.pendingSusp;
        if (change && !chordPcs.has(mod12(p)) && !tensions.has(mod12(p))) { bump(d, "suspension"); susp = true; }
        fixed.forEach((f, i) => {
          const fp = f.pitch[s];
          if (fp == null || !f.onset[s]) return;
          if (HARSH.has(mod12(Math.abs(fp - p))) && !susp) bump(d, "clash", strong ? 1 : 0.5);
          if (above[i] ? fp < p : fp > p) bump(d, "cross");
        });
        next.push({ ...n, parent: n, onset: false, delta: d, cost: n.cost + dot(w, d), held: n.held + 1, pendingSusp: susp });
      }
      // ── Rest ──
      if (s > 0) {
        const d: Record<string, number> = { rest: g };
        if (!fixedOnset) bump(d, "idle", g);
        if (n.pendingNCT || n.pendingSusp) bump(d, "unresolved");
        next.push({ ...n, parent: n, pitch: null, onset: false, delta: d, cost: n.cost + dot(w, d), held: 0, pendingNCT: false, pendingSusp: false, parRun: 0 });
      }
      // ── A new note ──
      for (let p = lo; p <= hi; p++) {
        const pc = mod12(p);
        const d: Record<string, number> = {};
        const iv = n.last === null ? 0 : p - n.last;
        if (Math.abs(iv) > 12) continue;
        const ct = chordPcs.has(pc), tension = tensions.has(pc);
        const nct = !ct && !tension;
        if (!scalePcs.has(pc) && !ct) bump(d, "chromatic");
        if (strong && nct) bump(d, "strongNCT");
        if (nct && (n.last === null || Math.abs(iv) > 2 || iv === 0)) bump(d, "unresolved");
        if (n.pendingNCT && (Math.abs(iv) > 2 || iv === 0)) bump(d, "unresolved");
        if (n.pendingSusp && !(iv === -1 || iv === -2)) bump(d, "unresolved");
        if (n.last !== null) {
          const a = Math.abs(iv);
          if (a === 0 && sounding) bump(d, "repeat");
          if (a > 2) bump(d, "leap");
          if (a > 7) bump(d, "bigLeap");
          if (a === 6) bump(d, "tritone");
          if (Math.abs(n.lastIv) > 4 && !(sign(iv) === -sign(n.lastIv) && a <= 2)) bump(d, "leapRecovery");
          if (n.notes >= 3 && iv !== 0 && iv === -n.lastIv && n.lastIv === -n.iv2) bump(d, "trill");
          const h = n.hist;
          // A pitch from the last four notes again (two back is a neighbour's return, and free once).
          let q = n.last, back = 0;
          for (let j = h.length - 1; j >= 0 && back < 3; j--, back++) {
            q -= h[j]!;
            if (q === p && back >= 1) { bump(d, "revisit"); break; }
          }
          // The last four moves (h4, h5, h6, iv) the same as the four before (h0..h3).
          if (h.length === 7 && h[4] === h[0] && h[5] === h[1] && h[6] === h[2] && iv === h[3]) bump(d, "cycle");
        }
        if (p < comfy[0]) bump(d, "range", comfy[0] - p);
        if (p > comfy[1]) bump(d, "range", p - comfy[1]);
        if (fixedOnset && !strong) bump(d, "together");
        let parRun = n.parRun;
        fixed.forEach((f, i) => {
          const fp = f.pitch[s];
          if (fp == null) return;
          const dist = Math.abs(fp - p);
          if (dist === 0) bump(d, "unison");
          else if (dist % 12 === 0) bump(d, "octave");
          else if (dist <= 2) bump(d, "close");
          if (i === 0 && dist > 19) bump(d, "far", dist - 19);
          if (HARSH.has(mod12(dist))) bump(d, "clash", strong ? 1 : 0.5);
          if (above[i] ? fp < p : fp > p) bump(d, "cross");
          // Motion against this line, from the previous slot.
          const fq = s > 0 ? f.pitch[s - 1] : null;
          const q = n.pitch;
          if (fq == null || q == null) return;
          const mf = fp - fq, mc = p - q;
          const before = mod12(Math.abs(fq - q)), after = mod12(dist);
          if (mf !== 0 && mc !== 0 && sign(mf) === sign(mc)) {
            bump(d, "similar");
            if (PERFECT.has(after) && before === after) bump(d, "parallel");
            else if (PERFECT.has(after)) bump(d, "hidden");
            if (i === 0 && IMPERFECT.has(after) && IMPERFECT.has(before)) {
              parRun++;
              if (parRun >= 3) bump(d, "parallelRun");
            } else if (i === 0) parRun = 0;
          } else if (i === 0) parRun = 0;
        });
        // An echo: this interval and the two before it make one of the melody's figures.
        const echo = n.notes >= 3 && n.sinceEcho >= 3 && melodyFigures.has(`${n.iv2},${n.lastIv},${iv}`);
        if (echo) bump(d, "echo");
        const max = p > n.max ? p : n.max;
        const maxCount = p > n.max ? 1 : p === n.max ? n.maxCount + 1 : n.maxCount;
        if (p === n.max) bump(d, "climax");
        next.push({
          parent: n, pitch: p, onset: true, delta: d, cost: n.cost + dot(w, d),
          last: p, lastIv: iv, iv2: n.lastIv, hist: n.last === null ? n.hist : [...n.hist, iv].slice(-7), held: 1, sinceEcho: echo ? 0 : n.sinceEcho + 1,
          pendingNCT: nct, pendingSusp: false, parRun, max, maxCount, notes: n.notes + 1,
        });
      }
    }
    // Keep the best node per musical state, then the best few overall.
    const best = new Map<string, Node>();
    for (const x of next) {
      const k = `${x.pitch}|${x.last}|${Math.min(x.held, 4)}|${sign(x.lastIv) * (Math.abs(x.lastIv) > 4 ? 2 : 1)}|${+x.pendingNCT}${+x.pendingSusp}|${Math.min(x.parRun, 2)}|${x.max}`;
      const o = best.get(k);
      if (!o || x.cost < o.cost) best.set(k, x);
    }
    beam = [...best.values()].sort((a, b) => a.cost - b.cost).slice(0, o.beam);
  }

  // Endings, then the best.
  const lastChord = spans[spans.length - 1]!.chord;
  const endPcs = new Set([lastChord.rootPc, ...lastChord.pcs.filter((pc) => [3, 4].includes(mod12(pc - lastChord.rootPc)))].map(mod12));
  let bestNode = beam[0]!, bestCost = Infinity, bestEnd: Record<string, number> = {};
  for (const n of beam) {
    const d: Record<string, number> = {};
    if (n.last === null || !endPcs.has(mod12(n.last))) bump(d, "ending");
    if (Math.abs(n.lastIv) > 2) bump(d, "endStep");
    if (n.pendingNCT || n.pendingSusp) bump(d, "unresolved");
    const c = n.cost + dot(w, d);
    if (c < bestCost) { bestCost = c; bestNode = n; bestEnd = d; }
  }
  const chain: Node[] = [];
  for (let x: Node | null = bestNode; x && x.parent; x = x.parent) chain.push(x);
  chain.reverse();
  const features: Record<string, number> = {};
  for (const x of chain) addInto(features, x.delta);
  addInto(features, bestEnd);
  return { slots: chain.map((x) => x.pitch), onsets: chain.map((x) => x.onset), features, cost: bestCost };
}

function slotsToNotes(slots: (number | null)[], onsets: boolean[], slotTicks: number, channel: number): MidiNote[] {
  const out: MidiNote[] = [];
  slots.forEach((p, s) => {
    if (p === null) return;
    const last = out[out.length - 1];
    if (!onsets[s] && last && last.pitch === p && last.startTick + last.durationTicks === s * slotTicks) {
      last.durationTicks += slotTicks;
    } else out.push({ pitch: p, startTick: s * slotTicks, durationTicks: slotTicks, velocity: 84, channel });
  });
  return out;
}

const INTERVALS = ["unison", "m2", "M2", "m3", "M3", "P4", "tritone", "P5", "m6", "M6", "m7", "M7"];
/** An interval's name, compound ones folded into the octave ("M3 +8ve"). */
export function intervalName(semitones: number): string {
  const a = Math.abs(semitones);
  if (a === 12) return "octave";
  const base = INTERVALS[a % 12]!;
  return a > 12 ? `${base} +${Math.floor(a / 12) > 1 ? `${Math.floor(a / 12)} ` : ""}8ve` : base;
}

/** What a note does over its chord, judged from its neighbours. */
function describe(line: readonly MidiNote[], i: number, chord: Chord): string {
  const n = line[i]!, prev = line[i - 1], next = line[i + 1];
  const pc = mod12(n.pitch);
  if (chord.pcs.map(mod12).includes(pc)) return "chord tone";
  const scale = chordScaleFor(chord.rootPc, chord.pcs);
  if (scale?.tensions.map(mod12).includes(pc)) return "tension";
  const a = prev ? n.pitch - prev.pitch : 0, b = next ? next.pitch - n.pitch : 0;
  const inScale = scale?.scalePcs.map(mod12).includes(pc) ?? false;
  if (!inScale) return "chromatic";
  if (Math.abs(a) <= 2 && Math.abs(b) <= 2 && a !== 0 && b !== 0) return sign(a) === sign(b) ? "passing" : "neighbour";
  return "non-chord tone";
}

export interface CounterTraceNote {
  index: number;
  tick: number;
  /** The melody's pitch at this tick. */
  lead: number;
  chord: string;
  /** The role of the counterline's note (or roles, for several lines). */
  technique: string;
  /** Melody first, then each line, at this tick. */
  notes: (number | null)[];
  why: string;
}

export interface CounterResult {
  parts: { part: Part; notes: MidiNote[] }[];
  trace: {
    header: { engine: string; engineVersion: string; section: string[]; frames: string[]; options: Record<string, unknown> };
    notes: CounterTraceNote[];
    summary: { notes: number; techniques: Record<string, number>; cost: number };
  };
  features: Record<string, number>;
  cost: number;
}

/** Write counterlines against a melody over its chords. */
export function counterpoint(melodyIn: readonly Note[], spans: readonly Span[], opts: CounterOptions = {}): CounterResult {
  const tpb = opts.ticksPerBeat ?? 480;
  const barTicks = (opts.beatsPerBar ?? 4) * tpb;
  const slotTicks = Math.max(1, Math.round((opts.grid ?? 1) * tpb));
  const w = { ...defaultCounterWeights(), ...(opts.weights ?? {}) };
  const melody = [...melodyIn].sort((a, b) => a.startTick - b.startTick);
  if (!melody.length) throw new Error("counterpoint: no melody");
  const end = Math.max(spans[spans.length - 1]?.end ?? 0, ...melody.map((n) => n.startTick + n.durationTicks));
  const slots = Math.ceil(end / slotTicks);
  const ps = melody.map((n) => n.pitch);
  const mid = (Math.min(...ps) + Math.max(...ps)) / 2;
  const specs = opts.lines?.length ? opts.lines : [{ position: "below" as const }];
  const figs = figures(melody);

  const fixed: Fixed[] = [fixedLine(melody, slots, slotTicks)];
  const parts: CounterResult["parts"] = [{
    part: { id: "melody", name: "Melody", transposition: 0, range: [Math.min(...ps), Math.max(...ps)], comfortable: [Math.min(...ps), Math.max(...ps)], channel: 0, lead: true },
    notes: melody.map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: n.velocity ?? 96, channel: 0 })),
  }];
  const features: Record<string, number> = {};
  let cost = 0;
  const lineSlots: (number | null)[][] = [];
  const lineOnsets: boolean[][] = [];
  const counts = { below: 0, above: 0 };
  specs.forEach((spec, k) => {
    const position = spec.position ?? "below";
    const range = spec.range ?? defaultRange(mid, position, counts[position]++);
    const r = writeLine(fixed, figs, spans, { range }, { slots, slotTicks, barTicks, tpb, w, beam: opts.beam ?? 96 });
    const channel = spec.channel ?? k + 1;
    const notes = slotsToNotes(r.slots, r.onsets, slotTicks, channel);
    fixed.push(fixedLine(notes, slots, slotTicks));
    lineSlots.push(r.slots);
    lineOnsets.push(r.onsets);
    addInto(features, r.features);
    cost += r.cost;
    parts.push({
      part: { id: `counter${k + 1}`, name: spec.name ?? (specs.length === 1 ? "Counterline" : `Counterline ${k + 1}`), transposition: 0, range, comfortable: [range[0] + 2, range[1] - 2], channel },
      notes,
    });
  });

  // The trace: one entry per slot where a counterline starts a note.
  const chordAt = (t: number) => (spans.find((f) => t >= f.start && t < f.end) ?? spans[spans.length - 1]!).chord;
  const trace: CounterTraceNote[] = [];
  const techniques: Record<string, number> = {};
  for (let s = 0; s < slots; s++) {
    const starting = lineOnsets.map((o, k) => o[s]! && lineSlots[k]![s] != null);
    if (!starting.some(Boolean)) continue;
    const t = s * slotTicks;
    const chord = chordAt(t);
    const mp = fixed[0]!.pitch[s] ?? null;
    const roles: string[] = [], why: string[] = [];
    lineSlots.forEach((ls, k) => {
      if (!starting[k]) return;
      const line = parts[k + 1]!.notes;
      const i = line.findIndex((n) => n.startTick === t);
      const p = ls[s]!;
      const role = describe(line, i, chord);
      const prev = line[i - 1];
      let motion = "";
      const mq = s > 0 ? fixed[0]!.pitch[s - 1] : null;
      if (prev && mp != null && mq != null && prev.startTick + prev.durationTicks === t) {
        const mf = mp - mq, mc = p - prev.pitch;
        motion = mf === 0 ? "oblique (the melody holds)" : mc === 0 ? "oblique" : sign(mf) === sign(mc)
          ? (mod12(Math.abs(mp - p)) === mod12(Math.abs(mq - prev.pitch)) ? "parallel" : "similar") : "contrary";
      } else if (mp != null && !fixed[0]!.onset[s]) motion = "moves while the melody holds";
      roles.push(role);
      techniques[role] = (techniques[role] ?? 0) + 1;
      const label = lineSlots.length > 1 ? `line ${k + 1}: ` : "";
      const iname = mp == null ? "" : intervalName(mp - p);
      const against = mp == null ? "" : `, ${/^o/.test(iname) ? "an" : "a"} ${iname} ${mp >= p ? "under" : "over"} the melody`;
      why.push(`${label}${role}${against}${motion ? `, ${motion}` : ""}`);
    });
    trace.push({
      index: trace.length, tick: t, lead: mp ?? -1, chord: chord.symbol, technique: roles.join(" + "),
      notes: [mp, ...lineSlots.map((ls) => ls[s] ?? null)], why: why.join("; "),
    });
  }
  // Mark suspensions: a held note at a chord change that is not in the new chord.
  lineSlots.forEach((ls, k) => {
    for (let s = 1; s < slots; s++) {
      const t = s * slotTicks;
      const c = chordAt(t);
      if (c === chordAt(t - slotTicks) || ls[s] == null || lineOnsets[k]![s]) continue;
      const pc = mod12(ls[s]!);
      const sc = chordScaleFor(c.rootPc, c.pcs);
      if (c.pcs.map(mod12).includes(pc) || sc?.tensions.map(mod12).includes(pc)) continue;
      techniques.suspension = (techniques.suspension ?? 0) + 1;
      trace.push({
        index: -1, tick: t, lead: fixed[0]!.pitch[s] ?? -1, chord: c.symbol, technique: "suspension",
        notes: [fixed[0]!.pitch[s] ?? null, ...lineSlots.map((x) => x[s] ?? null)],
        why: `${lineSlots.length > 1 ? `line ${k + 1}: ` : ""}held over the change to ${c.symbol}, resolving down`,
      });
    }
  });
  trace.sort((a, b) => a.tick - b.tick);
  trace.forEach((x, i) => { x.index = i; });

  return {
    parts,
    trace: {
      header: {
        engine: COUNTER_ENGINE, engineVersion: COUNTER_ENGINE_VERSION, section: parts.map((p) => p.part.name),
        frames: spans.map((f) => f.chord.symbol),
        options: { ticksPerBeat: tpb, grid: opts.grid ?? 1, lines: parts.slice(1).map((p) => p.part.range) },
      },
      notes: trace,
      summary: { notes: parts.slice(1).reduce((s, p) => s + p.notes.length, 0), techniques, cost: Math.round(cost * 1000) / 1000 },
    },
    features,
    cost,
  };
}

/** The result as a format-1 SMF: the melody and each line on its own track. */
export function counterpointSmf(r: CounterResult, spans: readonly Span[], opts: { bpm?: number; ticksPerBeat?: number } = {}): Uint8Array {
  return createMultiTrackSMF(r.parts.map((p) => ({ name: p.part.name, notes: p.notes })), {
    ...(opts.bpm !== undefined && { bpm: opts.bpm }),
    ticksPerBeat: opts.ticksPerBeat ?? 480,
    markers: spans.map((f) => ({ tick: f.start, text: f.chord.symbol })),
  });
}

// ─── Versions and learning ───────────────────────────────────────────────────

export interface CounterVersion {
  index: number; lean: string; result: CounterResult;
  /** How to make it again with other settings: its try and its lean (an index into the leans; -1 for the taste itself). */
  recipe: { k: number; lean: number };
}

const LEANS: { lean: string; w: Weights }[] = [
  { lean: "more motion", w: { idle: 0.6, together: -0.15 } },
  { lean: "smoother", w: { leap: 0.6, bigLeap: 0.8 } },
  { lean: "more contrary motion", w: { similar: 0.8 } },
  { lean: "echoes of the melody", w: { echo: -1.2 } },
  { lean: "suspensions", w: { suspension: -0.8 } },
  { lean: "chromatic", w: { chromatic: -0.5, strongNCT: -0.5 } },
  { lean: "sparser", w: { idle: -0.3, rest: -0.4 } },
];

/** Several distinct versions: the current taste first, then leaning ones. */
export function counterVersions(
  melody: readonly Note[], spans: readonly Span[],
  opts: CounterOptions & { count?: number; seed?: number; recipes?: readonly { k: number; lean: number }[] } = {},
): CounterVersion[] {
  const count = Math.max(1, opts.count ?? 3);
  const base = { ...defaultCounterWeights(), ...(opts.weights ?? {}) };
  const seed = opts.seed ?? 1;
  const make = (k: number, li: number) => {
    if (li < 0) return counterpoint(melody, spans, { ...opts, weights: base });
    const w = jitter(base, rng(trySeed(seed, k)));
    const l = LEANS[li]!;
    for (const key in l.w) w[key] = (w[key] ?? 0) + l.w[key]!;
    return counterpoint(melody, spans, { ...opts, weights: w });
  };
  const leanWords = (li: number) => (li < 0 ? "the current taste" : `leaning toward ${LEANS[li]!.lean}`);
  if (opts.recipes?.length) {
    return opts.recipes.map((r, index) => ({ index, lean: leanWords(r.lean), result: make(r.k, r.lean), recipe: { k: r.k, lean: r.lean } }));
  }
  const versions: CounterVersion[] = [{ index: 0, lean: leanWords(-1), result: make(0, -1), recipe: { k: 0, lean: -1 } }];
  const key = (r: CounterResult) => r.parts.slice(1).map((p) => p.notes.map((n) => `${n.startTick}:${n.pitch}`).join(" "));
  const differs = (r: CounterResult) => versions.every((v) => {
    const a = key(v.result), b = key(r);
    const sa = new Set(a.join(" ").split(" ")), sb = b.join(" ").split(" ");
    const diff = sb.filter((x) => !sa.has(x)).length;
    return diff >= Math.max(1, Math.ceil(sb.length / 5));
  });
  for (let k = 1; versions.length < count && k <= 24; k++) {
    const li = Math.floor(rng(trySeed(seed, -k))() * LEANS.length);
    const r = make(k, li);
    if (differs(r)) versions.push({ index: versions.length, lean: leanWords(li), result: r, recipe: { k, lean: li } });
  }
  return versions;
}

/** Learn from a pick among versions. */
export function learnCounterChoice(model: PreferenceModel, versions: readonly CounterVersion[], chosen: number): PreferenceModel {
  const c = versions.find((v) => v.index === chosen);
  if (!c) throw new Error(`counterpoint: no version ${chosen}`);
  return recordChoice(model, c.result.features, versions.filter((v) => v !== c).map((v) => v.result.features),
    { base: defaultCounterWeights() });
}
