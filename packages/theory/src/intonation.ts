/**
 * Adaptive just intonation by chord context (docs/INTONATION.md).
 *
 * The model, in one sentence: **each chord is a slice of one harmonic series.** Its notes are harmonics of a
 * fundamental (the root, or a pitch below the chord), each divided down by octaves, so every ratio has a power
 * of two under it (5/4, 3/2, 7/4, 9/8, 15/8 …). Voices tuned this way share partials: they tune to one another.
 *
 * Three rules, each one visible here and switchable:
 *
 *  1. **Inside a chord: voices tune to one another.** Of every way to read a chord as harmonics of a
 *     fundamental, the one whose notes make the simplest intervals with one another, pair by pair, is chosen.
 *     A pair's complexity is octave-blind: log2(a·b) for the two odd harmonics in lowest terms (3:1 a fifth,
 *     1.6 bits; 5:3 a major sixth or minor third, 3.9 bits; 7:5, 5.1 bits).
 *  2. **The minor seventh is the 7th harmonic of the root** (7/4), as the maintainer asked. Its consequence: in
 *     a minor seventh chord the third becomes 7/6 (12:14:18:21), the only reading that keeps both 7/4 and the
 *     voices' agreement. `harmonicSeventh`: "all" (every chord with a third and a minor seventh), "dominant"
 *     (only over a major third), "none" (rule 1 alone decides: 9/5 then wins for m7). A chord without a third
 *     (sus, quartal stacks) is never bound by it, so its fourths stay pure (4/3).
 *  3. **Between chords: common tones stay.** The new chord's pitch level is chosen to keep the notes it shares
 *     with the last one where they were (held notes weigh the most); the others are tuned around them. Drift
 *     from equal temperament is free: what matters is the intonation inside a chord, not between roots.
 *     (A7 → Em7: E and G stay, B and D are tuned in their context. A7 → Dm7: A stays, D is a fifth below it.)
 *
 * Every pitch is reported as cents away from 12-tone equal temperament (A4 = 440 unaffected), so it can drive
 * a pitch bend per note (MPE), a synth's float note number, or a table.
 *
 * Framework-free; vectors pinned in `intonation.test.ts`.
 */

// ─── Harmonics ──────────────────────────────────────────────────────────────

/** An odd harmonic of a fundamental, octave-reduced: h/2^k. */
export interface Harmonic {
  /** The odd harmonic number (1, 3, 5, 7, 9 …). */
  h: number;
  /** Semitones above the fundamental, 0–11: the equal-tempered interval it stands for. */
  interval: number;
  /** Cents away from that equal-tempered interval (7: −31.2). */
  deviation: number;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Cents of h/2^k above the fundamental, in [0, 1200). */
export function harmonicCents(h: number): number {
  return (1200 * Math.log2(h)) % 1200;
}

/**
 * The odd harmonics below `limit` that stand for each interval, within `maxDeviation` cents of equal
 * temperament, simplest first. Index: semitones above the fundamental. With the defaults every interval has at
 * least one (1, 17, 9, 19, 5, 21, 23, 3, 25, 27, 7, 15), and some have more (the minor seventh: 7, 29, 57).
 */
export function harmonicTable(maxDeviation = 35, limit = 64): Harmonic[][] {
  const table: Harmonic[][] = Array.from({ length: 12 }, () => []);
  for (let h = 1; h < limit; h += 2) {
    const c = harmonicCents(h);
    const near = Math.round(c / 100);
    const deviation = c - 100 * near;
    if (Math.abs(deviation) <= maxDeviation) table[near % 12]!.push({ h, interval: near % 12, deviation });
  }
  return table;
}

/**
 * How complex the interval between two harmonics of one fundamental is, octave-blind: log2(a·b) with a/b in
 * lowest terms (both odd). 1:3 → 1.58 (a fifth or fourth), 3:5 → 3.91, 4:5 → 2.32 (5:1, a major third), 5:7 → 5.13.
 */
export function pairComplexity(a: number, b: number): number {
  const g = gcd(a, b);
  return Math.log2((a / g) * (b / g));
}

// ─── Options ────────────────────────────────────────────────────────────────

export interface IntonationOptions {
  /** Harmonics farther than this from equal temperament are not used (cents). Default 35. */
  maxDeviation?: number;
  /** Rule 2: where a minor seventh above the root is the root's 7th harmonic (7/4). Default "all". */
  harmonicSeventh?: "all" | "dominant" | "none";
  /** Rule 3: bits of complexity a common tone is worth, per cent it would move. Default 0.2. */
  commonWeight?: number;
  /** Rule 3, for a note held across the change. Default 2 (it practically never moves). */
  heldWeight?: number;
}

const DEFAULTS: Required<IntonationOptions> = { maxDeviation: 35, harmonicSeventh: "all", commonWeight: 0.2, heldWeight: 2 };

const tables = new Map<number, Harmonic[][]>();
function tableFor(maxDeviation: number): Harmonic[][] {
  let t = tables.get(maxDeviation);
  if (!t) tables.set(maxDeviation, (t = harmonicTable(maxDeviation)));
  return t;
}

// ─── Reading one chord ──────────────────────────────────────────────────────

/** A chord read as harmonics of one fundamental, placed in pitch. */
export interface Reading {
  /** The chord's root (pitch class). */
  rootPc: number;
  /** The pitch classes read (the chord's, plus any note held into it). */
  pcs: number[];
  /** The fundamental's pitch class. */
  fundamentalPc: number;
  /** The fundamental's offset from equal temperament (cents): the reading's pitch level. */
  fundamentalCents: number;
  /** Each pitch class's odd harmonic of the fundamental. */
  harmonics: Record<number, number>;
  /** Each pitch class's offset from equal temperament (cents). */
  offsets: Record<number, number>;
  /** Rule 1's measure for this reading (bits, summed over pairs). */
  complexity: number;
}

/** What a reading starts from: the last chord's offsets, and which pitch classes are held (sounding through). */
export interface Previous {
  offsets: Record<number, number>;
  rootPc: number;
  held?: number[];
}

/** Every choice of one candidate per pitch class. */
function combinations<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((a) => list.map((x) => [...a, x])), [[]]);
}

