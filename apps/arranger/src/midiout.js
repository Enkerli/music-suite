/**
 * MIDI out from the page in a browser (Web MIDI: Chromium browsers), for an outside synth: the
 * same notes, expression and setup the plugin sends its host (docs/CONSORT_EXPRESSION.md), a
 * channel per part or, for MPE, a channel per note. The plugin and its Standalone send through
 * the processor instead (the Standalone to the MIDI output picked in its Audio/MIDI settings).
 *
 * Everything is sent at once with timestamps, so timing is the browser's MIDI clock, not a timer's.
 */

/**
 * Notes (ticks, channels 0-15), controller events ({ tick, bytes }) and setup messages as one
 * list of timed messages: the setup first, then at each tick the note-offs, the controllers, the
 * note-ons (a note's bend and pressure before it starts, the last note released before the next).
 */
export function midiSchedule(notes, { events = [], setup = [] } = {}) {
  const out = [];
  for (const m of setup) out.push({ tick: -Infinity, order: 0, bytes: m });
  for (const n of notes) {
    const ch = (n.channel ?? 0) & 0x0f;
    const v = Math.max(1, Math.min(127, Math.round(n.velocity ?? 96)));
    out.push({ tick: n.startTick, order: 3, bytes: [0x90 | ch, n.pitch, v] });
    out.push({ tick: n.startTick + n.durationTicks, order: 1, bytes: [0x80 | ch, n.pitch, 0] });
  }
  for (const e of events) out.push({ tick: e.tick, order: 2, bytes: e.bytes });
  return out
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => a.tick - b.tick || a.order - b.order || a.i - b.i)
    .map(({ tick, bytes }) => ({ tick: Number.isFinite(tick) ? tick : 0, bytes }));
}

let access = null;

/** Ask for MIDI (the browser may ask the user); the outputs, as [{ id, name }]. */
export async function midiOutputs() {
  if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) return [];
  access ??= await navigator.requestMIDIAccess({ sysex: false });
  return [...access.outputs.values()].map((o) => ({ id: o.id, name: o.name }));
}

export const hasWebMidi = () => typeof navigator !== "undefined" && !!navigator.requestMIDIAccess;

/**
 * Send a schedule to an output (by id), starting a little ahead. Returns { stop(), done }:
 * stop() drops what is still queued (where the browser can), then releases every note and
 * centres the bend on the channels used.
 */
export function playMidi(outputId, schedule, { bpm = 120, ticksPerBeat = 480, leadMs = 80 } = {}) {
  const output = access?.outputs.get(outputId);
  if (!output) return null;
  const msPerTick = 60000 / bpm / ticksPerBeat;
  const t0 = performance.now() + leadMs;
  const channels = new Set();
  let last = t0;
  for (const { tick, bytes } of schedule) {
    const at = t0 + tick * msPerTick;
    output.send(bytes, at);
    channels.add(bytes[0] & 0x0f);
    last = Math.max(last, at);
  }
  let timer;
  const done = new Promise((resolve) => { timer = setTimeout(resolve, last - performance.now() + 50); });
  return {
    done,
    stop() {
      clearTimeout(timer);
      try { output.clear?.(); } catch { /* not every browser has clear() */ }
      for (const ch of channels) {
        output.send([0xb0 | ch, 123, 0]);                 // all notes off
        output.send([0xe0 | ch, 0, 64]);                  // bend to the centre
      }
    },
  };
}
