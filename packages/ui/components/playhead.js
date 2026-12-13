/**
 * Playhead — one moving position per page, for every view that draws it.
 *
 * createPlayhead(opts) follows a clock with requestAnimationFrame and hands
 * each view the position to draw. Standalone apps (GloriArp.app, Consort.app)
 * and plugin windows report their clock about ten times a second; the
 * playhead glides between reports (playback.js beatAt). Web pages that run
 * their own clock pass a `read` that returns their own report.
 *
 * Motion follows the person's choice (Display and play → Motion, written to
 * <html data-es-motion>, else the system's reduced-motion setting):
 *   full    → the line moves every frame
 *   reduced → the line moves once per beat
 *   still   → no moving line; only the position in words
 * Views get both: `{ beat, drawAt, text }`, where `drawAt` is null when no
 * line should be drawn.
 */

import { beatAt, positionText } from "../playback.js";

/** The person's motion level: "full" | "reduced" | "still". */
export function motionLevel(root = typeof document !== "undefined" ? document.documentElement : null) {
  const chosen = root?.getAttribute?.("data-es-motion");
  if (chosen === "reduced" || chosen === "still") return chosen;
  const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  return mq?.matches ? "reduced" : "full";
}

/**
 * The frame a view draws, at a moment.
 * @param {number | null} beat
 * @param {"full"|"reduced"|"still"} motion
 * @param {number} [beatsPerBar]
 */
export function playheadFrame(beat, motion, beatsPerBar = 4) {
  if (beat === null) return { beat: null, drawAt: null, text: "" };
  const drawAt = motion === "still" ? null : motion === "reduced" ? Math.floor(beat + 1e-9) : beat;
  return { beat, drawAt, text: positionText(beat, beatsPerBar) };
}

/**
 * @param {object} opts
 * @param {() => ({playing?:boolean, beat?:number, bpm?:number, at?:number} | null)} opts.read
 *   the latest clock report, read every frame
 * @param {(frame:{beat:number|null, drawAt:number|null, text:string}) => void} opts.onFrame
 *   called when what a view draws changes
 * @param {() => number} [opts.lengthBeats] a looping clip's length, to wrap at
 * @param {number} [opts.beatsPerBar]
 * @param {() => number} [opts.now] ms clock (defaults to performance.now)
 * @returns {{ stop(): void, tick(): void }} tick() runs one frame (tests, or pages without rAF)
 */
export function createPlayhead({ read, onFrame, lengthBeats, beatsPerBar = 4, now } = {}) {
  const clock = now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  let last = { drawAt: undefined, text: undefined };
  let raf = 0;
  let stopped = false;

  function tick() {
    const beat = beatAt(read(), clock(), lengthBeats?.());
    const frame = playheadFrame(beat, motionLevel(), beatsPerBar);
    if (frame.drawAt !== last.drawAt || frame.text !== last.text) {
      last = frame;
      onFrame(frame);
    }
  }
  function loop() {
    if (stopped) return;
    tick();
    if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(loop);
  }
  loop();

  return {
    tick,
    stop() {
      stopped = true;
      if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    },
  };
}
