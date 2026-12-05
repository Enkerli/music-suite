/**
 * An arrangement as a MusicXML score (partwise, 4.0): one staff per part, each
 * written as its player reads it.
 *
 * - **Transposing parts** (the saxophones) are written at their written pitch,
 *   in their written key, with a <transpose> element so notation programs can
 *   show concert pitch too. A part's `transposition` is the arranger's: the
 *   semitones it sounds below what is written (alto 9, tenor 14, baritone 21).
 * - **Voices** are written at sounding pitch; a tenor's or a lead's staff uses
 *   the treble clef with an 8 below (the clef, not the notes, moves the octave).
 * - **Rhythm** is spelled so the beat can be seen: a note that starts off the
 *   beat is tied over the next beat, a note never crosses the middle of a 4/4
 *   bar unless it starts the bar, and notes are tied over barlines.
 * - **Pitch** is spelled from the chord under it (spell.ts), then moved with
 *   the instrument, so the written part agrees with its key signature.
 * - **Chord symbols** go over the first part (or the one named), at concert
 *   pitch for a concert part and transposed for a transposing one.
 *
 * - **Triplets** are written as triplets: a beat whose notes fall on its thirds
 *   (or sixths) is a 3:2 group (<time-modification>, a bracket), and a note
 *   crossing into or out of it is tied at the beat. A quarter-note triplet is
 *   written as tied triplet eighths across its two beats.
 *
 * Ticks are the arranger's; durations are written in divisions of a quarter
 * equal to `ticksPerBeat`, so nothing is rounded except notes off both the
 * 32nd-note grid and the triplet-sixteenth grid, and a beat that would mix the
 * two (snapped to 32nds; both counted in the result's warnings).
 */

import { encodeEntities } from "./xml.js";
import { splitSymbol, harmonyXml, noteName } from "./harmony.js";
import {
  diatonicSteps, keyAlter, spellInKey, spellOverChord, transposeSpelled, writtenFifths, type ChordRoot, type Spelled,
} from "./spell.js";

export type Clef = "treble" | "treble-8vb" | "bass";

export interface ScoreNote { pitch: number; startTick: number; durationTicks: number; lyric?: string }

export interface ScorePart {
  id: string;
  name: string;
  abbreviation?: string;
  /** Semitones the instrument sounds below its written pitch (0 for voices and concert parts). */
  transposition: number;
  clef?: Clef;
  /** General MIDI program, 1-128 (the number in the GM list). */
  midiProgram?: number;
  /** Concert pitch, monophonic (an overlap is cut where the next note starts). */
  notes: ScoreNote[];
}

export interface ScoreSpec {
  title: string;
  subtitle?: string;
  composer?: string;
  arranger?: string;
  /** Who owns what (a line at the foot of the first page). */
  rights?: string;
  /** Where the tune came from (an identification note, not printed). */
  source?: string;
  ticksPerBeat: number;
  /** Concert key. */
  key: { fifths: number; mode: "major" | "minor" };
  time: { beats: number; beatType: number };
  /** Bars, from the lead sheet; else full bars from tick 0 (a first bar shorter than the time signature is a pickup). */
  measures?: { startTick: number; lengthTicks: number }[];
  /** Quarter notes per minute. */
  tempo?: number;
  /** Concert chord symbols, in order; null is N.C. */
  harmonies?: { tick: number; symbol: string | null }[];
  /** Which part carries the chord symbols (default the first). */
  harmonyPart?: string;
  parts: ScorePart[];
}

export interface WrittenScore { xml: string; warnings: string[] }

const TYPES: [number, string][] = [   // quarter = 1
  [4, "whole"], [2, "half"], [1, "quarter"], [0.5, "eighth"], [0.25, "16th"], [0.125, "32nd"],
];

const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Durations that one note can show: plain and dotted, from a whole down to a 32nd. */
function notatable(tpb: number): { ticks: number; type: string; dots: number }[] {
  const out: { ticks: number; type: string; dots: number }[] = [];
  for (const [q, type] of TYPES) {
    out.push({ ticks: q * 1.5 * tpb, type, dots: 1 });
    out.push({ ticks: q * tpb, type, dots: 0 });
  }
  return out.filter((d) => Number.isInteger(d.ticks)).sort((a, b) => b.ticks - a.ticks);
}

