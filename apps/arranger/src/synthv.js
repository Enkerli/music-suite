/**
 * Synthesizer V projects (.svp) from Consort: a track per part, its notes as
 * they are heard (played or as written, tuned or not), each part with its
 * voice database. The writer is @enkerli/midi's writeSvp; this only gathers.
 */
import { SVP_VOICES } from "@enkerli/midi";

/** Voices the page offers by name; any other name can be typed. */
export const SYNTHV_VOICES = SVP_VOICES.map((v) => v.name);

/**
 * The tracks for writeSvp. `parts`: [{ name, channel }] in score order; `heard`: every part's notes
 * as heard, each on its part's channel, with `cents` when tuned; `synthv`: the page's voices
 * ({ voice, parts: { [name]: voice } }).
 */
export function svpTracks(parts, heard, synthv) {
  return parts.map((p) => ({
    name: p.name,
    voice: synthv?.parts?.[p.name] || synthv?.voice || undefined,
    notes: heard.filter((n) => (n.channel ?? 0) === p.channel)
      .map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, ...(n.cents && { cents: n.cents }) })),
  }));
}
