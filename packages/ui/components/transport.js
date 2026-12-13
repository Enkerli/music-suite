/**
 * Transport — the suite's one playback control, after DrawnQurve.
 *
 * createTransport(el, opts) → handle, like the other create*(el, opts)
 * components. Behaviour only; the look lives in components.css (.es-transport*).
 * The rules come from ../playback.js, so every piece behaves the same way:
 *
 *  - Direction doubles as play: press another direction to change it,
 *    press the lit one to play or pause. A dot on the lit segment shows the
 *    state, and the state is also a visible word and part of each segment's
 *    name ("Forward, playing. Press to pause."). A piece with no direction
 *    passes `directions: ["forward"]` and gets a plain Play and Pause button.
 *  - Pause that holds: the control only reports presses (`onToggle`); the
 *    page runs `playReducer`, so a pause survives the host's routine events.
 *  - Free or Sync length: one toggle and one slider whose unit follows,
 *    seconds or beats, with the length in words beside it.
 *  - The clock in use, in words: host, MIDI clock or the piece's own clock
 *    (with its tempo box only then).
 *  - Where the playhead is, in words ("Bar 3, beat 2"), for standalone apps
 *    and anyone who turned motion off. Feed it from createPlayhead's frames.
 *
 * Keys: Tab reaches the control; arrows move between directions; Space or
 * Enter presses. bindPlayKey() adds Space-to-play for the whole page.
 */

import {
  DIRECTIONS, DIRECTION_NAMES, STATUS_WORDS, FREE_SECONDS, SYNC_BEATS,
  playStatus, segmentName, statusLine, loopLengthText, initialPlayState, positionText,
} from "../playback.js";

const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  reverse: { w: 16, d: "M10 3L4 8l6 5V3z" },
  // Ping-pong: forward then reverse, meeting in the middle (a bow tie), narrower than the arrows beside it.
  pingpong: { w: 20, d: "M3 4l7 4-7 4V4zm14 0v8l-7-4 7-4z" },
  forward: { w: 16, d: "M6 3l6 5-6 5V3z" },
  pause: { w: 16, d: "M4 3h3v10H4zM9 3h3v10H9z" },
};

function icon(name) {
  const { w, d } = ICONS[name];
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", `0 0 ${w} 16`);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "currentColor");
  svg.appendChild(path);
  return svg;
}

// Free length is spread on a log scale, so short loops get as much of the
// slider as long ones (0.25 s … 20 s).
const FREE_LOG = [Math.log(FREE_SECONDS.min), Math.log(FREE_SECONDS.max)];
const toSlider = (secs) =>
  Math.round(((Math.log(secs) - FREE_LOG[0]) / (FREE_LOG[1] - FREE_LOG[0])) * 1000);
const fromSlider = (v) => {
  const secs = Math.exp(FREE_LOG[0] + (v / 1000) * (FREE_LOG[1] - FREE_LOG[0]));
  return Math.round(secs / FREE_SECONDS.step) * FREE_SECONDS.step;
};

/** The clock in words. Whole strings with the tempo as a number. */
export function clockText(clock) {
  const bpm = Math.round(clock?.bpm ?? 0);
  switch (clock?.source) {
    case "host": return bpm ? `Host, ${bpm} BPM` : "Host";
    case "midi": return bpm ? `MIDI clock, ${bpm} BPM` : "MIDI clock";
    default: return "Own clock";
  }
}

/**
 * @param {Element} el host element (emptied)
 * @param {object} [opts]
 * @param {string[]} [opts.directions] which directions this piece offers (default all three)
 * @param {"forward"|"reverse"|"pingpong"} [opts.direction]
 * @param {import("../playback.js").PlayState} [opts.state]
 * @param {{mode:"free"|"sync", seconds?:number, beats?:number} | null} [opts.loop] null hides the loop controls
 * @param {boolean} [opts.freeAllowed] offer Free (seconds); note players keep beats only
 * @param {{source:"host"|"midi"|"own", bpm?:number} | null} [opts.clock] null: no clock or tempo shown (the page has its own)
 * @param {number | null} [opts.position] playhead position in beats; null hides it
 * @param {number} [opts.beatsPerBar]
 * @param {string | null} [opts.unavailable] why there is nothing to play: the button stays pressable
 *   (onToggle still runs, so the page can say why) and is marked aria-disabled with this as its title
 * @param {string} [opts.label] accessible name of the whole control
 * @param {(dir:string)=>void} [opts.onDirection]
 * @param {()=>void} [opts.onToggle]
 * @param {(loop:object)=>void} [opts.onLoop]
 * @param {(bpm:number)=>void} [opts.onTempo]
 */