export interface Piece { ticks: number; type: string; dots: number; tuplet?: { start: boolean; stop: boolean } }

/**
 * Like splitSpan, with the beats in `triplets` (indices from the bar's start) written as 3:2
 * groups: each piece's ticks are what it lasts, its type and dots what it shows (3/2 of that),
 * and the first and last piece of each group carry the bracket's start and stop.
 */
export function splitSpanTuplets(
  start: number, end: number, bar: { beats: number; beatType: number; lengthTicks: number }, tpb: number,
  triplets: ReadonlySet<number>,
): Piece[] {
  if (!triplets.size) return splitSpan(start, end, bar, tpb);
  const durs = notatable(tpb);
  const beat = (4 / bar.beatType) * tpb;
  const out: Piece[] = [];
  let p = start;
  while (p < end) {
    const k = Math.floor(p / beat);
    if (triplets.has(k)) {
      const groupEnd = Math.min(end, (k + 1) * beat);
      while (p < groupEnd) {
        const shown = ((groupEnd - p) * 3) / 2;
        const d = durs.find((x) => x.ticks <= shown && Number.isInteger((x.ticks * 2) / 3)) ?? { ticks: shown, type: "32nd", dots: 0 };
        const ticks = (d.ticks * 2) / 3;
        out.push({ ...d, ticks, tuplet: { start: p === k * beat, stop: p + ticks === (k + 1) * beat } });
        p += ticks;
      }
    } else {
      let next = end;
      for (let j = k + 1; j * beat < end; j++) if (triplets.has(j)) { next = j * beat; break; }
      out.push(...splitSpan(p, next, bar, tpb));
      p = next;
    }
  }
  return out;
}

/** Beats of a bar (indices, from the bar's start) whose events start or end on a triplet: off the binary grid. */
export function tripletBeats(bounds: readonly number[], beat: number, tpb: number): Set<number> {
  const bin = tpb / 8;
  const out = new Set<number>();
  for (const b of bounds) {
    const k = Math.floor(b / beat);
    if (b - k * beat !== 0 && mod(b, bin) !== 0) out.add(k);
  }
  return out;
}

/**
 * Split [start, end) of a bar (ticks from the bar's start) into notatable
 * pieces that show the beat. Exported for tests.
 */
export function splitSpan(
  start: number, end: number, bar: { beats: number; beatType: number; lengthTicks: number }, tpb: number,
): { ticks: number; type: string; dots: number }[] {
  const durs = notatable(tpb);
  const beat = (4 / bar.beatType) * tpb;
  const half = bar.beats === 4 && bar.beatType === 4 ? 2 * tpb : undefined;   // 4/4's middle
  const out: { ticks: number; type: string; dots: number }[] = [];
  let p = start;
  while (p < end) {
    const onBeat = mod(p, beat) === 0;
    let limit = end;
    if (!onBeat) limit = Math.min(limit, p - mod(p, beat) + beat);            // reach the next beat first
    if (half !== undefined && p !== 0 && p < half && limit > half) limit = half; // don't hide the middle of 4/4
    const d = durs.find((x) => x.ticks <= limit - p && (onBeat || x.ticks <= beat))
      ?? { ticks: limit - p, type: "32nd", dots: 0 };
    // A dotted note that starts on a beat and ends off one, inside a beat that is smaller than it, is fine
    // (dotted quarter + eighth); a dotted half from beat 2 of 4/4 is caught by the middle rule above.
    out.push(d);
    p += d.ticks;
  }
  return out;
}

interface Event { start: number; end: number; pitch?: number; lyric?: string }

/** The part's notes and rests within one bar, relative to its start. */
function barEvents(notes: readonly ScoreNote[], from: number, to: number): Event[] {
  const ev: Event[] = [];
  let cursor = from;
  for (const n of notes) {
    const s = Math.max(n.startTick, from);
    const e = Math.min(n.startTick + n.durationTicks, to);
    if (e <= s) continue;
    if (s > cursor) ev.push({ start: cursor - from, end: s - from });
    ev.push({ start: s - from, end: e - from, pitch: n.pitch, ...(n.lyric && n.startTick >= from ? { lyric: n.lyric } : {}) });
    cursor = e;
  }
  if (cursor < to) ev.push({ start: cursor - from, end: to - from });
  return ev;
}

