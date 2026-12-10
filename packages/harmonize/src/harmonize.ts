/**
 * Chords for a melody (docs/HARMONIZE.md).
 *
 * The arranger voices a melody over chords you give it; this suggests the
 * chords. It works the way the rest of the suite does: candidates, named
 * costs, the whole phrase searched at once, versions to choose from, and a
 * taste that learns from the choice.
 *
 * 1. **A key.** Given, or estimated from the melody (the Krumhansl–Kessler
 *    profiles, with the last note counted five times: on 200 OpenEWLD lead
 *    sheets, that agrees with the key read from the melody and its chords
 *    74% of the time, against 56% without it).
 * 2. **A vocabulary.** The chords a corpus of tunes uses most in that key
 *    (@enkerli/proggen's transition table, as Roman numerals), through a
 *    palette: plain triads (and dominant sevenths), seventh chords, or all.
 *    A palette merges the corpus's counts: Dm7 and Dm9 both count as Dm.
 *    The **contemporary** style (the default) adds colour chords on every
 *    root, whether the corpus uses them or not: maj7♯11 (Lydian), 7sus4,
 *    m11, 7♯11 (Lydian dominant). The corpus is jazz standards, so its moves
 *    are mostly functional (ii–V–I); a move it has no numbers for is
 *    "uncharted", a cost of its own the taste can learn to like.
 * 3. **A grid of slots** (half a bar in 4/4 by default). Each slot gets a
 *    chord; a chord can hold over several slots, so how often chords change
 *    comes out of the search, not out of a fixed rate.
 * 4. **Named costs:**
 *    - how each melody note sits on the chord: a chord tone costs nothing; a
 *      tension of the chord's scale (a 9th, a 13th…) a little; another note
 *      of the key more; a note a half step above a chord tone (the ♭9 rub)
 *      more again; a note outside both the key and the chord the most. Each
 *      is counted in beats, and halved off the beat;
 *    - how common each move is in the corpus (bits: −log₂ of how often the
 *      corpus goes from this chord to that one), and how rare each chord is;
 *      a move into or out of a chord the corpus doesn't use is uncharted;
 *    - the root's motion: by a fifth, a step, a third, a tritone, or none
 *      (another chord on the same root); and constant structure (the same
 *      chord quality on another root, as in planing);
 *    - starting and ending on the tonic (gently, in the contemporary style);
 *    - each chord's colour (triad, seventh, more);
 *    - a change in the middle of a bar, and a chord held over a bar line.
 * 5. **The search.** Viterbi over the slots: the progression with the
 *    lowest total, seeing the whole melody at once.
 * 6. **Versions and taste.** The best progression, then the best under
 *    jittered weights that differs from the earlier ones; a pick moves the
 *    weights (the arranger's Bradley–Terry step).
 * 7. **A trace.** For every chord: what the melody does over it, how often
 *    the corpus makes that move, and the runner-up with what decided.
 */

import { chordScaleFor, mod12 } from "@enkerli/theory";
import { realizeLabel, splitLabel, type TransitionTable } from "@enkerli/proggen";
import { createMultiTrackSMF, type MidiNote } from "@enkerli/midi";
import { jitter, monophonic, recordChoice, rng, type Frame, type MelodyNote, type PreferenceModel } from "@enkerli/arrange";

export const ENGINE = "harmonize";
export const ENGINE_VERSION = "0.1.0";

export type Mode = "major" | "minor";
export type Palette = "triads" | "sevenths" | "all";
export type HarmonicRhythm = "bar" | "half" | "beat";
/**
 * The harmonic language (docs/CONSORT_DESIGN_ANSWERS.md §3.1): plain (trad: diatonic triads, the dominant
 * seventh and the dominant of the dominant; no added notes), functional (the corpus's chords and moves), or
 * contemporary (colour chords on every root, roots moving freely). Modal (trad tunes in their own mode):
 * the mode is read from the melody's notes, not its key signature, and the chords are that mode's triads,
 * so a Mixolydian tune gets ♭VII and no V7, a Dorian one IV major and no V; roots by a step (the double
 * tonic: G–F, Em–D) are as cheap as by a fifth.
 */
export type Style = "plain" | "modal" | "contemporary" | "functional";
export const STYLES: readonly Style[] = ["plain", "modal", "functional", "contemporary"];

/**
 * A tune's mode, read from its notes. "Major, open 7th" and "minor, open 6th" are gapped tunes that never
 * sound that degree (or sound both forms): either chord fits them. "Minor, raised 7th" is harmonic minor.
 */
export type ModeName = "ionian" | "mixolydian" | "lydian" | "major, open 7th" | "dorian" | "aeolian" | "phrygian" | "minor, open 6th" | "minor, raised 7th";
/** Each mode's notes, in semitones above the tonic. */
export const MODE_SCALES: Record<ModeName, readonly number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  "major, open 7th": [0, 2, 4, 5, 7, 9, 10, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  "minor, open 6th": [0, 2, 3, 5, 7, 8, 9, 10],
  "minor, raised 7th": [0, 2, 3, 5, 7, 8, 10, 11],
};
export interface ModalKey {
  key: Key;
  mode: ModeName;
  /** Another reading the notes fit as well, centred on the last note (the page offers it, never takes it). */
  also?: { key: Key; mode: ModeName };
}

export interface Key {
  /** The tonic's name, as chord symbols will spell it ("Eb", "F#"). */
  tonic: string;
  mode: Mode;
}

export interface HarmonizeOptions {
  /** The corpus's transition table (@enkerli/proggen/data/transitions.json). */
  table: TransitionTable;
  /** The key; estimated from the melody when absent. */
  key?: Key;
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Where chords may change: every bar, every half bar (the default in an even meter), or every beat. */
  rhythm?: HarmonicRhythm;
  /** In the modal style, the mode (read from the melody when absent). */
  modeName?: ModeName;
  /** Contemporary (the default: colour chords on every root, root motion and constant structure
   *  weigh as much as the corpus's habits) or functional (the corpus's chords and moves). */
  style?: Style;
  /** The corpus chords to choose from (default "all" in the contemporary style, "sevenths" in the functional). */
  palette?: Palette;
  /** At most this many chords in the vocabulary, the corpus's most common first (default 36). */
  maxChords?: number;
  /** Weights by name; missing ones keep their defaults. */
  weights?: Record<string, number>;
  /** For the versions' jitter. */
  seed?: number;
}

/** One chord of a suggestion, over ticks [start, end). */
export interface SuggestedChord {
  start: number;
  end: number;
  /** As a lead sheet spells it, in ASCII ("Bb7", "F#m7b5"). */
  symbol: string;
  /** As a Roman numeral in the key ("♭VII7"), the corpus's own label. */
  label: string;
  rootPc: number;
  pcs: number[];
}

/** How a melody note sits on a chord. */
export type Role = "chord tone" | "seventh" | "tension" | "in the key" | "half step above a chord tone" | "outside";