/**
 * Read a chord (its root and pitch classes) as harmonics of one fundamental, at the pitch level that keeps the
 * previous chord's common tones (rules 1–3). With no previous chord, the root is placed at equal temperament.
 */
export function readChord(rootPc: number, pcs: number[], prev: Previous | null = null, options: IntonationOptions = {}): Reading {
  const o = { ...DEFAULTS, ...options };
  const table = tableFor(o.maxDeviation);
  const root = mod12(rootPc);
  const held = new Set((prev?.held ?? []).map(mod12));
  const set = [...new Set([root, ...pcs.map(mod12), ...held])].sort((a, b) => a - b);
  const seventh = mod12(root + 10);
  const iRoot = set.indexOf(root);
  const majorThird = set.includes(mod12(root + 4)), minorThird = set.includes(mod12(root + 3));
  const bound = o.harmonicSeventh === "all" ? majorThird || minorThird : o.harmonicSeventh === "dominant" ? majorThird : false;
  const iSeventh = bound ? set.indexOf(seventh) : -1;

  let best: (Reading & { cost: number }) | null = null;
  for (let f = 0; f < 12; f++) {
    for (const hs of combinations(set.map((pc) => table[mod12(pc - f)]!))) {
      // Rule 2: the minor seventh is the root's 7th harmonic.
      if (iSeventh >= 0 && hs[iSeventh]!.h !== 7 * hs[iRoot]!.h) continue;

      // Rule 1: the voices' agreement, pair by pair (and, to break ties between readings that are the same chord
      // scaled by 3 or 5, the simplest harmonics).
      let complexity = 0;
      for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) complexity += pairComplexity(hs[i]!.h, hs[j]!.h);
      const simplicity = 1e-3 * hs.reduce((s, x) => s + Math.log2(x.h), 0);

      // Rule 3: the pitch levels worth trying. Each common tone kept exactly; and the root where the last root
      // was (when nothing is in common); with no previous chord, the root at equal temperament.
      const levels = new Set<number>();
      if (!prev) levels.add(-hs[iRoot]!.deviation);
      else {
        levels.add((prev.offsets[mod12(prev.rootPc)] ?? 0) - hs[iRoot]!.deviation);
        set.forEach((pc, i) => { if (pc in prev.offsets) levels.add(prev.offsets[pc]! - hs[i]!.deviation); });
      }
      for (const level of levels) {
        let moved = 0;
        if (prev) set.forEach((pc, i) => {
          if (!(pc in prev.offsets)) return;
          moved += (held.has(pc) ? o.heldWeight : o.commonWeight) * Math.abs(level + hs[i]!.deviation - prev.offsets[pc]!);
        });
        const cost = complexity + moved + simplicity;
        if (best && cost >= best.cost - 1e-9) continue;
        const harmonics: Record<number, number> = {}, offsets: Record<number, number> = {};
        set.forEach((pc, i) => { harmonics[pc] = hs[i]!.h; offsets[pc] = level + hs[i]!.deviation; });
        best = { rootPc: root, pcs: set, fundamentalPc: f, fundamentalCents: level, harmonics, offsets, complexity, cost };
      }
    }
  }
  const { cost: _cost, ...reading } = best!;
  return reading;
}

/**
 * Any pitch class in a chord's context, in cents from equal temperament: a chord tone (or held note) as read;
 * any other (a tension, a scale tone, a melody note) as the harmonic of the same fundamental that agrees best
 * with the chord's tones.
 */
