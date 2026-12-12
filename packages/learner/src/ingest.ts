/**
 * Ingest: bytes (or live notes) → a Clip with as much context as can be found.
 *
 * Pure on purpose: no file system here, so a web page, the CLI and a plugin's
 * web view all call the same function with the bytes they have. Walking
 * folders is the CLI's job.
 *
 * Where the chords come from, first match wins:
 *
 *   1. given     — the caller says so (a corpus manifest entry, --chord)
 *   2. embedded  — an MCURATOR leadsheet payload in the file (ProgGenie,
 *                  MIDIcurator and Consort write one)
 *   3. markers   — DAW-visible marker events that read as chord symbols
 *   4. detected  — one chord per bar from the notes themselves
 *
 * Drums need none of it. Everything is recorded in `chordSource`, so a model
 * can say how much of its harmony was observed and how much was guessed.
 */

import { readSmfNotes, readMetaTextEvents, progressionFromSMF } from "@enkerli/midi";
import { detectChord, parseLeadsheet, realizeLeadsheet, type Progression } from "@enkerli/theory";
import { barTicks } from "./cells.js";
import type { Chord, ChordSpan, Clip, ClipContext, Meter, Mode, Note } from "./types.js";

export interface IngestOptions {
  mode: Mode;
  /** Bar notation the clip was played against: "B♭7", or "B♭7 | E♭9" per bar (tiled). */
  chords?: string;
  /** Override the file's time signature. */
  meter?: Meter;
}

/** Read a Standard MIDI File into a Clip. */
export function clipFromSmf(bytes: Uint8Array, source: string, opts: IngestOptions): Clip {
  const { ticksPerBeat, notes: raw } = readSmfNotes(bytes);
  const meter = opts.meter ?? readTimeSignature(bytes) ?? { numerator: 4, denominator: 4 };
  const notes: Note[] = raw.map((n) => ({ pitch: n.pitch, start: n.startTick, dur: Math.max(1, n.durationTicks), vel: n.velocity ?? 96, channel: n.channel }));
  const context: ClipContext = { ticksPerBeat, meter };
  const clip: Clip = { source, notes, context };
  const bar = barTicks(ticksPerBeat, meter);
  const lastStart = notes.reduce((m, n) => Math.max(m, n.start), 0);
  const nBars = Math.max(1, Math.ceil((lastStart + 1) / bar));
  clip.lengthTicks = nBars * bar;

  if (opts.mode === "drums") { context.chordSource = "none"; return clip; }

  if (opts.chords) {
    context.chords = spansFromBars(opts.chords, ticksPerBeat, meter, nBars);
    context.chordSource = "given";
    return clip;
  }
  const embedded = safe(() => progressionFromSMF(bytes));
  if (embedded) {
    const spans = spansFromProgression(embedded, ticksPerBeat, meter, nBars);
    if (spans.length) { context.chords = spans; context.chordSource = "embedded"; return clip; }
  }
  const markers = safe(() => readMetaTextEvents(bytes))?.filter((e) => e.metaType === 0x06) ?? [];
  const markerSpans = spansFromMarkers(markers, clip.lengthTicks);
  if (markerSpans.length) { context.chords = markerSpans; context.chordSource = "markers"; return clip; }

  context.chords = detectPerBar(notes, bar, nBars, opts.mode);
  context.chordSource = "detected";
  return clip;
}

/** Live input: notes already in hand (a plugin's capture, a Web MIDI buffer). */
export function clipFromNotes(notes: Note[], source: string, ctx: ClipContext, opts: IngestOptions): Clip {
  const bar = barTicks(ctx.ticksPerBeat, ctx.meter);
  const lastStart = notes.reduce((m, n) => Math.max(m, n.start), 0);
  const nBars = Math.max(1, Math.ceil((lastStart + 1) / bar));
  const context: ClipContext = { ...ctx };
  if (opts.mode !== "drums" && !context.chords?.length) {
    if (opts.chords) { context.chords = spansFromBars(opts.chords, ctx.ticksPerBeat, ctx.meter, nBars); context.chordSource = "given"; }
    else { context.chords = detectPerBar(notes, bar, nBars, opts.mode); context.chordSource = "detected"; }
  }
  return { source, notes, context, lengthTicks: nBars * bar };
}

