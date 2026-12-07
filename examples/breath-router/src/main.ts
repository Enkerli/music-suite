/**
 * Breath Router: the page. MIDI in → router core (router.ts) → MIDI out.
 *
 * Put it between a breath controller and a synth: choose the controller as
 * input and a virtual port as output (IAC Driver on macOS, loopMIDI on
 * Windows), then point the synth or DAW at that port. Notes and everything
 * else pass through; only the breath is replaced by the shaped, smoothed,
 * re-targeted version.
 *
 * Timing: a Worker ticks every frame (worker timers aren't throttled the way
 * page timers are when the tab is in the background). Each tick renders the
 * router up to one frame ahead and schedules the frames with Web MIDI
 * timestamps, so output stays on a regular grid. Added latency is at most
 * about one frame (3 ms by default).
 *
 * Demo input generates Zefiro-like breath (7-bit steps on a 5 ms grid, with
 * the measured hard-blow glitch and lip on/off) so the effect is visible
 * without hardware.
 *
 * In the Flue plugin (plugin.ts) the plugin's audio thread does the routing
 * and this page is its panel: no Web MIDI, no ticker, no demo. What came in
 * arrives in batches and goes through a shadow router here, for Learn, the
 * flub analysis and captures; the scope's output line and the counters are
 * the plugin's own.
 */
import {
  DEFAULT_CONFIG, PRESETS, flubStats, initialState, input, messages, render, shape,
  type Destination, type RouterConfig, type RouterState,
} from "./router.ts";
import { capture, toCSV, toJSON, toMidi, type NoteEvent, type Phrase, type Sample } from "./capture.ts";
import {
  PLUGIN_MAX_DEST, PLUGIN_MAX_DROP, clockMapper, fromPlugin, inPlugin, saveInPlugin, toPlugin, type PluginTick,
} from "./plugin.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ─── Config (persisted per viewer; in the plugin, the plugin's state) ────

const KEY = "breath-router.config";
/** Where the plugin starts: the Diosynth (the plugin's core starts there too, before the page says otherwise). */
const pluginDefault = (): RouterConfig =>
  ({ ...DEFAULT_CONFIG, ...PRESETS.diosynth, destinations: DEFAULT_CONFIG.destinations.map((d) => ({ ...d })) });
function loadConfig(): RouterConfig {
  if (inPlugin) return pluginDefault();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && Array.isArray(raw.destinations)) return { ...DEFAULT_CONFIG, ...raw };
  } catch { /* private mode or bad JSON */ }
  return { ...DEFAULT_CONFIG, ...PRESETS.zefiro, destinations: DEFAULT_CONFIG.destinations.map((d) => ({ ...d })) };
}
function saveConfig() {
  if (inPlugin) { toPlugin("setConfig", cfg); return; }
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}

let cfg = loadConfig();
let st: RouterState = initialState();

// ─── MIDI ───────────────────────────────────────────────────────────────

let access: MIDIAccess | null = null;
let inPort: MIDIInput | null = null;
let outPort: MIDIOutput | null = null;
let sentPerSecond = 0, sentCount = 0;

async function enableMidi() {
  if (!navigator.requestMIDIAccess) { status("This browser has no Web MIDI. Use Chrome or Edge."); return; }
  try { access = await navigator.requestMIDIAccess({ sysex: false }); }
  catch { status("MIDI access was refused."); return; }
  const fill = () => {
    for (const [sel, ports] of [[$("in-port"), access!.inputs], [$("out-port"), access!.outputs]] as const) {
      const select = sel as HTMLSelectElement;
      const keep = select.value;
      select.replaceChildren(new Option("None", ""));
      for (const p of (ports as unknown as Map<string, MIDIPort>).values()) select.add(new Option(p.name ?? p.id, p.id));
      if ([...select.options].some((o) => o.value === keep)) select.value = keep;
      select.disabled = false;
    }
  };
  fill();
  access.onstatechange = fill;
  ($("enable") as HTMLButtonElement).disabled = true;
  status("Choose the controller as input and a virtual port (IAC Driver, loopMIDI) as output.");
}

function chooseIn() {
  if (inPort) inPort.onmidimessage = null;
  inPort = access?.inputs.get(($("in-port") as HTMLSelectElement).value) ?? null;
  if (inPort) inPort.onmidimessage = (e) => { if (e.data) onInput(e.timeStamp, Array.from(e.data)); };
}
function chooseOut() {
  outPort = access?.outputs.get(($("out-port") as HTMLSelectElement).value) ?? null;
}

