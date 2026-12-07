/**
 * Reading Synthesizer V Studio projects (.svp): the notes of each track, in
 * seconds, with each note's tuning in cents and its lyric. SynthV's
 * audio-to-notes conversion writes the singer's own tuning into `detune`,
 * which its MIDI export drops; this keeps it. Pure: JSON text in, notes out.
 *
 * The format, as SynthV Studio 2 writes it (version 204): JSON, sometimes with
 * a trailing NUL byte. `time.tempo` is a list of { position (blicks), bpm
 * (quarters a minute) }, `time.meter` a list of { index (bar), numerator,
 * denominator }. Time is in blicks, 705,600,000 to a quarter note. Notes live
 * in note groups: each track has its own `mainGroup`, and refers to groups of
 * the project's `library` through `tracks[].groups[]` ({ groupID, blickOffset,
 * pitchOffset }). A note has `onset` and `duration` (blicks), `pitch` (MIDI
 * number), `detune` (cents; the converter writes steps of 25) and `lyrics`.
 * A lyric starting with "." is a phoneme string (".iy d"); "-" holds the
 * previous vowel, "+" carries a word on to the next note.
 */

/** Blicks to a quarter note (as svp.ts, the writer, has it). */
const BLICKS = 705_600_000;

export interface SvpReadNote {
  startSeconds: number;
  durationSeconds: number;
  /** MIDI note number (the group's pitch offset applied). */
  pitch: number;
  /** Away from the pitch, in cents (SynthV's `detune`). */
  detuneCents: number;
  /** The lyric as SynthV has it ("la", "-", ".iy d"). */
  lyric: string;
  /** The phonemes, when the lyric is a phoneme string (".iy d" → "iy d"). */
  phonemes?: string;
  /** Where the note is in the project, in blicks (the group's offset applied). */
  onsetBlicks: number;
  durationBlicks: number;
}

export interface SvpReadTrack {
  name: string;
  notes: SvpReadNote[];
}

export interface SvpTempo {
  /** Blicks. */
  position: number;
  /** Where it starts, in seconds. */
  seconds: number;
  /** Quarters a minute. */
  bpm: number;
}

export interface SvpReadResult {
  /** Every track, in the project's order, with its notes in time order (some may have none: audio tracks). */
  tracks: SvpReadTrack[];
  tempo: SvpTempo[];
  /** The time signatures, by bar. */
  meter: { bar: number; beats: number; beatType: number }[];
  warnings: string[];
}

type Json = Record<string, unknown>;
const obj = (x: unknown): Json => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);

/** The project's JSON (text or bytes; a trailing NUL is dropped), parsed. */
export function parseSvp(input: string | Uint8Array): Json {
  const text = typeof input === "string" ? input : new TextDecoder().decode(input);
  const parsed: unknown = JSON.parse(text.replace(/^﻿/, "").replace(/\0+\s*$/, ""));
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as Json).tracks)) {
    throw new Error("not a Synthesizer V project (no tracks)");
  }
  return parsed as Json;
}

/** The tempo map: marks sorted by position, each with the second it starts at. */
export function svpTempoMap(marks: readonly { position: number; bpm: number }[]): SvpTempo[] {
  const sorted = marks.filter((m) => m.bpm > 0).sort((a, b) => a.position - b.position);
  if (!sorted.length || sorted[0]!.position > 0) sorted.unshift({ position: 0, bpm: sorted[0]?.bpm ?? 120 });
  const out: SvpTempo[] = [];
  let seconds = 0;
  sorted.forEach((m, i) => {
    if (i > 0) { const p = out[i - 1]!; seconds = p.seconds + ((m.position - p.position) / BLICKS) * (60 / p.bpm); }
    out.push({ position: m.position, seconds, bpm: m.bpm });
  });
  return out;
}

/** Blicks to seconds through a tempo map (svpTempoMap). Before 0, the first tempo. */
export function blicksToSeconds(blicks: number, map: readonly SvpTempo[]): number {
  let m = map[0] ?? { position: 0, seconds: 0, bpm: 120 };
  for (const t of map) { if (t.position <= blicks) m = t; else break; }
  return m.seconds + ((blicks - m.position) / BLICKS) * (60 / m.bpm);
}

/**
 * Read a .svp project: each track's notes (its main group's and those of the library groups it
 * refers to, offsets applied), in seconds through the tempo map, with their detune and lyrics.
 */
export function readSvp(input: string | Uint8Array | Json): SvpReadResult {
  const p = typeof input === "string" || input instanceof Uint8Array ? parseSvp(input) : input;
  const warnings: string[] = [];
  const time = obj(p.time);
  const tempo = svpTempoMap(arr(time.tempo).map((t) => ({ position: num(obj(t).position), bpm: num(obj(t).bpm) })));
  const meter = arr(time.meter).map((m) => ({ bar: num(obj(m).index), beats: num(obj(m).numerator, 4), beatType: num(obj(m).denominator, 4) }));
  if (!meter.length) meter.push({ bar: 0, beats: 4, beatType: 4 });
  const library = new Map<string, Json>();
  for (const g of arr(p.library)) { const id = obj(g).uuid; if (typeof id === "string") library.set(id, obj(g)); }

  const notesOf = (group: Json, blickOffset: number, pitchOffset: number): SvpReadNote[] =>
    arr(group.notes).map((x) => {
      const n = obj(x);
      const onset = num(n.onset) + blickOffset, dur = Math.max(0, num(n.duration));
      const start = blicksToSeconds(onset, tempo);
      const lyric = typeof n.lyrics === "string" ? n.lyrics : "";
      const ph = lyric.startsWith(".") ? lyric.slice(1).trim() : typeof n.phonemes === "string" && n.phonemes.trim() ? n.phonemes.trim() : "";
      return {
        startSeconds: start, durationSeconds: blicksToSeconds(onset + dur, tempo) - start,
        pitch: num(n.pitch, 60) + pitchOffset, detuneCents: num(n.detune), lyric,
        ...(ph && { phonemes: ph }),
        onsetBlicks: onset, durationBlicks: dur,
      };
    });

  const tracks = arr(p.tracks).map((x, ti): SvpReadTrack => {
    const t = obj(x);
    const ref = obj(t.mainRef);
    const notes = notesOf(obj(t.mainGroup), num(ref.blickOffset), num(ref.pitchOffset));
    for (const r of arr(t.groups)) {
      const g = obj(r);
      const lib = library.get(String(g.groupID));
      if (!lib) { warnings.push(`track ${ti + 1} refers to a note group that isn't in the project`); continue; }
      notes.push(...notesOf(lib, num(g.blickOffset), num(g.pitchOffset)));
    }
    notes.sort((a, b) => a.onsetBlicks - b.onsetBlicks || a.pitch - b.pitch);
    return { name: typeof t.name === "string" && t.name ? t.name : `Track ${ti + 1}`, notes };
  });
  return { tracks, tempo, meter, warnings };
}