export interface ChordTrace {
  start: number;
  end: number;
  symbol: string;
  label: string;
  /** The melody notes over it, and how each sits on it. */
  notes: { pitch: number; role: Role; degree: string }[];
  /** How often the corpus goes from the chord before to this one (0..1); absent for the first chord. */
  moveShare?: number;
  why: string;
  /** The best other chord for the same span, everything else unchanged. */
  runnerUp?: { symbol: string; label: string; margin: number; decidedBy: string };
}

export interface ChordSuggestion {
  key: Key;
  /** The mode the chords were chosen in (the modal style only). */
  modeName?: ModeName;
  /** Another centre the melody's notes fit (the modal style, when the key was given): offered, not taken. */
  alsoFits?: { key: Key; mode: ModeName };
  chords: SuggestedChord[];
  /** Bar notation ("C | Am7 Dm7 | G7 | C"), ready for `msuite arrange --chords`. */
  leadsheet: string;
  /** The same chords as the arranger's frames. */
  frames: Frame[];
  /** Feature totals of the whole progression (what learning compares). */
  features: Record<string, number>;
  /** The total cost under the weights it was chosen with. */
  cost: number;
  trace: ChordTrace[];
}

export interface ChordVersion { index: number; lean: string; suggestion: ChordSuggestion }

// ── weights ──

/**
 * The default taste for a style. Fit costs are per beat of melody; motion and
 * rare are per bit. Both styles have the same names, so a taste learned in one
 * can be used in the other.
 */
export function defaultHarmonyWeights(style: Style = "contemporary"): Record<string, number> {
  // Fitted to 100 OpenEWLD lead sheets (melody only in, the sheet's chord roots as the target), checked on 60
  // others: the first suggestion has the sheet's root on 43% of beats (45% before stay@long), against 37% for the tonic throughout
  // (docs/HARMONIZE.md, "How the defaults were set").
  const functional = {
    seventh: 0.6,         // a melody note on the chord's seventh (or sixth)
    tension: 1.1,         // a melody note on a tension of the chord's scale
    nct: 2.8,             // another note of the key, outside the chord's scale
    avoid: 2.7,           // a half step above a chord tone (the ♭9 rub)
    chromatic: 1.05,      // outside the key and the chord's scale
    motion: 0.32,         // per bit: how uncommon the move is in the corpus
    rare: 0.07,           // per bit: how uncommon the chord is
    uncharted: 5,         // a move into or out of a chord the corpus doesn't use
    start: 1.5,           // the first chord isn't the tonic
    end: 5,               // the last chord isn't the tonic
    "color@triad": 0,     // per bar a triad sounds
    "color@seventh": 0.15, // per bar a seventh (or sixth) chord sounds
    "color@more": 0.5,    // per bar a chord with extensions sounds
    "change@bar": 0,      // a new chord at a bar line
    "change@mid": 0,      // a new chord inside a bar
    "stay@bar": 0.7,      // a chord held over a bar line
    "stay@long": 0.3,     // a chord held into a third bar, and each bar after (set after the rest: see below)
    "root@fifth": 0,      // the root moves by a fourth or fifth
    "root@step": 0.5,     // by a half or whole step
    "root@third": 0.36,   // by a minor or major third
    "root@tritone": 2.6,
    "root@same": 0.87,    // another chord on the same root
    planing: 0,           // the same quality on another root (constant structure); negative = sought
  };
  if (style === "functional") return functional;
  // Modal: triads only, and the corpus's habits (pop and jazz) count little; roots by a step are as cheap as by
  // a fifth (the double tonic), and two major triads a step apart (I–♭VII) are sought a little.
  if (style === "modal") {
    return {
      ...functional,
      "color@seventh": 1, "color@more": 3,
      start: 2, end: 6,
      motion: 0.12, rare: 0.04, uncharted: 0.6,
      "root@fifth": 0, "root@step": 0.1, "root@third": 0.5, "root@tritone": 4,
      "stay@long": 0.35,
      planing: -0.1,
    };
  }
  // Plain: the functional taste, with sevenths and extensions costing more, the tonic pulled harder at the ends,
  // and roots by fifths (I IV V) cheapest. A trad tune's own chords, more or less.
  if (style === "plain") {
    return {
      ...functional,
      "color@seventh": 0.6, "color@more": 2,
      start: 2, end: 6,
      "root@fifth": 0, "root@step": 0.6, "root@third": 0.6, "root@tritone": 4,
    };
  }
  // The contemporary style: the same, with these moved by hand toward colour (on the same 60 tunes: colour
  // chords on 20% of bars, moves the corpus has no numbers for 15%, the sheet's root on 36% of beats).
  // stay@long came last. Without it, a chord that fits a diatonic stretch (Imaj7#11 above all) was held for
  // six bars on average at its longest, where the sheets' longest hold is 2.7 bars and they hold a chord three
  // bars or more 0.9 times a tune. At 0.3 (0.4 here, with colour at -0.2 to keep it sought), the suggestions
  // hold 1.0 (0.7) times a tune and 2.6 (2.5) bars at the longest, for 2 points of root agreement (45 to 43%).
  return {
    ...functional,
    tension: 0.3,                       // Lydian tensions in the melody are the sound, not a compromise
    motion: 0.22, uncharted: 1.3,       // the corpus's habits count less, and leaving them is affordable
    start: 0.8, end: 2.5,               // a looser pull to the tonic
    "color@triad": 0.3, "color@seventh": 0, "color@more": -0.2, // plain triads cost; colour is sought
    "stay@long": 0.4,
    "root@fifth": 0.25, "root@step": 0.3, "root@third": 0.2, "root@tritone": 0.8, // fifths no longer free; the rest cheaper
    planing: -0.15,                     // constant structure, a little sought
  };
}

/** Colour chords the contemporary style offers on every root (suffixes of the corpus's labels). */
export const CONTEMPORARY_EXTRAS = ["maj7#11", "7sus4", "m11", "7#11"];
const NUMERALS = ["I", "♭II", "II", "♭III", "III", "IV", "♯IV", "V", "♭VI", "VI", "♭VII", "VII"];

const RATE = 0.15;

// ── keys ──

// Krumhansl–Kessler key profiles (1982).
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const MAJOR_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const MINOR_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
const NAME_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A key name's pitch class ("Eb" → 3, "F#" → 6). */
export function tonicPc(name: string): number {
  const m = /^([A-Ga-g])([#b♯♭]*)$/.exec(name.trim());
  if (!m) throw new Error(`harmonize: not a key name: ${name}`);
  let pc = NAME_PC[m[1]!.toUpperCase()]!;
  for (const ch of m[2]!) pc += ch === "#" || ch === "♯" ? 1 : -1;
  return mod12(pc);
}

function pearson(a: number[], b: number[]): number {
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i]! - ma) * (b[i]! - mb); da += (a[i]! - ma) ** 2; db += (b[i]! - mb) ** 2; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}

