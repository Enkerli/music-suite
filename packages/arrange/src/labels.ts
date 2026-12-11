/**
 * What each note of a line is over its chord: its degree (R, 3, ♭7, 9…) and,
 * when it isn't in the chord, the kind of non-chord tone it is (passing,
 * neighbour, suspension…), judged from the notes around it in the same line.
 *
 * Pure and headless: the page shows these under its grids, and an engine can
 * use them as features (a bass on the third, a line full of passing tones).
 */
import type { Chord } from "./candidates.js";
import type { Frame } from "./arrange.js";
import { chordRoles } from "./candidates.js";
import { octaveOf } from "@enkerli/theory";

export type NctKind = "passing" | "neighbour" | "suspension" | "retardation" | "appoggiatura" | "escape" | "anticipation";

export interface NoteLabel {
  /** The note's degree over its chord's root: "R", "3", "♭3", "5", "♭7", "9", "♯11"… */
  degree: string;
  /** In the chord as written. */
  chordTone: boolean;
  /** For a note outside the chord: how it's approached and left. Null for a chord tone, or a tension left hanging. */
  nct: NctKind | null;
  /** The chord it sounds over ("" outside every frame). */
  chord: string;
}

export const NCT_SHORT: Record<NctKind, string> = {
  passing: "PT", neighbour: "NT", suspension: "SUS", retardation: "RET", appoggiatura: "APP", escape: "ESC", anticipation: "ANT",
};

