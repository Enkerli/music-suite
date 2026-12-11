/**
 * Notes over chords: the chord-relative layer shared across the suite.
 *
 * What a note is *over the chord sounding under it* (its degree, whether it
 * belongs to the chord, which of the chord's roles it plays), where a degree
 * lands as a pitch, and the time frames that say which chord is sounding.
 * Before this module each engine kept its own copy (arrange, accompaniment,
 * harmonize, MIDIcurator, Learner); docs/LIBRARY_SPEC.md and the 2026-12
 * suite analysis call it "the missing middle".
 *
 * Conventions: pitch classes are 0–11 with C = 0; a chord is its root's
 * pitch class and its member pitch classes (`pcs`, any order, root included).
 * Degree names follow jazz practice: R (or 1), ♭9, 9, ♯9, ♭3, 3, 4, 11, ♯11,
 * ♭5, 5, ♯5, ♭13, 6, 13, 𝄫7, ♭7, 7.
 */
import { mod12 } from "./pitch.js";
import { intervalsAbove } from "./voicing.js";
import { parseLeadsheet, realizeLeadsheet } from "./leadsheet.js";

// ─── Chords and frames ──────────────────────────────────────────────────────

/** The least a chord needs to be for this module: a root and its members. */
export interface ChordLike {
  rootPc: number;
  pcs: readonly number[];
}

/** A chord as the engines pass it around: its symbol, root and members. */
export interface FrameChord {
  symbol: string;
  rootPc: number;
  pcs: number[];
}

/** A span of time (ticks, start inclusive, end exclusive) with the chord sounding in it. */
export interface ChordFrame<C extends ChordLike = FrameChord> {
  start: number;
  end: number;
  chord: C;
}

export interface LeadsheetFrameOptions {
  /** Ticks per beat of the frames' time base. Default 480. */
  ticksPerBeat?: number;
  /** Beats per bar when the lead sheet sets no time signature. Default 4. */
  beatsPerBar?: number;
  /** The key that numerals ("ii7 | V7 | I") are read in. Default C major. */
  tonic?: string;
  mode?: "major" | "minor";
  /** Tile the lead sheet's bars out to this many bars. Default: its own length. */
  bars?: number;
}

/**
 * Bar notation ("Dm7 | G7 | Cmaj7", or numerals) to contiguous frames. A bar
 * with several chords splits evenly; an empty bar gives no frame. Returns []
 * when nothing parses, so each caller words its own error.
 */
export function framesFromLeadsheet(text: string, opts: LeadsheetFrameOptions = {}): ChordFrame[] {
  const tpb = opts.ticksPerBeat ?? 480;
  const prog = parseLeadsheet(text, { tonic: opts.tonic ?? "C", mode: opts.mode ?? "major" });
  const bars = realizeLeadsheet(prog);
  if (!bars.length) return [];
  const barTicks = (prog.meta?.timeSig?.[0] ?? opts.beatsPerBar ?? 4) * tpb;
  const count = opts.bars ?? bars.length;
  const frames: ChordFrame[] = [];
  for (let b = 0; b < count; b++) {
    const chords = bars[b % bars.length]!;
    const span = barTicks / Math.max(1, chords.length);
    chords.forEach((c, i) => frames.push({
      start: b * barTicks + i * span,
      end: b * barTicks + (i + 1) * span,
      chord: { symbol: c.symbol, rootPc: c.rootPc, pcs: c.pcs },
    }));
  }
  return frames;
}

/** The frame sounding at `tick` (start inclusive, end exclusive), or null between and after frames. */
export function frameAt<F extends { start: number; end: number }>(frames: readonly F[], tick: number): F | null {
  return frames.find((f) => tick >= f.start && tick < f.end) ?? null;
}

