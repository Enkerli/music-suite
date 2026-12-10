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

export type ColourId = "double" | "alternate" | "approach" | "octatonic" | "augmented" | "mediant" | "substitute" | "constant" | "modal";

export interface ChordColour {
  id: ColourId;
  /** The technique's standard name. */
  name: string;
  description: string;
  /** What it looks for, for "nothing to change". */
  needs: string;
}

export const CHORD_COLOURS: readonly ChordColour[] = [
  { id: "double", name: "Double tonic",
    description: "A held chord trades bars with the major chord a whole step below wherever the melody sits better on it (G–F, Em–D, Am–G): many Irish and Scottish tunes move between two centres like this. With no melody, every other bar.",
    needs: "a major or minor chord held for two bars or more, with bars whose melody sits better on the chord a step below" },
  { id: "alternate", name: "Two-chord alternation",
    description: "A chord held for bars alternates with a second chord that fits the melody too: G G G G becomes G C G C.", needs: "a chord held for two bars or more" },
  { id: "approach", name: "Approach dominants",
    description: "The last bar of a held chord becomes the dominant of the next chord (a secondary dominant), or its tritone substitute.", needs: "a chord held for two bars or more before a change" },
  { id: "octatonic", name: "Octatonic cycle",
    description: "A dominant held for three bars or more moves by minor thirds (D7 F7 Ab7 B7): the four dominants of one octatonic scale.", needs: "a dominant held for three bars or more" },
  { id: "augmented", name: "Augmented passing chords",
    description: "A major chord rising a fourth, or to its relative minor, passes through its augmented triad on the way.", needs: "a major chord of two beats or more rising a fourth, or going to its relative minor" },
  { id: "mediant", name: "Chromatic mediants",
    description: "A chord a third away from a major chord takes the other quality: Am after C becomes A, a bright sideways step.", needs: "a minor chord a third away from the major chord before it" },
  { id: "substitute", name: "Tritone and minor-third substitutes",
    description: "A dominant falling a fifth is replaced by the dominant a tritone or a minor third away (they share the octatonic scale).", needs: "a dominant falling a fifth" },
  { id: "constant", name: "Constant structure",
    description: "Every chord becomes a major triad on its own root: the same shape, moved.", needs: "a chord that isn't a major triad" },
  { id: "modal", name: "Modal colour",
    description: "In major, IV becomes II (Lydian); in minor, iv becomes IV (Dorian).", needs: "a IV chord in major, or a iv in minor" },
];
export const COLOUR_IDS = CHORD_COLOURS.map((c) => c.id);

export interface ColourEdit {
  /** Index of the frame in the result. */
  index: number;
  colour: ColourId;
  from: string;
  to: string;
}

/**
 * Why a colour that is on changed nothing: nothing it applies to, the melody kept its changes out, or (below
 * "everywhere") its amount let none of its chances through.
 */
export interface ColourNote { colour: ColourId; applies: number; leftOut: number; skipped: number }

/** How much of each colour: 0 (off) to 1 (everywhere). The page's four stops are 0, ⅓, ⅔ and 1. */
export type ColourAmounts = Partial<Record<string, number>>;

/** The four stops of an amount, in words (docs/CONSORT_DESIGN_ANSWERS.md §3.2). */
export const AMOUNT_STOPS: readonly { value: number; label: string }[] = [
  { value: 0, label: "off" }, { value: 1 / 3, label: "a touch" }, { value: 2 / 3, label: "often" }, { value: 1, label: "everywhere" },
];

/** Amounts from a list of ids (each everywhere, as the colours were before amounts) or a map; unknown ids and zeros dropped. */
export function colourAmounts(x: readonly string[] | ColourAmounts | undefined, ids: readonly string[] = COLOUR_IDS): Record<string, number> {
  const out: Record<string, number> = {};
  if (Array.isArray(x)) { for (const id of x) if (ids.includes(id)) out[id] = 1; return out; }
  if (!x || typeof x !== "object") return out;
  for (const id of ids) {
    const v = Number((x as ColourAmounts)[id]);
    if (Number.isFinite(v) && v > 0) out[id] = Math.min(1, v);
  }
  return out;
}

