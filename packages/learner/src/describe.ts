/**
 * A model, in words: what `inspect` prints. Meant to be read by a musician,
 * not parsed: the step grid shows how often each step sounds, the cells show
 * each learned gesture as rhythm plus the functions it voiced.
 */

import { cellRhythm } from "./cells.js";
import { toneLabel } from "./harmony.js";
import type { LearnerModel } from "./model.js";

const SHADES = " ·░▒▓█";

export function describeModel(m: LearnerModel, opts: { cells?: number } = {}): string {
  const lines: string[] = [];
  const bars = m.cells.reduce((s, c) => s + c.weight, 0);
  lines.push(`${m.id} — ${m.mode}, ${m.meter.numerator}/${m.meter.denominator}, ${m.stepsPerBar} steps a bar (grid ${m.grid})`);
  lines.push(`heard ${bars} bar(s) from ${m.sources.length} source(s); ${m.cells.length} distinct cell(s)`);
  const how = new Map<string, number>();
  for (const s of m.sources) how.set(s.chordSource, (how.get(s.chordSource) ?? 0) + 1);
  lines.push(`chords: ${[...how].map(([k, n]) => `${n} ${k}`).join(", ")}`);
  if (m.mode !== "drums")
    lines.push(`register: ${m.register.low}–${m.register.high}, hand centred on ${m.register.center}${m.register.span ? `, voicings span ${m.register.span} semitones on average` : ""}`);
  // Step density as a shaded strip, one character per step, beats separated.
  const strip = m.steps.map((s, i) => (i && i % m.grid === 0 ? "|" : "") + SHADES[Math.min(5, Math.round(s.onset * 5))]).join("");
  lines.push(`how often each step sounds:  |${strip}|`);
  const loud = m.steps.map((s, i) => (i && i % m.grid === 0 ? "|" : "") + (s.onset ? String(Math.min(9, Math.round(s.velMean / 14))) : " ")).join("");
  lines.push(`how loud (0–9):              |${loud}|`);
  lines.push("");
  const shown = [...m.cells.entries()].sort((a, b) => b[1].weight - a[1].weight).slice(0, opts.cells ?? 8);
  for (const [i, c] of shown) {
    lines.push(`cell ${i} ×${c.weight}  ${cellRhythm(c, m.stepsPerBar)}  (${c.source} bar ${c.bar}${c.chords.length ? `, over ${c.chords.join(" ")}` : ""})`);
    const hits = c.hits.slice(0, 6).map((h) => `${h.step}:${h.tones.map((t) => toneLabel(t.tone)).join("+")}`);
    lines.push(`    ${hits.join("  ")}${c.hits.length > 6 ? "  …" : ""}`);
  }
  if (m.cells.length > shown.length) lines.push(`… and ${m.cells.length - shown.length} more`);
  return lines.join("\n");
}