/**
 * Which chord holds in each slot (a bar, a beat), from layers in order of
 * precedence: a user's edit over a lead sheet over detection, say. In each
 * layer, `undefined` says nothing about that slot and `null` is an explicit
 * "no chord".
 *
 * With `carry` (the default), a layer's chord resonates: it holds through
 * the slots after it where that layer says nothing, until its next chord.
 * A "no chord" holds for its own slot only and ends the resonance, so the
 * layers under it decide again after it, as they do before a layer's first
 * entry. MIDIcurator's lead sheet over detection is two layers.
 */
export function resolveChords<C>(
  layers: readonly (readonly (C | null | undefined)[])[],
  opts: { carry?: boolean; length?: number } = {},
): (C | null | undefined)[] {
  const carry = opts.carry ?? true;
  const length = opts.length ?? Math.max(0, ...layers.map((l) => l.length));
  const held: (C | null | undefined)[] = layers.map(() => undefined);
  const out: (C | null | undefined)[] = [];
  for (let s = 0; s < length; s++) {
    let pick: C | null | undefined = undefined;
    layers.forEach((layer, k) => {
      const v = layer[s];
      if (v !== undefined) held[k] = v === null ? undefined : v;
      const here = v !== undefined ? v : carry ? held[k] : undefined;
      if (pick === undefined && here !== undefined) pick = here;
    });
    out.push(pick);
  }
  return out;
}

// ─── A chord's roles ────────────────────────────────────────────────────────

/** A chord's members by role, as pitch classes. Triads have no seventh. */
export interface ChordRoles {
  root: number;
  third: number;
  fifth: number;
  seventh: number | null;
}

/**
 * A chord's root, third (or the suspended 4 or 2), fifth (♭5, ♯5) and seventh.
 * A missing third or fifth is filled in as the major third and perfect fifth;
 * a 6 counts as the seventh only in a diminished seventh chord (𝄫7).
 */
export function chordRoles(chord: ChordLike): ChordRoles {
  const r = mod12(chord.rootPc);
  const iv = intervalsAbove(r, chord.pcs);
  const has = (i: number) => iv.includes(i);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) ? 5 : has(2) ? 2 : 4;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  const seventh = has(10) ? 10 : has(11) ? 11 : fifth === 6 && third === 3 && has(9) ? 9 : null;
  return { root: r, third: mod12(r + third), fifth: mod12(r + fifth), seventh: seventh === null ? null : mod12(r + seventh) };
}

/**
 * A chord's core: the root, its third (or the suspended note), fifth, and
 * seventh (or sixth), as pitch classes. What a chord adds over its core (a
 * 9th, an 11th, a 13th) colours a note without settling it: a tension.
 */
export function chordCore(chord: ChordLike): Set<number> {
  const ivs = new Set(chord.pcs.map((p) => mod12(p - chord.rootPc)));
  const core = [0];
  if (ivs.has(4)) core.push(4); else if (ivs.has(3)) core.push(3); else if (ivs.has(5)) core.push(5); else if (ivs.has(2)) core.push(2);
  if (ivs.has(7)) core.push(7); else if (ivs.has(6)) core.push(6); else if (ivs.has(8)) core.push(8);
  if (ivs.has(10)) core.push(10); else if (ivs.has(11)) core.push(11); else if (ivs.has(9)) core.push(9);
  return new Set(core.map((i) => mod12(chord.rootPc + i)));
}

// ─── A note's degree over a chord ───────────────────────────────────────────

export interface DegreeOptions {
  /** How to name the root. Default "R". */
  root?: "R" | "1";
}

export interface NoteOverChord {
  /** The degree's name: "R", "♭3", "♯11", "𝄫7"… */
  degree: string;
  /** Semitones above the chord's root, 0–11. */
  interval: number;
  /** Whether the note is one of the chord's members. */
  chordTone: boolean;
}

