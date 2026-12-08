/**
 * An ABC tune read as a lead sheet: the same shape `@enkerli/musicxml`'s
 * `readLeadsheet` gives, so whatever takes a MusicXML lead sheet takes a tune.
 *
 * Read (ABC 2.1): the header (X T C O R M L Q K B), notes with accidentals
 * (bar-long, as in the standard), lengths, broken rhythm (> <), tuplets, ties,
 * chords (their top note), rests, multi-bar rests, chord symbols, repeats and
 * first/second endings (played out), inline fields, and voices (the first with
 * notes is the melody; the others are kept, played out, for later use).
 *
 * Set aside: grace notes, decorations, annotations, lyrics, slurs and voice
 * overlays (`&`), each said once in `warnings` when it changed what is heard.
 */
import { abcLines, abcPlainText, fieldValue } from "./list.js";

export interface LeadsheetNote { pitch: number; startTick: number; durationTicks: number }
export interface LeadsheetHarmony { tick: number; symbol: string | null }
export interface Measure { number: string; startTick: number; lengthTicks: number }

export interface AbcVoice {
  id: string;
  name?: string;
  clef?: string;
  notes: LeadsheetNote[];
  harmonies: LeadsheetHarmony[];
}

export interface AbcLeadsheet {
  title: string;
  composer?: string;
  ticksPerBeat: number;
  /** As a lead sheet's key: the tonic, major or minor (a modal key keeps its name in `modeName`). */
  key: { fifths: number; mode: "major" | "minor" };
  /** `dorian`, `mixolydian`… when the tune is in a mode other than major or minor. */
  modeName?: string;
  time: { beats: number; beatType: number };
  /** Quarter notes per minute, when the tune says. */
  tempo?: number;
  measures: Measure[];
  pickup: boolean;
  notes: LeadsheetNote[];
  harmonies: LeadsheetHarmony[];
  warnings: string[];
  /** Every voice with notes, the melody first. */
  voices: AbcVoice[];
  rhythm?: string;
  book?: string;
}

// ── Keys ──

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MODE_STEP: Record<string, number> = { ion: 0, maj: 0, dor: 2, phr: 4, lyd: 5, mix: 7, aeo: 9, min: 9, m: 9, loc: 11 };
const MODE_NAME: Record<string, string> = { dor: "dorian", phr: "phrygian", lyd: "lydian", mix: "mixolydian", loc: "locrian", aeo: "aeolian" };
const SHARPS = "FCGDAEB", FLATS = "BEADGCF";
/** Major keys by tonic pitch class, as fifths; the flat spellings where both exist. */
const MAJOR_FIFTHS = [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5];

export interface AbcKey {
  tonicPc: number;
  mode: "major" | "minor";
  modeName?: string;
  /** The signature, as fifths (sharps > 0). */
  fifths: number;
  /** The alteration of each letter in the signature, explicit accidentals included. */
  acc: Record<string, number>;
  clef?: Record<string, string>;
}