/** One chord symbol → a Chord, through the leadsheet parser (so "B♭7♯9" means what ProgGenie means). */
export function chordFromSymbol(symbol: string): Chord {
  const c = realizeLeadsheet(parseLeadsheet(symbol))[0]?.[0];
  if (!c) throw new Error(`can't read "${symbol}" as a chord`);
  return { symbol: c.symbol, rootPc: c.rootPc, pcs: c.pcs };
}

/** Bar notation → spans, tiled out to `nBars`; several chords in a bar split it evenly. */
export function spansFromBars(text: string, tpb: number, meter: Meter, nBars: number): ChordSpan[] {
  return spansFromProgression(parseLeadsheet(text), tpb, meter, nBars);
}

function spansFromProgression(prog: Progression, tpb: number, meter: Meter, nBars: number): ChordSpan[] {
  const bars = realizeLeadsheet(prog).filter((b) => b.length);
  if (!bars.length) return [];
  const bar = barTicks(tpb, meter);
  const out: ChordSpan[] = [];
  for (let b = 0; b < nBars; b++) {
    const chords = bars[b % bars.length]!;
    const w = bar / chords.length;
    chords.forEach((c, i) => out.push({
      start: Math.round(b * bar + i * w), end: Math.round(b * bar + (i + 1) * w),
      chord: { symbol: c.symbol, rootPc: c.rootPc, pcs: c.pcs },
    }));
  }
  return out;
}

function spansFromMarkers(markers: { tick: number; text: string }[], length: number): ChordSpan[] {
  const parsed = markers.flatMap((m) => {
    const c = safe(() => chordFromSymbol(m.text.trim()));
    return c && c.pcs.length > 1 ? [{ tick: m.tick, chord: c }] : [];
  }).sort((a, b) => a.tick - b.tick);
  return parsed.map((p, i) => ({ start: i === 0 ? 0 : p.tick, end: parsed[i + 1]?.tick ?? length, chord: p.chord }));
}

/**
 * One chord per bar from the notes. Long and loud notes count more, so ghost
 * notes and grace notes do not vote. A line (bass, melody) that never forms a
 * recognisable chord falls back to "the lowest strong note is the root, power
 * chord" — honest about what a single line can tell us.
 */
export function detectPerBar(notes: Note[], bar: number, nBars: number, mode: Mode): ChordSpan[] {
  const out: ChordSpan[] = [];
  let last: Chord | null = null;
  for (let b = 0; b < nBars; b++) {
    const inBar = notes.filter((n) => n.start >= b * bar - bar / 32 && n.start < (b + 1) * bar - bar / 32);
    const weight = new Map<number, number>();
    for (const n of inBar) weight.set(n.pitch, (weight.get(n.pitch) ?? 0) + n.dur * n.vel);
    const max = Math.max(0, ...weight.values());
    const strong = [...weight.entries()].filter(([, w]) => w >= max * 0.15).map(([p]) => p);
    let chord: Chord | null = null;
    const m = strong.length >= 2 ? detectChord(strong) : null;
    if (m && (m.templatePcs.length >= 3 || mode !== "comping")) {
      chord = { symbol: m.symbol.split("/")[0]!, rootPc: m.root, pcs: rootFirst(m.templatePcs, m.root) };
    } else if (strong.length) {
      const root = Math.min(...(mode === "comping" ? strong : inBar.filter((n) => n.start < b * bar + bar / 4).map((n) => n.pitch).concat(strong)));
      const pc = ((root % 12) + 12) % 12;
      chord = { symbol: `${pc}(5)`, rootPc: pc, pcs: [pc, (pc + 7) % 12] };
    }
    chord ??= last;
    if (chord) out.push({ start: b * bar, end: (b + 1) * bar, chord });
    last = chord;
  }
  return out;
}

/** Stack pitch classes from the root upward in thirds-ish order (root first, then by interval). */
function rootFirst(pcs: number[], root: number): number[] {
  return [...new Set(pcs)].sort((a, b) => ((a - root + 12) % 12) - ((b - root + 12) % 12));
}

/** The first time-signature meta event (FF 58 04 nn dd cc bb), if any. */
export function readTimeSignature(bytes: Uint8Array): Meter | null {
  for (let i = 0; i + 4 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x58 && bytes[i + 2] === 0x04) {
      const numerator = bytes[i + 3]!, denominator = 2 ** bytes[i + 4]!;
      if (numerator > 0 && denominator > 0 && denominator <= 64) return { numerator, denominator };
    }
  }
  return null;
}

function safe<T>(f: () => T): T | null {
  try { return f(); } catch { return null; }
}
