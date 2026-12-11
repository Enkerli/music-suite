/**
 * Piano roll — read-only clip/progression display with playhead.
 * Canvas-based (MIDIcurator's renderer informed the look); the layout is
 * a pure function so it tests without a canvas. Editing stays app-level
 * (MIDIcurator keeps its own interactive roll); this component is for
 * SHOWING shapes: ProgGenie's progression view, clip previews, gallery.
 *
 * Notes are in beats: { startBeat, lengthBeats, pitch, velocity? }.
 *
 * A canvas is a picture to a screen reader, and a dense one for anyone
 * reading it at a glance. So the roll carries its notes as text too: a list
 * under a "Notes" disclosure, grouped by onset ("Bar 1, beat 1: C4 E4 G4,
 * 2 beats"), that a screen reader reads, a keyboard reaches, and anyone
 * can open to check what's sounding.
 */

const SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
// Context-free pitch display (no chord/scale to spell from): chromatic names
// are correct here, per CONVENTIONS.md. Middle C (MIDI 60) is C4.
const noteName = (m) => SHARP[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

const num = (x) => String(Math.round(x * 100) / 100);
const beats = (x) => `${num(x)} beat${x === 1 ? "" : "s"}`;

/**
 * Pure: the notes as lines of text, grouped by onset, in time order.
 * @param {Array<{startBeat:number,lengthBeats:number,pitch:number}>} notes
 * @param {{ beatsPerBar?: number }} [opts]
 * @returns {string[]}
 */
export function describeNotes(notes, { beatsPerBar = 4 } = {}) {
  const groups = new Map();
  for (const n of notes) {
    const k = Math.round(n.startBeat * 1000) / 1000;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(n);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([start, group]) => {
      group.sort((a, b) => a.pitch - b.pitch);
      const bar = Math.floor(start / beatsPerBar) + 1;
      const beat = (start % beatsPerBar) + 1;
      const where = `Bar ${bar}, beat ${num(beat)}`;
      const lengths = new Set(group.map((n) => n.lengthBeats));
      const names = lengths.size === 1
        ? `${group.map((n) => noteName(n.pitch)).join(" ")}, ${beats(group[0].lengthBeats)}`
        : group.map((n) => `${noteName(n.pitch)} ${beats(n.lengthBeats)}`).join(", ");
      return `${where}: ${names}`;
    });
}

/** Pure layout: note rectangles in unit space (x: beats→px, y: pitch rows). */
export function layoutNotes(notes, { width, height, lengthBeats, padSemitones = 2 } = {}) {
  if (!notes.length) return { rects: [], lo: 48, hi: 72, pxPerBeat: 0, rowH: 0 };
  let lo = Math.min(...notes.map((n) => n.pitch)) - padSemitones;
  let hi = Math.max(...notes.map((n) => n.pitch)) + padSemitones;
  if (hi - lo < 12) {
    const extra = 12 - (hi - lo);
    lo -= Math.floor(extra / 2);
    hi += Math.ceil(extra / 2);
  }
  const span = lengthBeats || Math.max(...notes.map((n) => n.startBeat + n.lengthBeats));
  const pxPerBeat = width / span;
  const rowH = height / (hi - lo + 1);
  const rects = notes.map((n) => ({
    x: n.startBeat * pxPerBeat,
    y: (hi - n.pitch) * rowH,
    w: Math.max(2, n.lengthBeats * pxPerBeat - 1),
    h: Math.max(2, rowH - 1),
    velocity: n.velocity ?? 96,
    pitch: n.pitch,
  }));
  return { rects, lo, hi, pxPerBeat, rowH };
}

const cssVar = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * @param {Element} el host element (emptied)
 * @param {object} [opts]
 * @param {Array} [opts.notes]
 * @param {number} [opts.lengthBeats] clip length (0 = derive from notes)
 * @param {number} [opts.beatsPerBar]
 * @param {number} [opts.playheadBeat] negative = hidden
 * @param {number} [opts.height] CSS px
 * @param {"details"|"hidden"|"none"} [opts.noteList] the notes as text:
 *   "details" (default) a closed "Notes" disclosure under the roll;
 *   "hidden" read by screen readers only; "none" off (the host already
 *   lists the notes some other way)
 */
export function createPianoRoll(el, opts = {}) {
  const state = {
    notes: [],
    lengthBeats: 0,
    beatsPerBar: 4,
    playheadBeat: -1,
    height: 160,
    noteList: "details",
    ...opts,
  };

  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Piano roll");

  // The notes as text (see the header comment).
  const list = document.createElement("ol");
  list.className = "es-piano-roll-list";
  list.setAttribute("aria-label", "Notes");
  let listHost = null;
  let summary = null;
  if (state.noteList === "details") {
    listHost = document.createElement("details");
    listHost.className = "es-piano-roll-notes";
    summary = document.createElement("summary");
    listHost.append(summary, list);
  } else if (state.noteList === "hidden") {
    listHost = list;
    list.style.cssText =
      "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";
  }
  el.replaceChildren(...(listHost ? [canvas, listHost] : [canvas]));

  let listedNotes = null, listedBpb = null;
  function renderList() {
    if (!listHost || (listedNotes === state.notes && listedBpb === state.beatsPerBar)) return;
    listedNotes = state.notes; listedBpb = state.beatsPerBar;
    const lines = describeNotes(state.notes, { beatsPerBar: state.beatsPerBar });
    list.replaceChildren(...lines.map((t) => {
      const li = document.createElement("li");
      li.textContent = t;
      return li;
    }));
    const count = state.notes.length;
    canvas.setAttribute("aria-label", `Piano roll, ${count} note${count === 1 ? "" : "s"}`);
    if (summary) summary.textContent = `Notes (${count})`;
  }

  function render() {
    renderList();
    const width = el.clientWidth || 480;
    const dpr = globalThis.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = state.height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${state.height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return; // non-browser environment: layout still testable
    ctx.scale(dpr, dpr);

    ctx.fillStyle = cssVar("--es-bg-sunken");
    ctx.fillRect(0, 0, width, state.height);
    if (!state.notes.length) return;

    const { rects, lo, hi, pxPerBeat, rowH } = layoutNotes(state.notes, {
      width,
      height: state.height,
      lengthBeats: state.lengthBeats,
    });

    // Octave guides (C rows) then bar/beat grid.
    ctx.fillStyle = cssVar("--es-border-soft");
    for (let p = lo; p <= hi; p++)
      if (p % 12 === 0) ctx.fillRect(0, (hi - p) * rowH, width, 1);
    const span = state.lengthBeats || Math.max(...state.notes.map((n) => n.startBeat + n.lengthBeats));
    for (let b = 0; b <= span; b++) {
      ctx.fillStyle = cssVar(b % state.beatsPerBar === 0 ? "--es-border-strong" : "--es-border");
      ctx.fillRect(b * pxPerBeat, 0, 1, state.height);
    }

    // Notes: accent fill, velocity → alpha.
    const accent = cssVar("--es-accent");
    for (const r of rects) {
      ctx.globalAlpha = 0.45 + 0.55 * (r.velocity / 127);
      ctx.fillStyle = accent;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    ctx.globalAlpha = 1;

    if (state.playheadBeat >= 0) {
      ctx.fillStyle = cssVar("--es-fg");
      ctx.fillRect(state.playheadBeat * pxPerBeat - 1, 0, 2, state.height);
    }
  }

  render();
  const onResize = () => render();
  globalThis.addEventListener?.("resize", onResize);

  return {
    update(next) {
      Object.assign(state, next);
      render();
    },
    /** Cheap path for 10 Hz transport streams. */
    setPlayhead(beat) {
      state.playheadBeat = beat;
      render();
    },
    destroy() {
      globalThis.removeEventListener?.("resize", onResize);
      canvas.remove();
      listHost?.remove();
    },
  };
}