// Frames go out up to a frame ahead, with timestamps; a message passed straight through must never overtake one
// already scheduled (a note-off arriving just after a key-delayed note-on was released would reach the synth first,
// and the note would stick), so it goes out no earlier than the latest scheduled time.
let lastScheduled = 0;
function send(bytes: number[], t?: number) {
  if (!outPort) return;
  const now = performance.now();
  const at = t === undefined ? (lastScheduled > now ? lastScheduled : undefined) : Math.max(t, lastScheduled);
  if (at !== undefined) lastScheduled = Math.max(lastScheduled, at);
  for (const m of messages(bytes)) { outPort.send(m, at); sentCount++; }
}
function panic() {
  if (inPlugin) {
    toPlugin("panic");
    st.sounding = null; st.pending = null; st.deferredOffs = [];
    status("Panic: all notes off on every channel, bend centred.");
    return;
  }
  if (!outPort) return;
  for (let ch = 0; ch < 16; ch++) { outPort.send([0xb0 | ch, 123, 0]); outPort.send([0xb0 | ch, 120, 0]); outPort.send([0xe0 | ch, 0, 64]); }
  st.sounding = null; st.pending = null; st.deferredOffs = [];
  status("Panic: all notes off on every output channel, bend centred.");
}

let learning: Map<string, number> | null = null;

function onInput(t: number, bytes: number[]) {
  if (learning) noteForLearn(bytes);
  if (biteLearn && (bytes[0]! & 0xf0) === 0xe0) {
    const v = ((bytes[2]! << 7) | bytes[1]!) - 8192;
    biteLearn.push(v < 0 ? v / 8192 : v / 8191);
  }
  for (const m of input(st, cfg, t, bytes)) send(m);
  if ((bytes[0]! & 0xf0) === 0xb0 && bytes[1] === cfg.gateCc) gateEvents.push([t, bytes[2]! >= 64]);
  if (isSource(bytes)) { rawTrace.push([t, st.rawIn]); rawHist.push([t, st.rawIn]); }
  if ((bytes[0]! & 0xf0) === 0xe0) {
    const v = ((bytes[2]! << 7) | bytes[1]!) - 8192;
    bendRawHist.push([t, v < 0 ? v / 8192 : v / 8191]);
  }
  const type = bytes[0]! & 0xf0;
  if (type === 0x90 || type === 0x80) noteHist.push({ t, note: bytes[1]!, vel: bytes[2]!, on: type === 0x90 && bytes[2]! > 0 });
}

// ─── History for capture (the last minute) ──────────────────────────────

const HISTORY_MS = 60000;
const rawHist: Sample[] = [];
const outHist: Sample[] = [];
const bendRawHist: Sample[] = [];   // incoming bend, -1..1
const bendOutHist: Sample[] = [];   // what the router sends, in semitones
const noteHist: NoteEvent[] = [];
function trimHistory(now: number) {
  for (const h of [rawHist, outHist, bendRawHist, bendOutHist] as Sample[][]) while (h.length && h[0]![0] < now - HISTORY_MS) h.shift();
  while (noteHist.length && noteHist[0]!.t < now - HISTORY_MS) noteHist.shift();
}

function isSource(b: number[]) {
  const type = b[0]! & 0xf0, ch = (b[0]! & 0x0f) + 1;
  if (cfg.sourceChannel && cfg.sourceChannel !== ch) return false;
  return cfg.source === "pressure" ? type === 0xd0 : type === 0xb0 && b[1] === cfg.source;
}

// ─── Learn: blow for two seconds, the busiest continuous stream wins ─────

function noteForLearn(b: number[]) {
  const type = b[0]! & 0xf0, ch = (b[0]! & 0x0f) + 1;
  const key = type === 0xd0 ? `${ch}:pressure` : type === 0xb0 ? `${ch}:${b[1]}` : null;
  if (key && learning) learning.set(key, (learning.get(key) ?? 0) + 1);
}
// Each press of Learn or Learn bite starts a new run and cancels the one in progress: its timers find their run
// superseded and do nothing (two overlapping runs used to share one buffer, and the later timer of one met the
// buffer the other had already cleared: a crash, and a bite "learned" from no movement at all).
let learnRun = 0, biteRun = 0;

function learn() {
  const run = ++learnRun;
  learning = new Map();
  status("Learning: blow a few slow crescendos for two seconds…");
  setTimeout(() => {
    if (run !== learnRun || !learning) return;
    const best = [...learning.entries()].sort((a, b) => b[1] - a[1])[0];
    learning = null;
    if (!best) { status("Nothing arrived. Is the input port right?"); return; }
    const [ch, src] = best[0].split(":");
    cfg.sourceChannel = Number(ch);
    cfg.source = src === "pressure" ? "pressure" : Number(src);
    status(`Learned: ${src === "pressure" ? "channel pressure" : `CC${src}`} on channel ${ch}.`);
    reset(); syncForm(); saveConfig();
  }, 2000);
}

// ─── Learn bite: rest, then the whole range ─────────────────────────────

