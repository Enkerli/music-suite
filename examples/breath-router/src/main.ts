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
 */
import {
  DEFAULT_CONFIG, PRESETS, initialState, input, messages, render, shape,
  type Destination, type RouterConfig, type RouterState,
} from "./router.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ─── Config (persisted per viewer) ──────────────────────────────────────

const KEY = "breath-router.config";
function loadConfig(): RouterConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && Array.isArray(raw.destinations)) return { ...DEFAULT_CONFIG, ...raw };
  } catch { /* private mode or bad JSON */ }
  return { ...DEFAULT_CONFIG, ...PRESETS.zefiro, destinations: DEFAULT_CONFIG.destinations.map((d) => ({ ...d })) };
}
function saveConfig() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ } }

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

function send(bytes: number[], t?: number) {
  if (!outPort) return;
  for (const m of messages(bytes)) { outPort.send(m, t); sentCount++; }
}

let learning: Map<string, number> | null = null;

function onInput(t: number, bytes: number[]) {
  if (learning) noteForLearn(bytes);
  for (const m of input(st, cfg, t, bytes)) send(m);
  if ((bytes[0]! & 0xf0) === 0xb0 && bytes[1] === cfg.gateCc) gateEvents.push([t, bytes[2]! >= 64]);
  if (isSource(bytes)) rawTrace.push([t, st.rawIn]);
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
  if (key) learning!.set(key, (learning!.get(key) ?? 0) + 1);
}
function learn() {
  learning = new Map();
  status("Learning: blow a few slow crescendos for two seconds…");
  setTimeout(() => {
    const best = [...learning!.entries()].sort((a, b) => b[1] - a[1])[0];
    learning = null;
    if (!best) { status("Nothing arrived. Is the input port right?"); return; }
    const [ch, src] = best[0].split(":");
    cfg.sourceChannel = Number(ch);
    cfg.source = src === "pressure" ? "pressure" : Number(src);
    status(`Learned: ${src === "pressure" ? "channel pressure" : `CC${src}`} on channel ${ch}.`);
    reset(); syncForm(); saveConfig();
  }, 2000);
}

// ─── Clock: a Worker ticker ─────────────────────────────────────────────

const worker = new Worker(URL.createObjectURL(new Blob(
  [`let id; onmessage = (e) => { clearInterval(id); id = setInterval(() => postMessage(0), e.data); };`],
  { type: "text/javascript" })));
worker.onmessage = tick;
const startTicker = () => worker.postMessage(Math.max(1, cfg.frameMs));

function tick() {
  const now = performance.now();
  if (demo.on) demoStep(now);
  for (const f of render(st, cfg, now + cfg.frameMs)) send(f.bytes, f.t);
  outTrace.push([now, st.value]);
  if (now - lastRateAt >= 1000) { sentPerSecond = sentCount; sentCount = 0; lastRateAt = now; }
}
let lastRateAt = performance.now();

function reset() {
  st = initialState();
  rawTrace.length = 0; outTrace.length = 0; gateEvents.length = 0;
}

// ─── Demo input (Zefiro-like) ───────────────────────────────────────────

const demo = { on: false, t0: 0, lastSent: -1, nextAt: 0, glitchAt: 0, lip: true };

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
    if (v === demo.lastSent) continue;
    demo.lastSent = v;
    const src = typeof cfg.source === "number" ? cfg.source : 2;
    onInput(t, [0xb0 | (cfg.sourceChannel ? cfg.sourceChannel - 1 : 0), src, v]);
  }
}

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
  $("stats").textContent =
    `Out: ${(st.value * 127).toFixed(1)} of 127 · ${outPort ? `${sentPerSecond} msg/s to ${outPort.name}` : "no output port"}` +
    ` · glitches ignored: ${st.dropoutsIgnored}` + (cfg.gateCc !== null ? ` · lip ${st.gateOpen ? "on" : "off"}` : "");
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

function buildSliders() {
  const host = $("sliders");
  for (const [key, label, min, max, step, fmt] of SLIDERS) {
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

function syncForm() {
  for (const [key, , , , , fmt] of SLIDERS) {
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
  cfg.dropCcs = ($("drop") as HTMLInputElement).value.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => n >= 0 && n < 128);
  cfg.passThrough = ($("pass") as HTMLInputElement).checked;
  cfg.dequantize = ($("dq") as HTMLInputElement).checked;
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
  for (const id of ["src-ch", "src", "src14", "gate", "drop", "pass", "dq"]) $(id).addEventListener("change", readSource);
  $("enable").addEventListener("click", () => void enableMidi());
  $("in-port").addEventListener("change", chooseIn);
  $("out-port").addEventListener("change", chooseOut);
  $("learn").addEventListener("click", learn);
  $("p-zefiro").addEventListener("click", () => applyPreset("zefiro"));
  $("p-diosynth").addEventListener("click", () => applyPreset("diosynth"));
  $("add-dest").addEventListener("click", () => {
    cfg.destinations.push({ kind: "cc7", channel: 1, cc: 11, min: 0, max: 1 }); saveConfig(); renderDestinations();
  });
  $("demo").addEventListener("change", () => {
    demo.on = ($("demo") as HTMLInputElement).checked;
    demo.t0 = demo.nextAt = performance.now();
    reset();
  });
  syncForm();
  startTicker();
  requestAnimationFrame(drawScope);
  // Start with the demo running, so the page shows what it does before any hardware is connected.
  ($("demo") as HTMLInputElement).checked = true;
  $("demo").dispatchEvent(new Event("change"));
}

wire();
(window as unknown as { breathRouter: unknown }).breathRouter = { get cfg() { return cfg; }, get st() { return st; }, onInput };