/** The key a melody most likely is in: each pitch class weighted by how long it sounds, the last note five times. */
export function estimateKey(melody: readonly MelodyNote[]): Key {
  const notes = monophonic(melody);
  if (!notes.length) return { tonic: "C", mode: "major" };
  const w = new Array<number>(12).fill(0);
  for (const n of notes) w[mod12(n.pitch)]! += n.durationTicks;
  const last = notes[notes.length - 1]!;
  w[mod12(last.pitch)]! += 4 * last.durationTicks;
  let best = { r: -Infinity, pc: 0, mode: "major" as Mode };
  for (let pc = 0; pc < 12; pc++)
    for (const [mode, prof] of [["major", KK_MAJOR], ["minor", KK_MINOR]] as const) {
      const rot = prof.map((_, i) => prof[mod12(i - pc)]!);
      const r = pearson(w, rot);
      if (r > best.r + 1e-9) best = { r, pc, mode };
    }
  return { tonic: (best.mode === "major" ? MAJOR_NAMES : MINOR_NAMES)[best.pc]!, mode: best.mode };
}

/**
 * The mode of a melody, from its notes (docs/CONSORT_IRISH.md). With a key given (the tune's own, from its
 * file or the person), its tonic stays the tonic and only the mode is read; when the last note is another
 * strong centre, that reading comes back as `also`, to offer. With no key, the tonic is the last note when it
 * is one of the three that sound longest (the last one counted four times), as in most trad tunes, else the
 * estimated key's. The mode comes from the 3rd, 6th and 7th above the tonic: a form counts when it sounds at
 * least twice as long as the other.
 */
export function estimateMode(melody: readonly MelodyNote[], given?: Key): ModalKey {
  const notes = monophonic(melody);
  const fallback = given ?? estimateKey(notes);
  if (!notes.length) return { key: fallback, mode: fallback.mode === "major" ? "ionian" : "aeolian" };
  const w = new Array<number>(12).fill(0);
  for (const n of notes) w[mod12(n.pitch)]! += n.durationTicks;
  const lastNote = notes[notes.length - 1]!, last = mod12(lastNote.pitch);
  // the last note weighs four times its length here (as in estimateKey), only to decide the tonic
  const lw = w.map((x, pc) => x + (pc === last ? 3 * lastNote.durationTicks : 0));
  const top3 = [...lw.keys()].sort((a, b) => lw[b]! - lw[a]!).slice(0, 3);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const read = (t: number, hint: Mode): { key: Key; mode: ModeName } => {
    const s = (i: number) => w[mod12(t + i)]! / total;
    const form = (a: number, b: number): "a" | "b" | "none" | "both" =>
      s(a) + s(b) < 0.01 ? "none" : s(a) > 2 * s(b) ? "a" : s(b) > 2 * s(a) ? "b" : "both";
    const third = form(4, 3), sixth = form(9, 8), seventh = form(11, 10);
    const major = third === "a" || (third !== "b" && (third === "none" ? hint === "major" : s(4) >= s(3)));
    let mode: ModeName;
    if (major) mode = seventh === "a" ? "ionian" : seventh === "b" ? "mixolydian" : "major, open 7th";
    else if (seventh === "a") mode = "minor, raised 7th";
    else mode = sixth === "a" ? "dorian" : sixth === "b" ? "aeolian" : "minor, open 6th";
    const keyMode: Mode = major ? "major" : "minor";
    return { key: { tonic: (keyMode === "major" ? MAJOR_NAMES : MINOR_NAMES)[t]!, mode: keyMode }, mode };
  };
  if (given) {
    const t = tonicPc(given.tonic);
    const mine = read(t, given.mode);
    // the given tonic's name is kept (E, not a respelling)
    const out: ModalKey = { key: { tonic: given.tonic, mode: mine.key.mode }, mode: mine.mode };
    if (last !== t && top3.includes(last)) out.also = read(last, given.mode);
    return out;
  }
  const t = top3.includes(last) ? last : tonicPc(fallback.tonic);
  return read(t, fallback.mode);
}

/** The mode a key stands for when there is no melody to read one from: both forms of the uncertain degree. */
const OPEN_MODE: Record<Mode, ModeName> = { major: "major, open 7th", minor: "minor, open 6th" };

/** Whether a label is in the modal language: a major or minor triad (or a sus4) whose notes are all in the mode. */
export function isModalLabel(label: string, mode: Mode, modeName: ModeName = OPEN_MODE[mode]): boolean {
  const r = realizeLabel(label, { tonic: "C", mode });
  if (!r) return false;
  const iv = new Set(r.pcs.map((x) => mod12(x - r.rootPc)));
  const triad = iv.size === 3 && iv.has(7) && (iv.has(4) || iv.has(3) || iv.has(5));
  const scale = new Set(MODE_SCALES[modeName]);
  return triad && r.pcs.every((x) => scale.has(mod12(x)));
}

// ── the vocabulary ──

const ascii = (s: string) => s.replace(/♭/g, "b").replace(/♯/g, "#");

/** A label's colour: a triad, a seventh chord (or a sixth), or more (extensions, alterations). */
export function colorOf(rootPc: number, pcs: readonly number[]): "triad" | "seventh" | "more" {
  const ivs = new Set(pcs.map((p) => mod12(p - rootPc)));
  if (ivs.size <= 3) return "triad";
  if (ivs.size === 4 && (ivs.has(9) || ivs.has(10) || ivs.has(11))) return "seventh";
  return "more";
}

/**
 * Whether a label belongs to the plain language: a triad (or the dominant seventh) whose notes are in the key
 * (major, or minor with its raised seventh), or the dominant of the dominant (II, II7 in major; II in minor).
 */
export function isPlainLabel(label: string, mode: Mode): boolean {
  const r = realizeLabel(label, { tonic: "C", mode });
  const parts = splitLabel(label);
  if (!r || !parts) return false;
  const iv = new Set(r.pcs.map((x) => mod12(x - r.rootPc)));
  if (iv.size > 4 || (iv.size === 4 && !(iv.has(4) && iv.has(10)))) return false; // triads, or a dominant seventh
  const scale = new Set(mode === "major" ? MAJOR_SCALE : MINOR_SCALE);
  if (r.pcs.every((x) => scale.has(mod12(x)))) return true;
  return parts.numeral === "II" && iv.has(4) && iv.has(7);   // V/V
}

/** A corpus label in a language: projected to its palette, and (plain) left out when it isn't plain. */
export function labelInStyle(label: string, style: Style, mode: Mode): string | null {
  if (style === "contemporary") return projectLabel(label, "all", mode);
  const l = projectLabel(label, style === "plain" || style === "modal" ? "triads" : "sevenths", mode);
  if (!l) return null;
  if (style === "plain") return isPlainLabel(l, mode) ? l : null;
  if (style === "modal") return isModalLabel(l, mode) ? l : null;
  return l;
}

/**
 * The corpus's transition table seen through a language, for making up progressions in it: each label
 * projected (or left out, in plain), and the counts of labels that become the same merged.
 */
