/**
 * Listen and choose: one player for the whole page, so only one thing sounds at a time.
 *
 * The one rule that makes a pair fair (docs/CONSORT_DESIGN_ANSWERS.md §6.2): switching from version 1 to
 * version 2 while it plays continues at the same moment of the tune, so the ear compares the same bar.
 */
import { play } from "../audio.js";
import { fromTick } from "../playhead.js";
import { TPB } from "./ear.js";

/**
 * A player that reports what plays through onChange(id | null).
 * - start(id, notes, bpm): play from the top, or, if something else is playing, from the same moment.
 * - stop(): silence.
 * Returns false from start when the browser can't make sound (no Web Audio), so the page can say so.
 */
export function createPlayer(onChange) {
  let now = null; // { id, handle, startedAt (ms), from (ticks), bpm }

  function stop() {
    now?.handle.stop();
    now = null;
    onChange(null);
  }

  /** Where the tune is now, in ticks, for whatever is playing. */
  function position() {
    if (!now) return 0;
    const secs = Math.max(0, (performance.now() - now.startedAt) / 1000);
    return now.from + secs * (now.bpm / 60) * TPB;
  }

  function start(id, notes, bpm) {
    const from = now && now.id !== id ? position() : 0;
    now?.handle.stop();
    let handle;
    try { handle = play(fromTick(notes, from), { bpm, ticksPerBeat: TPB }); }
    catch { now = null; onChange(null); return false; }
    const mine = { id, handle, startedAt: performance.now() + 80, from, bpm };
    now = mine;
    onChange(id);
    handle.done.then(() => { if (now === mine) { now = null; onChange(null); } });
    return true;
  }

  return { start, stop, playing: () => now?.id ?? null };
}