function clefXml(clef: Clef): string {
  if (clef === "bass") return "<clef><sign>F</sign><line>4</line></clef>";
  if (clef === "treble-8vb") return "<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>";
  return "<clef><sign>G</sign><line>2</line></clef>";
}

/** A clef from where the part's written notes sit. */
export function chooseClef(writtenPitches: readonly number[], voice: boolean): Clef {
  if (!writtenPitches.length) return "treble";
  const sorted = [...writtenPitches].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  if (median >= 59) return "treble";
  if (voice && median >= 50) return "treble-8vb";
  return "bass";
}

/** The chord sounding at a tick (the last symbol at or before it). */
function chordAt(harmonies: readonly { tick: number; symbol: string | null }[], tick: number): ChordRoot | undefined {
  let found: string | null = null;
  for (const h of harmonies) {
    if (h.tick > tick) break;
    found = h.symbol;
  }
  if (!found) return undefined;
  const s = splitSymbol(found);
  return s ? { step: s.step, alter: s.alter, suffix: s.suffix } : undefined;
}

/** A concert chord symbol moved up by a transposition (letter and all). */
function transposeSymbol(symbol: string, diatonic: number, chromatic: number): string {
  const s = splitSymbol(symbol);
  if (!s) return symbol;
  const moved = (step: string, alter: number) => {
    const t = transposeSpelled({ step, alter, octave: 4 }, diatonic, chromatic);
    return noteName(t.step, t.alter);
  };
  return moved(s.step, s.alter) + s.suffix + (s.bass ? "/" + moved(s.bass.step, s.bass.alter) : "");
}

