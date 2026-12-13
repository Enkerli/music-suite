/**
 * The playhead: where the playing version is, and where the next Play starts (the cue).
 *
 * A small store of its own, outside React state, so moving it 60 times a second
 * redraws only the playhead lines, never the whole page.
 *   state: { id: what plays ("m0", "a2", "c1"…) or null, tick: where it is or null, cue: start tick }
 */
import { beatAt } from "@enkerli/ui/playback";

let state = { id: null, tick: null, cue: 0 };
const subs = new Set();

export const playhead = {
  get: () => state,
  set(patch) {
    const next = { ...state, ...patch };
    if (next.id === state.id && next.tick === state.tick && next.cue === state.cue) return;
    state = next;
    for (const f of subs) f();
  },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
};

let raf = 0;
/**
 * Follow a playing version: source = { id, tick: () => number|null } (read every frame), or null to stop.
 * Without requestAnimationFrame (tests), only the first position is taken.
 */
export function follow(source) {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
  raf = 0;
  if (!source) { playhead.set({ id: null, tick: null }); return; }
  const step = () => {
    playhead.set({ id: source.id, tick: source.tick() });
    if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(step);
  };
  step();
}

/**
 * Notes heard from `from` on (ticks), moved to start at 0: those starting there or later,
 * and those still sounding, shortened (their curves dropped: they'd be out of step).
 */
export function fromTick(notes, from) {
  if (!(from > 0)) return notes;
  const out = [];
  for (const n of notes) {
    const end = n.startTick + n.durationTicks;
    if (n.startTick >= from) out.push({ ...n, startTick: n.startTick - from });
    else if (end > from + 1) {
      const { curve: _drop, ...rest } = n;
      out.push({ ...rest, startTick: 0, durationTicks: end - from });
    }
  }
  return out;
}

/**
 * Where a plugin audition is now, in ticks: the last transport beat (clip beats, -1 when not
 * running), moved on by the time since it came, wrapped to the clip's length. null when not running.
 * With a direction (reverse, pingpong) and the travel the plugin reports, it runs back or turns as the plugin does.
 */
export function pluginTick({ beat, at, bpm, travel, direction }, now, lengthBeats, ticksPerBeat) {
  // The suite's shared glide (@enkerli/ui/playback), also used by GloriArp's page.
  const b = beatAt({ playing: true, beat, at, bpm, travel, direction }, now, lengthBeats);
  return b === null ? null : b * ticksPerBeat;
}