let biteLearn: number[] | null = null;
function learnBite() {
  const run = ++biteRun;
  biteLearn = [];
  status("Learn bite: relax your lips as you play, two seconds…");
  setTimeout(() => {
    if (run !== biteRun || !biteLearn) return;
    const rest = biteLearn.slice().sort((a, b) => a - b);
    if (rest.length < 5) { biteLearn = null; status("No pitch bend arrived. Is the controller sending bend, on this input?"); return; }
    const zero = rest[Math.floor(rest.length / 2)]!;
    const jitter = rest.map((x) => Math.abs(x - zero)).sort((a, b) => a - b)[Math.floor(0.95 * (rest.length - 1))]!;
    biteLearn = [];
    status("Now go through your whole range, loosest to tightest and back, four seconds…");
    setTimeout(() => {
      if (run !== biteRun || !biteLearn) return;
      const all = biteLearn; biteLearn = null;
      const up = Math.max(0, ...all.map((x) => x - zero)), down = Math.max(0, ...all.map((x) => zero - x));
      // Too little movement to be a range (or none at all): keep what was there. Learned anyway, a tiny travel makes
      // any wobble full bend, and the synth sits at the top of the range whatever the player does.
      const enough = Math.max(0.05, 3 * jitter);
      if (all.length < 5 || Math.max(up, down) < enough) {
        status(`Learn bite: the range moved only ${Math.max(up, down).toFixed(3)} from rest (needs ${enough.toFixed(3)}). Nothing changed; try again, through your whole range.`);
        return;
      }
      // A one-sided bite (only up, or only down): give the unused side the same travel, so jitter there stays small.
      const usedUp = up >= enough, usedDown = down >= enough;
      const upT = usedUp ? up : down, downT = usedDown ? down : up;
      const travel = Math.max(1e-3, Math.min(upT, downT));
      Object.assign(cfg, {
        bendOn: true, bendBlock: false, bendZero: Math.round(zero * 1000) / 1000,
        bendInUp: Math.max(0.02, Math.round(upT * 100) / 100), bendInDown: Math.max(0.02, Math.round(downT * 100) / 100),
        bendDeadzone: Math.min(0.3, Math.max(0.02, Math.round((1.5 * jitter / travel) * 200) / 200)),
      });
      syncForm(); saveConfig();
      status(`Bite learned: rest ${cfg.bendZero.toFixed(3)} (jitter ${jitter.toFixed(3)}), travel up ${up.toFixed(2)}, down ${down.toFixed(2)}${usedUp && usedDown ? "" : " (one-sided)"}, deadzone ${Math.round(cfg.bendDeadzone * 100)}%.`);
    }, 4000);
  }, 2000);
}

// ─── Clock: a Worker ticker ─────────────────────────────────────────────

// (Not in the plugin: there the plugin's audio thread keeps time, and a blob Worker may not even start.)
let worker: Worker | null = null;
function startTicker() {
  if (inPlugin) return;
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob(
      [`let id; onmessage = (e) => { clearInterval(id); id = setInterval(() => postMessage(0), e.data); };`],
      { type: "text/javascript" })));
    worker.onmessage = tick;
  }
  worker.postMessage(Math.max(1, cfg.frameMs));
}

function tick() {
  const now = performance.now();
  if (demo.on) demoStep(now);
  for (const f of render(st, cfg, now + cfg.frameMs)) send(f.bytes, f.t);
  outTrace.push([now, st.value]);
  outHist.push([now, st.value]);
  if (cfg.bendOn && (bendOutHist.length === 0 || bendOutHist.at(-1)![1] !== st.bendSemis)) bendOutHist.push([now, st.bendSemis]);
  showBend(now, st.bendIn, st.bendSemis);
  if (now - lastRateAt >= 1000) { sentPerSecond = sentCount; sentCount = 0; lastRateAt = now; }
}
let lastRateAt = performance.now();
let lastBendReadAt = 0;

function showBend(now: number, bendIn: number, bendSemis: number) {
  if (now - lastBendReadAt <= 100) return;
  lastBendReadAt = now;
  $("bend-read").textContent = cfg.bendBlock && cfg.bendOn ? `in ${bendIn.toFixed(3)} \u2192 none (bend off)` : cfg.bendOn ? `in ${bendIn.toFixed(3)} \u2192 ${bendSemis >= 0 ? "+" : ""}${bendSemis.toFixed(2)} st` : "off: bend passes through";
}

function reset() {
  st = initialState();
  rawTrace.length = 0; outTrace.length = 0; gateEvents.length = 0;
  if (inPlugin) toPlugin("reset");
}

// ─── In the plugin: its batches stand in for Web MIDI and the ticker ─────

let pluginState: PluginTick["s"] | null = null;
const toPageTime = clockMapper();

