/**
 * Breath router: the pure core. No MIDI, no clocks, no DOM.
 *
 * What it does, in order (docs/SETUPS.md §5.1 is the spec):
 *
 *   0. Dropout filter: a fall to 0 that recovers within `dropoutMs` is
 *      ignored. Measured on the Zefiro: hard blowing makes it send
 *      127 → 0 → ~70 inside 5–10 ms, which no breath can do.
 *   1. Shape: deadzone at the bottom, then a curve (exponent > 1 keeps
 *      the low and middle breath quieter, which counters a controller whose
 *      gain runs high), then an output ceiling.
 *   1b. Dequantize (default on): a stepped controller only reports a new
 *      value when the breath crosses into the next step, so at that moment
 *      the true breath is ON the boundary between the two values, and until
 *      the next report it stays inside the new step. The router outputs the
 *      boundary at once, then keeps moving at the rate the last steps
 *      implied, never leaving the current step. Slow breath becomes a
 *      continuous ramp with no added lag; a reversal stays inside the step.
 *   2. Smooth: a one-pole filter toward the shaped target, with separate
 *      attack and release times. Run at `frameMs` (default 3 ms), it turns
 *      5 ms, 7-bit steps into a continuous curve, sent as 14-bit where the
 *      destination takes it.
 *   3. Gate (optional): a lip sensor (the Zefiro's CC1, on/off) can close
 *      the breath, so lips off fades the phrase out over the release time.
 *   4. Route: any number of destinations (7-bit CC, 14-bit CC pair, channel
 *      pressure), each with its own channel, range and number.
 *
 * Everything else the controller sends (notes, bend, other CCs) passes
 * through untouched, apart from the breath source itself and any CCs listed
 * in `dropCcs` (the Diosynth duplicates its breath on CC11, for one).
 *
 * Time is milliseconds on whatever clock the caller uses (performance.now(),
 * Web MIDI timestamps). The caller feeds input as it arrives and asks for
 * output frames up to a time; frames come back timestamped, ready to send.
 */

export type Destination =
  | { kind: "cc7"; channel: number; cc: number; min: number; max: number }
  | { kind: "cc14"; channel: number; cc: number; min: number; max: number } // cc 0–31: MSB cc, LSB cc+32
  | { kind: "pressure"; channel: number; min: number; max: number };

export interface RouterConfig {
  /** Breath source: channel 1–16 (0 = any) and CC number, or "pressure". */
  sourceChannel: number;
  source: number | "pressure";
  /** Also accept a 14-bit source (CC n with LSB on n + 32). */
  source14: boolean;
  /** Optional on/off gate (e.g. a lip sensor CC). null = no gate. */
  gateCc: number | null;
  /** CCs on the source channel that are removed from pass-through. */
  dropCcs: number[];

  /** Reconstruct a continuous curve from stepped input (see 1b above). */
  dequantize: boolean;
  dropoutMs: number;   // 0 disables the dropout filter
  dropoutFrom: number; // only falls from at least this (0–1) count as dropouts
  deadzone: number;    // 0–1 input below which output is 0
  curve: number;       // exponent; 1 = linear, > 1 = quieter low/mid
  ceiling: number;     // 0–1 output maximum before each destination's range
  attackMs: number;    // one-pole time constants
  releaseMs: number;
  frameMs: number;     // output frame period

  destinations: Destination[];
  passThrough: boolean;
}

export const DEFAULT_CONFIG: RouterConfig = {
  sourceChannel: 0,
  source: 2,
  source14: true,
  gateCc: null,
  dropCcs: [],
  dequantize: true,
  dropoutMs: 12,
  dropoutFrom: 0.15,
  deadzone: 0.02,
  curve: 1.4,
  ceiling: 1,
  attackMs: 1.5,
  releaseMs: 4,
  frameMs: 3,
  destinations: [{ kind: "cc14", channel: 1, cc: 2, min: 0, max: 1 }],
  passThrough: true,
};

/** Starting points measured with Manifold's probe (2026-11-28). */
export const PRESETS: Record<string, Partial<RouterConfig>> = {
  zefiro: {
    sourceChannel: 1, source: 2, source14: false, gateCc: 1, dropCcs: [1],
    dropoutMs: 12, curve: 1.5, dequantize: true, attackMs: 2, releaseMs: 6,
  },
  diosynth: {
    sourceChannel: 5, source: 2, source14: false, gateCc: null, dropCcs: [11],
    dropoutMs: 0, curve: 1.2, dequantize: true, attackMs: 1.5, releaseMs: 5,
  },
};

export interface Frame { t: number; bytes: number[] }