export function writeScore(spec: ScoreSpec): WrittenScore {
  const tpb = spec.ticksPerBeat;
  const warnings: string[] = [];
  // (a symbol that repeats the one before it is not shown again: lead sheets sometimes have both)
  const harmonies = [...(spec.harmonies ?? [])].sort((a, b) => a.tick - b.tick)
    .filter((h, i, all) => i === 0 || h.symbol !== all[i - 1]!.symbol);
  const nominal = Math.round((spec.time.beats * 4 * tpb) / spec.time.beatType);
  const bin = tpb / 8;                                   // 32nds
  const tri = tpb % 6 === 0 ? tpb / 6 : 0;              // triplet sixteenths (0: this tpb can't show them)
  const beatTicks = (4 / spec.time.beatType) * tpb;
  // Where beats fall: from the first full bar (after a pickup), else from the first bar.
  const given = spec.measures ?? [];
  const phase = given.length > 1 && given[0]!.lengthTicks < nominal ? given[1]!.startTick : given[0]?.startTick ?? 0;
  const snapOne = (b: number) => {
    const r = b - phase;
    const cb = Math.round(r / bin) * bin;
    const ct = tri ? Math.round(r / tri) * tri : cb;
    return phase + (Math.abs(ct - r) < Math.abs(cb - r) ? ct : cb);
  };
  const onBin = (b: number) => mod(b - phase, bin) === 0;
  const onTri = (b: number) => !!tri && mod(b - phase, tri) === 0;

  // Notes: monophonic, on the 32nd grid or the triplet-sixteenth grid; a beat that would mix them goes to 32nds.
  let snapped = 0;
  const partNotes = spec.parts.map((p) => {
    const sorted = [...p.notes].sort((a, b) => a.startTick - b.startTick);
    const first = sorted.map((n) => [snapOne(n.startTick), snapOne(n.startTick + n.durationTicks)] as const);
    const mixed = new Set<number>();
    const kinds = new Map<number, { bin: boolean; tri: boolean }>();
    for (const b of first.flat()) {
      const k = Math.floor((b - phase) / beatTicks);
      if (mod(b - phase, beatTicks) === 0) continue;
      const v = kinds.get(k) ?? { bin: false, tri: false };
      if (!onTri(b)) v.bin = true;
      if (!onBin(b)) v.tri = true;
      kinds.set(k, v);
    }
    for (const [k, v] of kinds) if (v.bin && v.tri) mixed.add(k);
    const fix = (b: number) => (mixed.has(Math.floor((b - phase) / beatTicks)) && !onBin(b) ? phase + Math.round((b - phase) / bin) * bin : b);
    const out: ScoreNote[] = [];
    sorted.forEach((n, i) => {
      const s = fix(first[i]![0]);
      const e = fix(first[i]![1]);
      if (s !== n.startTick || e !== n.startTick + n.durationTicks) snapped++;
      if (e <= s) return;
      const prev = out[out.length - 1];
      if (prev && prev.startTick + prev.durationTicks > s) prev.durationTicks = s - prev.startTick;
      if (prev && prev.durationTicks <= 0) out.pop();
      out.push({ ...n, startTick: s, durationTicks: e - s });
    });
    return out;
  });
  if (snapped) warnings.push(`${snapped} note(s) moved to the nearest 32nd note or triplet`);

  // Bars: given, or full bars to the last note.
  let measures = spec.measures?.map((m) => ({ ...m }));
  const lastTick = Math.max(0, ...partNotes.flat().map((n) => n.startTick + n.durationTicks));
  if (!measures?.length) {
    measures = [];
    for (let t = 0; t < Math.max(lastTick, 1); t += nominal) measures.push({ startTick: t, lengthTicks: nominal });
  } else {
    let end = measures[measures.length - 1]!.startTick + measures[measures.length - 1]!.lengthTicks;
    while (end < lastTick) { measures.push({ startTick: end, lengthTicks: nominal }); end += nominal; }
  }
  const pickup = measures.length > 1 && measures[0]!.lengthTicks < nominal;

  const harmonyPart = spec.harmonyPart ?? spec.parts[0]?.id;
  const L: string[] = [];
  L.push(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>`);
  L.push(`<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`);
  L.push(`<score-partwise version="4.0">`);
  L.push(`  <work><work-title>${encodeEntities(spec.title)}</work-title></work>`);
  if (spec.subtitle) L.push(`  <movement-title>${encodeEntities(spec.subtitle)}</movement-title>`);
  L.push(`  <identification>`);
  if (spec.composer) L.push(`    <creator type="composer">${encodeEntities(spec.composer)}</creator>`);
  if (spec.arranger) L.push(`    <creator type="arranger">${encodeEntities(spec.arranger)}</creator>`);
  if (spec.rights) L.push(`    <rights>${encodeEntities(spec.rights)}</rights>`);
  L.push(`    <encoding><software>@enkerli/musicxml</software></encoding>`);
  if (spec.source) L.push(`    <source>${encodeEntities(spec.source)}</source>`);
  L.push(`  </identification>`);
  L.push(`  <part-list>`);
  spec.parts.forEach((p, i) => {
    L.push(`    <score-part id="P${i + 1}">`);
    L.push(`      <part-name>${encodeEntities(p.name)}</part-name>`);
    if (p.abbreviation) L.push(`      <part-abbreviation>${encodeEntities(p.abbreviation)}</part-abbreviation>`);
    L.push(`      <score-instrument id="P${i + 1}-I1"><instrument-name>${encodeEntities(p.name)}</instrument-name></score-instrument>`);
    L.push(`      <midi-instrument id="P${i + 1}-I1"><midi-channel>${(i % 15) + 1 + (i >= 9 ? 1 : 0)}</midi-channel>` +
      `<midi-program>${p.midiProgram ?? 1}</midi-program></midi-instrument>`);
    L.push(`    </score-part>`);
  });
  L.push(`  </part-list>`);

  spec.parts.forEach((p, pi) => {
    const t = p.transposition;
    const fifths = writtenFifths(spec.key.fifths, t);
    const raw = spec.key.fifths + (mod(7 * t, 12) > 6 ? mod(7 * t, 12) - 12 : mod(7 * t, 12));
    const flip = raw > 7 ? 1 : raw < -7 ? -1 : 0;       // key wrapped (eight sharps -> four flats): respell a letter over
    const diatonic = diatonicSteps(t) + flip;
    const notes = partNotes[pi]!;
    const written = notes.map((n) => n.pitch + t);
    const voice = t === 0 && (p.midiProgram === undefined || p.midiProgram === 53 || p.midiProgram === 54 || p.midiProgram === 55);
    const clef = p.clef ?? chooseClef(written, voice);
    const showHarmony = p.id === harmonyPart;

    L.push(`  <part id="P${pi + 1}">`);
    measures!.forEach((m, mi) => {
      const number = pickup ? String(mi) : String(mi + 1);
      L.push(`    <measure number="${number}"${pickup && mi === 0 ? ` implicit="yes"` : ""}>`);
      if (mi === 0) {
        L.push(`      <attributes>`);
        L.push(`        <divisions>${tpb}</divisions>`);
        L.push(`        <key><fifths>${fifths}</fifths><mode>${spec.key.mode}</mode></key>`);
        L.push(`        <time><beats>${spec.time.beats}</beats><beat-type>${spec.time.beatType}</beat-type></time>`);
        L.push(`        ${clefXml(clef)}`);
        if (t !== 0) {
          L.push(`        <transpose><diatonic>${-mod(diatonic, 7)}</diatonic><chromatic>${-mod(t, 12)}</chromatic>` +
            (t >= 12 ? `<octave-change>${-Math.floor(t / 12)}</octave-change>` : "") + `</transpose>`);
        }
        L.push(`      </attributes>`);
        if (spec.tempo && pi === 0) {
          L.push(`      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>` +
            `<per-minute>${Math.round(spec.tempo)}</per-minute></metronome></direction-type><sound tempo="${spec.tempo}"/></direction>`);
        }
      }
      const from = m.startTick;
      const to = m.startTick + m.lengthTicks;
      const events = barEvents(notes, from, to);
      const bar = { ...spec.time, lengthTicks: m.lengthTicks };
      // A pickup's beats are counted from the end of the bar, so its notes fall where the beats are.
      const offset = pickup && mi === 0 ? nominal - m.lengthTicks : 0;

      // Chord symbols in this bar, put before the note they start on (offset when they fall inside one).
      const barHarm = showHarmony ? harmonies.filter((h) => h.tick >= from && h.tick < to) : [];
      let hi = 0;
      const accidentals = new Map<string, number>();     // "step+octave" -> alter shown so far in the bar

      if (events.length === 1 && events[0]!.pitch === undefined) {
        while (hi < barHarm.length) {
          const h = barHarm[hi++]!;
          if (h.symbol) L.push(harmonyXml(t ? transposeSymbol(h.symbol, diatonic, t) : h.symbol, h.tick - from));
        }
        L.push(`      <note><rest measure="yes"/><duration>${m.lengthTicks}</duration><voice>1</voice></note>`);
        L.push(`    </measure>`);
        return;
      }

      // The bar's items, in order: chord symbols as XML, notes in two halves so a beam can go between them.
      type Item = { raw: string } | { head: string; tail: string; beat: number; beamable: boolean; level2: boolean };
      const items: Item[] = [];
      const triplets = tri ? tripletBeats(events.flatMap((ev) => [ev.start + offset, ev.end + offset]), beatTicks, tpb) : new Set<number>();
      for (const ev of events) {
        const pieces: Piece[] = splitSpanTuplets(ev.start + offset, ev.end + offset, bar, tpb, triplets);
        let pos = ev.start;
        let sp: Spelled | undefined;
        if (ev.pitch !== undefined) {
          const root = chordAt(harmonies, from + ev.start);
          const concert = root ? spellOverChord(ev.pitch, root, spec.key.fifths) : spellInKey(ev.pitch, spec.key.fifths);
          sp = t ? transposeSpelled(concert, diatonic, t) : concert;
        }
        pieces.forEach((piece, k) => {
          while (hi < barHarm.length && barHarm[hi]!.tick < from + pos + piece.ticks) {
            const h = barHarm[hi++]!;
            if (h.symbol) items.push({ raw: harmonyXml(t ? transposeSymbol(h.symbol, diatonic, t) : h.symbol, Math.max(0, h.tick - from - pos)) });
          }
          const tieStart = sp && (k < pieces.length - 1 || continuesAfter(notes, from + ev.end, to, ev));
          const tieStop = sp && (k > 0 || startedBefore(notes, from + ev.start, from, ev));
          const head: string[] = ["      <note>"];
          if (sp) {
            head.push(`<pitch><step>${sp.step}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ""}<octave>${sp.octave}</octave></pitch>`);
          } else head.push(`<rest/>`);
          head.push(`<duration>${piece.ticks}</duration>`);
          if (tieStop) head.push(`<tie type="stop"/>`);
          if (tieStart) head.push(`<tie type="start"/>`);
          head.push(`<voice>1</voice><type>${piece.type}</type>`);
          for (let d = 0; d < piece.dots; d++) head.push(`<dot/>`);
          if (sp) {
            const key = sp.step + sp.octave;
            const shown = accidentals.get(key) ?? keyAlter(sp.step, fifths);
            if (sp.alter !== shown && !tieStop) head.push(`<accidental>${accidentalName(sp.alter)}</accidental>`);
            accidentals.set(key, sp.alter);
          }
          if (piece.tuplet) head.push(`<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>`);
          const tail: string[] = [];
          const marks = (tieStop ? `<tied type="stop"/>` : "") + (tieStart ? `<tied type="start"/>` : "")
            + (piece.tuplet?.start ? `<tuplet type="start" bracket="yes"/>` : "") + (piece.tuplet?.stop ? `<tuplet type="stop"/>` : "");
          if (marks) tail.push(`<notations>${marks}</notations>`);
          if (sp && k === 0 && ev.lyric) tail.push(`<lyric number="1"><syllabic>single</syllabic><text>${encodeEntities(ev.lyric)}</text></lyric>`);
          tail.push(`</note>`);
          const flagged = piece.type === "eighth" || piece.type === "16th" || piece.type === "32nd";
          items.push({
            head: head.join(""), tail: tail.join(""), beat: Math.floor((pos + offset) / beatTicks),
            beamable: !!sp && flagged, level2: piece.type === "16th" || piece.type === "32nd",
          });
          pos += piece.ticks;
        });
      }
      // Beams: flagged notes next to each other within one beat are joined (a rest or a longer note breaks the group).
      const notesOnly = items.filter((x): x is Extract<Item, { head: string }> => "head" in x);
      const beams = new Map<number, string>();
      for (let a = 0; a < notesOnly.length;) {
        let b = a;
        while (b + 1 < notesOnly.length && notesOnly[a]!.beamable && notesOnly[b + 1]!.beamable && notesOnly[b + 1]!.beat === notesOnly[a]!.beat) b++;
        if (b > a) {
          for (let k = a; k <= b; k++) {
            const one = k === a ? "begin" : k === b ? "end" : "continue";
            let xml = `<beam number="1">${one}</beam>`;
            const n = notesOnly[k]!;
            if (n.level2) {
              const prev2 = k > a && notesOnly[k - 1]!.level2;
              const next2 = k < b && notesOnly[k + 1]!.level2;
              const two = prev2 && next2 ? "continue" : prev2 ? "end" : next2 ? "begin" : k === a ? "forward hook" : "backward hook";
              xml += `<beam number="2">${two}</beam>`;
            }
            beams.set(k, xml);
          }
        }
        a = b + 1;
      }
      let ni = 0;
      for (const it of items) {
        if ("raw" in it) { L.push(it.raw); continue; }
        L.push(it.head + (beams.get(ni) ?? "") + it.tail);
        ni++;
      }
      while (hi < barHarm.length) {
        const h = barHarm[hi++]!;
        if (h.symbol) L.push(harmonyXml(t ? transposeSymbol(h.symbol, diatonic, t) : h.symbol, 0));
      }
      if (mi === measures!.length - 1) L.push(`      <barline location="right"><bar-style>light-heavy</bar-style></barline>`);
      L.push(`    </measure>`);
    });
    L.push(`  </part>`);
  });
  L.push(`</score-partwise>`);
  return { xml: L.join("\n") + "\n", warnings };
}

/** The note goes on past the barline (it is the same note, cut by the bar). */
function continuesAfter(notes: readonly ScoreNote[], evEnd: number, barEnd: number, ev: Event): boolean {
  if (evEnd < barEnd || ev.pitch === undefined) return false;
  return notes.some((n) => n.pitch === ev.pitch && n.startTick < barEnd && n.startTick + n.durationTicks > barEnd);
}

/** The note began in an earlier bar. */
function startedBefore(notes: readonly ScoreNote[], evStart: number, barStart: number, ev: Event): boolean {
  if (evStart > barStart || ev.pitch === undefined) return false;
  return notes.some((n) => n.pitch === ev.pitch && n.startTick < barStart && n.startTick + n.durationTicks > barStart);
}

function accidentalName(alter: number): string {
  return ({ [-2]: "flat-flat", [-1]: "flat", 0: "natural", 1: "sharp", 2: "double-sharp" } as Record<number, string>)[alter] ?? "natural";
}