export function languageTable(table: TransitionTable, style: Style): TransitionTable {
  const out: Record<string, Record<string, Record<string, number>>> = {};
  for (const [mode, rows] of Object.entries(table as Record<string, Record<string, Record<string, number>>>)) {
    if (!rows || typeof rows !== "object") continue;
    const m: Mode = mode === "minor" ? "minor" : "major";
    const into: Record<string, Record<string, number>> = {};
    for (const [a0, row] of Object.entries(rows)) {
      const a = labelInStyle(a0, style, m);
      if (!a) continue;
      for (const [b0, n] of Object.entries(row)) {
        const b = labelInStyle(b0, style, m);
        if (!b) continue;
        (into[a] ??= {})[b] = (into[a][b] ?? 0) + n;
      }
    }
    out[mode] = into;
  }
  return out as unknown as TransitionTable;
}

/** A corpus label seen through a palette ("IIm9" → "IIm7" for sevenths, "IIm" for triads); null to leave it out. */
export function projectLabel(label: string, palette: Palette, mode: Mode): string | null {
  const parts = splitLabel(label);
  if (!parts || parts.suffix.includes("Bass") || parts.suffix.includes("/")) return null;
  const r = realizeLabel(label, { tonic: "C", mode });
  if (!r || !r.qualityKey) return null;
  if (palette === "all") return label;
  const iv = new Set(r.pcs.map((p) => mod12(p - r.rootPc)));
  const has = (i: number) => iv.has(i);
  const third = has(4) ? "M" : has(3) ? "m" : null;
  let suffix: string | null;
  if (palette === "triads") {
    if (third === "M") suffix = has(8) && !has(7) ? "+" : has(10) ? "7" : "";
    else if (third === "m") suffix = has(6) && !has(7) ? "dim" : "m";
    else suffix = has(5) ? (has(10) ? "7sus4" : "sus4") : null;
  } else {
    if (third === "M") suffix = has(8) && !has(7) ? (has(10) ? "7#5" : "+") : has(10) ? "7" : has(11) ? "maj7" : has(9) ? "6" : "";
    else if (third === "m") {
      if (has(6) && !has(7)) suffix = has(9) && !has(10) ? "dim7" : has(10) ? "m7b5" : "dim";
      else suffix = has(10) ? "m7" : has(11) ? "mMaj7" : has(9) ? "m6" : "m";
    } else suffix = has(5) ? (has(10) ? "7sus4" : "sus4") : null;
  }
  if (suffix === null) return null;
  const out = parts.numeral + suffix;
  return realizeLabel(out, { tonic: "C", mode })?.qualityKey ? out : null;
}

export interface VocabChord {
  label: string; symbol: string; rootPc: number; pcs: number[]; quality: string;
  color: "triad" | "seventh" | "more"; tonic: boolean;
  /** Whether the corpus uses it (in this palette); its moves have numbers only if so. */
  known: boolean;
  rare: number;
}

export interface Vocabulary {
  key: Key;
  labels: string[];
  chords: VocabChord[];
  /** bits[a][b]: −log₂ P(b | a), for a ≠ b (holding is scored apart). */
  bits: number[][];
  /** share[a][b]: P(b | a), for the trace. */
  share: number[][];
}

/** The chords to choose from in a key, with the corpus's statistics between them; `extras` (suffixes) on every root. */
export function chordVocabulary(table: TransitionTable, key: Key, palette: Palette = "sevenths", maxChords = 36, extras: readonly string[] = [],
  allow: (label: string) => boolean = () => true): Vocabulary {
  const rows = (table as Record<string, Record<string, Record<string, number>>>)[key.mode];
  if (!rows) throw new Error(`harmonize: the table has no ${key.mode} statistics`);
  const proj = new Map<string, string | null>();
  const p = (l: string) => {
    if (!proj.has(l)) { const x = projectLabel(l, palette, key.mode); proj.set(l, x && allow(x) ? x : null); }
    return proj.get(l)!;
  };
  const big = new Map<string, Map<string, number>>();
  const mass = new Map<string, number>();
  for (const [a0, row] of Object.entries(rows)) {
    const a = p(a0);
    if (!a) continue;
    for (const [b0, n] of Object.entries(row)) {
      const b = p(b0);
      if (!b) continue;
      mass.set(a, (mass.get(a) ?? 0) + n);
      mass.set(b, (mass.get(b) ?? 0) + n);
      if (a === b) continue;
      const m = big.get(a) ?? new Map<string, number>();
      m.set(b, (m.get(b) ?? 0) + n);
      big.set(a, m);
    }
  }
  const labels = [...mass.entries()].sort((x, y) => y[1] - x[1]).slice(0, Math.max(2, maxChords)).map(([l]) => l);
  // the tonic is always there
  const tonicLabel = [...mass.entries()].filter(([l]) => splitLabel(l)?.numeral === "I").sort((x, y) => y[1] - x[1])[0]?.[0];
  if (tonicLabel && !labels.includes(tonicLabel)) labels.push(tonicLabel);
  const known = labels.length;
  for (const suffix of extras)
    for (const numeral of NUMERALS) {
      const l = numeral + suffix;
      if (!labels.includes(l) && realizeLabel(l, key)?.qualityKey && allow(l)) labels.push(l);
    }
  const total = labels.slice(0, known).reduce((s, l) => s + mass.get(l)!, 0);
  const chords: VocabChord[] = labels.map((label, i) => {
    const r = realizeLabel(label, key)!;
    return {
      label, symbol: ascii(r.symbol), rootPc: r.rootPc, pcs: r.pcs.map(mod12), quality: r.qualityKey!,
      color: colorOf(r.rootPc, r.pcs), tonic: splitLabel(label)!.numeral === "I", known: i < known,
      rare: i < known ? -Math.log2(mass.get(label)! / total) : 0,
    };
  });
  const minRare = Math.min(...chords.filter((c) => c.known).map((c) => c.rare));
  for (const c of chords) if (c.known) c.rare -= minRare;
  // P(b | a) within the vocabulary, smoothed toward how common b is (a Dirichlet prior of strength ALPHA)
  const ALPHA = 4;
  const prior = labels.map((l, j) => (j < known ? mass.get(l)! / total : 0));
  const share: number[][] = [], bits: number[][] = [];
  labels.forEach((a, i) => {
    if (i >= known) { share[i] = labels.map(() => 0); bits[i] = labels.map(() => 0); return; }
    const row = big.get(a);
    const counts = labels.map((b, j) => (i === j ? 0 : row?.get(b) ?? 0));
    const priorOut = prior.map((q, j) => (i === j ? 0 : q));
    const pz = priorOut.reduce((s, q) => s + q, 0);
    const n = counts.reduce((s, c) => s + c, 0);
    share[i] = counts.map((c, j) => (i === j || j >= known ? 0 : (c + (ALPHA * priorOut[j]!) / pz) / (n + ALPHA)));
    bits[i] = share[i]!.map((q, j) => (i === j || j >= known ? 0 : -Math.log2(q)));
  });
  return { key, labels, chords, bits, share };
}

// ── the melody on a grid ──

interface Segment { pitch: number; beats: number; strength: number }

