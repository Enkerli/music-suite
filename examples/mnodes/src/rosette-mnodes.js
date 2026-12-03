/**
 * Rosette: the MNodes side: the Script node's callbacks, the clock, the input
 * notes and the drawing. build.mjs puts HARMONY, QUALITIES and rosette-core.js
 * above this, in one Script.
 *
 * Wiring (project.json does it):
 *   In 1  <- MIDI To Data: Note Number      (held notes: they become the chord)
 *   In 2  <- MIDI To Data: Gate
 *   Out 1 -> Scene: Objects                 (the rosette and its controls, drawn here)
 *   Out 2 -> the chord's name, as text
 *   MIDI 1 -> the petals' notes (to a Poly Module voice, and to MIDI Out for the DAW)
 *   MIDI 2 -> the chord pads, ProgGenie-voiced (channel 2)
 *
 * Time: with the DAW (or MNodes' transport) playing, the beat is the
 * transport's. Stopped, PLAY runs Rosette on its own: the beat comes from now()
 * and the tempo, from the moment PLAY was pressed. Either way each tick plans
 * the beats from where the last tick stopped to a little ahead, and every note
 * goes out with `at`, on its exact sample.
 *
 * The lines, as Harmony Bloom has them: drag on the rosette to draw one (up to
 * MAX_LINES), drag a line to move it, drag an end to turn or stretch it,
 * double-click (or right-click) a line to take it away. They are kept with the
 * project. A note that plays flashes where its petal crossed the line, at the
 * moment it sounds; a crossing that density or chance left out does not.
 */

const LOOKAHEAD = 0.25;            // beats planned past the beat now
const W = 520, H = 620, CX = 260, CY = 250, R1 = 200;   // the drawing's units; R1 the outer ring
const TOP = 8, BOTTOM = 466;       // where lines can be drawn (above the progression and the controls)
const MAX_LINES = 8, MIN_LINE = 12;
const INK = "#1d1b17", PAPER = "#f4efe4", ACCENT = "#c2410c", SOFT = "#8a8173", RING = "#d9cfbd";
const KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

let cfg, harmony, held = [], lastNote = 60, until = null, freeStart = null, freeBpm = 100;
let c = null, petalDots = [], lineObjs = [], chordText = null, progText = null;
let pending = [], petalLit = [], lineLit = [], drawing = null;

// ---------------------------------------------------------------- harmony

/** The progression as chords: labels, symbols, pitch classes and the pads' voicing, led one to the next. */
function buildHarmony() {
  const labels = generateProgression(HARMONY, cfg.mode, cfg.chords, cfg.seed);
  const chords = [];
  let prev = null;
  for (const label of labels) {
    const r = realize(HARMONY, cfg.mode, label, cfg.tonic);
    const pad = voiceLead(prev, r.pcs, cfg.padLow);
    prev = pad;
    chords.push({ label, symbol: symbolOf(HARMONY, cfg.mode, label, cfg.tonic), pcs: r.pcs, pad });
  }
  return chords;
}

/** The chord at a beat: the held notes when two or more are held, else the progression's. */
function harmonyAt(beat) {
  if (held.length >= 2) {
    const pcs = [];
    for (const n of held) if (pcs.indexOf(mod12(n)) < 0) pcs.push(mod12(n));
    return { pcs, pad: held.slice().sort((a, b) => a - b), symbol: nameChord(QUALITIES, held) || "held" };
  }
  return harmony[chordIndexAt(cfg, beat, harmony.length)];
}

// ---------------------------------------------------------------- the clock

/** The beat now, and the time a beat falls at: the transport's when it plays, else our own from PLAY. */
function clock() {
  const t = transport();
  if (t.playing) return { beat: t.beat, at: (b) => atBeat(b), bpm: t.bpm, running: true };
  if (freeStart === null) return { beat: 0, at: null, bpm: freeBpm, running: false };
  const spb = 60 / freeBpm;
  return { beat: (now() - freeStart) / spb, at: (b) => freeStart + b * spb, bpm: freeBpm, running: true };
}

