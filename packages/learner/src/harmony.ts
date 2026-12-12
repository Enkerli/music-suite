/**
 * The harmony layer: how a pitch is REMEMBERED, so it can be replayed over a
 * chord the learner never heard.
 *
 * A pitch is not stored as "B♭3". It is stored as a FUNCTION of the chord it
 * was played against: "the 3rd", "the 7th", "a ♯9", "a half-step below the
 * 5th". Replaying over a new chord asks that chord for the same function: the
 * 3rd of G7 is B, the 3rd of Dm7 is F. Register and spacing come back later,
 * from the gesture layer (cells.ts) and the voicing search (realize.ts).
 *
 *   pitch + source chord ──encodeTone──► Tone ──targetPc(tone, chord)──► pitch class
 *
 * Four roles:
 *
 *   chord    — 1, 3, 5, 7: follows the target chord's own quality
 *              (a major 3rd learned over B♭7 becomes a minor 3rd over Cm7)
 *   tension  — 9, 11, 13 with an alteration: the target chord's own
 *              extension wins when it has one; otherwise a sensible default
 *              for its quality (natural 9; ♯11 over major/dominant; …), and
 *              an altered tension stays altered only over a dominant
 *   approach — a short note leaning into a chord tone (offset −2…+2 from it):
 *              replayed as the same lean into the same function
 *   raw      — drums (and anything we refuse to interpret): the pitch itself
 */

import type { Chord } from "./types.js";

export type ChordFn = "1" | "3" | "5" | "7";
export type TensionFn = "9" | "11" | "13";
export type Fn = ChordFn | TensionFn;

export type Tone =
  | { role: "chord"; fn: ChordFn }
  | { role: "tension"; fn: TensionFn; alt: number }
  | { role: "approach"; fn: Fn; alt: number; targetAlt?: number }
  | { role: "raw"; pitch: number };

export const mod12 = (n: number): number => ((n % 12) + 12) % 12;

/** The natural interval of each tension (9 = 2 semitones, 11 = 5, 13 = 9). */
const TENSION_NATURAL: Record<TensionFn, number> = { "9": 2, "11": 5, "13": 9 };

/**
 * The intervals (semitones above the root) a chord gives each function, when
 * it has one. A triad has no "7"; a sus chord's "3" is its 4th (or 2nd), which
 * is what a comping voice moving from the 3rd should land on.
 */
export interface ChordShape {
  "1": number;
  "3"?: number;
  "5"?: number;
  "7"?: number;
  /** Extensions the chord symbol itself names (e.g. B♭7♯9 → { "9": 3 }). */
  ext: Partial<Record<TensionFn, number>>;
  quality: "major" | "minor" | "dominant" | "half-diminished" | "diminished" | "sus" | "other";
}

export function chordShape(chord: Chord): ChordShape {
  const iv = new Set(chord.pcs.map((pc) => mod12(pc - chord.rootPc)));
  const s: ChordShape = { "1": 0, ext: {}, quality: "other" };
  if (iv.has(4)) s["3"] = 4;
  else if (iv.has(3)) s["3"] = 3;
  else if (iv.has(5)) s["3"] = 5;      // sus4: the 4th does the 3rd's job
  else if (iv.has(2)) s["3"] = 2;      // sus2
  if (iv.has(7)) s["5"] = 7;
  else if (iv.has(6) && s["3"] === 3) s["5"] = 6;
  else if (iv.has(8) && s["3"] === 4) s["5"] = 8;
  else if (iv.has(6)) s["5"] = 6;
  if (iv.has(10)) s["7"] = 10;
  else if (iv.has(11)) s["7"] = 11;
  else if (iv.has(9) && s["3"] === 3 && s["5"] === 6) s["7"] = 9;  // dim7's 𝄫7
  else if (iv.has(9)) s["7"] = 9;                                  // a 6th chord's 6th
  // Extensions: whatever is left over, named by family.
  const used = new Set([0, s["3"], s["5"], s["7"]].filter((x): x is number => x !== undefined));
  for (const i of iv) {
    if (used.has(i)) continue;
    if (i === 1 || i === 2 || i === 3) s.ext["9"] = i;
    else if (i === 5 || i === 6) s.ext["11"] = i;
    else if (i === 8 || i === 9) s.ext["13"] = i;
  }
  const t = s["3"], f = s["5"], v = s["7"];
  if (t === 5 || t === 2) s.quality = "sus";
  else if (t === 4 && v === 10) s.quality = "dominant";
  else if (t === 4) s.quality = "major";
  else if (t === 3 && f === 6 && v === 10) s.quality = "half-diminished";
  else if (t === 3 && f === 6) s.quality = "diminished";
  else if (t === 3) s.quality = "minor";
  return s;
}