function slotsOf(melody: readonly MelodyNote[], tpb: number, bpb: number, rhythm: HarmonicRhythm) {
  const slotBeats = rhythm === "bar" ? bpb : rhythm === "beat" ? 1 : bpb % 2 === 0 ? bpb / 2 : bpb;
  const slotTicks = slotBeats * tpb, barTicks = bpb * tpb;
  const end = Math.max(1, ...melody.map((n) => n.startTick + n.durationTicks));
  const bars = Math.max(1, Math.ceil(end / barTicks - 1e-9));
  const n = bars * (bpb / slotBeats);
  const strongAt = (t: number) => {
    const inBar = t % barTicks;
    if (inBar % tpb !== 0) return false;
    const beat = inBar / tpb;
    return beat === 0 || (bpb % 2 === 0 && beat === bpb / 2);
  };
  const slots: Segment[][] = Array.from({ length: n }, () => []);
  for (let s = 0; s < n; s++) {
    const a = s * slotTicks, b = a + slotTicks;
    for (const note of melody) {
      const x = Math.max(a, note.startTick), y = Math.min(b, note.startTick + note.durationTicks);
      if (y <= x) continue;
      // held in from before: heard against the chord's arrival
      const strength = note.startTick < a ? 1 : note.startTick === a || strongAt(note.startTick) ? 1 : 0.5;
      slots[s]!.push({ pitch: note.pitch, beats: (y - x) / tpb, strength });
    }
  }
  return { slots, slotTicks, slotsPerBar: bpb / slotBeats, bars, barTicks };
}

/** A pitch class's degree over a chord ("♭3" in a minor chord, "♯9" over a major third). */
export function degreeOf(pc: number, chord: { rootPc: number; pcs: readonly number[] }): string {
  const ivs = new Set(chord.pcs.map((p) => mod12(p - chord.rootPc)));
  const i = mod12(pc - chord.rootPc);
  switch (i) {
    case 3: return ivs.has(4) ? "♯9" : "♭3";
    case 6: return ivs.has(6) && !ivs.has(7) ? "♭5" : "♯11";
    case 8: return ivs.has(8) && !ivs.has(7) ? "♯5" : "♭13";
    case 9: return ivs.has(10) || ivs.has(11) ? "13" : "6";
    default: return ["1", "♭9", "9", "", "3", "11", "", "5", "", "", "♭7", "7"][i]!;
  }
}

/**
 * A chord's core: the root, its third (or the suspended note), fifth, and seventh
 * (or sixth). What a chord adds over its core (a 9th, an 11th, a 13th…) colours a
 * melody note without settling it, so a melody note there counts as a tension.
 */
export function coreOf(chord: { rootPc: number; pcs: readonly number[] }): Set<number> {
  const ivs = new Set(chord.pcs.map((p) => mod12(p - chord.rootPc)));
  const core = [0];
  if (ivs.has(4)) core.push(4); else if (ivs.has(3)) core.push(3); else if (ivs.has(5)) core.push(5); else if (ivs.has(2)) core.push(2);
  if (ivs.has(7)) core.push(7); else if (ivs.has(6)) core.push(6); else if (ivs.has(8)) core.push(8);
  if (ivs.has(10)) core.push(10); else if (ivs.has(11)) core.push(11); else if (ivs.has(9)) core.push(9);
  return new Set(core.map((i) => mod12(chord.rootPc + i)));
}

function roleOf(pc: number, chord: Vocabulary["chords"][number], keyScale: Set<number>, tensions: Set<number>): Role {
  const core = coreOf(chord);
  if (core.has(pc)) {
    // the seventh (or sixth) colours a triad: a melody note there leaves the triad's own notes to the chord
    const i = mod12(pc - chord.rootPc);
    return i === 9 || i === 10 || i === 11 ? "seventh" : "chord tone";
  }
  if (chord.pcs.includes(pc)) return "tension";
  if (core.has(mod12(pc - 1))) return "half step above a chord tone";
  if (tensions.has(pc)) return "tension";
  if (keyScale.has(pc)) return "in the key";
  return "outside";
}
const ROLE_FEATURE: Record<Role, string | null> = {
  "chord tone": null, seventh: "seventh", tension: "tension", "in the key": "nct", "half step above a chord tone": "avoid", outside: "chromatic",
};

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10, 11]; // natural minor and its raised 7th

type Feats = Record<string, number>;
const add = (into: Feats, f: Feats, k = 1) => { for (const n in f) into[n] = (into[n] ?? 0) + f[n]! * k; };
const dot = (w: Record<string, number>, f: Feats) => { let s = 0; for (const n in f) s += (w[n] ?? 0) * f[n]!; return s; };

interface Model {
  vocab: Vocabulary;
  fit: Feats[][];            // fit[s][c]
  slotsPerBar: number;
  slotTicks: number;
  barTicks: number;
  nSlots: number;
  roles: (s: number, c: number) => { pitch: number; role: Role; degree: string }[];
  melody: MelodyNote[];
  modeName?: ModeName;
  alsoFits?: { key: Key; mode: ModeName };
}

function buildModel(melody: readonly MelodyNote[], opts: HarmonizeOptions): Model {
  const tpb = opts.ticksPerBeat ?? 480, bpb = opts.beatsPerBar ?? 4;
  const mono = monophonic(melody);
  const style = opts.style ?? "contemporary";
  // In the modal style the notes say the tonic and the mode; a key signature often doesn't (a Mixolydian tune
  // written in the major key a fifth below, or ending on its 5th).
  const modal: ModalKey | null = style === "modal"
    ? (opts.modeName ? { key: opts.key ?? estimateKey(mono), mode: opts.modeName } : estimateMode(mono, opts.key)) : null;
  const key = modal?.key ?? opts.key ?? estimateKey(mono);
  const allow = style === "plain" ? (l: string) => isPlainLabel(l, key.mode)
    : modal ? (l: string) => isModalLabel(l, key.mode, modal.mode) : undefined;
  const vocab = chordVocabulary(opts.table, key, opts.palette ?? (style === "contemporary" ? "all" : style === "plain" || style === "modal" ? "triads" : "sevenths"), opts.maxChords ?? 36,
    style === "contemporary" ? CONTEMPORARY_EXTRAS : modal ? ["", "m"] : [], allow);
  const t = tonicPc(key.tonic);
  const keyScale = new Set((modal ? MODE_SCALES[modal.mode] : key.mode === "major" ? MAJOR_SCALE : MINOR_SCALE).map((i) => mod12(t + i)));
  // Tensions come from each chord's own scale (Lydian for a major chord). In the functional style they must
  // also be in the key: there, F♯ over C in C major points to D7 or G, not to Cmaj7♯11.
  const tensions = vocab.chords.map((c) => new Set((chordScaleFor(c.rootPc, c.pcs)?.tensions ?? [])
    .filter((pc) => style === "contemporary" || keyScale.has(pc))));
  const g = slotsOf(mono, tpb, bpb, opts.rhythm ?? "half");
  const perBar = 1 / g.slotsPerBar;
  const fit = g.slots.map((segs) => vocab.chords.map((c, ci) => {
    // its colour, per bar it sounds (so that seeking colour doesn't mean seeking changes)
    const f: Feats = { [`color@${c.color}`]: perBar };
    for (const sg of segs) {
      const k = ROLE_FEATURE[roleOf(mod12(sg.pitch), c, keyScale, tensions[ci]!)];
      if (k) f[k] = (f[k] ?? 0) + sg.beats * sg.strength;
    }
    return f;
  }));
  const roles = (s: number, ci: number) => g.slots[s]!.map((sg) => ({
    pitch: sg.pitch, role: roleOf(mod12(sg.pitch), vocab.chords[ci]!, keyScale, tensions[ci]!),
    degree: degreeOf(sg.pitch, vocab.chords[ci]!),
  }));
  return { vocab, fit, slotsPerBar: g.slotsPerBar, slotTicks: g.slotTicks, barTicks: g.barTicks, nSlots: g.slots.length, roles, melody: mono, ...(modal && { modeName: modal.mode }), ...(modal?.also && { alsoFits: modal.also }) };
}

