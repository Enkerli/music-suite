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
 */

const LOOKAHEAD = 0.25;            // beats planned past the beat now
const W = 520, H = 560, CX = 260, CY = 250, R0 = 40, R1 = 200;   // the drawing's units
const INK = "#1d1b17", PAPER = "#f4efe4", ACCENT = "#c2410c", SOFT = "#8a8173";

let cfg, harmony, held = [], lastNote = 60, until = null, freeStart = null, freeBpm = 100;
let c = null, petalDots = [], gateLines = [], chordText = null, progText = null;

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
    draw(null);
    return;
  }
  // From where the last tick stopped; afresh after a stop or a jump of the transport (a loop, a locate).
  let b0 = until === null || k.beat < until - 2 * LOOKAHEAD || k.beat > until + 4 ? k.beat : until;
  const b1 = k.beat + LOOKAHEAD;
  if (b1 > b0) {
    const p = plan(cfg, b0, b1, harmonyAt);
    const spb = 60 / k.bpm;
    for (const n of p.notes)
      note(1, n.pitch, n.velocity, n.length * spb, { at: k.at(n.beat), channel: n.channel });
    for (const pad of p.pads)
      for (const n of pad.notes) note(2, n, 64, pad.length * spb * 0.97, { at: k.at(pad.beat), channel: 2 });
    until = b1;
  }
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

const polar = (angle, r) => [CX + r * Math.sin(angle * 2 * Math.PI), CY - r * Math.cos(angle * 2 * Math.PI)];
const ringOf = (i) => R0 + ((R1 - R0) * (i + 0.5)) / cfg.petals;

/** The rings, gates and petals: made again whenever their number changes. */
function layout() {
  c.clear();
  c.size(W, H);
  c.background(PAPER);
  petalDots = [];
  gateLines = [];
  for (let i = 0; i < cfg.petals; i++)
    c.circle({ x: CX, y: CY, r: ringOf(i), stroke: "#d9cfbd", strokeWidth: 1, fill: "#00000000", interactive: false });
  for (let j = 0; j < cfg.gates.length; j++) {
    const [x, y] = polar(cfg.gates[j].angle, R1 + 14);
    gateLines.push(c.line({ x1: CX, y1: CY, x2: x, y2: y, stroke: SOFT, width: 2, cap: "round", interactive: false }));
  }
  for (let i = 0; i < cfg.petals; i++)
    petalDots.push(c.circle({ x: CX, y: CY - ringOf(i), r: 7, fill: INK, trail: 0.35, interactive: false }));
  chordText = c.text({ x: CX, y: CY + 6, text: "", size: 22, align: "center", fill: INK });
  progText = c.text({ x: CX, y: 478, text: "", size: 13, align: "center", fill: SOFT, maxTextWidth: 480 });
  controls();
  progText.set({ text: harmony.map((h) => h.symbol).join("  ") });
}

/** Where the petals are: from the beat, not from a counter. A petal near a gate lights. */
function draw(beat) {
  if (!c) return;
  for (let i = 0; i < petalDots.length; i++) {
    const a = beat === null ? (cfg.stagger * i) / cfg.petals : petalAngle(cfg, i, beat);
    const [x, y] = polar(a, ringOf(i));
    let lit = false;
    for (const g of cfg.gates) {
      const d = Math.abs(a - (g.angle - Math.floor(g.angle)));
      if (Math.min(d, 1 - d) < 0.012) lit = true;
    }
    petalDots[i].set({ x, y, fill: lit ? ACCENT : INK, r: lit ? 10 : 7 });
  }
  const h = beat === null ? harmony[0] : harmonyAt(beat);
  const name = h.symbol || "";
  if (chordText && chordText.get("text") !== name) {
    chordText.set({ text: name });
    out(2, name);
  }
}

/** The controls, drawn under the rosette. Each is kept with the project under its name; `param` puts it in the DAW. */
function controls() {
  c.theme({ accent: ACCENT, body: "#e9e1d2", edge: "#cfc4b0", track: "#d9cfbd", text: INK, label: SOFT, font: 11 });
  const y = 520, again = () => { harmony = buildHarmony(); layout(); };
  c.knob({ x: 40, y, size: 52, name: "density", label: "DENSITY", value: cfg.density, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.density = v; } });
  c.knob({ x: 104, y, size: 52, name: "spread", label: "SPREAD", value: cfg.spread, min: -3, max: 3, step: 1, param: true,
    onChange: (v) => { cfg.spread = Math.round(v); } });
  c.knob({ x: 168, y, size: 52, name: "petals", label: "PETALS", value: cfg.petals, min: 2, max: 16, step: 1,
    onChange: (v) => { if (Math.round(v) !== cfg.petals) { cfg.petals = Math.round(v); layout(); } } });
  c.knob({ x: 232, y, size: 52, name: "stagger", label: "STAGGER", value: cfg.stagger, min: 0, max: 1, param: true,
    onChange: (v) => { cfg.stagger = v; } });
  c.knob({ x: 296, y, size: 52, name: "key", label: "KEY", value: cfg.tonic, min: 0, max: 11, step: 1,
    onChange: (v) => { if (Math.round(v) !== cfg.tonic) { cfg.tonic = Math.round(v); again(); } } });
  c.button({ x: 340, y: y - 30, w: 76, h: 26, name: "new", label: "NEW",
    onPress: () => { cfg.seed = (cfg.seed % 9973) + 1; again(); } });
  c.toggle({ x: 340, y: y + 4, w: 76, h: 26, name: "minor", label: "MINOR", value: cfg.mode === "minor",
    onChange: (v) => { const m = v ? "minor" : "major"; if (m !== cfg.mode) { cfg.mode = m; again(); } } });
  c.toggle({ x: 428, y: y - 30, w: 76, h: 26, name: "loop", label: "LOOP", value: cfg.loop,
    onChange: (v) => { cfg.loop = !!v; } });
  c.button({ x: 428, y: y + 4, w: 76, h: 26, name: "play", label: "PLAY",
    onPress: () => { freeStart = freeStart === null ? now() : null; until = null; } });
}

// ---------------------------------------------------------------- start

function onStart() {
  cfg = state.cfg || defaultConfig();
  state.cfg = cfg;                      // kept with the project (the knobs keep their own values too)
  harmony = buildHarmony();
  until = null;
  c = canvas(1);
  layout();
  draw(null);
}