export const NCT_WORDS: Record<NctKind, string> = {
  passing: "passing tone", neighbour: "neighbour tone", suspension: "suspension", retardation: "retardation",
  appoggiatura: "appoggiatura", escape: "escape tone", anticipation: "anticipation",
};

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Names for intervals above the root that aren't one of the chord's roles. */
function tensionName(iv: number, chord: Chord): string {
  const ivs = chord.pcs.map((pc) => mod12(pc - chord.rootPc));
  const major3 = ivs.includes(4), has7 = ivs.includes(10) || ivs.includes(11);
  switch (iv) {
    case 0: return "R";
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

/** A pitch's degree over a chord, by the chord's own roles first (a sus4's 4, a diminished seventh's 𝄫7). */
export function degreeOf(pitch: number, chord: Chord): { degree: string; chordTone: boolean } {
  const pc = mod12(pitch);
  const chordTone = chord.pcs.map(mod12).includes(pc);
  const iv = mod12(pc - chord.rootPc);
  if (chordTone) {
    const r = chordRoles(chord);
    if (pc === r.root) return { degree: "R", chordTone };
    if (pc === r.third) return { degree: ({ 4: "3", 3: "♭3", 5: "4", 2: "2" } as Record<number, string>)[iv] ?? tensionName(iv, chord), chordTone };
    if (pc === r.fifth) return { degree: ({ 7: "5", 6: "♭5", 8: "♯5" } as Record<number, string>)[iv] ?? tensionName(iv, chord), chordTone };
    if (pc === r.seventh) {
      const dim = mod12(r.third - r.root) === 3 && mod12(r.fifth - r.root) === 6;
      return { degree: iv === 9 ? (dim ? "𝄫7" : "6") : iv === 10 ? "♭7" : "7", chordTone };
    }
  }
  return { degree: tensionName(iv, chord), chordTone };
}

interface LineNote { startTick: number; durationTicks: number; pitch: number }

export interface LabelOptions {
  ticksPerBeat?: number;
  /** A rest longer than this (beats) breaks the line: a note after it has no "before". Default 1. */
  breakBeats?: number;
}

/**
 * Labels for every note of one part, in the part's own order. A part with
 * stacked notes (a pad) is followed voice by voice: a note's neighbours are
 * the nearest pitches in the onsets just before and just after it.
 */
export function labelLine(notes: readonly LineNote[], frames: readonly Frame[], opts: LabelOptions = {}): (NoteLabel | null)[] {
  const tpb = opts.ticksPerBeat ?? 480;
  const gap = (opts.breakBeats ?? 1) * tpb;
  const frameAt = (t: number) => frames.find((f) => t >= f.start && t < f.end) ?? null;
  const onsets = [...new Set(notes.map((n) => n.startTick))].sort((a, b) => a - b);
  const at = new Map<number, LineNote[]>();
  for (const n of notes) at.set(n.startTick, [...(at.get(n.startTick) ?? []), n]);
  const nearest = (group: LineNote[] | undefined, pitch: number) =>
    group?.reduce((best, n) => (Math.abs(n.pitch - pitch) < Math.abs(best.pitch - pitch) ? n : best), group[0]!) ?? null;

  /** The note before `n` in its voice (null after a rest or at the start). */
  const before = (n: LineNote): LineNote | null => {
    const k = onsets.indexOf(n.startTick);
    if (k <= 0) return null;
    const p = nearest(at.get(onsets[k - 1]!), n.pitch);
    return p && n.startTick - (p.startTick + p.durationTicks) <= gap ? p : null;
  };
  const after = (n: LineNote): LineNote | null => {
    const k = onsets.indexOf(n.startTick);
    if (k < 0 || k >= onsets.length - 1) return null;
    const q = nearest(at.get(onsets[k + 1]!), n.pitch);
    return q && q.startTick - (n.startTick + n.durationTicks) <= gap ? q : null;
  };

  return notes.map((n) => {
    const f = frameAt(n.startTick);
    if (!f) return null;
    const { degree, chordTone } = degreeOf(n.pitch, f.chord);
    const label: NoteLabel = { degree, chordTone, nct: null, chord: f.chord.symbol };
    if (chordTone) return label;

    // Before: through repeats of the same pitch, to where the note came from.
    let prev = before(n), held: LineNote | null = null;
    while (prev && prev.pitch === n.pitch) { held = prev; prev = before(prev); }
    const next = after(n);
    const step = (d: number) => d !== 0 && Math.abs(d) <= 2;
    const a = prev ? n.pitch - prev.pitch : null;
    const b = next ? next.pitch - n.pitch : null;

    // Held over from a chord it belonged to, then resolved by step.
    if (held) {
      const hf = frameAt(held.startTick);
      if (hf && hf !== f && hf.chord.pcs.map(mod12).includes(mod12(held.pitch)) && b !== null && step(b)) {
        label.nct = b < 0 ? "suspension" : "retardation";
        return label;
      }
    }
    // The next chord's note, early.
    if (next && b === 0) {
      const nf = frameAt(next.startTick);
      if (nf && nf !== f && nf.chord.pcs.map(mod12).includes(mod12(next.pitch))) { label.nct = "anticipation"; return label; }
    }
    if (a !== null && b !== null && step(a) && step(b)) { label.nct = Math.sign(a) === Math.sign(b) ? "passing" : "neighbour"; return label; }
    if (b !== null && step(b) && (a === null || Math.abs(a) > 2)) { label.nct = "appoggiatura"; return label; }
    if (a !== null && step(a) && b !== null && Math.abs(b) > 2 && Math.sign(a) !== Math.sign(b)) { label.nct = "escape"; return label; }
    return label;
  });
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const ACC: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" };
const FLATS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];

const MODES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11], ionian: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10], locrian: [0, 1, 3, 5, 6, 8, 10],
};

/** A key to spell in: its tonic's pitch class and its mode (major, minor, dorian…). */
export interface SpellKey { tonicPc: number; mode: string }

/**
 * A key's scale as spelled pitch classes: [letter index, accidental] per degree, the tonic spelled with
 * the fewest accidentals over the scale (C♯ minor, not D♭ minor; E♭ major, not D♯). A tie (G♭ or F♯
 * major) goes to flats.
 */
export function keyScale(key: SpellKey): { letter: number; acc: number; pc: number }[] {
  const steps = MODES[key.mode.toLowerCase()] ?? MODES.major!;
  let best: { letter: number; acc: number; pc: number }[] | null = null, bestCost = Infinity;
  for (let l = 0; l < 7; l++) {
    let acc = mod12(key.tonicPc) - NATURAL[l]!;
    if (acc > 6) acc -= 12;
    if (acc < -6) acc += 12;
    if (Math.abs(acc) > 1) continue;
    const scale = steps.map((st, i) => {
      const letter = (l + i) % 7, pc = mod12(key.tonicPc + st);
      let a = pc - NATURAL[letter]!;
      if (a > 6) a -= 12;
      if (a < -6) a += 12;
      return { letter, acc: a, pc };
    });
    if (scale.some((d) => Math.abs(d.acc) > 2)) continue;
    const cost = scale.reduce((c, d) => c + Math.abs(d.acc), 0) + (acc > 0 ? 0.5 : 0);
    if (cost < bestCost) { best = scale; bestCost = cost; }
  }
  return best ?? steps.map((st) => ({ letter: 0, acc: 0, pc: mod12(key.tonicPc + st) }));
}

