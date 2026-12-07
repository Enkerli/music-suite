/**
 * Chord symbols between MusicXML's <harmony> and the suite's text ("Cm7",
 * "Bb7b9", "F/A"). MusicXML names a chord by a root, a <kind> from a fixed
 * list, optional <degree>s (added, altered or removed tones) and a bass; the
 * suite writes jazz shorthand that @enkerli/theory's parseChordSymbol reads.
 */

import { child, children, numberOf, textOf, encodeEntities, type XmlElement } from "./xml.js";

/** MusicXML kind -> the suite's suffix. Every suffix here parses (harmony.test.ts). */
export const KIND_SUFFIX: Record<string, string> = {
  major: "",
  minor: "m",
  augmented: "+",
  diminished: "dim",
  dominant: "7",
  "major-seventh": "maj7",
  "minor-seventh": "m7",
  "diminished-seventh": "dim7",
  "augmented-seventh": "+7",
  "half-diminished": "m7b5",
  "major-minor": "mM7",
  "major-sixth": "6",
  "minor-sixth": "m6",
  "dominant-ninth": "9",
  "major-ninth": "maj9",
  "minor-ninth": "m9",
  "dominant-11th": "11",
  "minor-11th": "m11",
  "dominant-13th": "13",
  "major-13th": "maj13",
  "minor-13th": "m13",
  "suspended-second": "sus2",
  "suspended-fourth": "sus4",
  "augmented-ninth": "9#5",
  power: "5",
  pedal: "",
};

const ALTER_SIGN: Record<string, string> = { "-2": "bb", "-1": "b", "0": "", "1": "#", "2": "##" };

/** "C", "Bb", "F#" from a step and an alter. */
export function noteName(step: string, alter = 0): string {
  return step + (ALTER_SIGN[String(Math.round(alter))] ?? "");
}

/** A <harmony> as the suite's chord symbol, or null for "no chord". */
export function harmonySymbol(h: XmlElement): string | null {
  const kindEl = child(h, "kind");
  const kind = kindEl?.text ?? "major";
  if (kind === "none") return null;
  const step = textOf(h, "root/root-step");
  if (!step) return null;
  let suffix = KIND_SUFFIX[kind];
  if (suffix === undefined) suffix = (kindEl?.attrs["text"] ?? "").trim();
  const degrees = children(h, "degree").flatMap((d) => {
    const value = numberOf(d, "degree-value");
    return value === undefined ? [] : [{ value, alter: numberOf(d, "degree-alter") ?? 0, type: textOf(d, "degree-type") ?? "add" }];
  });
  const takeAdd = (value: number) => {
    const i = degrees.findIndex((d) => d.type === "add" && d.value === value && d.alter === 0);
    return i >= 0 ? degrees.splice(i, 1)[0] : undefined;
  };
  // The names chord symbols use for a few added notes (MusicXML counts a 7 as the dominant's, the minor seventh):
  // sus4 + 7 is 7sus4 (with a 9 too, 9sus4; a 13, 13sus4); a sixth chord + 9 is 69 or m69.
  if ((suffix === "sus4" || suffix === "sus2") && takeAdd(7)) {
    const top = takeAdd(13) ? "13" : takeAdd(9) ? "9" : "7";
    suffix = top + suffix;
  }
  if ((suffix === "6" || suffix === "m6") && takeAdd(9)) suffix = suffix === "6" ? "69" : "m69";
  for (const d of degrees) {
    const acc = d.alter < 0 ? "b" : d.alter > 0 ? "#" : "";
    // An altered note (b9, #11) or a tension over a seventh chord is written as it is (G7b9, Cmaj7#11);
    // "add" is for a plain tension over a triad (Cadd9).
    const seventh = /7|9|11|13/.test(suffix);
    if (d.type === "alter" || (d.type === "add" && (d.alter !== 0 || seventh))) suffix += `${acc}${d.value}`;
    else if (d.type === "add") suffix += `add${acc}${d.value}`;
    else if (d.type === "subtract") suffix += `no${d.value}`;
  }
  let sym = noteName(step, numberOf(h, "root/root-alter") ?? 0) + suffix;
  const bassStep = textOf(h, "bass/bass-step");
  if (bassStep) sym += "/" + noteName(bassStep, numberOf(h, "bass/bass-alter") ?? 0);
  return sym;
}

