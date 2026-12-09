/**
 * Chord colours (docs/SPICES.md, "Chords"): spices that choose chords, not voicings. Each rewrites the
 * step 1 frames, typed, generated or suggested alike, and says what it changed. The bars as typed stay;
 * the colours apply on top, so turning one off brings the chords back.
 *
 * Where there is a melody, a change is kept only if it fits: every note of a beat or longer in the frame
 * is a chord tone or a tension of the new chord (never a half step above a chord tone).
 *
 * Seeded: the same chords, colours and seed give the same result.
 */

import { mod12, pcToName } from "@enkerli/theory";
import type { Chord } from "./candidates.js";
import type { Frame } from "./arrange.js";
import type { MelodyNote } from "./arrange.js";

export type ColourId = "augmented" | "mediant" | "substitute" | "constant" | "modal";

export interface ChordColour {
  id: ColourId;
  /** The technique's standard name. */
  name: string;
  description: string;
}

export const CHORD_COLOURS: readonly ChordColour[] = [
  { id: "augmented", name: "Augmented passing chords",
    description: "A major chord rising a fourth, or to its relative minor, passes through its augmented triad on the way." },
  { id: "mediant", name: "Chromatic mediants",
    description: "A chord a third away from a major chord takes the other quality: Am after C becomes A, a bright sideways step." },
  { id: "substitute", name: "Tritone and minor-third substitutes",
    description: "A dominant falling a fifth is replaced by the dominant a tritone or a minor third away (they share the octatonic scale)." },
  { id: "constant", name: "Constant structure",
    description: "Every chord becomes a major triad on its own root: the same shape, moved." },
  { id: "modal", name: "Modal colour",
    description: "In major, IV becomes II (Lydian); in minor, iv becomes IV (Dorian)." },
];
export const COLOUR_IDS = CHORD_COLOURS.map((c) => c.id);

export interface ColourEdit {
  /** Index of the frame in the result. */
  index: number;
  colour: ColourId;
  from: string;
  to: string;
}

export interface ColourOptions {
  tonicPc?: number;
  mode?: "major" | "minor";
  /** Sharps or flats for the new roots (default: flats, sharps in sharp keys). */
  accidentals?: "flat" | "sharp";
  melody?: readonly MelodyNote[];
  ticksPerBeat?: number;
  seed?: number;
}

const QUALITY = {
  maj: { iv: [0, 4, 7], suffix: "" },
  min: { iv: [0, 3, 7], suffix: "m" },
  aug: { iv: [0, 4, 8], suffix: "+" },
  dom7: { iv: [0, 4, 7, 10], suffix: "7" },
} as const;
type Quality = keyof typeof QUALITY;

const SHARP_KEYS = new Set([7, 2, 9, 4, 11, 6]);   // G D A E B F#, major

function make(rootPc: number, q: Quality, acc: "flat" | "sharp"): Chord {
  const r = mod12(rootPc);
  return { symbol: pcToName(r, acc) + QUALITY[q].suffix, rootPc: r, pcs: QUALITY[q].iv.map((i) => mod12(r + i)) };
}
const has = (c: Chord, iv: readonly number[]) => iv.every((i) => c.pcs.includes(mod12(c.rootPc + i)));
const isMajor = (c: Chord) => has(c, [4, 7]) && !c.pcs.includes(mod12(c.rootPc + 3)) && !c.pcs.includes(mod12(c.rootPc + 10));
const isMinor = (c: Chord) => has(c, [3, 7]) && !c.pcs.includes(mod12(c.rootPc + 4));
const isDominant = (c: Chord) => has(c, [4, 10]);
const dist = (a: number, b: number) => mod12(b - a);