function onTick() {
  const k = clock();
  if (!k.running) {
    until = null;
    pending = [];
    draw(null);
    return;
  }
  // From where the last tick stopped; afresh after a stop or a jump of the transport (a loop, a locate).
  let b0 = until === null || k.beat < until - 2 * LOOKAHEAD || k.beat > until + 4 ? k.beat : until;
  const b1 = k.beat + LOOKAHEAD;
  if (b1 > b0) {
    const p = plan(cfg, b0, b1, harmonyAt);
    const spb = 60 / k.bpm;
    for (const n of p.notes) {
      const at = k.at(n.beat);
      note(1, n.pitch, n.velocity, n.length * spb, { at, channel: n.channel });
      pending.push({ at, petal: n.petal, gate: n.gate, angle: n.angle });   // its flash, when it sounds
    }
    for (const pad of p.pads)
      for (const n of pad.notes) note(2, n, 64, pad.length * spb * 0.97, { at: k.at(pad.beat), channel: 2 });
    until = b1;
  }
  flashDue();
  draw(k.beat);
}

// ---------------------------------------------------------------- the input notes

function onInput(n, value) {
  if (n === 1) {
    lastNote = Math.round(value);
  } else if (n === 2) {               // MIDI To Data sends Note Number before Gate
    const i = held.indexOf(lastNote);
    if (value > 0 && i < 0) held.push(lastNote);
    if (!(value > 0) && i >= 0) held.splice(i, 1);
  }
}

// ---------------------------------------------------------------- the drawing

const ringOf = (i) => R1 * ringRadius(cfg, i);
const polar = (angle, r) => { const p = pointAt(angle, r); return [CX + p[0], CY + p[1]]; };
const toUnits = (x, y) => [(x - CX) / R1, (y - CY) / R1];
const toCanvas = (x, y) => [CX + x * R1, CY + y * R1];
const clampX = (x) => Math.max(TOP, Math.min(W - TOP, x));
const clampY = (y) => Math.max(TOP, Math.min(BOTTOM, y));

/** Everything, made again whenever what is drawn changes in number (petals, lines, the key). */
function layout() {
  c.clear();
  c.size(W, H);
  c.background(PAPER);
  petalDots = [];
  lineObjs = [];
  petalLit = [];
  lineLit = [];
  for (let i = 0; i < cfg.petals; i++)
    c.circle({ x: CX, y: CY, r: ringOf(i), stroke: RING, strokeWidth: 1, fill: "#00000000", interactive: false });
  chordText = c.text({ x: CX, y: CY + 6, text: "", size: 22, align: "center", fill: INK, interactive: false });
  for (let j = 0; j < cfg.gates.length; j++) lineObjs.push(makeLine(j));
  for (let i = 0; i < cfg.petals; i++)          // a Scene keeps at most 8 trails: the inner petals have them
    petalDots.push(c.circle({ x: CX, y: CY - ringOf(i), r: 7, fill: INK, trail: i < 8 ? 0.3 : 0, interactive: false }));
  progText = c.text({ x: CX, y: 482, text: harmony.map((h) => h.symbol).join("  "), size: 13, align: "center",
    fill: SOFT, maxTextWidth: 490, interactive: false });
  c.text({ x: CX, y: 606, size: 10, align: "center", fill: SOFT, interactive: false, maxTextWidth: 500,
    text: "drag: draw a line  /  drag a line or an end: move it  /  double-click a line: remove it" });
  controls();
  listen();
}

