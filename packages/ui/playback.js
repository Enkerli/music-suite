/**
 * Shared playback model — DrawnQurve's approach, made general for the suite.
 *
 * Pure functions, no DOM: the transport control (components/transport.js)
 * and any page's scheduler read from here, and the C++ side can port the
 * same rules line for line. Four parts, chosen on 2026-12-13:
 *
 *  1. Direction doubles as play  → DIRECTIONS + the labels at the bottom.
 *  2. Pause that holds           → playReducer / playStatus.
 *  3. Free or Sync length        → loopSeconds / loopsElapsed.
 *  4. Per-lane freedom           → lanePhases.
 *
 * Positions:
 *  - A loop's *elapsed count* `t` is how many loop lengths have gone by
 *    (unbounded, ≥ 0). Sync reads it from the clock's beat position, so a
 *    host loop, a jump or a tempo change is followed with no drift to fix
 *    (DrawnQurve's `fmod(ppq / syncBeats, 1)`). Free reads it from seconds.
 *  - A *phase* is where in the material to read, 0..1, after direction.
 *  - Ping-pong takes two loop lengths for one round trip (0 → 1 → 0), as in
 *    DrawnQurve's engine.
 *
 * Plan: "Playback across the MTILT Suite, after DrawnQurve" (Claude Doc).
 */

/** Directions in the order the control shows them. */
export const DIRECTIONS = Object.freeze(["reverse", "pingpong", "forward"]);

/** Free loop length, seconds (DrawnQurve's range). */
export const FREE_SECONDS = Object.freeze({ min: 0.25, max: 20, step: 0.05 });
/** Sync loop length, beats (quarter notes). */
export const SYNC_BEATS = Object.freeze({ min: 1, max: 32, step: 1 });

const frac = (x) => x - Math.floor(x);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ── Free or Sync length ──────────────────────────────────────────────────────

/**
 * A loop's length in seconds at a tempo.
 * @param {{mode:"free"|"sync", seconds?:number, beats?:number}} loop
 * @param {number} [bpm] needed for Sync
 */
export function loopSeconds(loop, bpm) {
  if (loop.mode === "sync") {
    const beats = clamp(loop.beats ?? 4, SYNC_BEATS.min, SYNC_BEATS.max);
    return (beats * 60) / Math.max(1, bpm ?? 120);
  }
  return clamp(loop.seconds ?? 2, FREE_SECONDS.min, FREE_SECONDS.max);
}

/**
 * How many loop lengths have gone by on a clock.
 *
 * The clock is whatever the clock chain picked (host, MIDI clock, own
 * clock), seen the same way: `ppq` = position in quarter notes, `seconds`
 * = time since the loop started, `bpm` = current tempo.
 *
 * Sync anchors to `ppq` when there is one, so the loop lands on the bar line
 * whatever the host does. Free counts seconds; given only a beat position,
 * it converts at the current tempo.
 *
 * @param {{ppq?:number, seconds?:number, bpm?:number}} clock
 * @param {{mode:"free"|"sync", seconds?:number, beats?:number}} loop
 * @returns {number} elapsed loops, ≥ 0
 */
export function loopsElapsed(clock, loop) {
  if (loop.mode === "sync") {
    const beats = clamp(loop.beats ?? 4, SYNC_BEATS.min, SYNC_BEATS.max);
    if (Number.isFinite(clock.ppq)) return Math.max(0, clock.ppq) / beats;
    return Math.max(0, clock.seconds ?? 0) / loopSeconds(loop, clock.bpm);
  }
  const secs = Number.isFinite(clock.seconds)
    ? clock.seconds
    : ((clock.ppq ?? 0) * 60) / Math.max(1, clock.bpm ?? 120);
  return Math.max(0, secs) / loopSeconds(loop);
}

// ── Direction ────────────────────────────────────────────────────────────────

/**
 * Where to read the material after `t` elapsed loops in a direction.
 * Reverse starts at the end (1), never gliding from 0; ping-pong goes
 * 0 → 1 over one loop length and back over the next.
 * @param {number} t elapsed loops
 * @param {"forward"|"reverse"|"pingpong"} direction
 * @returns {number} 0..1
 */
export function readPhase(t, direction) {
  if (direction === "reverse") return 1 - frac(t);
  if (direction === "pingpong") {
    const u = frac(t / 2) * 2;
    return u <= 1 ? u : 2 - u;
  }
  return frac(t);
}

// ── Per-lane freedom ─────────────────────────────────────────────────────────

/**
 * Each lane's read phase.
 *
 * By default a lane follows the shared loop. A lane may go its own way
 * (`own: true`) with its own direction and a speed multiplier (2 = twice as
 * fast). Lanes that share a sync group (1–4) all take the timing and
 * direction of the group's first lane, so they stay in phase with each
 * other whatever their own settings say. `offset` (0..1) moves where in the
 * material the lane reads, after direction, as DrawnQurve's phase offset.
 *
 * Serpe's two locks are two settings of this: polyrhythm = lanes in one
 * group (same cycle); polymeter = lanes on their own at speeds set by their
 * step counts (same step length).
 *
 * @param {number} t elapsed loops of the shared loop
 * @param {"forward"|"reverse"|"pingpong"} direction shared direction
 * @param {Array<{own?:boolean, direction?:string, speed?:number, group?:number, offset?:number}>} lanes
 * @returns {number[]} one phase per lane, 0..1
 */
