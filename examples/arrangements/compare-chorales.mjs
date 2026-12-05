#!/usr/bin/env node
/**
 * The arranger's choir against Bach's: voice-leading measures on four-part
 * textures, so two settings of one melody can be compared without asking
 * whether they are the same notes.
 *
 *   node examples/arrangements/compare-chorales.mjs <hymn lead sheet> <bach chorale files…>
 *
 * The chorale files are four-part MusicXML scores (soprano, alto, tenor, bass,
 * found by part name). music21's corpus has Bach's harmonizations of the
 * Passion Chorale ("Herzlich tut mich verlangen" / "O Haupt voll Blut und
 * Wunden"): BWV 135.6, 153.5, 161.6, 244.15, 244.17, 244.44, 244.54, 244.62,
 * 248.5, 270, 271. They are not in this repository; fetch them from there.
 *
 * Three kinds of rows come out:
 *  - **bach**: each of Bach's settings, measured as it is;
 *  - **arranger, lead sheet**: the arranger's SATB from the hymn lead sheet (its chord symbols);
 *  - **arranger, Bach's chords**: the arranger given Bach's soprano and, beat by beat, the chord
 *    Bach's four voices sound, so the question is only how it voices them. These rows also say how
 *    often its bass, and its whole chord, are Bach's.
 *
 * No file is written; the tables go to stdout (Markdown), and --json prints the numbers.
 */

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { inflateRawSync } from "node:zlib";
import { isZip, unzipMxl, readLeadsheet, readScoreParts } from "@enkerli/musicxml";
import { arrange, framesFromChordTimes, SECTIONS } from "@enkerli/arrange";
import { detectChord } from "@enkerli/theory";

const TPB = 480;
const args = process.argv.slice(2);
const json = args.includes("--json");
const files = args.filter((a) => !a.startsWith("--"));
if (files.length < 2) {
  console.error("usage: compare-chorales.mjs <hymn lead sheet (.mxl/.musicxml)> <bach chorales (.mxl/.musicxml)…> [--json]");
  process.exit(1);
}

const xmlOf = (f) => {
  const b = new Uint8Array(readFileSync(f));
  return isZip(b) ? unzipMxl(b, (d) => new Uint8Array(inflateRawSync(d))) : new TextDecoder().decode(b);
};

// ─── Four lines → slices ────────────────────────────────────────────────────

/** The pitch each line sounds at each moment any line moves (null: resting). */
function slices(lines) {
  const times = [...new Set(lines.flatMap((l) => l.map((n) => n.startTick)))].sort((a, b) => a - b);
  const at = (line, t) => line.find((n) => n.startTick <= t && t < n.startTick + n.durationTicks)?.pitch ?? null;
  return times.map((t) => ({ t, p: lines.map((l) => at(l, t)) }));
}

const SATB = ["soprano", "alto", "tenor", "bass"];
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