function onPluginTick(d: PluginTick) {
  const offset = toPageTime(d.now);
  for (const e of d.ev) onInput(e[0]! + offset, e.slice(1));
  render(st, cfg, d.now + offset);   // the shadow router keeps up (its output goes nowhere)
  for (const [t, v, semis] of d.fr) {
    outTrace.push([t! + offset, v!]);
    outHist.push([t! + offset, v!]);
    if (cfg.bendOn && (bendOutHist.length === 0 || bendOutHist.at(-1)![1] !== semis)) bendOutHist.push([t! + offset, semis!]);
  }
  pluginState = d.s;
  sentPerSecond = d.rate;
  showBend(performance.now(), d.s.bendIn, d.s.bendSemis);
}

/** What the scope and counters show: the plugin's router in the plugin, this page's otherwise. */
function live() {
  return pluginState ?? { value: st.value, dropouts: st.dropoutsIgnored, gateOpen: st.gateOpen, suppressed: st.suppressed };
}

// ─── Demo input (Zefiro-like) ───────────────────────────────────────────

const demo = { on: false, t0: 0, lastSent: -1, nextAt: 0, glitchAt: 0, lip: true,
  slot: -1, step: 0, note: null as number | null, pendingFlub: null as { at: number; note: number; flub: number } | null };

function demoValue(t: number): number {
  // Phrases of ~1.6 s: slow swell, a fast accent, a release, a breath.
  const p = ((t - demo.t0) % 2400) / 1000;
  if (p > 1.9) return 0;
  const swell = Math.sin(Math.min(1, p / 1.9) * Math.PI) ** 1.6 * 0.78;
  const accent = p > 0.9 && p < 1.15 ? Math.sin(((p - 0.9) / 0.25) * Math.PI) * 0.35 : 0;
  return Math.min(1, swell + accent + 0.01 * Math.sin(t / 37));
}

function demoStep(now: number) {
  while (demo.nextAt <= now) {
    const t = demo.nextAt;
    demo.nextAt += 5; // the Zefiro's 5 ms grid
    const p = ((t - demo.t0) % 2400) / 1000;
    const lip = p < 1.95;
    if (lip !== demo.lip) { demo.lip = lip; onInput(t, [0xb0 | (cfg.sourceChannel ? cfg.sourceChannel - 1 : 0), cfg.gateCc ?? 1, lip ? 127 : 0]); }
    let v = Math.round(demoValue(t) * 127);
    // The measured hard-blow glitch: 127 → 0 → back, inside 10 ms, once a phrase.
    if (p > 1.02 && p < 1.03) v = 0;
    // Notes: a new one every 320 ms while breathing; one change in three passes
    // through a neighbour for 9 ms on the way (a flub), the way fingers do.
    const chBits = cfg.sourceChannel ? cfg.sourceChannel - 1 : 0;
    const slot = Math.floor((p * 1000) / 320);
    if (p < 1.9 && slot !== demo.slot) {
      demo.slot = slot;
      const next = DEMO_LINE[(demo.step++) % DEMO_LINE.length]!;
      if (demo.step % 3 === 0 && demo.note !== null) {
        onInput(t, [0x90 | chBits, next + 1, 90]);
        onInput(t + 4, [0x90 | chBits, demo.note, 0]);
        demo.pendingFlub = { at: t + 9, note: next, flub: next + 1 };
      } else {
        onInput(t, [0x90 | chBits, next, 90]);
        if (demo.note !== null) onInput(t + 5, [0x90 | chBits, demo.note, 0]);
        demo.note = next;
      }
    }
    if (demo.pendingFlub && t >= demo.pendingFlub.at) {
      const f = demo.pendingFlub; demo.pendingFlub = null;
      onInput(f.at, [0x90 | chBits, f.note, 90]);
      onInput(f.at + 4, [0x90 | chBits, f.flub, 0]);
      demo.note = f.note;
    }
    if (p >= 1.9 && demo.note !== null) { onInput(t, [0x90 | chBits, demo.note, 0]); demo.note = null; demo.slot = -1; }
    if (v === demo.lastSent) continue;
    demo.lastSent = v;
    const src = typeof cfg.source === "number" ? cfg.source : 2;
    onInput(t, [0xb0 | chBits, src, v]);
  }
}
const DEMO_LINE = [62, 65, 67, 69, 67, 64, 62];

// ─── Drawing ────────────────────────────────────────────────────────────

const rawTrace: Array<[number, number]> = [];
const outTrace: Array<[number, number]> = [];
const gateEvents: Array<[number, boolean]> = [];
const WINDOW = 3000;

// Resolve a CSS custom property to a concrete colour the canvas understands
// (custom properties can hold var() or color-mix(), which canvas can't parse).
const swatch = document.createElement("span");
swatch.hidden = true;
document.body.append(swatch);
function css(name: string) { swatch.style.color = `var(${name})`; return getComputedStyle(swatch).color; }

