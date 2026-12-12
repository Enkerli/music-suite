/**
 * Chord-symbol parsing — text like "Bbm7", "F7#5b9", "Cm7/Bb" into a
 * spelled root plus a quality. Built for the jazz lead-sheet vocabulary
 * of the suite's corpus (and general jazz shorthand).
 *
 * The root keeps its written spelling (a SpelledNote) — per CONVENTIONS.md
 * the root's spelling is the only free enharmonic choice, and degree
 * assertion (analysis.ts) depends on it. Quality resolution is
 * best-effort: when the suffix maps to a dictionary quality the key is
 * returned; unknown suffixes still parse (root + raw suffix) so corpus
 * pipelines can count and audit them instead of dropping data.
 */

import { findQualityByKey, getAllQualities } from "./chords.js";
import { formatSpelled, parseSpelled, type SpelledNote } from "./spelling.js";

export interface ParsedChordSymbol {
  /** The input, trimmed. */
  symbol: string;
  /** Canonical (Unicode-accidental) root name, spelling preserved. */
  rootName: string;
  root: SpelledNote;
  /** Raw quality suffix as written (before any slash bass). */
  suffix: string;
  /** Dictionary quality key when the suffix is recognized. */
  qualityKey?: string;
  /** Slash-bass note name (canonical spelling), if present. */
  bassName?: string;
}

/** "No chord" markers used in lead sheets. */
export function isNoChord(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s === "NC" || s === "N.C." || s === "N.C" || s === "X";
}

/**
 * Manual suffix → dictionary-key mappings for shorthand the alias table
 * doesn't cover. Kept explicit (and alphabetized) so additions are easy
 * to review against the corpus inventory.
 */
const MANUAL_SUFFIX_KEYS: Record<string, string> = {
  "": "maj",
  "+7": "aug7",
  "+add9": "M#5add9",
  "13sus": "13sus4",
  "2": "sus2",
  "4": "sus4",
  "67": "7add6",
  "69": "6add9",
  "6#11": "M6#11",
  "7+": "aug7",
  "7add13": "7add6",
  "7alt": "alt7",
  "7b6": "7b13",
  "7sus": "7sus4",
  "7b9sus4": "b9sus",
  "7sus4b9": "b9sus",
  "7susb9": "b9sus",
  "9+": "9#5",
  "9sus": "9sus4",
  "M": "maj",
  "M13": "maj13",
  "M6": "6",
  "M69": "6add9",
  "M69#11": "69#11",
  "M7": "maj7",
  "M7#11": "maj#4",
  "maj7#11": "maj#4",
  "M7#5": "augMaj7",
  "M7#9#11": "maj7#9#11",
  "M9#11": "maj9#11",
  "M7+": "augMaj7",
  "M7add13": "maj7add13",
  "M9#5": "maj9#5",
  "addb9": "Maddb9",
  "h7": "m7b5",
  "m": "min",
  "m+": "m#5",
  "m7add4": "m7add11",
  "maj7#5": "augMaj7",
  "mi": "min",
  "mM7": "minMaj7",
  "mM7b6": "mMaj7b6",
  "mMaj7": "minMaj7",
  "o": "dim",
  "phryg": "b9sus",
  "o7": "dim7",
  "oM7": "oM7",
  "sus": "sus4",
  "susb9": "b9sus",
};

/** Alias → key index built from the dictionary, plus manual extras. */
let SUFFIX_INDEX: Map<string, string> | null = null;
function suffixIndex(): Map<string, string> {
  if (SUFFIX_INDEX) return SUFFIX_INDEX;
  const index = new Map<string, string>();
  // Lowest precedence first: lowercased aliases, then exact aliases,
  // then exact keys, then the manual map.
  for (const q of getAllQualities()) {
    for (const alias of q.aliases) index.set(alias.toLowerCase(), q.key);
  }
  for (const q of getAllQualities()) {
    for (const alias of q.aliases) index.set(alias, q.key);
  }
  for (const q of getAllQualities()) index.set(q.key, q.key);
  for (const [suffix, key] of Object.entries(MANUAL_SUFFIX_KEYS)) index.set(suffix, key);
  SUFFIX_INDEX = index;
  return index;
}

/**
 * Spelling variants of a suffix to try against the alias index, so the same
 * quality resolves however the user wrote it: Unicode accidentals (m7♭5) or
 * ASCII (m7b5); Greek delta (Δ) or the increment glyph (∆); and the long
 * minor prefixes "min"/"mi" folded to "m" (min6 → m6, mi7 → m7).
 */