/** The features of chord b arriving at slot s after chord a (a = -1 at the start). */
function moveFeatures(m: Model, a: number, b: number, s: number): Feats {
  const atBar = s % m.slotsPerBar === 0;
  if (a === b) return atBar ? { "stay@bar": 1 } : {};
  const c = m.vocab.chords[b]!;
  const f: Feats = {};
  if (c.rare) f.rare = c.rare;
  if (a < 0) { if (!c.tonic) f.start = 1; return f; }
  const p = m.vocab.chords[a]!;
  if (p.known && c.known) f.motion = m.vocab.bits[a]![b]!;
  else f.uncharted = 1;
  f[atBar ? "change@bar" : "change@mid"] = 1;
  const iv = mod12(c.rootPc - p.rootPc);
  f[`root@${iv === 0 ? "same" : iv === 5 || iv === 7 ? "fifth" : iv === 6 ? "tritone" : iv <= 2 || iv >= 10 ? "step" : "third"}`] = 1;
  if (iv !== 0 && c.quality === p.quality) f.planing = 1;
  return f;
}

function endFeatures(m: Model, c: number): Feats {
  return m.vocab.chords[c]!.tonic ? {} : { end: 1 };
}

/** Viterbi: the slot-by-slot chord indices with the lowest total cost. */
function viterbi(m: Model, w: Record<string, number>): number[] {
  const V = m.vocab.chords.length, S = m.nSlots;
  // the cost of every move, at a bar line (slot 0 of a bar) and inside one (slot 1)
  const moves = [0, 1].map((s) => Array.from({ length: V }, (_, a) => Float64Array.from({ length: V }, (_, b) => dot(w, moveFeatures(m, a, b, s)))));
  const long = w["stay@long"] ?? 0;
  // A state is a chord and its hold: index 2c for chord c begun since the last bar line, 2c + 1 once it has been
  // held over one. Held over another, it is in its third bar: "stay@long".
  let prev = new Float64Array(2 * V).fill(Infinity);
  const back: Int32Array[] = [];
  for (let c = 0; c < V; c++) prev[2 * c] = dot(w, m.fit[0]![c]!) + dot(w, moveFeatures(m, -1, c, 0));
  for (let s = 1; s < S; s++) {
    const atBar = s % m.slotsPerBar === 0;
    const mv = moves[atBar || m.slotsPerBar === 1 ? 0 : 1]!;
    // the best way to be on chord a, whatever its hold
    const pmin = new Float64Array(V), parg = new Int32Array(V);
    for (let a = 0; a < V; a++) { const x0 = prev[2 * a]!, x1 = prev[2 * a + 1]!; pmin[a] = Math.min(x0, x1); parg[a] = x0 <= x1 ? 2 * a : 2 * a + 1; }
    const cur = new Float64Array(2 * V).fill(Infinity), bk = new Int32Array(2 * V);
    for (let b = 0; b < V; b++) {
      const fit = dot(w, m.fit[s]![b]!);
      // arriving on b from another chord: a fresh hold
      let best = Infinity, arg = 0;
      for (let a = 0; a < V; a++) {
        if (a === b) continue;
        const x = pmin[a]! + mv[a]![b]!;
        if (x < best) { best = x; arg = parg[a]!; }
      }
      cur[2 * b] = best + fit; bk[2 * b] = arg;
      if (atBar) {
        // held over this bar line
        const x0 = prev[2 * b]! + mv[b]![b]!, x1 = prev[2 * b + 1]! + mv[b]![b]! + long;
        cur[2 * b + 1] = Math.min(x0, x1) + fit; bk[2 * b + 1] = x0 <= x1 ? 2 * b : 2 * b + 1;
      } else {
        // held inside a bar: the hold stays as it was
        for (const k of [0, 1]) {
          const x = prev[2 * b + k]! + fit;
          if (x < cur[2 * b + k]!) { cur[2 * b + k] = x; bk[2 * b + k] = 2 * b + k; }
        }
      }
    }
    back.push(bk);
    prev = cur;
  }
  let last = 0, best = Infinity;
  for (let i = 0; i < 2 * V; i++) { const x = prev[i]! + dot(w, endFeatures(m, i >> 1)); if (x < best) { best = x; last = i; } }
  const states = [last];
  for (let s = S - 1; s > 0; s--) states.unshift(back[s - 1]![states[0]!]!);
  return states.map((i) => i >> 1);
}

function pathFeatures(m: Model, path: readonly number[]): Feats {
  const f: Feats = {};
  let held = false;   // held over a bar line already
  path.forEach((c, s) => {
    add(f, m.fit[s]![c]!); add(f, moveFeatures(m, s ? path[s - 1]! : -1, c, s));
    if (s && c === path[s - 1]) {
      if (s % m.slotsPerBar === 0) { if (held) f["stay@long"] = (f["stay@long"] ?? 0) + 1; held = true; }
    } else held = false;
  });
  add(f, endFeatures(m, path[path.length - 1]!));
  return f;
}

const FEATURE_WORDS: Record<string, string> = {
  seventh: "melody notes on its seventh",
  tension: "melody notes on its tensions",
  nct: "melody notes of the key outside the chord",
  avoid: "a melody note a half step above a chord tone",
  chromatic: "melody notes outside the key and the chord",
  motion: "a less common move in the corpus",
  rare: "a less common chord",
  uncharted: "a move the corpus has no numbers for",
  "root@fifth": "the root moving by a fifth",
  "root@step": "the root moving by a step",
  "root@third": "the root moving by a third",
  "root@tritone": "the root moving by a tritone",
  "root@same": "another chord on the same root",
  planing: "the same chord quality on another root",
  start: "not starting on the tonic",
  end: "not ending on the tonic",
  "color@triad": "a plain triad",
  "color@seventh": "a seventh chord",
  "color@more": "a chord with extensions",
  "change@bar": "a change at the bar line",
  "change@mid": "a change in the middle of a bar",
  "stay@bar": "a chord held over the bar line",
  "stay@long": "a chord held into a third bar",
};
export const describeFeature = (k: string) => FEATURE_WORDS[k] ?? k;

