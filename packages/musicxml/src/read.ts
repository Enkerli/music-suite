/**
 * A lead sheet from MusicXML: the melody (one voice of the first part, tied
 * notes joined), its chord symbols at their exact positions, and the bars
 * (a pickup bar kept as it is). Ticks are per quarter note.
 *
 * Repeats are played out, as a performer would: |: ... :| twice (or as many
 * times as the barline says), first and second endings in turn. Da capo,
 * dal segno and coda jumps are not followed (none of the songs used so far
 * has them); a file that has them is read straight through, with a warning.
 */

import { child, children, numberOf, parseXml, textOf, type XmlElement } from "./xml.js";
import { harmonySymbol } from "./harmony.js";

export interface LeadsheetNote { pitch: number; startTick: number; durationTicks: number }
export interface LeadsheetHarmony { tick: number; symbol: string | null }
export interface Measure { number: string; startTick: number; lengthTicks: number }

export interface Leadsheet {
  title: string;
  composer?: string;
  ticksPerBeat: number;
  key: { fifths: number; mode: "major" | "minor" };
  time: { beats: number; beatType: number };
  /** Quarter notes per minute, when the file says. */
  tempo?: number;
  measures: Measure[];
  /** The first bar is shorter than the time signature's (a pickup). */
  pickup: boolean;
  notes: LeadsheetNote[];
  /** In order; a null symbol is "no chord". */
  harmonies: LeadsheetHarmony[];
  /** What the reader set aside or could not follow, in words. */
  warnings: string[];
}

/** The order the bars are played in: repeats and their endings played out. */
export function playOrder(measures: readonly XmlElement[]): number[] {
  const endings: (number[] | undefined)[] = [];
  let current: number[] | undefined;
  measures.forEach((m, i) => {
    for (const b of children(m, "barline")) {
      const e = child(b, "ending");
      if (e?.attrs["type"] === "start") current = (e.attrs["number"] ?? "1").split(/[ ,]+/).filter(Boolean).map(Number);
    }
    endings[i] = current;
    for (const b of children(m, "barline")) {
      const e = child(b, "ending");
      if (e && e.attrs["type"] !== "start") current = undefined;
    }
  });
  const order: number[] = [];
  let start = 0;
  let pass = 1;
  let i = 0;
  while (i < measures.length && order.length < 10000) {
    const m = measures[i]!;
    const bars = children(m, "barline");
    if (bars.some((b) => child(b, "repeat")?.attrs["direction"] === "forward") && i !== start) { start = i; pass = 1; }
    const e = endings[i];
    if (e && !e.includes(pass)) { i++; continue; }
    order.push(i);
    const back = bars.map((b) => child(b, "repeat")).find((r) => r?.attrs["direction"] === "backward");
    if (back) {
      const times = Number(back.attrs["times"] ?? 2);
      if (pass < times) { pass++; i = start; continue; }
      pass = 1;
      start = i + 1;
    }
    i++;
  }
  return order;
}

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function pitchOf(note: XmlElement): number | undefined {
  const p = child(note, "pitch");
  if (!p) return undefined;
  const step = textOf(p, "step");
  const octave = numberOf(p, "octave");
  if (!step || octave === undefined || STEP_PC[step] === undefined) return undefined;
  return (octave + 1) * 12 + STEP_PC[step]! + Math.round(numberOf(p, "alter") ?? 0);
}

function hasTie(note: XmlElement, type: "start" | "stop"): boolean {
  if (children(note, "tie").some((t) => t.attrs["type"] === type)) return true;
  return children(child(note, "notations"), "tied").some((t) => t.attrs["type"] === type);
}

export interface Beat { ticks: number; division: 2 | 3 }

/** One beat: the quarter, half or eighth the time signature counts, split in two; a dotted one in 6/8, 9/8, 12/8, split in three. */
export function beatOf(time: { beats: number; beatType: number } | undefined, tpb: number): Beat {
  const t = time ?? { beats: 4, beatType: 4 };
  const unit = (4 * tpb) / t.beatType;
  return t.beatType >= 8 && t.beats > 3 && t.beats % 3 === 0 ? { ticks: unit * 3, division: 3 } : { ticks: unit, division: 2 };
}

/**
 * Chord symbols written one after another before a note, none with an <offset>
 * (OpenEWLD's way of writing a change on a long note): spread evenly over the
 * note, each moved to the nearest beat. Ebmaj7 then Cm7 on a 2/2 whole note fall
 * a half note apart. When the note holds fewer beats than symbols, they go on the
 * nearest half beat (or finer), and a warning says so. A symbol written twice in
 * a row is one symbol.
 */