/** Measures of one four-part texture: lines are [S, A, T, B], each a list of notes. */
function measure(lines, beat = TPB) {
  const sl = slices(lines).filter((s) => s.p.every((x) => x !== null));
  const end = Math.max(...lines.flat().map((n) => n.startTick + n.durationTicks));
  const start = Math.min(...lines.flat().map((n) => n.startTick));
  const beats = (end - start) / beat;
  const m = { slices: sl.length };

  // Per voice: notes per beat, mean leap, steps, leaps of a fourth or more, mean pitch.
  lines.forEach((line, v) => {
    const iv = line.slice(1).map((n, i) => Math.abs(n.pitch - line[i].pitch));
    m[`${SATB[v]}.notesPerBeat`] = line.length / beats;
    m[`${SATB[v]}.meanMove`] = iv.reduce((a, b) => a + b, 0) / Math.max(1, iv.length);
    m[`${SATB[v]}.steps`] = iv.filter((x) => x > 0 && x <= 2).length / Math.max(1, iv.length);
    m[`${SATB[v]}.leaps`] = iv.filter((x) => x >= 5).length / Math.max(1, iv.length);
    m[`${SATB[v]}.repeats`] = iv.filter((x) => x === 0).length / Math.max(1, iv.length);
    m[`${SATB[v]}.mean`] = line.reduce((a, n) => a + n.pitch, 0) / line.length;
  });

  // Between slices: parallel fifths and octaves (both voices move, same direction, perfect interval kept),
  // and the outer voices' motion.
  let par5 = 0, par8 = 0, contrary = 0, similar = 0, oblique = 0, parallel = 0, moves = 0;
  for (let i = 1; i < sl.length; i++) {
    const a = sl[i - 1].p, b = sl[i].p;
    for (const [x, y] of PAIRS) {
      const dx = b[x] - a[x], dy = b[y] - a[y];
      if (!dx || !dy || Math.sign(dx) !== Math.sign(dy)) continue;
      const i1 = ((a[x] - a[y]) % 12 + 12) % 12, i2 = ((b[x] - b[y]) % 12 + 12) % 12;
      if (i1 === 7 && i2 === 7) par5++;
      if (i1 === 0 && i2 === 0) par8++;
    }
    const ds = b[0] - a[0], db = b[3] - a[3];
    if (!ds && !db) continue;
    moves++;
    if (!ds || !db) oblique++;
    else if (Math.sign(ds) !== Math.sign(db)) contrary++;
    else if (ds === db) parallel++;
    else similar++;
  }
  m.parallelFifths = par5;
  m.parallelOctaves = par8;
  m.outerContrary = contrary / Math.max(1, moves);
  m.outerSimilar = (similar + parallel) / Math.max(1, moves);
  m.outerOblique = oblique / Math.max(1, moves);
  // Spacing and order: more than an octave between neighbours (S-A, A-T); a lower voice above a higher one.
  m.wideSpacing = sl.filter((s) => s.p[0] - s.p[1] > 12 || s.p[1] - s.p[2] > 12).length / Math.max(1, sl.length);
  m.crossings = sl.filter((s) => s.p[0] < s.p[1] || s.p[1] < s.p[2] || s.p[2] < s.p[3]).length / Math.max(1, sl.length);
  // On the beats: how many distinct pitch classes sound (a full triad is 3).
  const onBeats = sl.filter((s) => (s.t - start) % beat === 0);
  m.pcsOnBeat = onBeats.reduce((a, s) => a + new Set(s.p.map((x) => x % 12)).size, 0) / Math.max(1, onBeats.length);
  return m;
}

// ─── Bach's chords, beat by beat ────────────────────────────────────────────

/** The chord Bach's voices sound at each beat (passing notes between beats left out). */
function bachFrames(lines, beat = TPB) {
  const start = Math.min(...lines.flat().map((n) => n.startTick));
  const end = Math.max(...lines.flat().map((n) => n.startTick + n.durationTicks));
  const harmonies = [];
  for (let t = start; t < end; t += beat) {
    const sounding = lines.map((l) => l.find((n) => n.startTick <= t && t < n.startTick + n.durationTicks)?.pitch).filter((x) => x !== undefined);
    const c = detectChord(sounding);
    if (!c) continue;
    harmonies.push({ tick: t, chord: { symbol: c.symbol, rootPc: c.root, pcs: c.templatePcs }, bass: Math.min(...sounding) % 12, pcs: new Set(sounding.map((x) => x % 12)) });
  }
  // Frames as framesFromChordTimes makes them, from chords already known.
  const frames = [];
  for (const h of harmonies) {
    const prev = frames[frames.length - 1];
    if (prev && prev.chord.symbol === h.chord.symbol) continue;
    if (prev) prev.end = h.tick;
    frames.push({ start: frames.length ? h.tick : 0, end, chord: h.chord });
  }
  return { frames, harmonies };
}

/** How often, on Bach's beats, the arranger's bass is Bach's bass, and its four voices sound Bach's pitch classes. */
function agreement(bach, lines) {
  let bass = 0, all = 0, n = 0;
  for (const h of bach.harmonies) {
    const sounding = lines.map((l) => l.find((x) => x.startTick <= h.tick && h.tick < x.startTick + x.durationTicks)?.pitch).filter((x) => x !== undefined);
    if (sounding.length < 4) continue;
    n++;
    if (Math.min(...sounding) % 12 === h.bass) bass++;
    const pcs = new Set(sounding.map((x) => x % 12));
    if (pcs.size === h.pcs.size && [...pcs].every((x) => h.pcs.has(x))) all++;
  }
  return { sameBass: bass / Math.max(1, n), samePcs: all / Math.max(1, n), beats: n };
}

// ─── Run ────────────────────────────────────────────────────────────────────

const rows = [];
const satbOf = (r) => SATB.map((id) => r.parts.find((p) => p.part.id === id).notes);

