/**
 * Spelling: which letter a pitch is written on. A note over a chord is spelled
 * from the chord's root by what it is in the chord (the seventh of C7 is Bb, a
 * minor third over a dominant is a #9, D#; the fifth of Bdim is F); with no
 * chord, from the key (sharps in sharp keys, flats in flat keys). A transposing
 * part's notes are spelled at concert pitch, then moved by the instrument's
 * interval, letter and all, so the written part agrees with its <transpose>.
 */

export interface Spelled { step: string; alter: number; octave: number }

const STEPS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];

const mod = (a: number, m: number) => ((a % m) + m) % m;

/** The alteration a key signature gives a letter. */
export function keyAlter(step: string, fifths: number): number {
  if (fifths > 0) return SHARP_ORDER.indexOf(step) < fifths ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.indexOf(step) < -fifths ? -1 : 0;
  return 0;
}

function make(midi: number, step: string, alter: number): Spelled {
  return { step, alter, octave: Math.floor((midi - alter) / 12) - 1 };
}

/** A letter for a pitch, from the key alone. */
export function spellInKey(midi: number, fifths: number): Spelled {
  const pc = mod(midi, 12);
  for (const s of STEPS) if (mod(STEP_PC[s]! + keyAlter(s, fifths), 12) === pc) return make(midi, s, keyAlter(s, fifths));
  const dir = fifths < 0 ? -1 : 1;           // raise in sharp keys (and C), lower in flat keys
  for (const s of STEPS) {
    const a = keyAlter(s, fifths) + dir;
    if (mod(STEP_PC[s]! + a, 12) === pc && Math.abs(a) <= 1) return make(midi, s, a);
  }
  for (const s of STEPS) {
    const a = mod(pc - STEP_PC[s]! + 6, 12) - 6;
    if (Math.abs(a) <= 1) return make(midi, s, a);
  }
  return make(midi, "C", pc);
}

export interface ChordRoot { step: string; alter: number; suffix: string }

/** Semitones above the root -> the chord degree it is written as (1-based), by the chord's kind. */
function degreeFor(semis: number, suffix: string): number {
  const dominant = /^(7|9|11|13)/.test(suffix) || /alt/.test(suffix);
  const diminished = /dim|o|m7b5|ø|b5/.test(suffix);
  const augmented = /\+|aug|#5/.test(suffix);
  switch (semis) {
    case 0: return 1;
    case 1: return 2;                          // b9
    case 2: return 2;
    case 3: return dominant ? 2 : 3;           // #9 over a dominant, else the minor third
    case 4: return 3;
    case 5: return 4;
    case 6: return diminished ? 5 : 4;         // b5 in a diminished chord, else #11
    case 7: return 5;
    case 8: return augmented ? 5 : 6;          // #5, else b6 / b13
    case 9: return /dim7|o7/.test(suffix) ? 7 : 6;   // the diminished seventh is a bb7
    case 10: return 7;
    default: return 7;
  }
}

/** A letter for a pitch over a chord (concert pitch). */
export function spellOverChord(midi: number, root: ChordRoot, fifths: number): Spelled {
  const rootPc = mod(STEP_PC[root.step]! + root.alter, 12);
  const semis = mod(midi - rootPc, 12);
  const deg = degreeFor(semis, root.suffix);
  const step = STEPS[mod(STEPS.indexOf(root.step as typeof STEPS[number]) + deg - 1, 7)]!;
  const alter = mod(midi - STEP_PC[step]! + 6, 12) - 6;
  if (Math.abs(alter) > 1 && !(Math.abs(alter) === 2 && deg === 7)) return spellInKey(midi, fifths);
  return make(midi, step, alter);
}

/** Letters moved by an interval: diatonic steps (up) and semitones (up). */
export function transposeSpelled(s: Spelled, diatonic: number, chromatic: number): Spelled {
  const midi = (s.octave + 1) * 12 + STEP_PC[s.step]! + s.alter + chromatic;
  const idx = STEPS.indexOf(s.step as typeof STEPS[number]) + diatonic;
  const step = STEPS[mod(idx, 7)]!;
  const alter = mod(midi - STEP_PC[step]! + 6, 12) - 6;
  return make(midi, step, alter);
}

/** Diatonic steps in an interval of so many semitones (a major sixth: 9 -> 5; a major ninth: 14 -> 8). */
export function diatonicSteps(semis: number): number {
  const table = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
  const oct = Math.floor(semis / 12);
  return oct * 7 + table[mod(semis, 12)]!;
}

/** The key a part is written in: the concert key moved by the part's transposition. */
export function writtenFifths(concertFifths: number, transposition: number): number {
  let shift = mod(7 * transposition, 12);
  if (shift > 6) shift -= 12;
  let f = concertFifths + shift;
  if (f > 7) f -= 12;
  if (f < -7) f += 12;
  return f;
}