export function lanePhases(t, direction, lanes) {
  const timing = lanes.map((lane) =>
    lane.own
      ? { t: t * Math.max(0, lane.speed ?? 1), dir: lane.direction ?? direction }
      : { t, dir: direction },
  );
  const leader = new Map(); // group → index of its first lane
  lanes.forEach((lane, i) => {
    const g = lane.group ?? 0;
    if (g > 0 && !leader.has(g)) leader.set(g, i);
  });
  return lanes.map((lane, i) => {
    const g = lane.group ?? 0;
    const src = g > 0 ? timing[leader.get(g)] : timing[i];
    return frac(readPhase(src.t, src.dir) + (lane.offset ?? 0));
  });
}

// ── Pause that holds ─────────────────────────────────────────────────────────

/**
 * Play state for one piece.
 *
 * Without a host clock the person's play and pause are the whole story.
 * Under a host clock (host transport or MIDI clock), the clock decides
 * whether time moves, and the person's pause holds against it: the host's
 * routine events never undo it, and only a fresh start from the host
 * clears it (DrawnQurve's `_userManualPauseInSync`, decided 2026-03).
 *
 * @typedef {{external:boolean, clockRunning:boolean, userPaused:boolean, started:number}} PlayState
 *   external     — a host or MIDI clock drives time
 *   clockRunning — that clock is running (or, without one, the piece plays)
 *   userPaused   — the person paused, and the pause holds
 *   started      — counts starts; a change means "rewind to the start for the direction"
 */

/** @returns {PlayState} */
export function initialPlayState({ external = false, playing = false } = {}) {
  return { external, clockRunning: external ? false : playing, userPaused: false, started: 0 };
}

/**
 * @param {PlayState} s
 * @param {{type:"toggle"} | {type:"clock", running:boolean} | {type:"external", external:boolean}} ev
 *   toggle   — the person pressed play or pause
 *   clock    — the host or MIDI clock started or stopped
 *   external — a host clock appeared or went away
 * @returns {PlayState}
 */
export function playReducer(s, ev) {
  switch (ev.type) {
    case "toggle":
      if (!s.external) {
        const playing = !s.clockRunning;
        return { ...s, clockRunning: playing, started: playing ? s.started + 1 : s.started };
      }
      // Under a stopped host clock there's nothing to pause: the piece is
      // ready and starts with the host. A pause left from before the stop
      // can be let go, so the piece is ready again.
      if (!s.clockRunning) return s.userPaused ? { ...s, userPaused: false } : s;
      return { ...s, userPaused: !s.userPaused };
    case "clock": {
      if (!s.external || ev.running === s.clockRunning) return s;
      // A fresh start from the host clears the person's pause and rewinds.
      return ev.running
        ? { ...s, clockRunning: true, userPaused: false, started: s.started + 1 }
        : { ...s, clockRunning: false };
    }
    case "external":
      if (ev.external === s.external) return s;
      return { external: ev.external, clockRunning: false, userPaused: false, started: s.started };
    default:
      return s;
  }
}

/** Whether time moves for this piece now. */
export function isPlaying(s) {
  return s.clockRunning && !(s.external && s.userPaused);
}

/**
 * What the person is told.
 *  playing — sound is going
 *  paused  — the person paused (under a host clock, the pause holds)
 *  ready   — under a host clock that's stopped: starts with the host
 * @returns {"playing"|"paused"|"ready"}
 */
export function playStatus(s) {
  if (isPlaying(s)) return "playing";
  if (s.external && !s.clockRunning && !s.userPaused) return "ready";
  return "paused";
}

// ── Words ────────────────────────────────────────────────────────────────────
// Whole sentences, never assembled from fragments, so they can be translated
// (DESIGN.md, localization-readiness).

/** Short names, for tooltips and visible labels. */
export const DIRECTION_NAMES = Object.freeze({
  forward: "Forward",
  reverse: "Reverse",
  pingpong: "Ping-pong",
});

/** The state word shown beside the control. */
export const STATUS_WORDS = Object.freeze({
  playing: "Playing",
  paused: "Paused",
  ready: "Ready",
});

/** One line under the control that says what's happening, in full. */
export const STATUS_LINES = Object.freeze({
  playing: "Playing.",
  paused: "Paused.",
  ready: "Ready: starts with the host.",
  pausedHeld: "Paused. Stays paused until you press play or the host starts again.",
});

