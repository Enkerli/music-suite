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

function scoreRoot(xml: string): XmlElement {
  const root = parseXml(xml);
  if (root.name === "score-timewise") throw new Error("musicxml: score-timewise is not read (convert to partwise)");
  if (root.name !== "score-partwise") throw new Error(`musicxml: <${root.name}> is not a MusicXML score`);
  if (!child(root, "part")) throw new Error("musicxml: no part");
  return root;
}

/** The lead sheet: the first part (or the one at `part`, counting from 0). */
export function readLeadsheet(xml: string, opts: { ticksPerBeat?: number; part?: number } = {}): Leadsheet {
  const root = scoreRoot(xml);
  const part = children(root, "part")[opts.part ?? 0];
  if (!part) throw new Error(`musicxml: no part ${opts.part}`);
  return readPart(root, part, opts.ticksPerBeat ?? 480);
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
          harmonies.push({ tick: measureStart + ticks(cursor + (numberOf(el, "offset") ?? 0)), symbol: harmonySymbol(el) });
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
        case "backup": cursor -= numberOf(el, "duration") ?? 0; break;
        case "forward": cursor += numberOf(el, "duration") ?? 0; longest = Math.max(longest, cursor); break;
        case "note": {
          if (child(el, "grace")) break;
          const dur = numberOf(el, "duration") ?? 0;
          if (child(el, "chord")) break;    // (a lead sheet has one voice; chord notes would sit on the melody)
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
  // Two symbols at one position (a stray copy in the source, usually): the first is kept.
  const kept = harmonies.filter((h, k) => {
    const prev = harmonies[k - 1];
    if (prev && prev.tick === h.tick) {
      warnings.push(`two chord symbols at beat ${h.tick / tpb} (${prev.symbol ?? "N.C."}, ${h.symbol ?? "N.C."}): kept the first`);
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