export function createTransport(el, opts = {}) {
  const s = {
    directions: [...DIRECTIONS],
    direction: "forward",
    state: initialPlayState(),
    loop: null,
    freeAllowed: true,
    clock: { source: "own", bpm: 120 },
    label: "Playback",
    position: null,
    beatsPerBar: 4,
    unavailable: null,
    onDirection: null, onToggle: null, onLoop: null, onTempo: null,
    ...opts,
  };

  el.replaceChildren();
  const root = document.createElement("div");
  root.className = "es-transport";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", s.label);

  // ── Direction + play ──────────────────────────────────────────────────────
  const seg = document.createElement("div");
  seg.className = "es-transport-seg";
  const buttons = new Map();
  for (const dir of DIRECTIONS) {
    if (!s.directions.includes(dir)) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "es-transport-btn";
    b.dataset.dir = dir;
    const dot = document.createElement("span");
    dot.className = "es-transport-dot";
    dot.setAttribute("aria-hidden", "true");
    b.append(icon(dir), dot);
    b.addEventListener("click", () => {
      if (dir === s.direction) s.onToggle?.();
      else s.onDirection?.(dir);
    });
    buttons.set(dir, b);
    seg.appendChild(b);
  }
  // Arrows move between directions (roving focus), as in a toolbar.
  seg.addEventListener("keydown", (e) => {
    const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    if (!(e.key in keys) || buttons.size < 2) return;
    const list = [...buttons.values()];
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    list[(i + keys[e.key] + list.length) % list.length].focus();
  });

  const word = document.createElement("span");
  word.className = "es-transport-word";
  word.setAttribute("aria-hidden", "true"); // the live line below says it in full

  // Position in words. Not a live region: it changes every beat.
  const pos = document.createElement("span");
  pos.className = "es-transport-pos es-num";

  // ── Clock ─────────────────────────────────────────────────────────────────
  const clockWrap = document.createElement("span");
  clockWrap.className = "es-transport-clock";
  const clockChip = document.createElement("span");
  clockChip.className = "es-badge";
  const tempoLabel = document.createElement("label");
  tempoLabel.className = "es-transport-tempo";
  const tempoText = document.createElement("span");
  tempoText.textContent = "Tempo";
  const tempo = document.createElement("input");
  tempo.type = "number";
  tempo.className = "es-control es-num";
  tempo.min = "20"; tempo.max = "400"; tempo.step = "1";
  tempo.setAttribute("aria-label", "Tempo, beats per minute");
  const bpmText = document.createElement("span");
  bpmText.textContent = "BPM";
  bpmText.setAttribute("aria-hidden", "true");
  tempoLabel.append(tempoText, tempo, bpmText);
  tempo.addEventListener("change", () => {
    const v = Math.min(400, Math.max(20, Number(tempo.value) || 120));
    tempo.value = String(v);
    s.onTempo?.(v);
  });
  clockWrap.append(clockChip, tempoLabel);

  // ── Loop length ───────────────────────────────────────────────────────────
  const loopWrap = document.createElement("span");
  loopWrap.className = "es-transport-loop";
  const modeBtn = document.createElement("button");
  modeBtn.type = "button";
  modeBtn.className = "es-btn es-small";
  modeBtn.addEventListener("click", () => {
    if (!s.loop || !s.freeAllowed) return;
    s.onLoop?.({ ...s.loop, mode: s.loop.mode === "sync" ? "free" : "sync" });
  });
  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "es-transport-length";
  slider.setAttribute("aria-label", "Loop length");
  const lengthOut = document.createElement("output");
  lengthOut.className = "es-num";
  lengthOut.setAttribute("aria-hidden", "true"); // the slider's value text says it
  slider.addEventListener("input", () => {
    if (!s.loop) return;
    const v = Number(slider.value);
    const next = s.loop.mode === "sync" ? { ...s.loop, beats: v } : { ...s.loop, seconds: fromSlider(v) };
    lengthOut.textContent = loopLengthText(next);
    slider.setAttribute("aria-valuetext", loopLengthText(next));
    s.onLoop?.(next);
  });
  loopWrap.append(modeBtn, slider, lengthOut);

  const live = document.createElement("p");
  live.className = "es-sr-only";
  live.setAttribute("aria-live", "polite");

  root.append(seg, word, pos, clockWrap, loopWrap, live);
  el.appendChild(root);

  function render() {
    const status = playStatus(s.state);
    const plain = buttons.size === 1;
    root.dataset.status = status;
    // No directions (a plugin under a host that starts and stops it): no buttons to show.
    seg.hidden = buttons.size === 0;
    for (const [dir, b] of buttons) {
      const active = dir === s.direction || plain;
      b.classList.toggle("es-active", active);
      b.setAttribute("aria-pressed", String(active && status === "playing"));
      b.tabIndex = active ? 0 : -1;
      b.title = s.unavailable || (plain ? STATUS_WORDS[status] : DIRECTION_NAMES[dir]);
      // Nothing to play: aria-disabled, not disabled, so it stays focusable and a press can say why.
      if (s.unavailable) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
      if (plain) {
        // One plain button: the icon shows what a press does.
        b.replaceChild(icon(status === "playing" ? "pause" : "forward"), b.firstChild);
        b.setAttribute("aria-label", status === "playing" ? "Pause" : "Play");
      } else {
        b.setAttribute("aria-label", segmentName(dir, s.direction, s.state));
      }
    }
    word.textContent = STATUS_WORDS[status];
    const where = positionText(s.position, s.beatsPerBar);
    pos.hidden = !where;
    if (pos.textContent !== where) pos.textContent = where;
    const line = statusLine(s.state);
    if (live.textContent !== line) live.textContent = line;

    // clock: null leaves the clock and tempo to the page (one that has its own).
    clockWrap.hidden = s.clock === null;
    const own = !s.clock || s.clock.source === "own";
    clockChip.textContent = clockText(s.clock);
    tempoLabel.hidden = !own;
    if (own && document.activeElement !== tempo) tempo.value = String(Math.round(s.clock?.bpm ?? 120));

    loopWrap.hidden = !s.loop;
    if (s.loop) {
      const sync = s.loop.mode === "sync" || !s.freeAllowed;
      modeBtn.hidden = !s.freeAllowed;
      modeBtn.textContent = sync ? "Sync" : "Free";
      modeBtn.setAttribute("aria-label", sync
        ? "Loop length in beats. Press for seconds."
        : "Loop length in seconds. Press for beats.");
      const loop = sync ? { ...s.loop, mode: "sync" } : s.loop;
      if (sync) {
        slider.min = String(SYNC_BEATS.min); slider.max = String(SYNC_BEATS.max); slider.step = "1";
        slider.value = String(Math.round(loop.beats ?? 4));
      } else {
        slider.min = "0"; slider.max = "1000"; slider.step = "1";
        slider.value = String(toSlider(Math.min(FREE_SECONDS.max, Math.max(FREE_SECONDS.min, loop.seconds ?? 2))));
      }
      lengthOut.textContent = loopLengthText(loop);
      slider.setAttribute("aria-valuetext", loopLengthText(loop));
    }
  }
  render();

  return {
    /** Merge new options (state, direction, loop, clock…) and redraw. */
    update(partial) { Object.assign(s, partial); render(); },
    destroy() { root.remove(); },
    root,
  };
}

/**
 * Space plays or pauses from anywhere on the page, Twirl's rule: except
 * while typing, on a control that uses Space itself, or inside an open
 * panel or dialog. Shift+Space restarts, when `onRestart` is given.
 * @returns {() => void} removes the listener
 */
export function bindPlayKey(onToggle, { root = document, onRestart } = {}) {
  const handler = (e) => {
    if (e.code !== "Space" && e.key !== " ") return;
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t instanceof Element) {
      if (t.closest("input, textarea, select, button, summary, [contenteditable=''], [contenteditable='true'], [role='slider'], [role='button'], [role='menuitem'], [role='option']")) return;
      if (t.closest("dialog[open], [role='dialog'], [data-es-panel]")) return;
    }
    e.preventDefault();
    if (e.shiftKey && onRestart) onRestart();
    else onToggle();
  };
  root.addEventListener("keydown", handler);
  return () => root.removeEventListener("keydown", handler);
}
