/**
 * Voice leading at each chord change: what every part does from its last note in one chord to its first
 * in the next, named as an arranger would (docs/ARRANGING_SPEC.md §4). Common tones, steps and leaps;
 * the moves arrangers learn first (a seventh falling to the next chord's third, the leading tone rising
 * to the root, a third held into a seventh); and the warnings (parallel fifths or octaves, crossings).
 *
 * It reads the notes as heard (after roles and edits), not the trace: one move per part per change.
 */

import type { Frame } from "./arrange.js";
import { degreeOf } from "./labels.js";

const mod12 = (n: number) => ((n % 12) + 12) % 12;

interface Note { pitch: number; startTick: number; durationTicks: number }
export interface VLPart { name: string; notes: readonly Note[] }

export type MoveKind = "held" | "common" | "step" | "leap";

export interface VoiceMove {
  /** The part's index (top to bottom, as given). */
  part: number;
  name: string;
  /** end: where the note before the change stops (past the change when held). */
  from: { pitch: number; tick: number; end: number; degree: string };
  to: { pitch: number; tick: number; degree: string };
  /** Semitones, signed (up is positive). */
  semis: number;
  /** held: the same note sounds across the change; common: the same pitch struck again. */
  kind: MoveKind;
  /** A named move, when it is one: "seventh-resolves", "seventh-falls", "leading-tone", "third-to-seventh", "seventh-to-third". */
  tag?: string;
}

export interface VLWarning { kind: "parallel-fifths" | "parallel-octaves" | "crossing"; parts: [number, number] }

export interface ChordChange {
  /** Where the next chord starts. */
  tick: number;
  from: string;
  to: string;
  moves: VoiceMove[];
  warnings: VLWarning[];
}

/** Every chord change of an arrangement, with each sounding part's move across it. */
export function voiceLeading(parts: readonly VLPart[], frames: readonly Frame[]): ChordChange[] {
  const out: ChordChange[] = [];
  const sorted = parts.map((p) => ({ name: p.name, notes: [...p.notes].sort((a, b) => a.startTick - b.startTick) }));
  for (let k = 1; k < frames.length; k++) {
    const prev = frames[k - 1]!, next = frames[k]!;
    if (prev.chord.symbol === next.chord.symbol) continue;
    const b = next.start;
    const moves: VoiceMove[] = [];
    sorted.forEach((p, pi) => {
      let before: Note | undefined;
      for (const n of p.notes) if (n.startTick < b) before = n; else break;
      if (!before || before.startTick + before.durationTicks <= prev.start) return; // resting through the chord before
      const held = before.startTick + before.durationTicks > b;
      const after = held ? before : p.notes.find((n) => n.startTick >= b && n.startTick < next.end);
      if (!after) return; // resting at the change
      const semis = after.pitch - before.pitch;
      const kind: MoveKind = held ? "held" : semis === 0 ? "common" : Math.abs(semis) <= 2 ? "step" : "leap";
      const fd = degreeOf(before.pitch, prev.chord).degree, td = degreeOf(after.pitch, next.chord).degree;
      const m: VoiceMove = {
        part: pi, name: p.name,
        from: { pitch: before.pitch, tick: before.startTick, end: before.startTick + before.durationTicks, degree: fd },
        to: { pitch: after.pitch, tick: held ? b : after.startTick, degree: td },
        semis, kind,
      };
      const tag = tagOf(m, prev);
      if (tag) m.tag = tag;
      moves.push(m);
    });
    out.push({ tick: b, from: prev.chord.symbol, to: next.chord.symbol, moves, warnings: warningsOf(moves) });
  }
  return out;
}

const SEVENTHS = new Set(["♭7", "7"]);
const THIRDS = new Set(["3", "♭3"]);

function tagOf(m: VoiceMove, prev: Frame): string | undefined {
  const { semis, kind } = m, fd = m.from.degree, td = m.to.degree;
  if (SEVENTHS.has(fd) && (semis === -1 || semis === -2)) return THIRDS.has(td) ? "seventh-resolves" : "seventh-falls";
  const ivs = prev.chord.pcs.map((pc) => mod12(pc - prev.chord.rootPc));
  const dominant = ivs.includes(4) && ivs.includes(10);
  if (dominant && fd === "3" && semis === 1 && td === "R") return "leading-tone";
  if ((kind === "held" || kind === "common") && THIRDS.has(fd) && SEVENTHS.has(td)) return "third-to-seventh";
  if ((kind === "held" || kind === "common") && SEVENTHS.has(fd) && THIRDS.has(td)) return "seventh-to-third";
  return undefined;
}

function warningsOf(moves: readonly VoiceMove[]): VLWarning[] {
  const w: VLWarning[] = [];
  for (let i = 0; i < moves.length; i++)
    for (let j = i + 1; j < moves.length; j++) {
      const a = moves[i]!, c = moves[j]!;
      const moving = a.semis !== 0 && c.semis !== 0 && Math.sign(a.semis) === Math.sign(c.semis);
      const ib = mod12(a.from.pitch - c.from.pitch), ia = mod12(a.to.pitch - c.to.pitch);
      if (moving && ib === ia && (ib === 7 || ib === 0) && a.from.pitch !== c.from.pitch)
        w.push({ kind: ib === 7 ? "parallel-fifths" : "parallel-octaves", parts: [a.part, c.part] });
      if (a.from.pitch >= c.from.pitch && a.to.pitch < c.to.pitch) w.push({ kind: "crossing", parts: [a.part, c.part] });
    }
  return w;
}