function suffixVariants(suffix: string): string[] {
  const out = new Set<string>([suffix, suffix.toLowerCase()]);
  const ascii = suffix
    .replace(/𝄪/g, "##").replace(/𝄫/g, "bb").replace(/♯/g, "#").replace(/♭/g, "b")
    .replace(/Δ/g, "∆"); // Greek Δ (U+0394) → increment ∆ (U+2206), the maj7 glyph
  out.add(ascii);
  out.add(ascii.toLowerCase());
  for (const base of [...out]) {
    // Fold a leading "min"/"mi" to "m" (but never touch "maj"/"m"): the
    // dictionary keys "m7", "m6", … then match. "min" → "m" is harmless
    // (resolves to the same minor key either way).
    const folded = base.replace(/^min(?=$|[^a-z])/, "m").replace(/^mi(?=[0-9#♯b♭MΔ∆])/, "m");
    if (folded !== base) out.add(folded);
  }
  return [...out];
}

/** Resolve a quality suffix to a dictionary key, or undefined. */
export function qualityKeyForSuffix(suffix: string): string | undefined {
  const idx = suffixIndex();
  for (const variant of suffixVariants(suffix)) {
    const key = idx.get(variant);
    if (key !== undefined && findQualityByKey(key)) return key;
  }
  return undefined;
}

const ROOT_RE = /^([A-Ga-g])(𝄪|𝄫|##|bb|♯♯|♭♭|[#♯b♭])?/;

/**
 * Parse a chord symbol. Returns null for empty input, no-chord markers,
 * or an unintelligible root. Unknown quality suffixes still parse
 * (qualityKey stays undefined).
 */
export function parseChordSymbol(input: string): ParsedChordSymbol | null {
  const symbol = input.trim();
  if (!symbol || isNoChord(symbol)) return null;

  const m = ROOT_RE.exec(symbol);
  if (!m) return null;
  const rootText = m[0]!;
  const root = parseSpelled(rootText);
  if (!root) return null;

  let rest = symbol.slice(rootText.length);

  // Slash bass: split on the last '/' whose remainder parses as a note.
  let bassName: string | undefined;
  const slash = rest.lastIndexOf("/");
  if (slash >= 0) {
    const bass = parseSpelled(rest.slice(slash + 1));
    if (bass) {
      bassName = formatSpelled(bass);
      rest = rest.slice(0, slash);
    }
  }

  const suffix = rest;
  const result: ParsedChordSymbol = {
    symbol,
    rootName: formatSpelled(root),
    root,
    suffix,
    ...(bassName !== undefined ? { bassName } : {}),
  };
  const qualityKey = qualityKeyForSuffix(suffix);
  return qualityKey !== undefined ? { ...result, qualityKey } : result;
}

// ─── Display suffixes ────────────────────────────────────────────────────
//
// Canonical compact suffix for published labels (transition tables,
// progression displays): jazz shorthand, ASCII, and — by contract — always
// a recognized alias, so qualityKeyForSuffix(displaySuffix(key)) === key.
// Qualities without an entry use their dictionary key (same guarantee).

const DISPLAY_SUFFIXES: Record<string, string> = {
  // bare "4" parses as sus4 (corpus convention), so quartal displays by its alias
  "4": "quartal",
  maj: "",
  min: "m",
  min7: "m7",
  min9: "m9",
  min11: "m11",
  min13: "m13",
  minMaj7: "mM7",
  aug: "+",
  aug7: "7#5",
  augMaj7: "M7#5",
  "6add9": "69",
  "maj#4": "M7#11",
  Maddb9: "addb9",
  Madd9: "add9",
  "M#5add9": "+add9",
  b9sus: "7sus4b9",
  "m#5": "m#5",
  alt7: "7alt",
};

/** Canonical display suffix for a dictionary quality key. */
export function displaySuffix(qualityKey: string): string {
  return DISPLAY_SUFFIXES[qualityKey] ?? qualityKey;
}

/**
 * Chord text as the suite shows it: ASCII accidentals turned into ♭, ♯, 𝄫
 * and 𝄪, whatever was typed. Works on one symbol or on bar notation
 * ("Bb7 | Ebm7b5 | F#maj7#11" → "B♭7 | E♭m7♭5 | F♯maj7♯11"). A "b" is an
 * accidental only right after a root or bass letter, or right before a
 * degree, so "sus", "dim" and "add" are left alone. Text already in Unicode
 * passes through unchanged.
 */
export function prettyChordText(text: string): string {
  const acc = (a: string) => ({ "##": "𝄪", bb: "𝄫", "#": "♯", b: "♭" })[a] ?? a;
  return text
    .replace(/([A-G])(##|bb|#|b)/g, (_, letter: string, a: string) => letter + acc(a))
    .replace(/(##|bb|#|b)(?=\d)/g, (a: string) => acc(a))
    .replace(/#/g, "♯");
}

/**
 * One chord symbol in the spelling the suite stores (the library's `chords`
 * facet): the root as spelled, the quality's display suffix, any slash bass,
 * accidentals in Unicode. "D-7", "Dmin7" and "Dm7" all store as "Dm7"; "C∆",
 * "CΔ7" and "Cmaj7" as "Cmaj7"; "Bb7" as "B♭7". The root keeps its spelling
 * (A♯7 stays A♯7). A symbol whose quality the dictionary doesn't know keeps its
 * suffix as written; a no-chord marker stores as "NC"; anything else that
 * doesn't parse is returned trimmed, so nothing is lost.
 */
export function canonicalChordSymbol(symbol: string): string {
  const s = symbol.trim();
  if (!s) return s;
  if (isNoChord(s)) return "NC";
  const p = parseChordSymbol(s);
  if (!p) return prettyChordText(s);
  const suffix = p.qualityKey ? displaySuffix(p.qualityKey) : p.suffix;
  return prettyChordText(p.rootName + suffix + (p.bassName ? "/" + p.bassName : ""));
}

/**
 * Bar notation in the stored spelling: every chord through
 * canonicalChordSymbol, bars joined by " | ", chords in a bar by one space.
 * "%" (repeat the bar) passes through.
 */
export function canonicalChordText(text: string): string {
  return text
    .split("|")
    .map((bar) => bar.trim().split(/\s+/).filter(Boolean)
      .map((c) => (c === "%" ? c : canonicalChordSymbol(c))).join(" "))
    .join(" | ");
}