const spelled = (pitch: number, letter: number, octave: boolean): string | null => {
  let acc = mod12(pitch) - NATURAL[letter]!;
  if (acc > 6) acc -= 12;
  if (acc < -6) acc += 12;
  if (Math.abs(acc) > 2) return null;
  return `${LETTERS[letter]}${ACC[acc]}${octave ? Math.floor((pitch - acc) / 12) - 1 : ""}`;
};

/**
 * A pitch spelled from its chord and its key.
 * - A chord tone is spelled from the chord: the letter its degree gives counting up from the root's
 *   letter, then the accidental that makes the pitch. Over A7 in C, the 3rd is C♯; over E7 in A minor,
 *   G♯; over E♭7, G.
 * - Any other note that is in the key takes the key's letter: in C, a passing note over A7 between C♯
 *   and E is D; in E♭, an A♭ over B♭7 is A♭ (not G♯).
 * - A note in neither is spelled from the chord too (over Dm7, a major seventh is C♯; over G7 a ♯9 is
 *   A♯, its ♭9 A♭), or, with no chord, from the key's side: sharps in a sharp key, flats in a flat one.
 * Without either, flats.
 * - With a direction (`dir`: which way the line goes through the note, from lineDirection), a note that
 *   is neither a chord tone nor in the key follows the line instead: a sharp going up, a flat going down
 *   (C C♯ D, but D D♭ C), and a white key stays natural.
 */
export function spellOver(pitch: number, chord: Chord | undefined, key?: SpellKey, octave = true, dir = 0): string {
  const flat = () => `${FLATS[mod12(pitch)]}${octave ? octaveOf(pitch) : ""}`;
  const m = chord && /^([A-G])/.exec(chord.symbol);
  const fromChord = (): string | null => {
    if (!chord || !m) return null;
    const deg = degreeOf(pitch, chord).degree;
    const num = deg === "R" ? 1 : Number(/\d+/.exec(deg)?.[0] ?? NaN);
    if (!Number.isFinite(num)) return null;
    return spelled(pitch, (LETTERS.indexOf(m[1]!) + num - 1) % 7, octave);
  };
  if (chord && m && degreeOf(pitch, chord).chordTone) return fromChord() ?? flat();
  const byLine = (): string | null => {
    if (!dir) return null;
    const pc = mod12(pitch);
    const letter = NATURAL.indexOf(pc) >= 0 ? NATURAL.indexOf(pc) : NATURAL.indexOf(mod12(pc + (dir > 0 ? -1 : 1)));
    return letter >= 0 ? spelled(pitch, letter, octave) : null;
  };
  if (key) {
    const scale = keyScale(key);
    const d = scale.find((x) => x.pc === mod12(pitch));
    if (d) return spelled(pitch, d.letter, octave) ?? flat();
    const viaLine = byLine();
    if (viaLine) return viaLine;
    const viaChord = fromChord();
    if (viaChord) return viaChord;
    // Sharps in a sharp key, flats in a flat one; with neither (C, A minor, D dorian), the usual
    // C♯ E♭ F♯ G♯ B♭.
    const sum = scale.reduce((c, x) => c + x.acc, 0);
    const sharp = sum > 0 || (sum === 0 && [1, 6, 8].includes(mod12(pitch)));
    const near = scale.find((x) => x.pc === mod12(pitch + (sharp ? -1 : 1)));
    return (near && spelled(pitch, near.letter, octave)) ?? flat();
  }
  return byLine() ?? fromChord() ?? flat();
}

/**
 * Which way a line goes through a note, for spellOver: toward the next note if it moves (+1 up, -1
 * down), else from the note before, else 0 (no direction: the chord and key decide).
 */
export function lineDirection(prev: number | undefined, pitch: number, next: number | undefined): number {
  if (next !== undefined && next !== pitch) return Math.sign(next - pitch);
  if (prev !== undefined && prev !== pitch) return Math.sign(pitch - prev);
  return 0;
}