// The lead sheet: the arranger with the hymn's own chord symbols.
{
  const ls = readLeadsheet(xmlOf(files[0]), { ticksPerBeat: TPB });
  const last = ls.measures[ls.measures.length - 1];
  const frames = framesFromChordTimes(ls.harmonies, last.startTick + last.lengthTicks);
  const r = arrange(ls.notes, frames, { section: SECTIONS.satb, ticksPerBeat: TPB });
  rows.push({ kind: "arranger, lead sheet", name: basename(files[0]).replace(/\.(mxl|musicxml|xml)$/, ""), m: measure(satbOf(r)) });
}

for (const f of files.slice(1)) {
  const parts = readScoreParts(xmlOf(f), { ticksPerBeat: TPB });
  const find = (name) => parts.find((p) => p.name.toLowerCase().startsWith(name));
  const voices = SATB.map(find);
  if (voices.some((v) => !v)) { console.error(`${f}: no soprano, alto, tenor and bass parts (${parts.map((p) => p.name).join(", ")})`); continue; }
  const lines = voices.map((v) => v.line.notes);
  const name = basename(f).replace(/\.(mxl|musicxml|xml)$/, "");
  rows.push({ kind: "bach", name, m: measure(lines) });
  const bach = bachFrames(lines);
  const r = arrange(lines[0], bach.frames, { section: SECTIONS.satb, ticksPerBeat: TPB });
  const out = satbOf(r);
  rows.push({ kind: "arranger, Bach's chords", name, m: measure(out), agree: agreement(bach, out) });
}

if (json) { console.log(JSON.stringify(rows, null, 1)); process.exit(0); }

// Means per kind, then the table.
const kinds = [...new Set(rows.map((r) => r.kind))];
const mean = (rs, k) => rs.reduce((a, r) => a + (k.startsWith("agree.") ? r.agree?.[k.slice(6)] ?? 0 : r.m[k]), 0) / rs.length;
const pct = (x) => `${Math.round(x * 100)}%`;
const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
const cols = [
  ["alto notes per beat", "alto.notesPerBeat", f2], ["tenor notes per beat", "tenor.notesPerBeat", f2], ["bass notes per beat", "bass.notesPerBeat", f2],
  ["alto mean move (semitones)", "alto.meanMove", f1], ["tenor mean move", "tenor.meanMove", f1], ["bass mean move", "bass.meanMove", f1],
  ["alto repeated notes", "alto.repeats", pct], ["tenor repeated notes", "tenor.repeats", pct],
  ["alto steps", "alto.steps", pct], ["tenor steps", "tenor.steps", pct], ["bass leaps (4th+)", "bass.leaps", pct],
  ["parallel 5ths", "parallelFifths", f1], ["parallel 8ves", "parallelOctaves", f1],
  ["outer voices contrary", "outerContrary", pct], ["outer voices similar", "outerSimilar", pct],
  ["spacing over an octave", "wideSpacing", pct], ["crossings", "crossings", pct],
  ["pitch classes on the beat", "pcsOnBeat", f2],
  ["bass is Bach's", "agree.sameBass", pct], ["chord is Bach's", "agree.samePcs", pct],
];
console.log(`| measure | ${kinds.map((k) => `${k} (${rows.filter((r) => r.kind === k).length})`).join(" | ")} |`);
console.log(`|---|${kinds.map(() => "---").join("|")}|`);
for (const [label, key, fmt] of cols) {
  const cells = kinds.map((k) => {
    const rs = rows.filter((r) => r.kind === k);
    if (key.startsWith("agree.") && !rs.some((r) => r.agree)) return "";
    return fmt(mean(rs, key));
  });
  console.log(`| ${label} | ${cells.join(" | ")} |`);
}
console.log("");
console.log("Per setting (Bach, then the arranger on Bach's chords):");
console.log("");
console.log("| setting | alto notes/beat (B · A) | parallel 5ths+8ves (B · A) | bass is Bach's | chord is Bach's |");
console.log("|---|---|---|---|---|");
for (const r of rows.filter((x) => x.kind === "bach")) {
  const a = rows.find((x) => x.kind === "arranger, Bach's chords" && x.name === r.name);
  console.log(`| ${r.name} | ${f2(r.m["alto.notesPerBeat"])} · ${f2(a.m["alto.notesPerBeat"])} | ` +
    `${r.m.parallelFifths + r.m.parallelOctaves} · ${a.m.parallelFifths + a.m.parallelOctaves} | ${pct(a.agree.sameBass)} | ${pct(a.agree.samePcs)} |`);
}