const NOTE = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

function spans(path: readonly number[]): { c: number; from: number; to: number }[] {
  const out: { c: number; from: number; to: number }[] = [];
  path.forEach((c, s) => {
    const last = out[out.length - 1];
    if (last && last.c === c) last.to = s + 1;
    else out.push({ c, from: s, to: s + 1 });
  });
  return out;
}

/** Bar notation from slot chords: each bar's chords, as few as divide it evenly. */
function leadsheetOf(m: Model, path: readonly number[]): string {
  const bars: string[] = [];
  for (let b = 0; b * m.slotsPerBar < path.length; b++) {
    const slots = path.slice(b * m.slotsPerBar, (b + 1) * m.slotsPerBar).map((c) => m.vocab.chords[c]!.symbol);
    let shown = slots;
    for (let d = 1; d <= slots.length; d++) {
      if (slots.length % d) continue;
      const run = slots.length / d;
      if (slots.every((x, i) => x === slots[Math.floor(i / run) * run])) { shown = slots.filter((_, i) => i % run === 0); break; }
    }
    bars.push(shown.join(" "));
  }
  return bars.join(" | ");
}

function explain(m: Model, path: number[], w: Record<string, number>): ChordTrace[] {
  const sp = spans(path);
  return sp.map((x, i) => {
    const chord = m.vocab.chords[x.c]!;
    const notes = [];
    for (let s = x.from; s < x.to; s++) notes.push(...m.roles(s, x.c));
    const prev = i ? sp[i - 1]!.c : -1, next = i + 1 < sp.length ? sp[i + 1]!.c : -1;
    const moveShare = prev >= 0 && m.vocab.chords[prev]!.known && chord.known ? m.vocab.share[prev]![x.c]! : undefined;
    // the span's own cost with chord c: its slots, the move in, the holds, the move out (or the end)
    const spanCost = (c: number) => {
      const f: Feats = {};
      for (let s = x.from; s < x.to; s++) { add(f, m.fit[s]![c]!); add(f, moveFeatures(m, s === x.from ? prev : c, c, s)); }
      if (next >= 0) add(f, moveFeatures(m, c, next, x.to)); else add(f, endFeatures(m, c));
      return f;
    };
    const mine = spanCost(x.c);
    let runnerUp: ChordTrace["runnerUp"];
    let bestAlt = Infinity, altF: Feats = {}, alt = -1;
    for (let c = 0; c < m.vocab.chords.length; c++) {
      if (c === x.c) continue;
      const f = spanCost(c), cost = dot(w, f);
      if (cost < bestAlt) { bestAlt = cost; altF = f; alt = c; }
    }
    if (alt >= 0) {
      let top = "", topV = -Infinity;
      for (const k of new Set([...Object.keys(altF), ...Object.keys(mine)])) {
        const d = (w[k] ?? 0) * ((altF[k] ?? 0) - (mine[k] ?? 0));
        if (d > topV) { topV = d; top = k; }
      }
      runnerUp = { symbol: m.vocab.chords[alt]!.symbol, label: m.vocab.chords[alt]!.label, margin: +(bestAlt - dot(w, mine)).toFixed(3), decidedBy: describeFeature(top) };
    }
    const tones = [...new Set(notes.filter((n) => n.role === "chord tone" || n.role === "seventh").map((n) => `${NOTE[mod12(n.pitch)]} (${n.degree})`))];
    const other = [...new Set(notes.filter((n) => n.role !== "chord tone" && n.role !== "seventh").map((n) => `${NOTE[mod12(n.pitch)]} (${n.degree}, ${n.role})`))];
    const parts: string[] = [];
    if (!notes.length) parts.push("the melody rests");
    else {
      if (tones.length) parts.push(`chord tones in the melody: ${tones.join(", ")}`);
      if (other.length) parts.push(`also ${other.join(", ")}`);
    }
    if (prev >= 0 && !(m.vocab.chords[prev]!.known && chord.known)) parts.push("a move the corpus has no numbers for");
    else if (moveShare !== undefined) parts.push(`after ${m.vocab.chords[prev]!.label}, the corpus goes to ${chord.label} ${moveShare >= 0.01 ? `${Math.round(moveShare * 100)}%` : "under 1%"} of the time`);
    else if (chord.tonic) parts.push("it starts on the tonic");
    return {
      start: x.from * m.slotTicks, end: x.to * m.slotTicks, symbol: chord.symbol, label: chord.label,
      notes, ...(moveShare !== undefined && { moveShare }), why: parts.join("; "), ...(runnerUp && { runnerUp }),
    };
  });
}

function suggestionOf(m: Model, path: number[], w: Record<string, number>): ChordSuggestion {
  const chords: SuggestedChord[] = spans(path).map((x) => {
    const c = m.vocab.chords[x.c]!;
    return { start: x.from * m.slotTicks, end: x.to * m.slotTicks, symbol: c.symbol, label: c.label, rootPc: c.rootPc, pcs: [...c.pcs] };
  });
  const features = pathFeatures(m, path);
  return {
    key: m.vocab.key, ...(m.modeName && { modeName: m.modeName }), ...(m.alsoFits && { alsoFits: m.alsoFits }), chords, leadsheet: leadsheetOf(m, path),
    frames: chords.map((c) => ({ start: c.start, end: c.end, chord: { symbol: c.symbol, rootPc: c.rootPc, pcs: [...c.pcs] } })),
    features, cost: dot(w, features), trace: explain(m, path, w),
  };
}

const weightsOf = (opts: HarmonizeOptions) => ({ ...defaultHarmonyWeights(opts.style), ...(opts.weights ?? {}) });

/** The best progression for a melody under the weights. */
export function suggestChords(melody: readonly MelodyNote[], opts: HarmonizeOptions): ChordSuggestion {
  if (!melody.length) throw new Error("harmonize: no melody");
  const m = buildModel(melody, opts);
  const w = weightsOf(opts);
  return suggestionOf(m, viterbi(m, w), w);
}

function keepSigns(j: Record<string, number>, w: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k in j) out[k] = (w[k] ?? 0) >= 0 ? Math.max(0, j[k]!) : Math.min(0, j[k]!);
  return out;
}

