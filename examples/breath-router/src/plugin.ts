/**
 * The page inside the Flue plugin (Enkerli/Flue: this page in an enkerli-juce WebView).
 *
 * There the plugin's audio thread runs the router (mvane's core/wind.c, the C port of router.ts, same tests) on the
 * host's MIDI, sample-accurately, and this page is its panel:
 *
 *   page → plugin   uiReady, setConfig (the whole RouterConfig, also the plugin's saved state), reset, panic,
 *                   resetFlubs, enkerliSaveFile (captures, through the native save dialog)
 *   plugin → page   config (saved state, or null: none yet), tick (about 30 a second: what came in, what the
 *                   router made of it frame by frame, and its counters)
 *
 * In a browser `inPlugin` is false and none of this runs: the page uses Web MIDI as before.
 */

interface Backend {
  emitEvent(id: string, payload: unknown): void;
  addEventListener(id: string, cb: (data: unknown) => void): unknown;
}

const backend = (globalThis as unknown as { __JUCE__?: { backend?: Backend } }).__JUCE__?.backend;

export const inPlugin = !!backend;

export function toPlugin(id: string, payload: unknown = {}) { backend?.emitEvent(id, payload); }

export function fromPlugin<T>(id: string, cb: (data: T) => void) { backend?.addEventListener(id, (d) => cb(d as T)); }

/** One batch from the plugin. Times are ms on the plugin's own clock (its audio time). */
export interface PluginTick {
  now: number;
  /** Incoming channel messages, as they arrived: [t, status, data1, data2?]. */
  ev: number[][];
  /** Every output frame: [t, breath out 0–1, bend out in semitones]. */
  fr: number[][];
  /** The router's state at the end of the batch. */
  s: { value: number; rawIn: number; bendIn: number; bendSemis: number; gateOpen: boolean; dropouts: number; suppressed: number };
  /** Messages the plugin sent in the last second. */
  rate: number;
}

/** The plugin's core holds at most this many destinations and dropped CCs (wind.h). */
export const PLUGIN_MAX_DEST = 4;
export const PLUGIN_MAX_DROP = 8;

/** Bytes to the native save dialog (blob downloads kill a plugin WebView; enkerli-juce TESTING.md). */
export function saveInPlugin(name: string, data: string | Uint8Array) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  toPlugin("enkerliSaveFile", { name, b64: btoa(bin) });
}

/**
 * Plugin clock → page clock (performance.now()). Batches arrive late by a varying amount, so the smallest
 * difference seen is the best estimate; it creeps up slowly in case the clocks drift, and jumps when the plugin's
 * clock has stopped meanwhile (a host that stops calling it keeps its time still).
 */
export function clockMapper() {
  let offset: number | null = null;
  return (pluginNow: number) => {
    const o = performance.now() - pluginNow;
    if (offset === null || o < offset || o - offset > 1000) offset = o;
    else offset += Math.min(o - offset, 0.5);
    return offset;
  };
}