const SEGMENT_NAMES = Object.freeze({
  forward: {
    playing: "Forward, playing. Press to pause.",
    paused: "Forward, paused. Press to play.",
    ready: "Forward, ready to start with the host.",
    pausedStopped: "Forward, paused. Press to start with the host.",
    other: "Forward. Press to play forward.",
  },
  reverse: {
    playing: "Reverse, playing. Press to pause.",
    paused: "Reverse, paused. Press to play.",
    ready: "Reverse, ready to start with the host.",
    pausedStopped: "Reverse, paused. Press to start with the host.",
    other: "Reverse. Press to play in reverse.",
  },
  pingpong: {
    playing: "Ping-pong, playing. Press to pause.",
    paused: "Ping-pong, paused. Press to play.",
    ready: "Ping-pong, ready to start with the host.",
    pausedStopped: "Ping-pong, paused. Press to start with the host.",
    other: "Ping-pong. Press to play back and forth.",
  },
});

/**
 * The accessible name of one direction segment.
 * @param {"forward"|"reverse"|"pingpong"} dir this segment
 * @param {"forward"|"reverse"|"pingpong"} current the chosen direction
 * @param {PlayState} s
 */
export function segmentName(dir, current, s) {
  const names = SEGMENT_NAMES[dir] ?? SEGMENT_NAMES.forward;
  if (dir !== current) return names.other;
  const status = playStatus(s);
  if (status === "paused" && s.external && !s.clockRunning) return names.pausedStopped;
  return names[status];
}

/** The status line for a state. */
export function statusLine(s) {
  const status = playStatus(s);
  if (status === "paused" && s.external && s.clockRunning) return STATUS_LINES.pausedHeld;
  return STATUS_LINES[status];
}

/**
 * Loop length in words, e.g. "4 beats", "1 beat", "2.5 s".
 * @param {{mode:"free"|"sync", seconds?:number, beats?:number}} loop
 */
export function loopLengthText(loop) {
  if (loop.mode === "sync") {
    const b = clamp(Math.round(loop.beats ?? 4), SYNC_BEATS.min, SYNC_BEATS.max);
    return b === 1 ? "1 beat" : `${b} beats`;
  }
  const s = clamp(loop.seconds ?? 2, FREE_SECONDS.min, FREE_SECONDS.max);
  return `${Number(s.toFixed(s < 1 ? 2 : 1))} s`;
}

// ── Playhead position ────────────────────────────────────────────────────────
// Plugins and standalone apps report their clock to the page about ten times
// a second (GloriArp's and Consort's "transport" message: playing, beat,
// bpm). The page moves the playhead on between reports at the reported
// tempo, as Consort's pluginTick does, so it glides instead of jumping.

/**
 * Where the clock is now, in beats.
 *
 * With a direction, a report also carries `travel`: how far the playhead has
 * gone, always forward (over twice the clip for ping-pong). The page runs the
 * travel on and maps it into the clip, so reverse glides back and ping-pong
 * turns at the ends, as the scheduler does.
 * @param {{playing?:boolean, beat?:number, bpm?:number, at?:number, travel?:number, direction?:string} | null} report
 *   the last report: `beat` = position in beats (negative or missing = not
 *   running), `at` = when it came (ms, same clock as `now`)
 * @param {number} now ms
 * @param {number} [lengthBeats] wrap at this length (a looping clip)
 * @returns {number | null} null when not running
 */
export function beatAt(report, now, lengthBeats) {
  if (!report || report.playing === false || typeof report.beat !== "number" || !(report.beat >= 0)) return null;
  const bpm = report.bpm > 0 ? report.bpm : 120;
  const moved = (Math.max(0, now - (report.at ?? now)) / 60000) * bpm;
  const dir = report.direction;
  if (lengthBeats > 0 && (dir === "reverse" || dir === "pingpong") && typeof report.travel === "number" && report.travel >= 0)
    return travelToBeat(report.travel + moved, lengthBeats, dir);
  let b = report.beat + moved;
  if (lengthBeats > 0) b %= lengthBeats;
  return b;
}

/**
 * The place in a clip of `length` beats after `travel` beats of play in a
 * direction: reverse starts at the end, ping-pong goes there and back over
 * twice the length. The same mapping as the scheduler's clipPosition.
 * @param {number} travel
 * @param {number} length
 * @param {"forward"|"reverse"|"pingpong"} direction
 */
export function travelToBeat(travel, length, direction) {
  if (!(length > 0)) return 0;
  if (direction === "reverse") {
    const u = travel % length;
    return u <= 0 ? 0 : length - u;
  }
  if (direction === "pingpong") {
    const u = travel % (2 * length);
    return u < length ? u : 2 * length - u;
  }
  return travel % length;
}

/**
 * A beat position in words, counted from 1: 9.5 beats in 4/4 → "Bar 3, beat 2".
 * @param {number | null} beat
 * @param {number} [beatsPerBar]
 */
export function positionText(beat, beatsPerBar = 4) {
  if (typeof beat !== "number" || !(beat >= 0)) return "";
  const per = Math.max(1, Math.round(beatsPerBar));
  const whole = Math.floor(beat + 1e-9);
  return `Bar ${Math.floor(whole / per) + 1}, beat ${(whole % per) + 1}`;
}