/**
 * Remember one pitch as a function of the chord it sounded over.
 * Approaches are not decided here: that needs the NEXT note (see cells.ts),
 * so this only ever returns chord / tension / raw.
 */
export function encodeTone(pitch: number, chord: Chord | null): Tone {
  if (!chord) return { role: "raw", pitch };
  const s = chordShape(chord);
  const i = mod12(pitch - chord.rootPc);
  for (const fn of ["1", "3", "5", "7"] as const) if (s[fn] === i) return { role: "chord", fn };
  // Not a chord tone of this chord: name it by its interval family.
  switch (i) {
    case 1: case 2: case 3: return { role: "tension", fn: "9", alt: i - 2 };
    case 5: case 6: return { role: "tension", fn: "11", alt: i - 5 };
    case 8: case 9: return { role: "tension", fn: "13", alt: i - 9 };
    // A 3rd, 5th or 7th the chord symbol does not contain (a blue ♭7 over a
    // triad, a major 7 over a minor triad): keep it as that function.
    case 4: return { role: "chord", fn: "3" };
    case 7: return { role: "chord", fn: "5" };
    case 10: case 11: return { role: "chord", fn: "7" };
    default: return { role: "chord", fn: "1" };
  }
}

/**
 * The interval (above the root) a target chord gives a function.
 *
 * `line` says the tone is part of a single line (a bass walk, a clav run, a
 * melody) rather than a stacked voicing. A line passes through the chord
 * scale, so a natural 11 over a dominant stays a natural 11 (the
 * mixolydian 4th on its way to the 3rd); in a voicing it would sit on top of
 * the 3rd for a whole hit, so it becomes ♯11.
 */
export function intervalFor(fn: Fn, alt: number, chord: Chord, line = false): number {
  const s = chordShape(chord);
  if (fn === "1") return 0;
  if (fn === "3") return s["3"] ?? 4;
  if (fn === "5") return s["5"] ?? 7;
  if (fn === "7") {
    if (s["7"] !== undefined) return s["7"];
    // A triad: a learned 7th falls back to what fits its quality.
    return s.quality === "minor" || s.quality === "sus" || s.quality === "dominant" ? 10 : 11;
  }
  // A tension: the chord's own extension wins (B♭7♯9 asked for a ♯9).
  const own = s.ext[fn];
  if (own !== undefined) return own;
  const natural = TENSION_NATURAL[fn];
  if (fn === "9") {
    if (s.quality === "dominant") return natural + Math.max(-1, Math.min(1, alt)); // ♭9/♯9 survive on dominants
    if (s.quality === "half-diminished") return 2;
    return natural;
  }
  if (fn === "11") {
    if (line) return natural + (alt > 0 ? 1 : 0);                                    // passing 4th, unless it was ♯11
    if (s.quality === "major" || s.quality === "dominant") return 6;                // ♯11: the natural 11 rubs the 3rd
    return natural;
  }
  // 13
  if (s.quality === "half-diminished") return 8;
  if (s.quality === "dominant") return natural + Math.max(-1, Math.min(0, alt));   // ♭13 survives on dominants
  if (s.quality === "minor" && alt < 0) return 8;                                  // aeolian colour kept
  return natural;
}

/** The pitch class a remembered tone becomes over a target chord (`line`: see intervalFor). */
export function targetPc(tone: Tone, chord: Chord | null, line = false): number {
  if (tone.role === "raw") return mod12(tone.pitch);
  if (!chord) throw new Error("targetPc: a pitched tone needs a chord");
  if (tone.role === "approach") return mod12(chord.rootPc + intervalFor(tone.fn, tone.targetAlt ?? 0, chord, line) + tone.alt);
  const alt = tone.role === "tension" ? tone.alt : 0;
  return mod12(chord.rootPc + intervalFor(tone.fn, alt, chord, line));
}

/** A compact human label: "3", "♭7", "♯9", "→5(−1)". For traces and inspect. */
export function toneLabel(tone: Tone): string {
  const acc = (a: number) => (a < 0 ? "♭".repeat(-a) : "♯".repeat(a));
  switch (tone.role) {
    case "raw": return `#${tone.pitch}`;
    case "chord": return tone.fn;
    case "tension": return `${acc(tone.alt)}${tone.fn}`;
    case "approach": return `→${tone.fn}(${tone.alt > 0 ? "+" : ""}${tone.alt})`;
  }
}

/** Smallest signed root motion from one chord to another (−5…+6 semitones). */
export function rootShift(fromPc: number, toPc: number): number {
  const d = mod12(toPc - fromPc);
  return d > 6 ? d - 12 : d;
}