function drawScope() {
  const c = $("scope") as HTMLCanvasElement, g = c.getContext("2d")!;
  const W = c.width, H = c.height, now = performance.now(), t0 = now - WINDOW;
  for (const tr of [rawTrace, outTrace]) while (tr.length && tr[0]![0] < t0 - 500) tr.shift();
  while (gateEvents.length > 1 && gateEvents[1]![0] < t0) gateEvents.shift();
  g.clearRect(0, 0, W, H);
  g.strokeStyle = css("--grid"); g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (H * i) / 4); g.lineTo(W, (H * i) / 4); g.stroke(); }
  const x = (t: number) => ((t - t0) / WINDOW) * W;
  const y = (v: number) => H - 4 - v * (H - 8);
  // Lip gate closed: shaded.
  g.fillStyle = css("--gate");
  let closedFrom: number | null = null;
  for (const [t, open] of gateEvents) {
    if (!open && closedFrom === null) closedFrom = t;
    if (open && closedFrom !== null) { g.fillRect(x(closedFrom), 0, x(t) - x(closedFrom), H); closedFrom = null; }
  }
  if (closedFrom !== null) g.fillRect(x(closedFrom), 0, W - x(closedFrom), H);
  // Raw input: stepped.
  g.strokeStyle = css("--raw"); g.lineWidth = 1.5; g.beginPath();
  rawTrace.forEach(([t, v], i) => { if (i) g.lineTo(x(t), y(rawTrace[i - 1]![1])); g.lineTo(x(t), y(v)); });
  g.lineTo(W, y(rawTrace.at(-1)?.[1] ?? 0)); g.stroke();
  // Output: smooth.
  g.strokeStyle = css("--es-accent"); g.lineWidth = 2.5; g.beginPath();
  outTrace.forEach(([t, v], i) => (i ? g.lineTo(x(t), y(v)) : g.moveTo(x(t), y(v))));
  g.stroke();
  const L = live();
  $("stats").textContent =
    `Out: ${(L.value * 127).toFixed(1)} of 127 · ${inPlugin ? `${sentPerSecond} msg/s out` : outPort ? `${sentPerSecond} msg/s to ${outPort.name}` : "no output port"}` +
    ` · glitches ignored: ${L.dropouts}` + (cfg.gateCc !== null ? ` · lip ${L.gateOpen ? "on" : "off"}` : "");
  requestAnimationFrame(drawScope);
}