/** A chance in [0, 1) for one opportunity of one colour: the same seed, colour and place give the same chance. */
export function colourChance(seed: number, colour: string, place: number): number {
  let h = (seed >>> 0) ^ Math.imul(place + 1, 0x9e3779b1);
  for (let i = 0; i < colour.length; i++) h = Math.imul(h ^ colour.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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
  maj7: { iv: [0, 4, 7, 11], suffix: "maj7" },
  min7: { iv: [0, 3, 7, 10], suffix: "m7" },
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

/**
 * The chords with the colours applied, in a fixed order: approach dominants, octatonic cycle, double tonic, alternation (on
 * held chords), then substitutes, modal, mediants, constant structure, augmented. `notes` says, for each colour
 * on that changed nothing, how often it applied and how often the melody kept its change out.
 */
export function colourFrames(input: readonly Frame[], ids: readonly string[] | ColourAmounts | undefined, opts: ColourOptions = {}): { frames: Frame[]; edits: ColourEdit[]; notes: ColourNote[] } {
  const amounts = colourAmounts(ids);
  const on = new Set(Object.keys(amounts));
  if (!on.size || !input.length) return { frames: input.map((f) => ({ ...f })), edits: [], notes: [] };
  const tonic = opts.tonicPc ?? 0, mode = opts.mode ?? "major";
  const acc = opts.accidentals ?? (mode === "major" && SHARP_KEYS.has(tonic) ? "sharp" : "flat");
  const tpb = opts.ticksPerBeat ?? 480;
  // A root in the key's scale takes the key's accidentals; one outside it a flat (Ab7, not G#7, in G).
  const keyScale = (mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]).map((x) => mod12(tonic + x));
  const accOf = (root: number) => (keyScale.includes(mod12(root)) ? acc : "flat");
  const rand = rng(opts.seed ?? 1);
  let frames = input.map((f) => ({ ...f }));
  const edits: { frame: Frame; colour: ColourId; from: string }[] = [];
  const tally: Partial<Record<ColourId, { applies: number; leftOut: number; skipped: number }>> = {};
  const count = (c: ColourId, k: "applies" | "leftOut" | "skipped") => { const t = (tally[c] ??= { applies: 0, leftOut: 0, skipped: 0 }); t[k]++; };
  /** Whether this colour takes this chance (a place: the frame, or the held run, it would change), at its amount. */
  const seed = opts.seed ?? 1;
  const takes = (c: ColourId, place: number) => {
    const a = amounts[c] ?? 0;
    if (a >= 1 || colourChance(seed, c, place) < a) return true;
    count(c, "skipped");
    return false;
  };

  /** The melody's notes of a beat or more inside a span all fit the chord. */
  const melodyFits = (start: number, end: number, c: Chord) =>
    !opts.melody || opts.melody.every((n) => {
      const o = Math.min(end, n.startTick + n.durationTicks) - Math.max(start, n.startTick);
      return o < tpb || fits(mod12(n.pitch), c);
    });
  /** How well the melody sits on a chord over a span: chord tones count, tensions a little, clashes against. */
  const fitScore = (start: number, end: number, c: Chord) => (opts.melody ?? []).reduce((sum, n) => {
    const o = Math.min(end, n.startTick + n.durationTicks) - Math.max(start, n.startTick);
    if (o <= 0) return sum;
    const pc = mod12(n.pitch);
    return sum + o * (c.pcs.includes(pc) ? 1 : fits(pc, c) ? 0.3 : -2);
  }, 0);
  const swap = (i: number, c: Chord, colour: ColourId, quiet = false) => {
    const f = frames[i]!;
    if (c.symbol === f.chord.symbol) return false;
    if (!quiet) count(colour, "applies");
    if (!melodyFits(f.start, f.end, c)) { if (!quiet) count(colour, "leftOut"); return false; }
    edits.push({ frame: f, colour, from: f.chord.symbol });
    f.chord = c;
    return true;
  };

  // Held chords: runs of the same chord, from the chords as given (before any colour).
  const runs: [number, number][] = [];
  for (let i = 0; i < frames.length;) {
    let j = i;
    while (j + 1 < frames.length && frames[j + 1]!.chord.symbol === frames[i]!.chord.symbol) j++;
    if (j > i) runs.push([i, j]);
    i = j + 1;
  }
  const inKey = (c: Chord) => {
    const scale = (mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]).map((x) => mod12(tonic + x));
    return c.pcs.every((p) => scale.includes(p));
  };
  if (on.has("approach")) {
    for (const [, j] of runs) {
      const next = frames[j + 1];
      if (!next) continue;
      const v = make(next.chord.rootPc + 7, "dom7", accOf(next.chord.rootPc + 7));
      if (dist(frames[j]!.chord.rootPc, next.chord.rootPc) === 5 && isDominant(frames[j]!.chord)) continue;   // already its dominant
      if (!takes("approach", j)) continue;
      swap(j, v, "approach") || swap(j, make(next.chord.rootPc + 1, "dom7", accOf(next.chord.rootPc + 1)), "approach", true);
    }
  }
  if (on.has("octatonic")) {
    for (const [i, j] of runs) {
      if (j - i < 2 || !isDominant(frames[i]!.chord)) continue;
      if (!takes("octatonic", i)) continue;
      const r = frames[i]!.chord.rootPc;
      for (let k = i + 1; k <= j; k++) if (frames[k]!.chord.symbol === frames[i]!.chord.symbol) swap(k, make(r + 3 * (k - i), "dom7", accOf(r + 3 * (k - i))), "octatonic");
    }
  }
  if (on.has("double")) {
    // The double tonic (docs/CONSORT_IRISH.md): bar by bar, the chord a whole step below where the melody
    // sits better on it; with no melody, every other bar.
    for (const [i, j] of runs) {
      const base = frames[i]!.chord;
      if (isDominant(base) || !(isMajor(base) || isMinor(base))) continue;
      if (!takes("double", i)) continue;
      count("double", "applies");
      const low = make(base.rootPc - 2, "maj", accOf(base.rootPc - 2));
      // Stricter than the other colours: no note on a beat (or a beat long) a half step from the low chord's
      // notes, so a major tune's leading tone (B under F in G) keeps it out; quick passing notes don't count.
      const clean = (start: number, end: number) => (opts.melody ?? []).every((n) => {
        const o = Math.min(end, n.startTick + n.durationTicks) - Math.max(start, n.startTick);
        if (o <= 0 || (o < tpb && (n.startTick - start) % tpb !== 0)) return true;
        const pc = mod12(n.pitch);
        return low.pcs.includes(pc) || !low.pcs.some((q) => mod12(pc - q) === 1 || mod12(q - pc) === 1);
      });
      let changed = 0;
      for (let k = i + 1; k <= j; k++) {
        const f = frames[k]!;
        if (f.chord.symbol !== base.symbol) continue;
        const better = opts.melody
          ? clean(f.start, f.end) && fitScore(f.start, f.end, low) > fitScore(f.start, f.end, base)
          : (k - i) % 2 === 1;
        if (better && swap(k, low, "double", true)) changed++;
      }
      if (!changed) count("double", "leftOut");
    }
  }
  if (on.has("alternate")) {
    for (const [i, j] of runs) {
      const base = frames[i]!.chord, r = base.rootPc, seventh = base.pcs.length > 3;
      const mk = (k: number, q: Quality) => make(r + k, q, accOf(r + k));
      const m7 = seventh ? "min7" : "min", M7 = seventh ? "maj7" : "maj";
      const cands: Chord[] = isDominant(base)
        ? [mk(7, m7), mk(5, M7)]                                // its ii; its I
        : isMinor(base)
          ? [mk(5, m7), mk(8, M7), mk(10, "maj"), mk(5, "maj")]  // iv, bVI, bVII, IV (Dorian)
          : [mk(5, M7), mk(9, m7), mk(2, m7), mk(4, m7)];        // IV, vi, ii, iii
      // The alternate bars: every other one from the second, still holding the run's chord.
      const alt = [] as number[];
      for (let k = i + 1; k <= j; k += 2) if (frames[k]!.chord.symbol === base.symbol) alt.push(k);
      if (!alt.length || !takes("alternate", i)) continue;
      count("alternate", "applies");
      // The second chord: fits the most of those bars' melody, in the key first, then the list's order.
      let best: Chord | null = null, bestScore = -Infinity;
      for (const c of cands) {
        const ok = alt.filter((k) => melodyFits(frames[k]!.start, frames[k]!.end, c));
        if (!ok.length) continue;
        const score = ok.length * 1e6 + alt.reduce((s2, k) => s2 + fitScore(frames[k]!.start, frames[k]!.end, c), 0) + (inKey(c) ? 1e5 : 0) - cands.indexOf(c);
        if (score > bestScore) { best = c; bestScore = score; }
      }
      if (!best) { count("alternate", "leftOut"); continue; }
      for (const k of alt) swap(k, best, "alternate", true);
    }
  }
  if (on.has("substitute")) {
    frames.forEach((f, i) => {
      const next = frames[i + 1];
      if (!next || !isDominant(f.chord) || dist(f.chord.rootPc, next.chord.rootPc) !== 5) return;
      if (!takes("substitute", i)) return;
      const k = [6, 3, 9][Math.floor(rand() * 3)]!;   // a tritone mostly first; minor thirds otherwise
      swap(i, make(f.chord.rootPc + k, "dom7", accOf(f.chord.rootPc + k)), "substitute") || swap(i, make(f.chord.rootPc + 6, "dom7", accOf(f.chord.rootPc + 6)), "substitute", true);
    });
  }
  if (on.has("modal")) {
    frames.forEach((f, i) => {
      const deg = dist(tonic, f.chord.rootPc);
      const fitsModal = (mode === "major" && deg === 5 && isMajor(f.chord)) || (mode === "minor" && deg === 5 && isMinor(f.chord));
      if (!fitsModal || !takes("modal", i)) return;
      if (mode === "major" && deg === 5 && isMajor(f.chord)) swap(i, make(tonic + 2, "maj", accOf(tonic + 2)), "modal");
      if (mode === "minor" && deg === 5 && isMinor(f.chord)) swap(i, make(f.chord.rootPc, "maj", accOf(f.chord.rootPc)), "modal");
    });
  }
  if (on.has("mediant")) {
    frames.forEach((f, i) => {
      const prev = frames[i - 1];
      if (!prev) return;
      const d = dist(prev.chord.rootPc, f.chord.rootPc);
      if (![3, 4, 8, 9].includes(d)) return;
      if (isMajor(prev.chord) && isMinor(f.chord) && takes("mediant", i)) swap(i, make(f.chord.rootPc, "maj", accOf(f.chord.rootPc)), "mediant");
    });
  }
  if (on.has("constant")) {
    frames.forEach((f, i) => {
      const c = make(f.chord.rootPc, "maj", accOf(f.chord.rootPc));
      if (c.symbol !== f.chord.symbol && takes("constant", i)) swap(i, c, "constant");
    });
  }
  if (on.has("augmented")) {
    const out: Frame[] = [];
    frames.forEach((f, i) => {
      const next = frames[i + 1];
      const d = next ? dist(f.chord.rootPc, next.chord.rootPc) : -1;
      const len = f.end - f.start;
      const goes = next && isMajor(f.chord) && !isDominant(f.chord) && (d === 5 || (d === 9 && isMinor(next.chord)));
      if (goes && len >= 2 * tpb && takes("augmented", i)) {
        const mid = f.start + Math.round(len / 2 / tpb) * tpb;
        const aug = make(f.chord.rootPc, "aug", accOf(f.chord.rootPc));
        count("augmented", "applies");
        if (!melodyFits(mid, f.end, aug)) count("augmented", "leftOut");
        else {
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
  const notes = [...on].filter((c): c is ColourId => COLOUR_IDS.includes(c as ColourId) && !result.some((e) => e.colour === c))
    .map((c) => ({ colour: c, applies: tally[c]?.applies ?? 0, leftOut: tally[c]?.leftOut ?? 0, skipped: tally[c]?.skipped ?? 0 }));
  return { frames, edits: result, notes };
}

/**
 * What each colour would change in these chords on its own, everywhere: how many chords. The page lists the
 * colours that find something first (docs/CONSORT_DESIGN_ANSWERS.md §3.2).
 */
export function colourReach(input: readonly Frame[], opts: ColourOptions = {}): Record<ColourId, number> {
  const out = {} as Record<ColourId, number>;
  for (const id of COLOUR_IDS) out[id] = colourFrames(input, { [id]: 1 }, opts).edits.length;
  return out;
}