/** A `K:` field: tonic, mode, explicit accidentals and clef settings. `none` and `HP` too. */
export function parseKey(value: string): AbcKey {
  const v = fieldValue(value);
  const words = v.split(/\s+/).filter(Boolean);
  const clef = clefWords(words);
  let tonicPc = 0, step = 0, fifths = 0, modeName: string | undefined, sharp = false;
  const head = words[0] ?? "";
  if (/^HP$/.test(head) || /^Hp$/.test(head)) {
    // Highland pipes: A mixolydian (F♯ and C♯), written with no signature for HP.
    tonicPc = 9; step = 7; modeName = "mixolydian"; fifths = 2;
  } else if (head && !/^none$/i.test(head) && /^[A-G]/.test(head)) {
    const m = /^([A-G])([#b]?)\s*([A-Za-z]*)/.exec(v)!;
    const [, letter = "C", accidental = "", modeWord = ""] = m;
    tonicPc = (LETTER_PC[letter]! + (accidental === "#" ? 1 : accidental === "b" ? -1 : 0) + 12) % 12;
    sharp = accidental === "#";
    const mw = modeWord.toLowerCase();
    const key = mw === "m" ? "m" : mw.slice(0, 3);
    if (mw && !(key in MODE_STEP) && !/^(clef|middle|transpose|octave|stafflines|exp)/.test(mw)) {
      // Not a mode (a clef word straight after the tonic, say): major.
    } else if (mw && key in MODE_STEP) {
      step = MODE_STEP[key]!;
      modeName = MODE_NAME[key];
    }
    const majorPc = (tonicPc - step + 12) % 12;
    fifths = MAJOR_FIFTHS[majorPc]!;
    if (sharp && fifths < 0) fifths += 12;
    if (fifths > 7) fifths -= 12;
  }
  const acc: Record<string, number> = {};
  for (let i = 0; i < Math.abs(fifths); i++) acc[(fifths > 0 ? SHARPS : FLATS)[i]!] = fifths > 0 ? 1 : -1;
  // Explicit accidentals after the key: `K:D exp ^f _b` or `K:D =c`.
  const exp = words.some((w) => /^exp$/i.test(w));
  if (exp) for (const l of "ABCDEFG") delete acc[l];
  for (const w of words.slice(1)) {
    const a = /^(\^\^|\^|__|_|=)([A-Ga-g])$/.exec(w);
    if (a) acc[a[2]!.toUpperCase()] = ACC[a[1]!]!;
  }
  const mode: "major" | "minor" = [2, 4, 9, 11].includes(step) ? "minor" : "major";
  return { tonicPc, mode, ...(modeName && modeName !== "aeolian" && { modeName }), fifths, acc, ...(Object.keys(clef).length && { clef }) };
}

/** The lead sheet's key for a tonic and mode: fifths such that a lead sheet's reader finds the same tonic. */
export function leadsheetKey(k: AbcKey): { fifths: number; mode: "major" | "minor" } {
  const majorPc = k.mode === "minor" ? (k.tonicPc + 3) % 12 : k.tonicPc;
  return { fifths: MAJOR_FIFTHS[majorPc]!, mode: k.mode };
}

/**
 * A chord symbol, not a word or a direction written the old way ("Fin.", "D.C.",
 * "Allegro"): a root, then a quality and extensions from the usual set, and a bass.
 */
export const CHORD_SYMBOL = /^[A-G][#b]?(?:m(?!a)|min|maj|ma|M|dim|aug|sus|add|alt|o|°|ø|\+|-|\d|#|b|\(|\)|,)*(?:\/[A-G][#b]?)?$/;

const ACC: Record<string, number> = { "^^": 2, "^": 1, "=": 0, "_": -1, "__": -2 };

function clefWords(words: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const w of words) {
    const m = /^(clef|middle|transpose|octave|name|nm|subname|snm)=(.*)$/i.exec(w);
    if (m) out[m[1]!.toLowerCase()] = m[2]!.replace(/^"|"$/g, "");
    else if (/^(treble|bass|alto|tenor|bass3|alto1|alto2|tenor1)$/i.test(w)) out["clef"] = w.toLowerCase();
  }
  return out;
}

// ── Meter, lengths, tempo ──

/** `M:` as a time signature, and its length in whole notes; `C` is 4/4, `C|` 2/2, `none` free (4/4 assumed). */
export function parseMeter(value: string): { beats: number; beatType: number; free: boolean } {
  const v = fieldValue(value).replace(/\s+/g, "");
  if (v === "C") return { beats: 4, beatType: 4, free: false };
  if (v === "C|") return { beats: 2, beatType: 2, free: false };
  const m = /^\(?([\d+]+)\)?\/(\d+)$/.exec(v);
  if (!m) return { beats: 4, beatType: 4, free: true };
  const beats = m[1]!.split("+").reduce((s, x) => s + Number(x || 0), 0);
  return { beats: beats || 4, beatType: Number(m[2]) || 4, free: false };
}

/** `L:` as a fraction of a whole note. */
export function parseUnit(value: string): number | undefined {
  const m = /^(\d+)\/(\d+)/.exec(fieldValue(value).replace(/\s+/g, ""));
  return m ? Number(m[1]) / Number(m[2]) : undefined;
}

/** `Q:` as quarter notes per minute (`1/4=120`, `3/8=60`, `120` in units of L, `C=120`). */
export function parseTempo(value: string, unit: number): number | undefined {
  const v = fieldValue(value).replace(/"[^"]*"/g, " ").trim();
  const m = /^((?:\d+\/\d+\s*)+)=\s*(\d+(?:\.\d+)?)/.exec(v);
  if (m) {
    const whole = m[1]!.trim().split(/\s+/).reduce((s, f) => { const [a, b] = f.split("/"); return s + Number(a) / Number(b); }, 0);
    return Number(m[2]) * whole * 4;
  }
  const c = /^(?:C\s*=\s*)?(\d+(?:\.\d+)?)$/.exec(v);
  if (c) return Number(c[1]) * unit * 4;
  return undefined;
}

// ── The body ──

interface Ev { pitch: number | null; off: number; dur: number; tie: boolean }
interface Bar {
  events: Ev[];
  chords: { off: number; symbol: string | null }[];
  len: number;
  startRepeat: boolean;
  endRepeat: boolean;
  endings: number[] | null;
}
interface VoiceState {
  id: string;
  name?: string;
  clef?: string;
  shift: number;
  bars: Bar[];
  bar: Bar;
  barAcc: Record<string, number>;
  ending: number[] | null;
  overlay: boolean;
  tuplet: { factor: number; left: number } | null;
  broken: number;
  pendingChord: string | null | undefined;
}

const newBar = (endings: number[] | null = null): Bar => ({ events: [], chords: [], len: 0, startRepeat: false, endRepeat: false, endings });

/** Sounding octave shift of a voice's clef settings: `middle=`, `octave=`, `transpose=` (semitones). */
function shiftOf(clef: Record<string, string> | undefined): number {
  if (!clef) return 0;
  let shift = 0;
  const c = (clef["clef"] ?? "treble").toLowerCase();
  const middle = clef["middle"];
  if (middle) {
    // The pitch written on the middle line, against the clef's own middle line.
    const written = notePitch(middle);
    const own = c.startsWith("bass") ? 50 : c.startsWith("alto") ? 60 : c.startsWith("tenor") ? 57 : 71;
    if (written !== null) shift += own - written;
  } else if (/-8$|8vb/.test(c)) shift -= 12;
  if (clef["octave"]) shift += 12 * (Number(clef["octave"]) || 0);
  if (clef["transpose"]) shift += Number(clef["transpose"]) || 0;
  return shift;
}

/** A bare note name (`d`, `D,`, `c'`) as a MIDI pitch, naturals only. */
function notePitch(s: string): number | null {
  const m = /^([A-Ga-g])([',]*)$/.exec(s.trim());
  if (!m) return null;
  const letter = m[1]!;
  let octave = letter === letter.toUpperCase() ? 4 : 5;
  for (const c of m[2]!) octave += c === "'" ? 1 : -1;
  return 12 * (octave + 1) + LETTER_PC[letter.toUpperCase()]!;
}

function tupletQ(p: number, meter: { beats: number; beatType: number }): number {
  if (p === 2 || p === 4 || p === 8) return 3;
  if (p === 3 || p === 6) return 2;
  const compound = meter.beatType === 8 && meter.beats % 3 === 0 && meter.beats > 3;
  return compound ? 3 : 2;
}

/** A length written after a note or rest: `2`, `/`, `//`, `/2`, `3/2`, as a multiple of the unit. */
function lengthOf(digits: string, slashes: string, denom: string): number {
  const num = digits ? Number(digits) : 1;
  if (!slashes) return num;
  const d = denom ? Number(denom) * 2 ** (slashes.length - 1) : 2 ** slashes.length;
  return num / d;
}

/**
 * A tune's text (one `X:` tune, as `listAbcTunes` gives) read as a lead sheet.
 * Throws when there is no `K:` line or no note.
 */
export function readAbcTune(text: string, opts: { ticksPerBeat?: number } = {}): AbcLeadsheet {
  const tpb = opts.ticksPerBeat ?? 480;
  const lines = abcLines(text);
  const warnings = new Set<string>();
  const head: Record<string, string[]> = {};
  let i = 0, sawK = false;
  // The header, up to and including K:.
  for (; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = /^([A-Za-z]):\s?(.*)$/.exec(line);
    if (!m) continue;
    (head[m[1]!] ??= []).push(m[2]!);
    if (m[1] === "K") { sawK = true; i++; break; }
  }
  if (!sawK) throw new Error("abc: no K: line, so no tune body");
  const meterText = head["M"]?.[0];
  let meter = parseMeter(meterText ?? "none");
  const meterWhole = (mt: { beats: number; beatType: number }) => mt.beats / mt.beatType;
  let unit = head["L"]?.[0] ? parseUnit(head["L"][0]) ?? 0 : 0;
  if (!unit) unit = !meterText || meter.free ? 1 / 8 : meterWhole(meter) < 0.75 ? 1 / 16 : 1 / 8;
  let key = parseKey(head["K"]?.at(-1) ?? "");
  const firstKey = key;
  const tempoText = head["Q"]?.[0];
  const tempo = tempoText ? parseTempo(tempoText, unit) : undefined;
  if (meter.free) warnings.add("no metre given: read as 4/4");

  // Voices declared in the header (V: lines before K:).
  const voices = new Map<string, VoiceState>();
  const voiceDefs = new Map<string, Record<string, string>>();
  for (const v of head["V"] ?? []) {
    const [id = "1", ...rest] = fieldValue(v).split(/\s+/);
    voiceDefs.set(id, clefWords(rest));
  }
  const voiceFor = (id: string): VoiceState => {
    let vs = voices.get(id);
    if (!vs) {
      const def = { ...(voiceDefs.get(id) ?? {}), ...(voices.size === 0 ? firstKey.clef ?? {} : {}) };
      vs = {
        id, shift: shiftOf(def), bars: [], bar: newBar(), barAcc: {}, ending: null, overlay: false, tuplet: null, broken: 1, pendingChord: undefined,
        ...((def["name"] ?? def["nm"]) && { name: def["name"] ?? def["nm"] }),
        ...(def["clef"] && { clef: def["clef"] }),
      };
      voices.set(id, vs);
    }
    return vs;
  };
  let cur = voiceFor([...voiceDefs.keys()][0] ?? "1");

  const closeBar = (token: string, endings: number[] | null) => {
    const v = cur;
    const empty = v.bar.events.length === 0 && v.bar.len === 0;
    const endRep = /:\|/.test(token) || token.startsWith(":");
    const startRep = /\|:/.test(token) || /::$/.test(token);
    if (empty) {
      if (endRep && v.bars.length) v.bars[v.bars.length - 1]!.endRepeat = true;
    } else {
      if (endRep) v.bar.endRepeat = true;
      v.bars.push(v.bar);
      v.bar = newBar();
    }
    if (v.pendingChord !== undefined) { v.bar.chords.push({ off: 0, symbol: v.pendingChord }); v.pendingChord = undefined; }
    // Endings: a new one starts here; one in progress ends at a repeat, a double bar or the end.
    if (endings) v.ending = endings;
    else if (/:|\|\||\]/.test(token)) v.ending = null;
    v.bar.endings = v.ending;
    if (startRep) v.bar.startRepeat = true;
    v.barAcc = {};
    v.overlay = false;
  };

  const place = (pitch: number | null, len: number, tie = false) => {
    const v = cur;
    let dur = len * unit * v.broken;
    v.broken = 1;
    if (v.tuplet) { dur *= v.tuplet.factor; if (--v.tuplet.left <= 0) v.tuplet = null; }
    if (v.overlay) return;
    const ev: Ev = { pitch: pitch === null ? null : pitch + v.shift, off: v.bar.len, dur, tie };
    if (v.pendingChord !== undefined) { v.bar.chords.push({ off: v.bar.len, symbol: v.pendingChord }); v.pendingChord = undefined; }
    v.bar.events.push(ev);
    v.bar.len += dur;
  };

  const brokenAfter = (count: number, longFirst: boolean) => {
    const v = cur;
    const last = v.bar.events[v.bar.events.length - 1];
    const fac = count === 1 ? 0.5 : count === 2 ? 0.25 : 0.125;
    if (!last) return;
    const firstMul = longFirst ? 2 - fac : fac;
    const before = last.dur;
    last.dur *= firstMul;
    v.bar.len += last.dur - before;
    v.broken = longFirst ? fac : 2 - fac;
  };

  const pitchOf = (accTxt: string, letter: string, marks: string): number => {
    let octave = letter === letter.toUpperCase() ? 4 : 5;
    for (const c of marks) octave += c === "'" ? 1 : -1;
    const L = letter.toUpperCase();
    const where = `${L}${octave}`;
    let alt: number;
    if (accTxt) { alt = ACC[accTxt]!; cur.barAcc[where] = alt; }
    else alt = cur.barAcc[where] ?? key.acc[L] ?? 0;
    return 12 * (octave + 1) + LETTER_PC[L]! + alt;
  };

  const inlineField = (name: string, value: string) => {
    if (name === "K") { key = parseKey(value); if (key.clef) cur.shift = shiftOf(key.clef); }
    else if (name === "L") unit = parseUnit(value) ?? unit;
    else if (name === "M") {
      const m = parseMeter(value);
      if (m.beats !== meter.beats || m.beatType !== meter.beatType) warnings.add(`the metre changes (to ${fieldValue(value)}); the lead sheet keeps ${meter.beats}/${meter.beatType}`);
      meter = m;
    } else if (name === "V") {
      const [id = "1", ...rest] = fieldValue(value).split(/\s+/);
      if (rest.length && !voiceDefs.has(id)) voiceDefs.set(id, clefWords(rest));
      cur = voiceFor(id);
    } else if (name === "P") warnings.add("parts (P:) are read in the order written");
  };

  const MUSIC_LINE = /^[A-Zmrsw]:/;
  let pending = "";
  for (; i < lines.length; i++) {
    let line = lines[i] ?? "";
    if (line.startsWith("%")) continue;
    line = line.replace(/(^|[^\\])%.*$/, "$1");
    const fm = MUSIC_LINE.test(line) ? /^([A-Za-z]):\s?(.*)$/.exec(line) : null;
    if (fm) {
      const name = fm[1]!;
      if ("KLMVP".includes(name)) inlineField(name, fm[2]!);
      continue; // w: W: T: N: and the rest
    }
    if (/\\\s*$/.test(line)) { pending += line.replace(/\\\s*$/, " "); continue; }
    line = pending + line;
    pending = "";
    parseMusic(line);
  }
  if (pending) parseMusic(pending);
  for (const v of voices.values()) if (v.bar.events.length || v.bar.len) { v.bars.push(v.bar); v.bar = newBar(); }

  function parseMusic(s: string) {
    let j = 0;
    while (j < s.length) {
      const c = s[j]!;
      const rest = s.slice(j);
      // Inline field: [K:G], [V:2], [M:3/4]
      let m = /^\[([A-Za-z]):([^\]]*)\]/.exec(rest);
      if (m) { inlineField(m[1]!, m[2]!); j += m[0].length; continue; }
      // Bar lines, repeats and endings.
      if (c === "|" || (c === ":" && /^:+[|\]:]/.test(rest)) || (c === "[" && /^\[[|\d]/.test(rest)) || (c === "." && rest[1] === "|")) {
        let k = j + (c === "." ? 1 : 0);
        while (k < s.length && ("|:]".includes(s[k]!) || (s[k] === "[" && /[|\d]/.test(s[k + 1] ?? "")))) {
          if (s[k] === "[" && /\d/.test(s[k + 1] ?? "")) { k++; break; }
          k++;
        }
        const token = s.slice(j, k);
        const e = /^\s*(\d+(?:\s*[-,]\s*\d+)*)/.exec(s.slice(k));
        let endings: number[] | null = null;
        if (e && /[|[]$/.test(token)) {
          endings = [];
          for (const part of e[1]!.split(",")) {
            const [a, b] = part.split("-").map((x) => Number(x.trim()));
            for (let n = a!; n <= (b ?? a!); n++) endings.push(n);
          }
          k += e[0].length;
        }
        closeBar(token.replace(/\[$/, "|"), endings);
        j = k;
        continue;
      }
      if (c === '"') {
        const end = s.indexOf('"', j + 1);
        const txt = s.slice(j + 1, end < 0 ? s.length : end);
        j = end < 0 ? s.length : end + 1;
        if (/^[\^_<>@]/.test(txt)) continue; // an annotation
        const sym = txt.split(/[;\n]/)[0]!.trim();
        if (!sym || sym.startsWith("(")) continue; // an alternative chord, in brackets
        if (/^(N\.?C\.?|NC)$/i.test(sym)) { cur.pendingChord = null; continue; }
        const chord = sym.replace(/♭/g, "b").replace(/♯/g, "#");
        if (CHORD_SYMBOL.test(chord)) cur.pendingChord = chord;
        else warnings.add("text in quotes that is not a chord symbol is left out");
        continue;
      }
      if (c === "!" || c === "+") {
        const end = s.indexOf(c, j + 1);
        if (end > j && !/[\s|]/.test(s.slice(j + 1, end))) { j = end + 1; continue; }
        j++; continue;
      }
      if (c === "{") { const end = s.indexOf("}", j); j = end < 0 ? s.length : end + 1; warnings.add("grace notes are left out"); continue; }
      if (c === "&") { cur.overlay = true; warnings.add("voice overlays (&) are left out"); j++; continue; }
      // Tuplets: (3, (3:2, (3:2:3
      m = /^\((\d+)(?::(\d*))?(?::(\d*))?/.exec(rest);
      if (m) {
        const p = Number(m[1]);
        const q = m[2] ? Number(m[2]) : tupletQ(p, meter);
        const r = m[3] ? Number(m[3]) : p;
        cur.tuplet = { factor: q / p, left: r };
        j += m[0].length;
        continue;
      }
      // Broken rhythm: > >> < <<
      m = /^(>{1,3}|<{1,3})/.exec(rest);
      if (m) { brokenAfter(m[1]!.length, m[1]![0] === ">"); j += m[0].length; continue; }
      // A chord: [CEG]2 — its top note.
      if (c === "[") {
        const end = s.indexOf("]", j);
        if (end > j) {
          const inner = s.slice(j + 1, end);
          const after = /^(\d*)(\/*)(\d*)(-?)/.exec(s.slice(end + 1))!;
          let top: number | null = null, len = 1, tie = after[4] === "-";
          const re = /(\^\^|\^|__|_|=)?([A-Ga-g])([',]*)(\d*)(\/*)(\d*)(-?)/g;
          let n: RegExpExecArray | null, firstLen: number | null = null;
          while ((n = re.exec(inner))) {
            const p = pitchOf(n[1] ?? "", n[2]!, n[3]!);
            if (firstLen === null) firstLen = lengthOf(n[4]!, n[5]!, n[6]!);
            if (n[7]) tie = true;
            if (top === null || p > top) top = p;
          }
          len = (firstLen ?? 1) * lengthOf(after[1]!, after[2]!, after[3]!);
          if (top !== null) { place(top, len, tie); warnings.add("chords in the melody: their top note is kept"); }
          j = end + 1 + after[0].length;
          continue;
        }
      }
      // A note.
      m = /^(\^\^|\^|__|_|=)?([A-Ga-g])([',]*)(\d*)(\/*)(\d*)(-?)/.exec(rest);
      if (m) {
        place(pitchOf(m[1] ?? "", m[2]!, m[3]!), lengthOf(m[4]!, m[5]!, m[6]!), m[7] === "-");
        j += m[0].length;
        continue;
      }
      // A rest; a multi-bar rest.
      m = /^([zx])(\d*)(\/*)(\d*)/.exec(rest);
      if (m) { place(null, lengthOf(m[2]!, m[3]!, m[4]!)); j += m[0].length; continue; }
      m = /^([ZX])(\d*)/.exec(rest);
      if (m) {
        const n = Number(m[2] || 1);
        for (let b = 0; b < n; b++) {
          if (b) closeBar("|", null);
          place(null, meterWhole(meter) / unit);
        }
        j += m[0].length;
        continue;
      }
      j++; // spaces, slurs, decorations, `y`, backquotes and anything else
    }
  }

  // The voices with notes, the melody first; each played out.
  const withNotes = [...voices.values()].filter((v) => v.bars.some((b) => b.events.some((e) => e.pitch !== null)));
  if (!withNotes.length) throw new Error("abc: the tune has no notes");
  const melody = withNotes[0]!;
  const toTicks = (w: number) => Math.round(w * 4 * tpb);
  const barWhole = meterWhole(parseMeter(meterText ?? "none"));
  const playOut = (v: VoiceState) => {
    const order = playOrder(v.bars, barWhole);
    const notes: LeadsheetNote[] = [], harmonies: LeadsheetHarmony[] = [], measures: Measure[] = [];
    let at = 0;
    for (const bi of order) {
      const b = v.bars[bi]!;
      measures.push({ number: String(bi + 1), startTick: toTicks(at), lengthTicks: toTicks(at + b.len) - toTicks(at) });
      for (const e of b.events) {
        if (e.pitch === null) continue;
        const start = toTicks(at + e.off), end = toTicks(at + e.off + e.dur);
        const prev = notes[notes.length - 1] as (LeadsheetNote & { tie?: boolean }) | undefined;
        if (prev?.tie && prev.pitch === e.pitch && prev.startTick + prev.durationTicks === start) {
          prev.durationTicks = end - prev.startTick;
          if (!e.tie) delete prev.tie;
          continue;
        }
        notes.push({ pitch: e.pitch, startTick: start, durationTicks: end - start, ...(e.tie && { tie: true }) });
      }
      for (const ch of b.chords) harmonies.push({ tick: toTicks(at + ch.off), symbol: ch.symbol });
      at += b.len;
    }
    for (const n of notes as (LeadsheetNote & { tie?: boolean })[]) delete n.tie;
    return { notes, harmonies, measures };
  };
  const played = withNotes.map((v) => ({ v, ...playOut(v) }));
  const lead = played[0]!;
  let harmonies = lead.harmonies;
  if (!harmonies.some((h) => h.symbol)) {
    const other = played.find((p) => p.harmonies.some((h) => h.symbol));
    if (other) { harmonies = other.harmonies; warnings.add(`the chord symbols are in voice ${other.v.id}; read from there`); }
  }
  const firstLen = melody.bars[0]?.len ?? 0;
  const pickup = melody.bars.length > 1 && firstLen > 0 && firstLen < barWhole - 1e-9;
  if (firstKey.modeName) {
    const t = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"][firstKey.tonicPc];
    warnings.add(`${t} ${firstKey.modeName}, read as ${t} ${firstKey.mode}`);
  }
  const titles = (head["T"] ?? []).map((t) => abcPlainText(fieldValue(t))).filter(Boolean);
  const composer = head["C"]?.map((t) => abcPlainText(fieldValue(t))).find(Boolean);
  const rhythm = head["R"]?.map(fieldValue).find(Boolean);
  const book = head["B"]?.map((t) => abcPlainText(fieldValue(t))).find(Boolean);
  const startMeter = parseMeter(meterText ?? "none");
  return {
    title: titles[0] ?? "",
    ...(composer && { composer }),
    ticksPerBeat: tpb,
    key: leadsheetKey(firstKey),
    ...(firstKey.modeName && { modeName: firstKey.modeName }),
    time: { beats: startMeter.beats, beatType: startMeter.beatType },
    ...(tempo && { tempo }),
    measures: lead.measures,
    pickup,
    notes: lead.notes,
    harmonies,
    warnings: [...warnings],
    voices: played.map((p) => ({
      id: p.v.id,
      ...(p.v.name && { name: p.v.name }),
      ...(p.v.clef && { clef: p.v.clef }),
      notes: p.notes,
      harmonies: p.harmonies,
    })),
    ...(rhythm && { rhythm }),
    ...(book && { book }),
  };
}

/**
 * The order bars are played in: a repeat goes back to its start (or the tune's
 * start, or just after the last repeat played out), endings are taken by pass.
 */
export function playOrder(
  bars: readonly (Pick<Bar, "startRepeat" | "endRepeat" | "endings"> & { len?: number })[],
  barLen?: number,
): number[] {
  const order: number[] = [];
  // Where in its bar the music is (whole notes), to keep a repeat on the beat; a pickup starts before the downbeat.
  let phase = barLen !== undefined && bars[0]?.len !== undefined && bars.length > 1 && bars[0].len < barLen - 1e-6 ? -bars[0].len : 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const full = (k: number) => barLen === undefined || bars[k]?.len === undefined || near(bars[k]!.len!, barLen);
  /** Does bar k start where the music is now: a full bar on a downbeat, a short one (a pickup) that ends on one? */
  const fits = (k: number) => {
    if (barLen === undefined || bars[k]?.len === undefined) return true;
    const p = ((phase % barLen) + barLen) % barLen;
    if (full(k)) return near(p, 0) || near(p, barLen);
    const end = (p + bars[k]!.len!) % barLen;
    return near(end, 0) || near(end, barLen);
  };
  let start = 0, pass = 1, i = 0, guard = 0;
  const jumped = new Set<number>();
  let jumping = false, inEnding = false, lastEnding = -1;
  while (i < bars.length && guard++ < bars.length * 16) {
    const b = bars[i]!;
    if (b.startRepeat && !jumping) { start = i; pass = 1; }
    jumping = false;
    if (b.endings) {
      inEnding = true;
      lastEnding = i;
      if (!b.endings.includes(pass)) { i++; continue; }
    } else if (inEnding && i > lastEnding) {
      // Past the endings: what follows starts a new section.
      inEnding = false;
      pass = 1;
      start = i;
      if (b.startRepeat) start = i;
    }
    order.push(i);
    if (b.len !== undefined) phase += b.len;
    if (b.endRepeat && !jumped.has(i)) {
      jumped.add(i);
      pass++;
      // A pickup just outside the repeat sign is played again when the repeat's last bar is
      // short; a pickup at its start is skipped when that bar is full: either keeps the beat.
      if (!fits(start)) {
        if (start > 0 && !full(start - 1) && fits(start - 1)) start = start - 1;
        else if (!full(start) && start + 1 < bars.length && fits(start + 1)) start = start + 1;
      }
      i = start;
      jumping = true;
      continue;
    }
    if (b.endRepeat && !b.endings) { start = i + 1; pass = 1; }
    i++;
  }
  return order;
}
