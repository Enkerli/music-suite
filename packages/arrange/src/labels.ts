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

/**
 * A pitch spelled from its chord: the letter its degree gives counting up from the root's letter, then
 * the accidental that makes the pitch. Over Dm7 a major seventh is C♯4, not D♭4; over A7 the 3rd is C♯,
 * over E♭7 it is G; over G7 a ♯9 is A♯, its ♭9 A♭. Without a chord (or one whose symbol doesn't start
 * with a letter), flats.
 */
export function spellOver(pitch: number, chord: Chord | undefined, octave = true): string {
  const flat = () => `${FLATS[mod12(pitch)]}${octave ? Math.floor(pitch / 12) - 1 : ""}`;
  const m = chord && /^([A-G])/.exec(chord.symbol);
  if (!chord || !m) return flat();
  const deg = degreeOf(pitch, chord).degree;
  const num = deg === "R" ? 1 : Number(/\d+/.exec(deg)?.[0] ?? NaN);
  if (!Number.isFinite(num)) return flat();
  const li = (LETTERS.indexOf(m[1]!) + num - 1) % 7;
  let acc = mod12(pitch) - NATURAL[li]!;
  if (acc > 6) acc -= 12;
  if (acc < -6) acc += 12;
  if (Math.abs(acc) > 2) return flat();
  return `${LETTERS[li]}${ACC[acc]}${octave ? Math.floor((pitch - acc) / 12) - 1 : ""}`;
}