export function spreadHarmonies(
  symbols: readonly (string | null)[], start: number, span: number, measureStart: number, beat: Beat, tpb: number,
): { harmonies: LeadsheetHarmony[]; warning?: string } {
  const syms = symbols.filter((s, k) => k === 0 || s !== symbols[k - 1]);
  const n = syms.length;
  if (n === 1 || span <= 0) return { harmonies: syms.map((symbol) => ({ tick: start, symbol })) };
  const ideal = (k: number) => start + (k * span) / n;
  // Finer and finer grids, from the beat down: the first with room for every symbol.
  let grid = beat.ticks;
  let first = true;
  while (grid >= 1) {
    const points: number[] = [];
    for (let g = measureStart + Math.floor((start - measureStart) / grid + 1) * grid; g < start + span; g += grid) points.push(Math.round(g));
    if (points.length >= n - 1) {
      const ticks = [start];
      let from = 0;
      for (let k = 1; k < n; k++) {
        const last = points.length - (n - k);   // leave a point for each symbol still to come
        let best = from;
        for (let j = from; j <= last; j++) if (Math.abs(points[j]! - ideal(k)) < Math.abs(points[best]! - ideal(k))) best = j;
        ticks.push(points[best]!);
        from = best + 1;
      }
      const harmonies = syms.map((symbol, k) => ({ tick: ticks[k]!, symbol }));
      if (first) return { harmonies };
      const names = syms.map((s) => s ?? "N.C.").join(", ");
      return { harmonies, warning: `${n} chord symbols on one note at beat ${start / tpb} (${names}), more than its beats: spread over it, off the beat` };
    }
    grid = first ? grid / beat.division : grid / 2;
    first = false;
  }
  return { harmonies: syms.map((symbol, k) => ({ tick: Math.round(ideal(k)), symbol })) };
}

function scoreRoot(xml: string): XmlElement {
  const root = parseXml(xml);
  if (root.name === "score-timewise") throw new Error("musicxml: score-timewise is not read (convert to partwise)");
  if (root.name !== "score-partwise") throw new Error(`musicxml: <${root.name}> is not a MusicXML score`);
  if (!child(root, "part")) throw new Error("musicxml: no part");
  return root;
}

/**
 * The lead sheet: the first part (or the one at `part`, counting from 0).
 * Its chords are its own; when it has none, those of the first part that has
 * some (a score's chord symbols sit over one staff, not always this one).
 */
export function readLeadsheet(xml: string, opts: { ticksPerBeat?: number; part?: number } = {}): Leadsheet {
  const root = scoreRoot(xml);
  const parts = children(root, "part");
  const part = parts[opts.part ?? 0];
  if (!part) throw new Error(`musicxml: no part ${opts.part}`);
  const tpb = opts.ticksPerBeat ?? 480;
  const sheet = readPart(root, part, tpb);
  if (sheet.harmonies.some((h) => h.symbol)) return sheet;
  // The part with the most chord symbols: an arrangement may have a stray one or two
  // over a horn line, and the full set under the piano.
  let best: { id: string; harmonies: LeadsheetHarmony[]; count: number } | undefined;
  for (const other of parts) {
    if (other === part) continue;
    const o = readPart(root, other, tpb);
    const count = o.harmonies.filter((h) => h.symbol).length;
    if (count > (best?.count ?? 0)) best = { id: other.attrs["id"] ?? "?", harmonies: o.harmonies, count };
  }
  if (best) {
    sheet.harmonies = best.harmonies;
    sheet.warnings.push(`the chord symbols are over another part (${best.id}); read from there`);
  }
  return sheet;
}

/** Every part of a score, each read as a line (its first voice) with the score's bars: a chorale's four voices. */
export function readScoreParts(xml: string, opts: { ticksPerBeat?: number } = {}): { id: string; name: string; line: Leadsheet }[] {
  const root = scoreRoot(xml);
  const names = new Map(children(child(root, "part-list"), "score-part").map((sp) => [sp.attrs["id"] ?? "", textOf(sp, "part-name") ?? ""]));
  return children(root, "part").map((p) => {
    const id = p.attrs["id"] ?? "";
    return { id, name: (names.get(id) ?? id).trim(), line: readPart(root, p, opts.ticksPerBeat ?? 480) };
  });
}