export interface RouterState {
  rawIn: number;        // last breath value as it arrived, 0–1 (for display)
  dropoutsIgnored: number; // glitches the dropout filter swallowed
  raw: number;          // last accepted input, 0–1 (after the dropout filter)
  target: number;       // shaped target, 0–1
  value: number;        // smoothed output, 0–1
  gateOpen: boolean;
  pendingDropAt: number | null;
  lastFrameT: number | null;
  lastSent: Map<string, number>;
  msb: Map<number, number>; // for 14-bit input: last MSB per channel
  // Dequantizer: the breath crossed `dqEdge` at `dqT` moving at `dqRate` (per ms)
  // and is somewhere in [dqLo, dqHi] until the next report.
  dqInit: boolean; dqPrev: number; dqEdge: number; dqRate: number; dqT: number;
  dqLo: number; dqHi: number; dqQuantum: number;
  lsbSeen: boolean; // a 14-bit LSB has actually arrived (so steps are 1/16383)
}

export function initialState(): RouterState {
  return {
    rawIn: 0, dropoutsIgnored: 0, raw: 0, target: 0, value: 0, gateOpen: true, pendingDropAt: null,
    lastFrameT: null, lastSent: new Map(), msb: new Map(),
    dqInit: false, dqPrev: 0, dqEdge: 0, dqRate: 0, dqT: 0, dqLo: 0, dqHi: 0, dqQuantum: 1 / 127, lsbSeen: false,
  };
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Step 1: deadzone, curve, ceiling. Pure, 0–1 in and out. */
export function shape(x: number, cfg: Pick<RouterConfig, "deadzone" | "curve" | "ceiling">): number {
  const d = clamp01(cfg.deadzone);
  if (x <= d) return 0;
  const n = clamp01((x - d) / (1 - d || 1));
  return clamp01(Math.pow(n, Math.max(0.05, cfg.curve)) * clamp01(cfg.ceiling));
}

function retarget(st: RouterState, cfg: RouterConfig) {
  st.target = st.gateOpen ? shape(st.raw, cfg) : 0;
}

/** Step 1b: register a newly reported value (already past the dropout filter). */
function dequantStep(st: RouterState, cfg: RouterConfig, t: number, x: number) {
  const base = st.lsbSeen ? 1 / 16383 : 1 / 127;
  if (!st.dqInit) {
    Object.assign(st, { dqInit: true, dqPrev: x, dqEdge: x, dqRate: 0, dqT: t, dqLo: x, dqHi: x, dqQuantum: base });
    return;
  }
  const delta = x - st.dqPrev;
  if (delta === 0) return;
  // The controller's real step size: 1/127 for most, ~1.5/127 for the Diosynth
  // (it alternates +1 and +2). Track it from small steps only.
  if (Math.abs(delta) <= 3 * base + 1e-9) st.dqQuantum = 0.7 * st.dqQuantum + 0.3 * Math.abs(delta);
  const q = Math.max(base, st.dqQuantum);
  const dir = Math.sign(delta);
  st.dqEdge = x - (dir * q) / 2;            // where the breath is right now
  st.dqRate = delta / Math.max(1, t - st.dqT); // how fast it got here
  st.dqLo = x - q / 2;
  st.dqHi = x + q / 2;
  st.dqT = t;
  st.dqPrev = x;
}

/** The dequantized estimate at time t: keep moving, but never leave the step. */
export function estimate(st: RouterState, cfg: RouterConfig, t: number): number {
  if (!cfg.dequantize || !st.dqInit) return st.raw;
  const v = st.dqEdge + st.dqRate * (t - st.dqT);
  return clamp01(Math.min(st.dqHi, Math.max(st.dqLo, v)));
}

/** Is this message the breath source (or its 14-bit LSB)? */
function matchesChannel(cfg: RouterConfig, ch: number) {
  return cfg.sourceChannel === 0 || cfg.sourceChannel === ch;
}

/** Accept a new raw breath value (0–1) at time t, through the dropout filter. */
function acceptBreath(st: RouterState, cfg: RouterConfig, t: number, x: number) {
  st.rawIn = x;
  const isDrop = cfg.dropoutMs > 0 && x <= 0.02 && st.raw >= cfg.dropoutFrom;
  if (isDrop) {
    if (st.pendingDropAt === null) st.pendingDropAt = t; // hold the last value for now
    return;
  }
  if (st.pendingDropAt !== null) st.dropoutsIgnored++; // recovered in time: it was a glitch
  st.pendingDropAt = null;
  st.raw = x;
  dequantStep(st, cfg, t, x);
  retarget(st, cfg);
}

/**
 * Feed one incoming MIDI message. Returns the messages to pass through
 * unchanged (possibly none). Breath, its LSB, the gate and dropped CCs are
 * consumed.
 */
export function input(st: RouterState, cfg: RouterConfig, t: number, bytes: number[]): number[][] {
  const status = bytes[0] ?? 0;
  if (status >= 0xf0) return cfg.passThrough ? [bytes] : [];
  const type = status & 0xf0;
  const ch = (status & 0x0f) + 1;
  const d1 = bytes[1] ?? 0;
  const d2 = bytes[2] ?? 0;

  if (matchesChannel(cfg, ch)) {
    if (cfg.source === "pressure" && type === 0xd0) {
      acceptBreath(st, cfg, t, d1 / 127);
      return [];
    }
    if (type === 0xb0 && typeof cfg.source === "number") {
      if (d1 === cfg.source) {
        if (cfg.source14 && cfg.source < 32) st.msb.set(ch, d2);
        acceptBreath(st, cfg, t, d2 / 127);
        return [];
      }
      if (cfg.source14 && cfg.source < 32 && d1 === cfg.source + 32) {
        const msb = st.msb.get(ch) ?? 0;
        st.lsbSeen = true;
        acceptBreath(st, cfg, t, ((msb << 7) | d2) / 16383);
        return [];
      }
      if (cfg.gateCc !== null && d1 === cfg.gateCc) {
        st.gateOpen = d2 >= 64;
        retarget(st, cfg);
        return cfg.dropCcs.includes(d1) ? [] : cfg.passThrough ? [bytes] : [];
      }
      if (cfg.dropCcs.includes(d1)) return [];
    }
  }
  return cfg.passThrough ? [bytes] : [];
}

/** Destination value as integers, keyed for change detection. */
function encode(dest: Destination, v: number): Array<{ key: string; bytes: number[]; n: number }> {
  const lo = clamp01(dest.min), hi = clamp01(dest.max);
  const x = lo + (hi - lo) * v;
  const ch = (Math.max(1, Math.min(16, dest.channel)) - 1) & 0x0f;
  switch (dest.kind) {
    case "cc7": {
      const n = Math.round(x * 127);
      return [{ key: `cc7:${ch}:${dest.cc}`, bytes: [0xb0 | ch, dest.cc & 0x7f, n], n }];
    }
    case "cc14": {
      const n = Math.round(x * 16383);
      const cc = dest.cc & 0x1f;
      // One key for the pair: send both bytes, MSB first, whenever either changes.
      return [{ key: `cc14:${ch}:${cc}`, bytes: [0xb0 | ch, cc, n >> 7, 0xb0 | ch, cc + 32, n & 0x7f], n }];
    }
    case "pressure": {
      const n = Math.round(x * 127);
      return [{ key: `cp:${ch}`, bytes: [0xd0 | ch, n], n }];
    }
  }
}

/**
 * Render output frames up to time `until`. Frames fall on multiples of
 * `frameMs`; each carries only the destinations whose integer value changed.
 */
export function render(st: RouterState, cfg: RouterConfig, until: number): Frame[] {
  const out: Frame[] = [];
  const step = Math.max(0.5, cfg.frameMs);
  let t = st.lastFrameT === null ? until : st.lastFrameT + step;
  if (st.lastFrameT === null) st.lastFrameT = until - step;
  for (; t <= until + 1e-9; t += step) {
    // A dropout that hasn't recovered in time is a real release after all.
    if (st.pendingDropAt !== null && t - st.pendingDropAt >= cfg.dropoutMs) {
      st.pendingDropAt = null;
      st.raw = 0;
      dequantStep(st, cfg, t, 0);
    }
    st.target = st.gateOpen ? shape(estimate(st, cfg, t), cfg) : 0;
    const dt = t - st.lastFrameT!;
    const tau = st.target > st.value ? cfg.attackMs : cfg.releaseMs;
    st.value = tau <= 0 ? st.target : st.value + (st.target - st.value) * (1 - Math.exp(-dt / tau));
    if (Math.abs(st.value - st.target) < 1e-5) st.value = st.target;
    st.lastFrameT = t;

    const bytes: number[] = [];
    for (const dest of cfg.destinations) {
      for (const e of encode(dest, st.value)) {
        if (st.lastSent.get(e.key) === e.n) continue;
        st.lastSent.set(e.key, e.n);
        bytes.push(...e.bytes);
      }
    }
    if (bytes.length) out.push({ t, bytes });
  }
  return out;
}

/** Split a frame's concatenated messages back into single MIDI messages. */
export function messages(bytes: number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < bytes.length; ) {
    const len = (bytes[i]! & 0xf0) === 0xd0 || (bytes[i]! & 0xf0) === 0xc0 ? 2 : 3;
    out.push(bytes.slice(i, i + len));
    i += len;
  }
  return out;
}

/** Merge a preset over a base config. */
export function withPreset(base: RouterConfig, name: keyof typeof PRESETS): RouterConfig {
  return { ...base, ...PRESETS[name], destinations: base.destinations.map((d) => ({ ...d })) };
}
