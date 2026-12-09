/**
 * Edits by chord (docs/ARRANGING_SPEC.md §4): an arrangement as written, then a person's changes to a
 * few of its notes. Each edit names a part and a note (by where it starts) and what becomes of it: another
 * pitch (a degree of the chord, a step away, a passing note between its neighbours), held over from the
 * note before (a suspension, when that note isn't in this chord), or a rest.
 *
 * Edits are data, kept apart from the arrangement and applied after it (and after roles), so they can be
 * undone one by one, saved with a session, and dropped when the versions are remade. The trace still
 * explains the arrangement as voiced.
 */

import type { ArrangeResult, Frame } from "./arrange.js";
import { degreeOf, lineDirection, spellOver, type SpellKey } from "./labels.js";

const mod12 = (n: number) => ((n % 12) + 12) % 12;

interface Note { pitch: number; startTick: number; durationTicks: number }

export type EditOp = { kind: "pitch"; pitch: number } | { kind: "hold" } | { kind: "rest" };

export interface NoteEdit {
  /** The part's id (Part.id). */
  part: string;
  /** Where the note edited starts, as written. */
  tick: number;
  op: EditOp;
}

/** One part's notes with the edits for it applied, in order. A copy: the notes given are untouched. */
export function editNotes<N extends Note>(notes: readonly N[], edits: readonly NoteEdit[], partId: string): N[] {
  let out = [...notes].sort((a, b) => a.startTick - b.startTick).map((n) => ({ ...n }));
  for (const e of edits) {
    if (e.part !== partId) continue;
    const i = out.findIndex((n) => n.startTick === e.tick);
    if (i < 0) continue; // the note is gone (rested, or held over by an earlier edit)
    const n = out[i]!;
    if (e.op.kind === "pitch") out[i] = { ...n, pitch: e.op.pitch };
    else if (e.op.kind === "rest") out = out.filter((_, k) => k !== i);
    else {
      const prev = out[i - 1];
      if (!prev) continue;
      out[i - 1] = { ...prev, durationTicks: n.startTick + n.durationTicks - prev.startTick };
      out = out.filter((_, k) => k !== i);
    }
  }
  return out;
}

/** An arrangement with edits applied to its parts' notes. With no edits, the arrangement itself. */
export function applyEdits<R extends Pick<ArrangeResult, "parts">>(result: R, edits: readonly NoteEdit[] | undefined): R {
  if (!edits?.length) return result;
  return {
    ...result,
    parts: result.parts.map((p) => (edits.some((e) => e.part === p.part.id) ? { ...p, notes: editNotes(p.notes, edits, p.part.id) } : p)),
  };
}

export interface EditChoice {
  /** For a menu: "3 (E4)", "passing (F4), between E4 and G4", "hold the note before", "rest". */
  label: string;
  op: EditOp;
  /** The degree it would be over the chord, for a pitch. */
  degree?: string;
  /** The note as it is now. */
  current?: boolean;
}


/**
 * What a note could become, over the chord it starts in: each chord tone at its nearest octave, the
 * notes a half and a whole step away, the passing note between its neighbours (when they are a third
 * apart), held over from the note before, or a rest. Sorted high to low, with the note as it is first.
 */