/** How a version differs from the first, in a few words. */
function leanOf(f: Feats, base: Feats, nChords: number, baseChords: number): string {
  const said: string[] = [];
  if (nChords >= baseChords + 2) said.push(`busier: ${nChords} chords against ${baseChords}`);
  else if (nChords <= baseChords - 2) said.push(`sparer: ${nChords} chords against ${baseChords}`);
  const col = (x: Feats) => (x["color@seventh"] ?? 0) + 2 * (x["color@more"] ?? 0);
  if (col(f) > col(base) + 1) said.push("more colour");
  else if (col(f) < col(base) - 1) said.push("plainer chords");
  const away = (x: Feats, n: number) => (x.uncharted ?? 0) / Math.max(1, n - 1);
  const per = (x: Feats, n: number) => (x.motion ?? 0) / Math.max(1, n - 1 - (x.uncharted ?? 0));
  if (away(f, nChords) > away(base, baseChords) + 0.15) said.push("further from the corpus");
  else if (away(f, nChords) < away(base, baseChords) - 0.15) said.push("closer to the corpus");
  else if (per(f, nChords) > per(base, baseChords) + 0.4) said.push("less common moves");
  else if (per(f, nChords) < per(base, baseChords) - 0.4) said.push("more common moves");
  const out = (x: Feats) => (x.nct ?? 0) + (x.avoid ?? 0) + (x.chromatic ?? 0);
  if (out(f) > out(base) + 0.75) said.push("looser on the melody");
  else if (out(f) < out(base) - 0.75) said.push("closer to the melody");
  return said.length ? said.join(", ") : "other chords, a similar taste";
}

/**
 * Progressions to choose from: the best under the weights, then the best under
 * jittered weights that differs from each earlier one in at least a quarter of
 * its slots.
 */
export function chordVersions(melody: readonly MelodyNote[], opts: HarmonizeOptions & { count?: number }): ChordVersion[] {
  if (!melody.length) throw new Error("harmonize: no melody");
  const count = Math.max(1, opts.count ?? 3);
  const m = buildModel(melody, opts);
  const w = weightsOf(opts);
  const rand = rng((opts.seed ?? 1) + 104729);
  const paths: number[][] = [];
  const out: ChordVersion[] = [];
  const differs = (p: number[]) => paths.every((q) => p.filter((c, i) => c !== q[i]).length >= Math.max(1, Math.ceil(p.length / 4)));
  for (let k = 0; out.length < count && k < 40; k++) {
    // (a jittered weight keeps its sign: a cost of 0 must not turn into a reward)
    const wk = k === 0 ? w : keepSigns(jitter(w, rand, 0.45), w);
    const p = viterbi(m, wk);
    if (!differs(p)) continue;
    paths.push(p);
    const s = suggestionOf(m, p, w);
    const first = out[0]?.suggestion;
    out.push({ index: out.length, lean: first ? leanOf(s.features, first.features, s.chords.length, first.chords.length) : "the current taste", suggestion: s });
  }
  return out;
}

/** Learn from a pick among the versions. */
export function learnChordChoice(model: PreferenceModel, versions: readonly ChordVersion[], chosen: number, style: Style = "contemporary"): PreferenceModel {
  const c = versions.find((v) => v.index === chosen);
  if (!c) throw new Error(`harmonize: no version ${chosen}`);
  return learnChordFeatures(model, c.suggestion.features, versions.filter((v) => v !== c).map((v) => v.suggestion.features), style);
}

/** The same from saved feature totals (a versions file): the chosen version's, and the others'. */
export function learnChordFeatures(
  model: PreferenceModel, chosen: Record<string, number>, others: readonly Record<string, number>[], style: Style = "contemporary",
): PreferenceModel {
  return recordChoice(model, chosen, [...others], { base: defaultHarmonyWeights(style), rate: RATE });
}

// ── learning from progressions people wrote ──

/** The vocabulary chord nearest a chord: the same root and the most notes in common (an exact match first). */
function nearestChord(vocab: Vocabulary, chord: { rootPc: number; pcs: readonly number[] }): number {
  const want = new Set(chord.pcs.map(mod12));
  let best = -1, bestScore = -Infinity;
  vocab.chords.forEach((c, i) => {
    const have = new Set(c.pcs);
    let common = 0;
    for (const pc of want) if (have.has(pc)) common++;
    const score = (mod12(c.rootPc) === mod12(chord.rootPc) ? 10 : 0) + common - 0.5 * (have.size - common) - (c.known ? 0 : 0.25);
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

/** A progression (frames) on the model's grid: in each slot, the chord sounding longest. */
function pathFromFrames(m: Model, frames: readonly Frame[]): number[] {
  const mapped = frames.map((f) => nearestChord(m.vocab, f.chord));
  const path: number[] = [];
  for (let s = 0; s < m.nSlots; s++) {
    const a = s * m.slotTicks, b = a + m.slotTicks;
    let best = -1, bestLen = 0;
    frames.forEach((f, i) => {
      const len = Math.min(b, f.end) - Math.max(a, f.start);
      if (len > bestLen) { bestLen = len; best = i; }
    });
    path.push(best >= 0 ? mapped[best]! : path[s - 1] ?? mapped[0]!);
  }
  return path;
}

/** The features of a given progression under a melody: what learning compares with the engine's own. */
export function progressionFeatures(melody: readonly MelodyNote[], frames: readonly Frame[], opts: HarmonizeOptions): Record<string, number> {
  const m = buildModel(melody, opts);
  return pathFeatures(m, pathFromFrames(m, frames));
}

/**
 * Learn from a melody with its own chords (a lead sheet, yours or one you love):
 * its progression is preferred over the versions the engine suggests for the
 * same melody. Only the features are kept.
 */
export function learnFromProgression(
  model: PreferenceModel, melody: readonly MelodyNote[], frames: readonly Frame[], opts: HarmonizeOptions,
): PreferenceModel {
  const style = opts.style ?? "contemporary";
  const weights = { ...defaultHarmonyWeights(style), ...model.weights };
  const ours = chordVersions(melody, { ...opts, weights, count: 3 });
  const given = progressionFeatures(melody, frames, opts);
  return recordChoice(model, given, ours.map((v) => v.suggestion.features), { base: defaultHarmonyWeights(style), rate: RATE });
}

// ── hearing it ──

/**
 * A plain comping voicing, only for listening to a suggestion: the root in the bass (E2 to D#3), the other notes
 * close together from G3 up. Not an arrangement (that is `arrange`'s job).
 */
export function compVoicing(chord: { rootPc: number; pcs: readonly number[] }): number[] {
  const root = mod12(chord.rootPc);
  const bass = 40 + mod12(root - 4);
  const upper = [...new Set(chord.pcs.map(mod12))].filter((pc) => pc !== root)
    .map((pc) => 55 + mod12(pc - 7)).sort((a, b) => a - b);
  return [bass, ...upper];
}

/** The melody (channel 1) and the suggestion's chords as held comping voicings (channel 2), each on its own track. */
export function suggestionSmf(
  melody: readonly MelodyNote[], s: ChordSuggestion, opts: { bpm?: number; ticksPerBeat?: number } = {},
): Uint8Array {
  const chords: MidiNote[] = s.chords.flatMap((c) => compVoicing(c).map((pitch) => ({
    pitch, startTick: c.start, durationTicks: c.end - c.start, velocity: 64, channel: 1,
  })));
  return createMultiTrackSMF([
    { name: "Melody", notes: melody.map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: n.velocity ?? 96 })) },
    { name: "Chords", notes: chords },
  ], {
    ...(opts.bpm !== undefined && { bpm: opts.bpm }),
    ticksPerBeat: opts.ticksPerBeat ?? 480,
    markers: s.chords.map((c) => ({ tick: c.start, text: c.symbol })),
  });
}