/** Whether a melody note sits on the chord: a chord tone, or a tension (not a half step above a chord tone). */
function fits(pc: number, c: Chord): boolean {
  if (c.pcs.includes(pc)) return true;
  return !c.pcs.includes(mod12(pc - 1));
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The chords with the colours applied, in a fixed order (substitutes, modal, mediants, constant, augmented). */
export function colourFrames(input: readonly Frame[], ids: readonly string[] | undefined, opts: ColourOptions = {}): { frames: Frame[]; edits: ColourEdit[] } {
  const on = new Set(ids ?? []);
  if (!on.size || !input.length) return { frames: input.map((f) => ({ ...f })), edits: [] };
  const tonic = opts.tonicPc ?? 0, mode = opts.mode ?? "major";
  const acc = opts.accidentals ?? (mode === "major" && SHARP_KEYS.has(tonic) ? "sharp" : "flat");
  const tpb = opts.ticksPerBeat ?? 480;
  const rand = rng(opts.seed ?? 1);
  let frames = input.map((f) => ({ ...f }));
  const edits: { frame: Frame; colour: ColourId; from: string }[] = [];

  /** The melody's notes of a beat or more inside a span all fit the chord. */
  const melodyFits = (start: number, end: number, c: Chord) =>
    !opts.melody || opts.melody.every((n) => {
      const o = Math.min(end, n.startTick + n.durationTicks) - Math.max(start, n.startTick);
      return o < tpb || fits(mod12(n.pitch), c);
    });
  const swap = (i: number, c: Chord, colour: ColourId) => {
    const f = frames[i]!;
    if (c.symbol === f.chord.symbol || !melodyFits(f.start, f.end, c)) return false;
    edits.push({ frame: f, colour, from: f.chord.symbol });
    f.chord = c;
    return true;
  };

  if (on.has("substitute")) {
    frames.forEach((f, i) => {
      const next = frames[i + 1];
      if (!next || !isDominant(f.chord) || dist(f.chord.rootPc, next.chord.rootPc) !== 5) return;
      const k = [6, 3, 9][Math.floor(rand() * 3)]!;   // a tritone mostly first; minor thirds otherwise
      swap(i, make(f.chord.rootPc + k, "dom7", acc), "substitute") || swap(i, make(f.chord.rootPc + 6, "dom7", acc), "substitute");
    });
  }
  if (on.has("modal")) {
    frames.forEach((f, i) => {
      const deg = dist(tonic, f.chord.rootPc);
      if (mode === "major" && deg === 5 && isMajor(f.chord)) swap(i, make(tonic + 2, "maj", acc), "modal");
      if (mode === "minor" && deg === 5 && isMinor(f.chord)) swap(i, make(f.chord.rootPc, "maj", acc), "modal");
    });
  }
  if (on.has("mediant")) {
    frames.forEach((f, i) => {
      const prev = frames[i - 1];
      if (!prev) return;
      const d = dist(prev.chord.rootPc, f.chord.rootPc);
      if (![3, 4, 8, 9].includes(d)) return;
      if (isMajor(prev.chord) && isMinor(f.chord)) swap(i, make(f.chord.rootPc, "maj", acc), "mediant");
    });
  }
  if (on.has("constant")) {
    frames.forEach((f, i) => swap(i, make(f.chord.rootPc, "maj", acc), "constant"));
  }
  if (on.has("augmented")) {
    const out: Frame[] = [];
    frames.forEach((f, i) => {
      const next = frames[i + 1];
      const d = next ? dist(f.chord.rootPc, next.chord.rootPc) : -1;
      const len = f.end - f.start;
      const goes = next && isMajor(f.chord) && !isDominant(f.chord) && (d === 5 || (d === 9 && isMinor(next.chord)));
      if (goes && len >= 2 * tpb) {
        const mid = f.start + Math.round(len / 2 / tpb) * tpb;
        const aug = make(f.chord.rootPc, "aug", acc);
        if (melodyFits(mid, f.end, aug)) {
          const passing: Frame = { start: mid, end: f.end, chord: aug }, first: Frame = { ...f, end: mid };
          for (const e of edits) if (e.frame === f) e.frame = first;
          out.push(first, passing);
          edits.push({ frame: passing, colour: "augmented", from: f.chord.symbol });
          return;
        }
      }
      out.push(f);
    });
    frames = out;
  }
  const result = edits
    .map((e) => ({ index: frames.indexOf(e.frame), colour: e.colour, from: e.from, to: e.frame.chord.symbol }))
    .filter((e) => e.index >= 0)
    .sort((a, b) => a.index - b.index);
  return { frames, edits: result };
}