// ─── Writing ─────────────────────────────────────────────────────────────

const SUFFIX_KIND = new Map<string, string>();
for (const [kind, suffix] of Object.entries(KIND_SUFFIX)) if (!SUFFIX_KIND.has(suffix)) SUFFIX_KIND.set(suffix, kind);
for (const [alias, kind] of Object.entries({
  maj: "major", M: "major", min: "minor", "-": "minor", mi: "minor", aug: "augmented", o: "diminished",
  M7: "major-seventh", Maj7: "major-seventh", "Δ": "major-seventh", "Δ7": "major-seventh", min7: "minor-seventh",
  "-7": "minor-seventh", mi7: "minor-seventh", o7: "diminished-seventh", "ø": "half-diminished", "ø7": "half-diminished",
  h7: "half-diminished", "7#5": "augmented-seventh", aug7: "augmented-seventh", mMaj7: "major-minor", M6: "major-sixth",
  min6: "minor-sixth", M9: "major-ninth", min9: "minor-ninth", sus: "suspended-fourth", "4": "suspended-fourth",
})) SUFFIX_KIND.set(alias, kind);

export interface SplitSymbol { step: string; alter: number; suffix: string; kind: string; bass?: { step: string; alter: number } }

/** "Bbm7/Ab" -> root Bb, kind minor-seventh, bass Ab. The kind is the longest known start of the suffix;
 *  the whole suffix is kept to be shown as written. Null for no chord or an unreadable symbol. */
export function splitSymbol(symbol: string): SplitSymbol | null {
  const s = symbol.trim();
  if (!s || /^(N\.?C\.?|X)$/i.test(s)) return null;
  const m = /^([A-G])(bb|##|b|#|♭|♯)?(.*)$/.exec(s);
  if (!m) return null;
  const acc = (a: string | undefined) => (a === "#" || a === "♯" ? 1 : a === "b" || a === "♭" ? -1 : a === "##" ? 2 : a === "bb" ? -2 : 0);
  let rest = m[3]!;
  let bass: SplitSymbol["bass"];
  const slash = rest.lastIndexOf("/");
  if (slash >= 0) {
    const b = /^([A-G])(bb|##|b|#|♭|♯)?$/.exec(rest.slice(slash + 1));
    if (b) { bass = { step: b[1]!, alter: acc(b[2]) }; rest = rest.slice(0, slash); }
  }
  let kind = "major";
  for (let k = rest.length; k >= 0; k--) {
    const found = SUFFIX_KIND.get(rest.slice(0, k));
    if (found) { kind = found; break; }
  }
  return { step: m[1]!, alter: acc(m[2]), suffix: rest, kind, ...(bass && { bass }) };
}

/** A <harmony> element for a symbol (offset in divisions from the note it is written before). */
export function harmonyXml(symbol: string, offsetDivisions = 0, indent = "      "): string {
  const sp = splitSymbol(symbol);
  if (!sp) return `${indent}<harmony><root><root-step>C</root-step></root><kind text="N.C.">none</kind></harmony>`;
  const alter = sp.alter ? `<root-alter>${sp.alter}</root-alter>` : "";
  const bass = sp.bass
    ? `<bass><bass-step>${sp.bass.step}</bass-step>${sp.bass.alter ? `<bass-alter>${sp.bass.alter}</bass-alter>` : ""}</bass>`
    : "";
  const offset = offsetDivisions ? `<offset>${offsetDivisions}</offset>` : "";
  return `${indent}<harmony><root><root-step>${sp.step}</root-step>${alter}</root>`
    + `<kind text="${encodeEntities(sp.suffix)}">${sp.kind}</kind>${bass}${offset}</harmony>`;
}