/** Line j, its two ends to drag, and what the mouse does to them. */
function makeLine(j) {
  const g = cfg.gates[j];
  const [x1, y1] = toCanvas(g.x1, g.y1), [x2, y2] = toCanvas(g.x2, g.y2);
  const line = c.line({ x1, y1, x2, y2, stroke: SOFT, width: 2, cap: "round", hitPad: 7, cursor: "move",
    tooltip: "drag to move, double-click to remove" });
  const ends = [c.circle({ x: x1, y: y1, r: 4, fill: SOFT, hitPad: 6, cursor: "grab" }),
    c.circle({ x: x2, y: y2, r: 4, fill: SOFT, hitPad: 6, cursor: "grab" })];
  const o = { line, ends };
  line.on("drag", (e) => {
    const p = toCanvas(cfg.gates[j].x1, cfg.gates[j].y1), q = toCanvas(cfg.gates[j].x2, cfg.gates[j].y2);
    const dx = Math.max(TOP - Math.min(p[0], q[0]), Math.min(W - TOP - Math.max(p[0], q[0]), e.dx));
    const dy = Math.max(TOP - Math.min(p[1], q[1]), Math.min(BOTTOM - Math.max(p[1], q[1]), e.dy));
    moveEnd(j, 0, p[0] + dx, p[1] + dy);
    moveEnd(j, 1, q[0] + dx, q[1] + dy);
    if (e.stop) e.stop();
  });
  const remove = (e) => {
    if (e && e.stop) e.stop();
    cfg.gates.splice(j, 1);
    layout();
  };
  line.on("doubleclick", remove);
  line.on("rightclick", remove);
  for (let k = 0; k < 2; k++) {
    ends[k].on("drag", (e) => { moveEnd(j, k, clampX(e.x), clampY(e.y)); if (e.stop) e.stop(); });
    ends[k].on("dragstart", (e) => { if (e.stop) e.stop(); });
  }
  line.on("dragstart", (e) => { if (e.stop) e.stop(); });
  return o;
}

/** One end of line j to a point of the Scene: the line, its handle and the kept line follow. */
function moveEnd(j, k, x, y) {
  const g = cfg.gates[j], o = lineObjs[j];
  const [ux, uy] = toUnits(x, y);
  if (k === 0) { g.x1 = ux; g.y1 = uy; o.line.set({ x1: x, y1: y }); }
  else { g.x2 = ux; g.y2 = uy; o.line.set({ x2: x, y2: y }); }
  o.ends[k].set({ x, y });
}

/**
 * Drawing a new line: from where the drag starts on the rosette, to where it
 * ends. Heard on the Scene, after its objects: a drag on a line or a control
 * never gets here. Made again with the drawing (in case clear() lets them go),
 * the ones before taken off first.
 */
let heard = null;
function listen() {
  if (heard) for (const name in heard) c.off(name, heard[name]);
  heard = {};
  heard.dragstart = (e) => {
    const x = e.x - (e.totalX || 0), y = e.y - (e.totalY || 0);
    if (y > BOTTOM || cfg.gates.length >= MAX_LINES) return;
    const [ux, uy] = toUnits(x, y);
    cfg.gates.push({ x1: ux, y1: uy, x2: ux, y2: uy, octave: 0, chance: 1, channel: 1 });
    drawing = cfg.gates.length - 1;
    lineObjs.push(makeLine(drawing));
    moveEnd(drawing, 1, clampX(e.x), clampY(e.y));
  };
  heard.drag = (e) => { if (drawing !== null) moveEnd(drawing, 1, clampX(e.x), clampY(e.y)); };
  heard.dragend = () => {
    if (drawing === null) return;
    const g = cfg.gates[drawing];
    drawing = null;
    if (Math.hypot(g.x2 - g.x1, g.y2 - g.y1) * R1 < MIN_LINE) cfg.gates.pop();
    layout();                         // the new line's handlers, numbered with the rest
  };
  for (const name in heard) c.on(name, heard[name]);
}

/** The notes whose time has come: a ring of light where each crossed its line, its petal and its line lit. */
function flashDue() {
  if (!c) return;
  const t = now(), keep = [];
  for (const f of pending) {
    if (f.at > t) { keep.push(f); continue; }
    if (f.petal >= cfg.petals) continue;
    const [x, y] = polar(f.angle, ringOf(f.petal));
    const ring = c.circle({ x, y, r: 6, fill: "#00000000", stroke: ACCENT, strokeWidth: 2.5, opacity: 0.9, interactive: false });
    ring.animate({ r: 20, opacity: 0 }, { duration: 0.45, ease: "outCubic" }, () => ring.remove());
    petalLit[f.petal] = t + 0.12;
    lineLit[f.gate] = t + 0.1;
  }
  pending = keep;
}