export function offsetInContext(reading: Reading, pc: number, options: IntonationOptions = {}): number {
  const p = mod12(pc);
  if (p in reading.offsets) return reading.offsets[p]!;
  const o = { ...DEFAULTS, ...options };
  const candidates = tableFor(o.maxDeviation)[mod12(p - reading.fundamentalPc)]!;
  const chordHs = Object.values(reading.harmonics);
  let best = candidates[0]!, bestCost = Infinity;
  for (const c of candidates) {
    const cost = chordHs.reduce((s, h) => s + pairComplexity(c.h, h), 0);
    if (cost < bestCost - 1e-9) { best = c; bestCost = cost; }
  }
  return reading.fundamentalCents + best.deviation;
}

/** A chord's implied scale tuned in its context: each scale pitch class's offset (cents). */
export function scaleInContext(reading: Reading, scalePcs: number[], options: IntonationOptions = {}): Record<number, number> {
  const out: Record<number, number> = {};
  for (const pc of scalePcs) out[mod12(pc)] = offsetInContext(reading, pc, options);
  return out;
}

// ─── A progression ──────────────────────────────────────────────────────────

export interface ContextChord {
  rootPc: number;
  pcs: number[];
  /** Pitch classes held from the chord before (sounding through the change). */
  held?: number[];
}

/** Read a progression chord by chord, each from the last: drift is free. */
export function tuneProgression(chords: ContextChord[], options: IntonationOptions = {}): Reading[] {
  const out: Reading[] = [];
  for (const c of chords) {
    const last = out[out.length - 1];
    out.push(readChord(c.rootPc, c.pcs, last ? { offsets: last.offsets, rootPc: last.rootPc, held: c.held ?? [] } : null, options));
  }
  return out;
}

// ─── Timed notes (a section over its chords) ────────────────────────────────

export interface TimedNote {
  pitch: number;
  startTick: number;
  durationTicks: number;
}

export interface ChordSpan {
  start: number;
  end: number;
  rootPc: number;
  pcs: number[];
}

/**
 * Tune timed notes over chord spans. A note takes its pitch when it starts, in the chord sounding then, and
 * keeps it to its end; a note sounding through a change is held, and the next chord is read around it. Notes
 * before the first span take the first chord's context. Returns each note's offset (cents), in the notes'
 * order, and each span's reading.
 */
export function tuneNotes(notes: TimedNote[], spans: ChordSpan[], options: IntonationOptions = {}): { cents: number[]; readings: Reading[] } {
  const cents = new Array<number>(notes.length).fill(0);
  if (!spans.length) return { cents, readings: [] };
  const order = spans.map((s, i) => i).sort((a, b) => spans[a]!.start - spans[b]!.start);
  const readings: Reading[] = new Array(spans.length);
  const done = new Array<boolean>(notes.length).fill(false);
  let last: Reading | null = null;
  for (let k = 0; k < order.length; k++) {
    const s = spans[order[k]!]!;
    // held: started before this chord and still sounding into it; their pitch is already fixed
    const offsets: Record<number, number> = last ? { ...last.offsets } : {};
    const held: number[] = [];
    notes.forEach((n, i) => {
      if (done[i] && n.startTick < s.start && n.startTick + n.durationTicks > s.start) {
        offsets[mod12(n.pitch)] = cents[i]!;
        held.push(mod12(n.pitch));
      }
    });
    const reading = readChord(s.rootPc, s.pcs, last ? { offsets, rootPc: last.rootPc, held } : null, options);
    readings[order[k]!] = reading;
    const next = spans[order[k + 1]!];
    notes.forEach((n, i) => {
      if (done[i]) return;
      const startsHere = n.startTick < (next ? next.start : Infinity) && (k > 0 ? n.startTick >= s.start : true);
      if (!startsHere) return;
      cents[i] = offsetInContext(reading, n.pitch, options);
      done[i] = true;
    });
    last = reading;
  }
  return { cents, readings };
}

// ─── Chord-scale quantization ───────────────────────────────────────────────

/**
 * Snap a MIDI pitch to the nearest pitch whose class is in `pcs` (a chord's scale, or its chord tones and
 * tensions): the improviser's chord-scale practice. A pitch midway between two goes the way `tie` says.
 */
export function quantizeToPcs(pitch: number, pcs: number[], tie: "down" | "up" = "down"): number {
  const set = new Set(pcs.map(mod12));
  if (!set.size || set.has(mod12(pitch))) return pitch;
  for (let d = 1; d <= 6; d++) {
    const first = tie === "down" ? pitch - d : pitch + d, second = tie === "down" ? pitch + d : pitch - d;
    if (set.has(mod12(first))) return first;
    if (set.has(mod12(second))) return second;
  }
  return pitch;
}