function drawCurve() {
  const c = $("curve") as HTMLCanvasElement, g = c.getContext("2d")!;
  const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = css("--grid"); g.lineWidth = 1;
  g.beginPath(); g.moveTo(4, H - 4); g.lineTo(W - 4, 4); g.stroke(); // linear reference
  g.strokeStyle = css("--es-accent"); g.lineWidth = 2.5; g.beginPath();
  for (let i = 0; i <= 100; i++) {
    const px = 4 + (i / 100) * (W - 8), py = H - 4 - shape(i / 100, cfg) * (H - 8);
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.stroke();
}

// ─── Flubs ──────────────────────────────────────────────────────────────

const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const noteName = (n: number | null) => (n === null ? "—" : `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`);

function renderFlubs() {
  const s = flubStats(st, cfg);
  s.suppressed = live().suppressed;
  const pct = s.legato ? Math.round((100 * s.flubs.length) / s.legato) : 0;
  $("flub-stats").textContent = s.notes
    ? `${s.notes} notes · ${s.legato} legato changes · ${s.flubs.length} shorter than ${cfg.flubMs} ms (${pct}%)` +
      (cfg.keyDelayMs > 0 ? ` · ${s.suppressed} held back by the key delay` : "") +
      (s.suggestedKeyDelayMs !== null ? ` · suggested key delay ${s.suggestedKeyDelayMs} ms` : "")
    : "No notes yet.";
  $("flub-list").innerHTML = s.flubs.slice(-6).reverse().map((f) =>
    `<li>${noteName(f.prev)} → <strong>${noteName(f.note)}</strong> (${Math.round(f.lenMs)} ms) → ${noteName(f.next)}</li>`).join("");
  const c = $("flub-hist") as HTMLCanvasElement, g = c.getContext("2d")!;
  const W = c.width, H = c.height, n = s.histogram.length, max = Math.max(1, ...s.histogram.map((h) => h.count));
  g.clearRect(0, 0, W, H);
  g.font = `${Math.round(H / 8)}px ${getComputedStyle(document.body).fontFamily}`;
  s.histogram.forEach((h, i) => {
    const bw = W / n, x = i * bw, bh = ((H - 28) * h.count) / max;
    g.fillStyle = h.upTo <= cfg.flubMs ? css("--es-danger") : css("--es-accent");
    g.fillRect(x + 3, H - 18 - bh, bw - 6, bh);
    g.fillStyle = css("--es-fg-muted");
    g.fillText(h.upTo === Infinity ? "more" : `<${h.upTo}`, x + 4, H - 4);
  });
}

// ─── Capture ────────────────────────────────────────────────────────────

const captures: Phrase[] = [];

function download(name: string, data: string | Uint8Array, type: string) {
  if (inPlugin) { saveInPlugin(name, data); return; }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function captureNow() {
  trimHistory(performance.now());
  const name = `breath ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  const p = capture(rawHist, outHist, noteHist, name, new Date(), { raw: bendRawHist, out: bendOutHist });
  if (!p) { status("Nothing to capture yet: play a phrase first."); return; }
  captures.unshift(p);
  if (captures.length > 12) captures.pop();
  status(`Captured ${(p.durationMs / 1000).toFixed(2)} s, ${p.notes.length} notes.`);
  renderCaptures();
}

function renderCaptures() {
  const host = $("captures");
  host.replaceChildren();
  captures.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "capture";
    const file = p.name.replace(/[^a-z0-9]+/gi, "-");
    row.innerHTML = `<canvas width="240" height="48" aria-label="Shape of ${p.name}"></canvas>
      <span class="cap-name">${p.name} · ${(p.durationMs / 1000).toFixed(2)} s · ${p.notes.length} notes</span>
      <button type="button" class="btn" data-f="json">JSON</button>
      <button type="button" class="btn" data-f="csv">CSV</button>
      <button type="button" class="btn" data-f="mid">MIDI</button>`;
    const g = row.querySelector("canvas")!.getContext("2d")!;
    g.strokeStyle = css("--es-accent"); g.lineWidth = 2; g.beginPath();
    p.curve256.forEach((v, k) => { const x = (k / 255) * 240, y = 46 - v * 44; k ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
    row.querySelector('[data-f="json"]')!.addEventListener("click", () => download(`${file}.json`, toJSON(captures[i]!), "application/json"));
    row.querySelector('[data-f="csv"]')!.addEventListener("click", () => download(`${file}.csv`, toCSV(captures[i]!), "text/csv"));
    row.querySelector('[data-f="mid"]')!.addEventListener("click", () => download(`${file}.mid`, toMidi(captures[i]!), "audio/midi"));
    host.append(row);
  });
}

// ─── Form ───────────────────────────────────────────────────────────────

const SLIDERS: Array<[keyof RouterConfig, string, number, number, number, (v: number) => string]> = [
  ["deadzone", "Deadzone", 0, 0.2, 0.005, (v) => `${Math.round(v * 127)} of 127`],
  ["curve", "Curve", 0.5, 3, 0.05, (v) => (v === 1 ? "linear" : v > 1 ? `${v.toFixed(2)} (quieter low/mid)` : `${v.toFixed(2)} (louder low/mid)`)],
  ["ceiling", "Ceiling", 0.3, 1, 0.01, (v) => `${Math.round(v * 100)}%`],
  ["attackMs", "Attack", 0, 30, 0.5, (v) => `${v} ms`],
  ["releaseMs", "Release", 0, 80, 1, (v) => `${v} ms`],
  ["dropoutMs", "Glitch window", 0, 30, 1, (v) => (v ? `${v} ms` : "off")],
  ["frameMs", "Frame", 1, 10, 0.5, (v) => `${v} ms (${Math.round(1000 / v)} /s)`],
];

/** Under a semitone in cents, above it in semitones. */
function cents(v: number) { return v === 0 ? "none" : v < 1 ? `${Math.round(v * 100)} cents` : `${Math.round(v * 100) / 100} st`; }

const BEND_SLIDERS: typeof SLIDERS = [
  ["bendZero", "Rest point", -1, 1, 0.005, (v) => v.toFixed(3)],
  ["bendDeadzone", "Deadzone", 0, 0.5, 0.005, (v) => `${Math.round(v * 100)}% of travel`],
  ["bendInUp", "Travel above rest", 0.02, 2, 0.01, (v) => v.toFixed(2)],
  ["bendInDown", "Travel below rest", 0.02, 2, 0.01, (v) => v.toFixed(2)],
  ["bendUpSemis", "Up", 0, 4, 0.01, cents],
  ["bendDownSemis", "Down", 0, 4, 0.01, cents],
  ["bendCurve", "Curve", 0.5, 3, 0.05, (v) => (v === 1 ? "linear" : v > 1 ? `${v} (fine near rest)` : `${v} (quick off rest)`)],
  ["bendRangeSemis", "Synth's bend range", 1, 48, 1, (v) => `${v} st`],
  ["bendSmoothMs", "Smoothing", 0, 30, 1, (v) => (v ? `${v} ms` : "off")],
];

const NOTE_SLIDERS: typeof SLIDERS = [
  ["keyDelayMs", "Key delay", 0, 30, 1, (v) => (v ? `${v} ms` : "off")],
  ["flubMs", "Flub threshold", 10, 80, 1, (v) => `notes under ${v} ms`],
];

function buildSliders() {
  for (const [hostId, list] of [["sliders", SLIDERS], ["note-sliders", NOTE_SLIDERS], ["bend-sliders", BEND_SLIDERS]] as const) {
  const host = $(hostId);
  for (const [key, label, min, max, step, fmt] of list) {
    const id = `s-${key}`;
    const row = document.createElement("div");
    row.className = "slider";
    row.innerHTML = `<label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"><output id="${id}-v"></output>`;
    host.append(row);
    const inp = row.querySelector("input")!;
    inp.addEventListener("input", () => {
      (cfg as unknown as Record<string, number>)[key] = Number(inp.value);
      ($(`${id}-v`) as HTMLOutputElement).textContent = fmt(Number(inp.value));
      if (key === "frameMs") startTicker();
      drawCurve(); saveConfig();
    });
  }
  }
}