/** Where the petals are: from the beat, not from a counter. A petal and its line light as its note sounds. */
function draw(beat) {
  if (!c) return;
  const t = now();
  for (let i = 0; i < petalDots.length; i++) {
    const a = beat === null ? (cfg.stagger * i) / cfg.petals : petalAngle(cfg, i, beat);
    const [x, y] = polar(a, ringOf(i));
    const lit = petalLit[i] > t;
    petalDots[i].set({ x, y, fill: lit ? ACCENT : INK, r: lit ? 10 : 7 });
  }
  for (let j = 0; j < lineObjs.length; j++) {
    const lit = lineLit[j] > t;
    lineObjs[j].line.set({ stroke: lit ? ACCENT : SOFT, width: lit ? 3 : 2 });
  }
  const h = beat === null ? harmony[0] : harmonyAt(beat);
  const name = h.symbol || "";
  if (chordText && chordText.get("text") !== name) {
    chordText.set({ text: name });
    out(2, name);
  }
}

/** The controls, under the rosette. Each is kept with the project under its name; `param` puts it in the DAW. */
function controls() {
  c.theme({ accent: ACCENT, body: "#e9e1d2", edge: "#cfc4b0", track: RING, text: INK, label: SOFT, font: 11 });
  const y = 540, again = () => { harmony = buildHarmony(); layout(); };
  c.knob({ x: 40, y, size: 52, name: "density", label: "DENSITY", value: cfg.density, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.density = v; } });
  c.knob({ x: 104, y, size: 52, name: "spread", label: "SPREAD", value: cfg.spread, min: -3, max: 3, step: 1, param: true,
    onChange: (v) => { cfg.spread = Math.round(v); } });
  c.knob({ x: 168, y, size: 52, name: "petals", label: "PETALS", value: cfg.petals, min: 2, max: 16, step: 1,
    onChange: (v) => { if (Math.round(v) !== cfg.petals) { cfg.petals = Math.round(v); layout(); } } });
  c.knob({ x: 232, y, size: 52, name: "stagger", label: "STAGGER", value: cfg.stagger, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.stagger = v; } });
  c.knob({ x: 296, y, size: 52, name: "key", label: "KEY", value: cfg.tonic, min: 0, max: 11, step: 1,
    format: (v) => KEYS[mod12(Math.round(v))],
    onChange: (v) => { if (Math.round(v) !== cfg.tonic) { cfg.tonic = Math.round(v); again(); } } });
  // The switches, with their names beside them (a toggle's own label would run off the Scene).
  c.toggle({ x: 342, y: 513, w: 40, h: 22, name: "minor", label: "", value: cfg.mode === "minor",
    onChange: (v) => { const m = v ? "minor" : "major"; if (m !== cfg.mode) { cfg.mode = m; again(); } } });
  c.text({ x: 388, y: 524, text: "MINOR", size: 11, fill: SOFT, baseline: "middle", interactive: false });
  c.toggle({ x: 342, y: 547, w: 40, h: 22, name: "loop", label: "", value: cfg.loop,
    onChange: (v) => { cfg.loop = !!v; } });
  c.text({ x: 388, y: 558, text: "LOOP", size: 11, fill: SOFT, baseline: "middle", interactive: false });
  c.button({ x: 440, y: 504, w: 70, h: 26, name: "play", label: "PLAY",
    onPress: () => { freeStart = freeStart === null ? now() : null; until = null; pending = []; } });
  c.button({ x: 440, y: 536, w: 70, h: 26, name: "new", label: "NEW",
    onPress: () => { cfg.seed = (cfg.seed % 9973) + 1; again(); } });
  c.button({ x: 440, y: 568, w: 70, h: 26, name: "lines", label: "2 LINES",
    tooltip: "back to the two lines from the centre",
    onPress: () => { cfg.gates = defaultConfig().gates; layout(); } });
}

// ---------------------------------------------------------------- start

function onStart() {
  cfg = state.cfg || defaultConfig();
  cfg.gates = (cfg.gates || defaultConfig().gates).map(gateLine);   // lines kept by Rosette v0 as angles
  state.cfg = cfg;                      // kept with the project (the knobs keep their own values too)
  harmony = buildHarmony();
  until = null;
  pending = [];
  c = canvas(1);
  layout();
  draw(null);
}