const TAG_WORDS: Record<string, string> = {
  "seventh-resolves": "the 7th resolves to the 3rd",
  "seventh-falls": "the 7th falls by step",
  "leading-tone": "the leading tone rises to the root",
  "third-to-seventh": "the 3rd stays and becomes the 7th",
  "seventh-to-third": "the 7th stays and becomes the 3rd",
};
const TAG_SHORT: Record<string, string> = {
  "seventh-resolves": "7→3", "seventh-falls": "7↓", "leading-tone": "LT", "third-to-seventh": "3=7", "seventh-to-third": "7=3",
};

/** A move in a few characters, for the grid: "CT", "↑2", "↓5", or a named move ("7→3"). */
export function moveShort(m: VoiceMove): string {
  if (m.tag) return TAG_SHORT[m.tag]!;
  if (m.kind === "held" || m.kind === "common") return "CT";
  return `${m.semis > 0 ? "↑" : "↓"}${Math.abs(m.semis)}`;
}

/** A move in words: "Tenor 1 holds its note (R → 5)", "Alto 2 steps down a half step (♭7 → 3): the 7th resolves to the 3rd". */
export function moveWords(m: VoiceMove): string {
  const size = (s: number) => ({ 1: "a half step", 2: "a whole step" } as Record<number, string>)[Math.abs(s)] ?? `${Math.abs(s)} semitones`;
  const what = m.kind === "held" ? "holds its note" : m.kind === "common" ? "repeats its note"
    : m.kind === "step" ? `steps ${m.semis > 0 ? "up" : "down"} ${size(m.semis)}` : `leaps ${m.semis > 0 ? "up" : "down"} ${size(m.semis)}`;
  return `${m.name} ${what} (${m.from.degree} → ${m.to.degree})${m.tag ? `: ${TAG_WORDS[m.tag]}` : ""}`;
}

const WARN_WORDS: Record<VLWarning["kind"], string> = {
  "parallel-fifths": "parallel fifths", "parallel-octaves": "parallel octaves", crossing: "crossing",
};

/** A chord change in words, one line: its named moves and warnings first, then how many parts hold or step. */
export function changeWords(c: ChordChange, names: readonly string[]): string {
  const named = c.moves.filter((m) => m.tag).map(moveWords);
  const held = c.moves.filter((m) => m.kind === "held" || m.kind === "common").length;
  const steps = c.moves.filter((m) => m.kind === "step").length;
  const leaps = c.moves.filter((m) => m.kind === "leap").length;
  const counts = [held && `${held} common tone${held > 1 ? "s" : ""}`, steps && `${steps} by step`, leaps && `${leaps} leap${leaps > 1 ? "s" : ""}`].filter(Boolean).join(", ");
  const warns = c.warnings.map((w) => `${WARN_WORDS[w.kind]} (${names[w.parts[0]]}, ${names[w.parts[1]]})`);
  return [`${c.from} → ${c.to}: ${counts || "no part moves across it"}`, ...named, ...warns].join("; ");
}

/** The counts in words: "12 chord changes: 20 common tones, 31 by step, 9 leaps; 7 named moves; 1 parallel fifth or octave". */
export function voiceLeadingSummaryWords(s: ReturnType<typeof voiceLeadingSummary>): string {
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  const parts = [`${n(s.common, "common tone")}, ${s.step} by step, ${n(s.leap, "leap")}`];
  if (s.named) parts.push(n(s.named, "named move"));
  if (s.parallels) parts.push(`${n(s.parallels, "parallel fifth or octave", "parallel fifths or octaves")}`);
  if (s.crossings) parts.push(n(s.crossings, "crossing"));
  return `${n(s.changes, "chord change")}: ${parts.join("; ")}`;
}

/** The whole arrangement's voice leading, counted: for a line under the grid. */
export function voiceLeadingSummary(changes: readonly ChordChange[]) {
  let common = 0, step = 0, leap = 0, named = 0, parallels = 0, crossings = 0;
  for (const c of changes) {
    for (const m of c.moves) {
      if (m.kind === "held" || m.kind === "common") common++; else if (m.kind === "step") step++; else leap++;
      if (m.tag) named++;
    }
    for (const w of c.warnings) if (w.kind === "crossing") crossings++; else parallels++;
  }
  let semis = 0, moves = 0;
  for (const c of changes) for (const m of c.moves) { semis += Math.abs(m.semis); moves++; }
  return { changes: changes.length, common, step, leap, named, parallels, crossings, meanSemis: moves ? semis / moves : 0 };
}

/**
 * How smooth a version's lines are, from its chord changes: the mean semitones a part moves across a change
 * (0 when every part holds; the "taxicab" distance per part, docs/CONSORT_DESIGN_BRIEF.md §2). With the
 * leaps and crossings counted, for a line under a version: "smooth: 1.4 semitones a move, 3 leaps, 1 crossing".
 */
export function smoothnessWords(changes: readonly ChordChange[], { crossingsAreStyle = false } = {}): string {
  const s = voiceLeadingSummary(changes);
  const bits = [`${s.meanSemis.toFixed(1)} semitones a move`, `${s.leap} leap${s.leap === 1 ? "" : "s"}`];
  if (s.crossings) bits.push(`${s.crossings} crossing${s.crossings === 1 ? "" : "s"}${crossingsAreStyle ? " (the style's)" : ""}`);
  if (s.parallels) bits.push(`${s.parallels} parallel fifth${s.parallels === 1 ? "" : "s"} or octave${s.parallels === 1 ? "" : "s"}`);
  return `${s.meanSemis <= 1.5 ? "smooth" : s.meanSemis <= 3 ? "moving" : "leaping"}: ${bits.join(", ")}`;
}
