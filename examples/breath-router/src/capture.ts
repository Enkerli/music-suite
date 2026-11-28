/**
 * Breath capture: find the last phrase in what the router played, and turn it
 * into files to reuse elsewhere (DrawnQurve, a DAW, WindCore's bench).
 *
 * A captured phrase is a curve: one value per moment, so a function of time.
 * It is kept three ways: the raw input as the controller sent it, the output
 * as the router shaped and smoothed it, and `curve256`: the output resampled to
 * 256 evenly spaced values in 0–1, the shape DrawnQurve uses for a curve.
 */
import { createSMF, type MidiController, type MidiNote } from "../../../packages/midi/src/index.ts";

export type Sample = [number, number]; // [t ms, value 0–1]
export interface NoteEvent { t: number; note: number; vel: number; on: boolean }

export interface Phrase {
  name: string;
  captured: string;          // ISO time
  durationMs: number;
  raw: Sample[];             // t from phrase start
  out: Sample[];
  notes: Array<{ t: number; d: number; note: number; vel: number }>;
  curve256: number[];
  bendRaw?: Sample[];        // incoming pitch bend, -1..1 (the controller's bite or lip)
  bendOut?: Sample[];        // the bend the router sent, in semitones (with Bend reshaped)
}

/**
 * The last phrase in `out`: the latest stretch where the output rises above
 * `floor`, back to where it fell below it again (or to the end if it hasn't).
 * `marginMs` of silence is kept either side. Null if there is no breath.
 */
export function lastPhrase(out: Sample[], floor = 0.01, marginMs = 40): { from: number; to: number } | null {
  let end = -1;
  for (let i = out.length - 1; i >= 0; i--) if (out[i]![1] > floor) { end = i; break; }
  if (end < 0) return null;
  let start = end;
  while (start > 0 && out[start - 1]![1] > floor) start--;
  return { from: out[start]![0] - marginMs, to: (out[end + 1]?.[0] ?? out[end]![0]) + marginMs };
}

/** Linear-interpolated resample of a curve to n evenly spaced points over [from, to]. */
export function resample(s: Sample[], from: number, to: number, n = 256): number[] {
  const res: number[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = from + ((to - from) * i) / (n - 1);
    while (j < s.length - 2 && s[j + 1]![0] < t) j++;
    const a = s[j], b = s[j + 1] ?? a;
    if (!a) { res.push(0); continue; }
    const f = b![0] === a[0] ? 0 : Math.min(1, Math.max(0, (t - a[0]) / (b![0] - a[0])));
    res.push(Math.round((a[1] + (b![1] - a[1]) * f) * 1e5) / 1e5);
  }
  return res;
}

export function capture(raw: Sample[], out: Sample[], notes: NoteEvent[], name: string, now = new Date(),
  bend?: { raw: Sample[]; out: Sample[] }): Phrase | null {
  const span = lastPhrase(out);
  if (!span) return null;
  const within = (s: Sample[]) => s.filter(([t]) => t >= span.from && t <= span.to).map(([t, v]): Sample => [Math.round((t - span.from) * 10) / 10, Math.round(v * 1e5) / 1e5]);
  const ns: Phrase["notes"] = [];
  const open = new Map<number, NoteEvent>();
  for (const e of notes.filter((e) => e.t >= span.from - 1000 && e.t <= span.to)) {
    if (e.on) open.set(e.note, e);
    else { const o = open.get(e.note); if (o) { open.delete(e.note); if (e.t >= span.from) ns.push({ t: Math.max(0, o.t - span.from), d: e.t - Math.max(o.t, span.from), note: o.note, vel: o.vel }); } }
  }
  for (const o of open.values()) ns.push({ t: Math.max(0, o.t - span.from), d: span.to - Math.max(o.t, span.from), note: o.note, vel: o.vel });
  ns.sort((a, b) => a.t - b.t);
  return {
    name, captured: now.toISOString(), durationMs: Math.round(span.to - span.from),
    raw: within(raw), out: within(out), notes: ns,
    curve256: resample(out, span.from, span.to, 256),
    ...(bend && bend.raw.length ? { bendRaw: within(bend.raw), bendOut: within(bend.out) } : {}),
  };
}

export function toJSON(p: Phrase): string {
  return JSON.stringify({ format: "suite-breath-phrase", version: 1, ...p });
}

export function toCSV(p: Phrase): string {
  const rows = ["t_ms,source,value"];
  for (const [t, v] of p.raw) rows.push(`${t},raw,${v}`);
  for (const [t, v] of p.out) rows.push(`${t},out,${v}`);
  for (const [t, v] of p.bendRaw ?? []) rows.push(`${t},bend_raw,${v}`);
  for (const [t, v] of p.bendOut ?? []) rows.push(`${t},bend_out_semis,${v}`);
  return rows.join("\n") + "\n";
}

/** A format-0 MIDI file: the notes, and the output breath as 14-bit CC2 + CC34. */
export function toMidi(p: Phrase, bpm = 120, ticksPerBeat = 960): Uint8Array {
  const tick = (ms: number) => Math.round((ms / 1000) * (bpm / 60) * ticksPerBeat);
  const notes: MidiNote[] = p.notes.map((n) => ({ pitch: n.note, startTick: tick(n.t), durationTicks: Math.max(1, tick(n.d)), velocity: Math.max(1, n.vel) }));
  const controllers: MidiController[] = [];
  let last = -1;
  for (const [t, v] of p.out) {
    const n = Math.round(Math.min(1, Math.max(0, v)) * 16383);
    if (n === last) continue;
    last = n;
    controllers.push({ tick: tick(t), controller: 2, value: n >> 7 }, { tick: tick(t), controller: 34, value: n & 0x7f });
  }
  return createSMF(notes, { bpm, ticksPerBeat, trackName: p.name, controllers });
}