function syncForm() {
  for (const [key, , , , , fmt] of [...SLIDERS, ...NOTE_SLIDERS, ...BEND_SLIDERS]) {
    const inp = $(`s-${key}`) as HTMLInputElement;
    inp.value = String(cfg[key]);
    ($(`s-${key}-v`) as HTMLOutputElement).textContent = fmt(Number(cfg[key]));
  }
  ($("src-ch") as HTMLSelectElement).value = String(cfg.sourceChannel);
  ($("src") as HTMLInputElement).value = cfg.source === "pressure" ? "pressure" : String(cfg.source);
  ($("src14") as HTMLInputElement).checked = cfg.source14;
  ($("gate") as HTMLInputElement).value = cfg.gateCc === null ? "" : String(cfg.gateCc);
  ($("drop") as HTMLInputElement).value = cfg.dropCcs.join(", ");
  ($("pass") as HTMLInputElement).checked = cfg.passThrough;
  ($("dq") as HTMLInputElement).checked = cfg.dequantize;
  ($("smooth2") as HTMLInputElement).checked = cfg.smoothOrder === 2;
  ($("bend-mode") as HTMLSelectElement).value = !cfg.bendOn ? "pass" : cfg.bendBlock ? "off" : "shape";
  ($("bend-inv") as HTMLInputElement).checked = cfg.bendInvert;
  renderDestinations();
  drawCurve();
}

function readSource() {
  cfg.sourceChannel = Number(($("src-ch") as HTMLSelectElement).value);
  const s = ($("src") as HTMLInputElement).value.trim().toLowerCase();
  cfg.source = s.startsWith("p") ? "pressure" : Math.max(0, Math.min(127, Number(s) || 0));
  cfg.source14 = ($("src14") as HTMLInputElement).checked;
  const gate = ($("gate") as HTMLInputElement).value.trim();
  cfg.gateCc = gate === "" ? null : Math.max(0, Math.min(127, Number(gate)));
  cfg.dropCcs = ($("drop") as HTMLInputElement).value.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => n >= 0 && n < 128)
    .slice(0, inPlugin ? PLUGIN_MAX_DROP : undefined);
  cfg.passThrough = ($("pass") as HTMLInputElement).checked;
  cfg.dequantize = ($("dq") as HTMLInputElement).checked;
  cfg.smoothOrder = ($("smooth2") as HTMLInputElement).checked ? 2 : 1;
  const bm = ($("bend-mode") as HTMLSelectElement).value;
  cfg.bendOn = bm !== "pass"; cfg.bendBlock = bm === "off";
  cfg.bendInvert = ($("bend-inv") as HTMLInputElement).checked;
  st.gateOpen = true;
  saveConfig();
}

function renderDestinations() {
  const host = $("dests");
  host.replaceChildren();
  cfg.destinations.forEach((d, i) => {
    const row = document.createElement("div");
    row.className = "dest";
    row.innerHTML = `
      <select aria-label="Message type" data-f="kind">
        <option value="cc14">14-bit CC</option><option value="cc7">7-bit CC</option><option value="pressure">Channel pressure</option>
      </select>
      <label>Ch <input type="number" min="1" max="16" data-f="channel" value="${d.channel}"></label>
      <label class="cc">CC <input type="number" min="0" max="${d.kind === "cc14" ? 31 : 127}" data-f="cc" value="${"cc" in d ? d.cc : ""}" ${d.kind === "pressure" ? "disabled" : ""}></label>
      <label>Min <input type="number" min="0" max="100" data-f="min" value="${Math.round(d.min * 100)}">%</label>
      <label>Max <input type="number" min="0" max="100" data-f="max" value="${Math.round(d.max * 100)}">%</label>
      <button type="button" class="btn" data-f="remove" aria-label="Remove destination ${i + 1}">Remove</button>`;
    (row.querySelector('[data-f="kind"]') as HTMLSelectElement).value = d.kind;
    row.addEventListener("change", (e) => {
      const f = (e.target as HTMLElement).dataset.f!;
      const v = (e.target as HTMLInputElement).value;
      const cur = cfg.destinations[i]!;
      let next: Destination;
      if (f === "kind") {
        const cc = "cc" in cur ? cur.cc : 2;
        next = v === "pressure" ? { kind: "pressure", channel: cur.channel, min: cur.min, max: cur.max }
          : { kind: v as "cc7" | "cc14", channel: cur.channel, cc: v === "cc14" ? Math.min(31, cc) : cc, min: cur.min, max: cur.max };
      } else {
        next = { ...cur, [f]: f === "min" || f === "max" ? Number(v) / 100 : Number(v) } as Destination;
      }
      cfg.destinations[i] = next;
      st.lastSent.clear();
      saveConfig(); renderDestinations();
    });
    row.querySelector('[data-f="remove"]')!.addEventListener("click", () => {
      cfg.destinations.splice(i, 1); saveConfig(); renderDestinations();
    });
    host.append(row);
  });
}