function readPart(root: XmlElement, part: XmlElement, tpb: number): Leadsheet {
  const title = (textOf(root, "work/work-title") || textOf(root, "movement-title") || "").replace(/\s+/g, " ").trim();
  const composer = children(child(root, "identification"), "creator").find((c) => c.attrs["type"] === "composer")?.text;

  let divisions = 1;
  let key: Leadsheet["key"] | undefined;
  let time: Leadsheet["time"] | undefined;
  let tempo: number | undefined;
  let voice: string | undefined;
  const measures: Measure[] = [];
  const notes: LeadsheetNote[] = [];
  const harmonies: LeadsheetHarmony[] = [];
  const warnings: string[] = [];
  let measureStart = 0;             // ticks
  const all = children(part, "measure");
  const order = playOrder(all);
  const jumps = all.some((m) => children(m, "direction").concat(children(m, "sound")).some((d) => {
    const s = d.name === "sound" ? d : child(d, "sound");
    return !!s && ["dacapo", "dalsegno", "tocoda"].some((a) => a in s.attrs);
  }));
  if (jumps) warnings.push("the score has da capo, dal segno or coda jumps; it was read straight through");

  const ticks = (div: number) => Math.round((div * tpb) / divisions);

  for (const m of order.map((k) => all[k]!)) {
    let cursor = 0;                 // divisions within the measure
    let longest = 0;
    // Chord symbols written with no <offset>, waiting for the note they sit on.
    const pending: (string | null)[] = [];
    const settle = (at: number, span: number) => {
      if (!pending.length) return;
      const start = measureStart + ticks(at);
      const placed = spreadHarmonies(pending, start, ticks(at + span) - ticks(at), measureStart, beatOf(time, tpb), tpb);
      harmonies.push(...placed.harmonies);
      if (placed.warning) warnings.push(placed.warning);
      pending.length = 0;
    };
    for (const el of m.children) {
      switch (el.name) {
        case "attributes": {
          divisions = numberOf(el, "divisions") ?? divisions;
          const k = child(el, "key");
          if (k && !key) {
            const mode = textOf(k, "mode") === "minor" ? "minor" : "major";
            key = { fifths: numberOf(k, "fifths") ?? 0, mode };
          }
          const t = child(el, "time");
          if (t && !time) time = { beats: numberOf(t, "beats") ?? 4, beatType: numberOf(t, "beat-type") ?? 4 };
          break;
        }
        case "harmony": {
          const offset = numberOf(el, "offset");
          if (offset !== undefined) harmonies.push({ tick: measureStart + ticks(cursor + offset), symbol: harmonySymbol(el) });
          else pending.push(harmonySymbol(el));
          break;
        }
        case "direction": {
          const s = child(el, "sound");
          if (tempo === undefined && s?.attrs["tempo"]) tempo = Number(s.attrs["tempo"]);
          break;
        }
        case "sound": {
          if (tempo === undefined && el.attrs["tempo"]) tempo = Number(el.attrs["tempo"]);
          break;
        }
        case "backup": settle(cursor, 0); cursor -= numberOf(el, "duration") ?? 0; break;
        case "forward": {
          const d = numberOf(el, "duration") ?? 0;
          settle(cursor, d);
          cursor += d;
          longest = Math.max(longest, cursor);
          break;
        }
        case "note": {
          if (child(el, "grace")) break;
          const dur = numberOf(el, "duration") ?? 0;
          if (child(el, "chord")) break;    // (a lead sheet has one voice; chord notes would sit on the melody)
          settle(cursor, dur);
          const v = textOf(el, "voice") ?? "1";
          voice ??= v;
          const pitch = pitchOf(el);
          if (v === voice && pitch !== undefined && !child(el, "rest")) {
            const start = measureStart + ticks(cursor);
            const len = ticks(cursor + dur) - ticks(cursor);
            const prev = notes[notes.length - 1];
            if (hasTie(el, "stop") && prev && prev.pitch === pitch && prev.startTick + prev.durationTicks === start) {
              prev.durationTicks += len;
            } else if (len > 0) notes.push({ pitch, startTick: start, durationTicks: len });
          }
          cursor += dur;
          longest = Math.max(longest, cursor);
          break;
        }
      }
    }
    settle(cursor, Math.max(0, longest - cursor));
    const t = time ?? { beats: 4, beatType: 4 };
    const nominal = Math.round((t.beats * 4 * tpb) / t.beatType);
    // A bar's length is what it holds; an empty bar (rests not written) is a full one.
    const length = longest > 0 ? ticks(longest) : nominal;
    measures.push({ number: m.attrs["number"] ?? String(measures.length + 1), startTick: measureStart, lengthTicks: length });
    measureStart += length;
  }

  const t = time ?? { beats: 4, beatType: 4 };
  const nominal = Math.round((t.beats * 4 * tpb) / t.beatType);
  const pickup = measures.length > 1 && measures[0]!.lengthTicks < nominal;
  harmonies.sort((a, b) => a.tick - b.tick);
  // Two symbols at one position that spreading could not part (an <offset> landing on
  // another, or symbols with no note to sit on): the first is kept; a plain copy goes quietly.
  const kept = harmonies.filter((h, k) => {
    const prev = harmonies[k - 1];
    if (prev && prev.tick === h.tick) {
      if (prev.symbol !== h.symbol) warnings.push(`two chord symbols at beat ${h.tick / tpb} (${prev.symbol ?? "N.C."}, ${h.symbol ?? "N.C."}): kept the first`);
      return false;
    }
    return true;
  });
  return {
    title, ...(composer && { composer }), ticksPerBeat: tpb,
    key: key ?? { fifths: 0, mode: "major" }, time: t, ...(tempo !== undefined && Number.isFinite(tempo) && { tempo }),
    measures, pickup, notes, harmonies: kept, warnings,
  };
}
