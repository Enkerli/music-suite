/**
 * A take → a Standard MIDI File: the notes, a chord marker at every change
 * (so a DAW shows the harmony above the clip), and the take's provenance as a
 * text event (model, seed, pass) so a kept take can be regenerated exactly.
 */

import { createSMF } from "@enkerli/midi";
import type { GenerateResult } from "./generate.js";

export function takeToSmf(take: GenerateResult, opts: { bpm?: number; trackName?: string; provenance?: string } = {}): Uint8Array {
  const markers = take.frames
    .filter((f, i) => i === 0 || f.chord.symbol !== take.frames[i - 1]!.chord.symbol)
    .map((f) => ({ tick: f.start, text: f.chord.symbol }));
  return createSMF(
    take.notes.map((n) => ({
      pitch: n.pitch, startTick: n.start, durationTicks: n.dur, velocity: n.vel,
      ...(n.channel !== undefined ? { channel: n.channel } : {}),
    })),
    {
      bpm: opts.bpm ?? 100,
      ticksPerBeat: take.ticksPerBeat,
      ...(opts.trackName ? { trackName: opts.trackName } : {}),
      markers,
      ...(opts.provenance ? { textEvents: [{ tick: 0, text: opts.provenance }] } : {}),
    },
  );
}