/** Names for intervals above the root that aren't one of the chord's roles. */
function tensionName(iv: number, chord: ChordLike, root: string): string {
  const ivs = chord.pcs.map((pc) => mod12(pc - chord.rootPc));
  const major3 = ivs.includes(4), has7 = ivs.includes(10) || ivs.includes(11);
  switch (iv) {
    case 0: return root;
    case 1: return "♭9";
    case 2: return "9";
    case 3: return major3 ? "♯9" : "♭3";
    case 4: return "3";
    case 5: return "11";
    case 6: return "♯11";
    case 7: return "5";
    case 8: return "♭13";
    case 9: return has7 ? "13" : "6";
    case 10: return "♭7";
    default: return "7";
  }
}

/**
 * A pitch's (or pitch class's) degree over a chord, by the chord's own roles
 * first: a sus4's 4, a half-diminished chord's ♭5, a diminished seventh's 𝄫7.
 * Notes outside the chord are named as tensions over it (♭9, ♯9, 11, ♭13…).
 */
export function degreeOf(pitch: number, chord: ChordLike, opts: DegreeOptions = {}): NoteOverChord {
  const root = opts.root ?? "R";
  const pc = mod12(pitch);
  const chordTone = chord.pcs.map(mod12).includes(pc);
  const interval = mod12(pc - chord.rootPc);
  const named = (degree: string): NoteOverChord => ({ degree, interval, chordTone });
  if (chordTone) {
    const r = chordRoles(chord);
    if (pc === r.root) return named(root);
    if (pc === r.third) return named(({ 4: "3", 3: "♭3", 5: "4", 2: "2" } as Record<number, string>)[interval] ?? tensionName(interval, chord, root));
    if (pc === r.fifth) return named(({ 7: "5", 6: "♭5", 8: "♯5" } as Record<number, string>)[interval] ?? tensionName(interval, chord, root));
    if (pc === r.seventh) {
      const dim = mod12(r.third - r.root) === 3 && mod12(r.fifth - r.root) === 6;
      return named(interval === 9 ? (dim ? "𝄫7" : "6") : interval === 10 ? "♭7" : "7");
    }
  }
  return named(tensionName(interval, chord, root));
}

/** Semitones above the root for degrees that are not one of the chord's roles. */
const DEGREE_INTERVALS: Record<string, number> = {
  "♭2": 1, "♭9": 1, "2": 2, "9": 2, "♯9": 3, "♭3": 3, "3": 4, "4": 5, "11": 5, "♯11": 6, "♭5": 6, "5": 7, "♯5": 8,
  "♭6": 8, "♭13": 8, "6": 9, "13": 9, "𝄫7": 9, "♭7": 10, "7": 11, "8": 0, "1": 0,
};

/**
 * The pitch class of a degree over a chord. R (or 1, 8), 3, 5 and 7 are the
 * chord's own members, whatever their quality: "3" over Cm is E♭, "5" over
 * Bø is F. A triad's 7 is read as a jazz player reads it: the major seventh
 * over a major triad, the minor seventh over any other. Other degrees are
 * fixed intervals above the root; an unknown name gives the root.
 */
export function degreePc(degree: string, chord: ChordLike): number {
  const r = chordRoles(chord);
  switch (degree) {
    case "R": case "1": case "8": return r.root;
    case "3": return r.third;
    case "5": return r.fifth;
    case "7": return r.seventh ?? mod12(r.root + (mod12(r.third - r.root) === 4 ? 11 : 10));
    default: return mod12(r.root + (DEGREE_INTERVALS[degree] ?? 0));
  }
}

// ─── From a pitch class back to a pitch ─────────────────────────────────────

/**
 * The pitch of class `pc` nearest to `near` (a tritone away goes down), kept
 * inside [lo, hi] when it can be. Without a range, simply the nearest.
 */
export function nearestPitch(pc: number, near: number, range?: readonly [number, number]): number {
  let p = near + ((mod12(pc - near) + 6) % 12) - 6;
  if (range) {
    const [lo, hi] = range;
    while (p < lo && p + 12 <= hi) p += 12;
    while (p > hi && p - 12 >= lo) p -= 12;
  }
  return p;
}