function status(s: string) { $("status").textContent = s; }

function applyPreset(name: keyof typeof PRESETS) {
  cfg = { ...cfg, ...PRESETS[name] };
  reset(); syncForm(); saveConfig();
  status(`${name === "zefiro" ? "Zefiro" : "Diosynth"} preset: measured starting points. Adjust by ear.`);
}

function wire() {
  buildSliders();
  const ch = $("src-ch") as HTMLSelectElement;
  ch.add(new Option("Any", "0"));
  for (let i = 1; i <= 16; i++) ch.add(new Option(String(i), String(i)));
  for (const id of ["src-ch", "src", "src14", "gate", "drop", "pass", "dq", "smooth2", "bend-mode", "bend-inv"]) $(id).addEventListener("change", readSource);
  $("bend-learn").addEventListener("click", learnBite);
  $("panic").addEventListener("click", panic);
  $("bend-lipzero").addEventListener("click", () => {
    Object.assign(cfg, { bendOn: true, bendBlock: false, bendUpSemis: 2, bendDownSemis: 0 });
    syncForm(); saveConfig(); status("Lip zero: no bend at rest, up to 2 semitones. Learn bite sets the rest point and travel.");
  });
  $("enable").addEventListener("click", () => void enableMidi());
  $("in-port").addEventListener("change", chooseIn);
  $("out-port").addEventListener("change", chooseOut);
  $("learn").addEventListener("click", learn);
  $("p-zefiro").addEventListener("click", () => applyPreset("zefiro"));
  $("p-diosynth").addEventListener("click", () => applyPreset("diosynth"));
  $("add-dest").addEventListener("click", () => {
    if (inPlugin && cfg.destinations.length >= PLUGIN_MAX_DEST) { status(`The plugin takes up to ${PLUGIN_MAX_DEST} destinations.`); return; }
    cfg.destinations.push({ kind: "cc7", channel: 1, cc: 11, min: 0, max: 1 }); saveConfig(); renderDestinations();
  });
  $("demo").addEventListener("change", () => {
    demo.on = ($("demo") as HTMLInputElement).checked;
    demo.t0 = demo.nextAt = performance.now();
    reset();
  });
  $("capture").addEventListener("click", captureNow);
  $("flub-reset").addEventListener("click", () => {
    st.noteLog = []; st.suppressed = 0;
    if (pluginState) pluginState.suppressed = 0;
    toPlugin("resetFlubs");
    renderFlubs();
  });
  setInterval(() => { renderFlubs(); trimHistory(performance.now()); }, 500);
  syncForm();
  requestAnimationFrame(drawScope);
  if (inPlugin) { wirePlugin(); return; }
  startTicker();
  // Start with the demo running, so the page shows what it does before any hardware is connected.
  ($("demo") as HTMLInputElement).checked = true;
  $("demo").dispatchEvent(new Event("change"));
}

function wirePlugin() {
  // The host routes the MIDI: no ports to choose, and no demo (its notes would go to the synth).
  for (const id of ["enable", "in-port", "out-port", "demo"]) {
    const el = $(id);
    (el.closest("label") ?? el).style.display = "none";   // (`hidden` loses to the page's label styles)
  }
  status("Flue: play into this track; the plugin shapes the breath on the way to the instrument.");
  fromPlugin<PluginTick>("tick", onPluginTick);
  fromPlugin<Partial<RouterConfig> | null>("config", (saved) => {
    const fresh = !saved || !Array.isArray(saved.destinations);
    cfg = fresh ? pluginDefault() : { ...DEFAULT_CONFIG, ...saved };
    st = initialState();
    rawTrace.length = 0; outTrace.length = 0; gateEvents.length = 0;
    syncForm();
    if (fresh) saveConfig();   // the plugin now holds what the page shows
  });
  toPlugin("uiReady");
}

wire();
(window as unknown as { breathRouter: unknown }).breathRouter = { get cfg() { return cfg; }, get st() { return st; }, onInput };