export function editChoices(notes: readonly Note[], index: number, frames: readonly Frame[], opts: { low?: number; high?: number; key?: SpellKey } = {}): EditChoice[] {
  const sorted = [...notes].sort((a, b) => a.startTick - b.startTick);
  const n = notes[index];
  if (!n) return [];
  const k = sorted.indexOf(n);
  const frame = frames.find((f) => n.startTick >= f.start && n.startTick < f.end) ?? frames[frames.length - 1];
  if (!frame) return [];
  const chord = frame.chord;
  const prev = sorted[k - 1], next = sorted[k + 1];
  /** A note named where it would sit in the line: a chromatic note going up takes a sharp, going down a flat. */
  const name = (p: number) => spellOver(p, chord, opts.key, true, lineDirection(prev?.pitch, p, next?.pitch));
  const low = opts.low ?? -Infinity, high = opts.high ?? Infinity;
  const pitches = new Set<number>([n.pitch]);
  const add = (p: number) => { if (p >= low && p <= high) pitches.add(p); };
  for (const pc of chord.pcs) {
    const d = mod12(pc - n.pitch);
    add(n.pitch + (d > 6 ? d - 12 : d));
  }
  for (const s of [-2, -1, 1, 2]) add(n.pitch + s);
  // A third apart, the neighbours leave room for a passing note: the middle of a major third, either
  // step of a minor one (which is the scale's depends on the key, not the chord).
  const passing: number[] = [];
  if (prev && next && prev.startTick + prev.durationTicks >= n.startTick - 1) {
    const gap = next.pitch - prev.pitch, dir = Math.sign(gap);
    const steps = Math.abs(gap) === 4 ? [2] : Math.abs(gap) === 3 ? [1, 2] : [];
    for (const s of steps) {
      const p = prev.pitch + dir * s;
      if (p !== n.pitch && p >= low && p <= high) { passing.push(p); pitches.delete(p); }
    }
  }
  const choices: EditChoice[] = [...pitches].sort((a, b) => b - a).map((p) => {
    const deg = degreeOf(p, chord).degree;
    return { label: `${deg} (${name(p)})${p === n.pitch ? ", as it is" : ""}`, op: { kind: "pitch", pitch: p }, degree: deg, current: p === n.pitch };
  });
  for (const p of passing) {
    const deg = degreeOf(p, chord).degree;
    choices.push({ label: `passing: ${deg} (${name(p)}), between ${spellOver(prev!.pitch, chord, opts.key)} and ${spellOver(next!.pitch, chord, opts.key)}`, op: { kind: "pitch", pitch: p }, degree: deg });
  }
  if (prev && prev.startTick + prev.durationTicks >= n.startTick - 1) {
    const d = degreeOf(prev.pitch, chord);
    choices.push({ label: `hold ${spellOver(prev.pitch, chord, opts.key)} over (${d.degree}${d.chordTone ? "" : ", a suspension"})`, op: { kind: "hold" }, degree: d.degree });
  }
  choices.push({ label: "rest", op: { kind: "rest" } });
  const cur = choices.findIndex((c) => c.current);
  if (cur > 0) choices.unshift(...choices.splice(cur, 1));
  return choices;
}

/** An edit in words, for the undo list: "Tenor 1, bar 3 (G7): B3 → C4 (R)". */
export function editWords(e: NoteEdit, partName: string, before: Note | undefined, frame: Frame | undefined, bar?: number, key?: SpellKey): string {
  const name = (p: number) => spellOver(p, frame?.chord, key);
  const where = `${partName}${bar !== undefined ? `, bar ${bar}` : ""}${frame ? ` (${frame.chord.symbol})` : ""}`;
  const was = before ? name(before.pitch) : "a note";
  if (e.op.kind === "rest") return `${where}: ${was} → rest`;
  if (e.op.kind === "hold") return `${where}: ${was} → the note before, held over`;
  return `${where}: ${was} → ${name(e.op.pitch)}${frame ? ` (${degreeOf(e.op.pitch, frame.chord).degree})` : ""}`;
}

/** Edits as saved with a session, kept only where they are well formed. */
export function sanitizeEdits(x: unknown): NoteEdit[] {
  if (!Array.isArray(x)) return [];
  return x.filter((e): e is NoteEdit => {
    if (!e || typeof e !== "object") return false;
    const { part, tick, op } = e as NoteEdit;
    if (typeof part !== "string" || !Number.isFinite(tick) || !op || typeof op !== "object") return false;
    return op.kind === "rest" || op.kind === "hold" || (op.kind === "pitch" && Number.isInteger(op.pitch) && op.pitch >= 0 && op.pitch <= 127);
  }).map((e) => ({ part: e.part, tick: e.tick, op: e.op.kind === "pitch" ? { kind: "pitch", pitch: e.op.pitch } : { kind: e.op.kind } }));
}
