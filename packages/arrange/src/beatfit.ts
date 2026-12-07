/**
 * A beat for a line that has none: notes in seconds (a take converted from a recording, say by
 * SynthV's audio-to-notes), onto Consort's grid. docs/CONSORT_SVP.md.
 *
 * 1. Tempo: a histogram of the intervals between onsets (each onset to the next few) gives
 *    candidate beat periods; each is fitted against the onsets as a grid of beats and swung
 *    offbeats (period, phase, the offbeat's place), and the one that fits (within a tolerance
 *    of the best) nearest a preferred tempo wins, so a faster grid doesn't win only by being finer.
 * 2. The beat is tracked through the take: onsets near each predicted beat (and, less, near its
 *    offbeat) nudge its time and period, as a singer's tempo drifts.
 * 3. Each onset's place in its beat is unswung (the offbeat to the half beat: Consort plays the
 *    swing back) and snapped to eighths, sixteenths, or the nearer of a sixteenth and a triplet eighth.
 * 4. Bar lines go where long notes (the longer the more) and phrase ends land on strong beats.
 *
 * Every note keeps where it was sung, on the same beats (`sung`), so the line can be played as
 * sung; and the fit is reported: the timing error between the onsets and their grid places.
 */

export type BeatGrid = "eighths" | "sixteenths" | "triplets";

export interface TimedNote {
  startSeconds: number;
  durationSeconds: number;
  pitch: number;
}

export interface BeatFitOptions {
  /** Quarter-note tempo range searched (default 60-240). */
  minBpm?: number;
  maxBpm?: number;
  /** Among the tempi that fit about as well as the best, the one nearest this wins (default 110). */
  preferBpm?: number;
  /** A tempo that fits within this factor of the best error counts as fitting (default 1.25). */
  tolerance?: number;
  /** Each onset's note length (seconds), in the onsets' order: a straight line's beat goes where
   *  the longer notes start, not half a beat off. Without them, every onset counts the same. */
  durations?: readonly number[];
}

export interface BeatFit {
  /** The mean quarter-note tempo of the tracked beats. */
  bpm: number;
  /** The offbeat eighth's place in the beat (0.5 straight, 0.58 the 33 voleurs, 0.667 triplets). */
  swing: number;
  /** Each tracked beat, in seconds. */
  beats: number[];
  /** Slowest and fastest beat-to-beat tempo (over 4 beats, so one wobble doesn't count). */
  tempoRange: [number, number];
  /** Root-mean-square distance of the onsets to the beat-and-offbeat grid, in ms. */
  rmsMs: number;
}

export interface QuantizeOptions extends BeatFitOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** What onsets snap to (default sixteenths). */
  grid?: BeatGrid;
  /** A fit made already (fitBeat); else one is made from the notes. */
  fit?: BeatFit;
}

export interface QuantizedNote {
  pitch: number;
  startTick: number;
  durationTicks: number;
  /** Index of the note it comes from, in the input. */
  source: number;
  /** Where it was sung on the same beats (ticks, fractional): the written note plus its offset. */
  sung: { startTick: number; durationTicks: number };
}

export interface QuantizeResult {
  notes: QuantizedNote[];
  fit: BeatFit & {
    /** Distance from each onset to its written place (swung, on the tracked beats), root mean square, ms. */
    rmsMs: number;
    /** Share of onsets more than 60 ms from their written place. */
    over60: number;
    grid: BeatGrid;
    /** Beats the first bar line was moved by (the bar phase found). */
    barShift: number;
  };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const sq = (x: number) => x * x;

/** Distance (fraction of a beat) from a place in the beat (0-1) to the nearest of 0, swing and 1. */
function slotDistance(f: number, swing: number): number {
  return Math.min(f, Math.abs(f - swing), 1 - f);
}

/** RMS error (seconds) of onsets against a fixed grid of period P, phase ph and offbeat `swing`. */
function gridError(on: readonly number[], P: number, ph: number, swing: number): number {
  let s = 0;
  for (const t of on) {
    const x = (t - ph) / P;
    s += sq(slotDistance(x - Math.floor(x), swing) * P);
  }
  return Math.sqrt(s / on.length);
}

/** The best phase and swing for a period: error, phase, swing. */
function fitPeriod(on: readonly number[], P: number, phases: number, swings: readonly number[]) {
  let best = { err: Infinity, ph: 0, swing: 0.5 };
  for (let k = 0; k < phases; k++) {
    const ph = (k / phases) * P;
    for (const sw of swings) {
      const err = gridError(on, P, ph, sw);
      if (err < best.err) best = { err, ph, swing: sw };
    }
  }
  return best;
}

const range = (a: number, b: number, step: number) => {
  const out: number[] = [];
  for (let x = a; x <= b + 1e-9; x += step) out.push(Math.round(x * 1000) / 1000);
  return out;
};

/** Candidate beat periods (seconds) from the histogram of intervals between onsets. */
export function periodCandidates(onsets: readonly number[], minP: number, maxP: number, count = 6): number[] {
  const bin = 0.005, top = Math.max(maxP * 2, 2);
  const hist = new Array(Math.ceil(top / bin) + 1).fill(0) as number[];
  for (let i = 0; i < onsets.length; i++) {
    for (let j = i + 1; j < Math.min(onsets.length, i + 9); j++) {
      const d = onsets[j]! - onsets[i]!;
      if (d < 0.06 || d > top) continue;
      hist[Math.round(d / bin)]! += 1 / (j - i); // nearer neighbours count more
    }
  }
  // Smoothed (σ about 10 ms), then its peaks, strongest first.
  const sm = hist.map((_, i) => {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += (hist[i + k] ?? 0) * Math.exp(-(k * k) / 8);
    return s;
  });
  const peaks: { p: number; w: number }[] = [];
  for (let i = 1; i < sm.length - 1; i++) if (sm[i]! > 0 && sm[i]! >= sm[i - 1]! && sm[i]! > sm[i + 1]!) peaks.push({ p: i * bin, w: sm[i]! });
  peaks.sort((a, b) => b.w - a.w);
  const out: number[] = [];
  const add = (p: number) => {
    if (p < minP * 0.97 || p > maxP * 1.03) return;
    if (out.some((q) => Math.abs(q - p) / q < 0.02)) return;
    out.push(clamp(p, minP, maxP));
  };
  // A peak may be a beat, two or three of them, or an eighth (half or a swung part of one).
  for (const { p } of peaks.slice(0, count)) for (const m of [1, 2, 0.5, 3, 1 / 3, 1.5, 2 / 3, 4]) add(p * m);
  if (!out.length) out.push(clamp(0.5, minP, maxP));
  return out;
}

/** Fit a beat to onsets (seconds, any order). */
export function fitBeat(onsetsIn: readonly number[], opts: BeatFitOptions = {}): BeatFit {
  const pairs = onsetsIn.map((t, i) => ({ t, d: opts.durations?.[i] ?? 1 })).sort((a, b) => a.t - b.t)
    .filter((p, i, a) => i === 0 || p.t - a[i - 1]!.t > 0.02);
  const onsets = pairs.map((p) => p.t);
  const minBpm = opts.minBpm ?? 60, maxBpm = opts.maxBpm ?? 240, prefer = opts.preferBpm ?? 110, tol = opts.tolerance ?? 1.25;
  if (onsets.length < 3) {
    const P = 60 / prefer, t0 = onsets[0] ?? 0;
    const beats = range(0, Math.max(2, Math.ceil(((onsets[onsets.length - 1] ?? 0) - t0) / P) + 2), 1).map((k) => t0 + k * P);
    return { bpm: prefer, swing: 0.5, beats, tempoRange: [prefer, prefer], rmsMs: 0 };
  }
  const minP = 60 / maxBpm, maxP = 60 / minBpm;
  // A fixed grid fits a drifting take only for a while: the first 12 seconds (at least 24 notes).
  const head = onsets.filter((t, i) => i < 24 || t < onsets[0]! + 12);
  const coarseSw = range(0.5, 0.7, 0.02);
  const fits = periodCandidates(onsets, minP, maxP).map((P0) => {
    let best = { err: Infinity, P: P0, ph: 0, swing: 0.5 };
    for (const k of range(-0.03, 0.03, 0.01)) {
      const P = P0 * (1 + k);
      if (P < minP * 0.999 || P > maxP * 1.001) continue;
      const f = fitPeriod(head, P, 24, coarseSw);
      if (f.err < best.err) best = { ...f, P };
    }
    return best;
  });
  const bestErr = Math.min(...fits.map((f) => f.err));
  const bpmOf = (f: { P: number }) => 60 / f.P;
  const chosen = fits
    .filter((f) => f.err <= bestErr * tol + 0.002)
    .sort((a, b) => Math.abs(Math.log2(bpmOf(a) / prefer)) - Math.abs(Math.log2(bpmOf(b) / prefer)))[0]!;
  // Finer: period ±1% in 0.1% steps, swing in hundredths, phase in 1/60 beats.
  let fine = chosen;
  for (const k of range(-0.01, 0.01, 0.001)) {
    const P = chosen.P * (1 + k);
    const f = fitPeriod(head, P, 60, range(Math.max(0.5, chosen.swing - 0.03), Math.min(0.75, chosen.swing + 0.03), 0.01));
    if (f.err < fine.err) fine = { ...f, P };
  }
  let swing = fine.swing;
  // Straight (or nearly): a grid half a beat off fits as well. The beat goes where the longer notes start.
  if (swing <= 0.54) {
    const lean = (ph: number) => pairs.reduce((v, p) => {
      if (p.t > head[head.length - 1]!) return v;
      const x = (p.t - ph) / fine.P, f = x - Math.floor(x);
      return v + p.d * (Math.min(f, 1 - f) < Math.abs(f - 0.5) ? 1 : -1);
    }, 0);
    if (lean(fine.ph + fine.P / 2) > lean(fine.ph)) fine = { ...fine, ph: fine.ph + fine.P / 2 };
  }
  // Track: start a beat or so before the first onset; nudge time and period toward nearby onsets.
  let P = fine.P, t = fine.ph;
  t -= Math.ceil((t - onsets[0]!) / P + 1e-9) * P;
  if (onsets[0]! - t > P * 0.75) t += P;
  const beats: number[] = [];
  let j = 0;
  const end = onsets[onsets.length - 1]! + 2 * P;
  while (t < end && beats.length < 100000) {
    beats.push(t);
    while (j < onsets.length && onsets[j]! < t - 0.25 * P) j++;
    let e = 0, w = 0;
    for (let k = j; k < onsets.length && onsets[k]! < t + 0.8 * P; k++) {
      const d = onsets[k]! - t;
      if (Math.abs(d) < 0.2 * P) { e += d; w += 1; }
      else if (Math.abs(d - swing * P) < 0.12 * P) { e += 0.5 * (d - swing * P); w += 0.5; }
    }
    if (w > 0) { const err = e / w; t += 0.25 * err; P = clamp(P + 0.04 * err, fine.P * 0.85, fine.P * 1.15); }
    t += P;
  }
  // Then each beat is fitted to the onsets around it, and the swing measured over the whole take
  // (the median offbeat: onsets between a third and 0.8 of a beat), twice over.
  const wholeSwing = (b: readonly number[]) => {
    const off = onsets.map((o) => beatPosition(o, b)).map((x) => x - Math.floor(x)).filter((f) => f > 0.36 && f < 0.8).sort((a, b) => a - b);
    return off.length >= 8 ? clamp(Math.round(off[off.length >> 1]! * 100) / 100, 0.5, 0.75) : swing;
  };
  for (let pass = 0; pass < 2; pass++) {
    swing = wholeSwing(beats);
    const b = refineBeats(onsets, beats, swing);
    beats.splice(0, beats.length, ...b);
  }
  swing = wholeSwing(beats);
  const periods = beats.slice(1).map((b, i) => b - beats[i]!);
  const over4 = periods.map((_, i) => periods.slice(Math.max(0, i - 1), i + 3)).map((w) => 60 / (w.reduce((a, b) => a + b, 0) / w.length));
  const mean = periods.reduce((a, b) => a + b, 0) / periods.length;
  const fit: BeatFit = {
    bpm: 60 / mean, swing, beats,
    tempoRange: [Math.min(...over4), Math.max(...over4)],
    rmsMs: 0,
  };
  let s = 0;
  for (const o of onsets) {
    const x = beatPosition(o, beats);
    s += sq(slotDistance(x - Math.floor(x), swing) * periodAt(x, beats));
  }
  fit.rmsMs = Math.sqrt(s / onsets.length) * 1000;
  return fit;
}

/**
 * Each beat fitted to the onsets within `w` beats of it: every onset goes to its nearest place
 * (the beat, its offbeat or the next beat; none further than a fifth of a beat), and a line through
 * those (place, time) pairs, the nearer ones weighing more, gives the beat's time. Repeated.
 */
export function refineBeats(onsets: readonly number[], beatsIn: readonly number[], swing: number, passes = 3, w = 3): number[] {
  let b = [...beatsIn];
  for (let pass = 0; pass < passes; pass++) {
    const pts: { s: number; t: number }[] = [];
    for (const t of onsets) {
      const x = beatPosition(t, b), k = Math.floor(x), f = x - k;
      const cand = [[0, f], [swing, Math.abs(f - swing)], [1, 1 - f]] as const;
      const [slot, dist] = cand.reduce((m, c) => (c[1] < m[1] ? c : m));
      if (dist <= 0.2) pts.push({ s: k + slot, t });
    }
    pts.sort((p, q) => p.s - q.s);
    let lo = 0;
    const next = b.map((bt, k) => {
      while (lo < pts.length && pts[lo]!.s < k - w) lo++;
      let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      const seen = new Set<number>();
      for (let i = lo; i < pts.length && pts[i]!.s <= k + w; i++) {
        const x = pts[i]!.s - k, y = pts[i]!.t, wt = 1 - Math.abs(x) / (w + 1);
        sw += wt; sx += wt * x; sy += wt * y; sxx += wt * x * x; sxy += wt * x * y;
        seen.add(Math.round(x * 100));
      }
      if (sw < 1.5 || seen.size < 2) return bt;
      const det = sw * sxx - sx * sx;
      if (Math.abs(det) < 1e-9) return bt;
      return (sy * sxx - sx * sxy) / det; // the line's value at the beat (x = 0)
    });
    // Beats stay in order, at least half the shortest period apart.
    const minGap = 0.5 * Math.min(...b.slice(1).map((x, i) => x - b[i]!));
    for (let k = 1; k < next.length; k++) if (next[k]! < next[k - 1]! + minGap) next[k] = next[k - 1]! + minGap;
    b = next;
  }
  return b;
}

/** Where a time (seconds) falls in tracked beats (fractional beat index); extrapolated at the ends. */
export function beatPosition(t: number, beats: readonly number[]): number {
  const n = beats.length;
  if (n < 2) return 0;
  if (t <= beats[0]!) return (t - beats[0]!) / (beats[1]! - beats[0]!);
  if (t >= beats[n - 1]!) return n - 1 + (t - beats[n - 1]!) / (beats[n - 1]! - beats[n - 2]!);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m]! <= t) lo = m; else hi = m; }
  return lo + (t - beats[lo]!) / (beats[lo + 1]! - beats[lo]!);
}

/** The time (seconds) of a fractional beat index; extrapolated at the ends. */
export function beatTime(x: number, beats: readonly number[]): number {
  const n = beats.length;
  const k = clamp(Math.floor(x), 0, n - 2);
  return beats[k]! + (x - k) * (beats[k + 1]! - beats[k]!);
}

function periodAt(x: number, beats: readonly number[]): number {
  const k = clamp(Math.floor(x), 0, beats.length - 2);
  return beats[k + 1]! - beats[k]!;
}

/** A place in the beat (0-1) unswung: the offbeat at `swing` goes to the half beat. */
export function unswing(f: number, swing: number): number {
  return f <= swing ? (0.5 * f) / swing : 0.5 + (0.5 * (f - swing)) / (1 - swing);
}
/** The other way: a written place in the beat (0-1) to where it is heard at `swing`. */
export function reswing(u: number, swing: number): number {
  return u <= 0.5 ? (u / 0.5) * swing : swing + ((u - 0.5) / 0.5) * (1 - swing);
}

/** A written place in the beat (0-1, unswung) snapped to the grid. */
export function snapInBeat(u: number, grid: BeatGrid): number {
  if (grid === "eighths") return Math.round(u * 2) / 2;
  const s = Math.round(u * 4) / 4;
  if (grid !== "triplets") return s;
  const t = Math.round(u * 3) / 3;
  return Math.abs(t - u) < Math.abs(s - u) ? t : s;
}

/**
 * Notes in seconds onto a grid: a beat fitted (or given), each onset and end snapped, the bars
 * placed, and each note's sung place kept. Notes come back in time order, one at a time (a line).
 */
export function quantizeLine(notes: readonly TimedNote[], opts: QuantizeOptions = {}): QuantizeResult {
  const tpb = opts.ticksPerBeat ?? 480, bpb = opts.beatsPerBar ?? 4, grid = opts.grid ?? "sixteenths";
  const order = notes.map((n, i) => ({ n, i })).sort((a, b) => a.n.startSeconds - b.n.startSeconds);
  const fit = opts.fit ?? fitBeat(order.map((o) => o.n.startSeconds), { ...opts, durations: order.map((o) => o.n.durationSeconds) });
  const { beats, swing } = fit;
  const step = grid === "eighths" ? 0.5 : grid === "triplets" ? 1 / 12 : 0.25; // smallest move, in beats
  const minDur = grid === "eighths" ? 0.5 : 0.25;
  const written = (t: number) => {
    const x = beatPosition(t, beats), k = Math.floor(x);
    return k + snapInBeat(unswing(x - k, swing), grid);
  };
  const ev = order.map(({ n, i }) => {
    const x0 = beatPosition(n.startSeconds, beats), x1 = beatPosition(n.startSeconds + n.durationSeconds, beats);
    return { i, t: n.startSeconds, pitch: n.pitch, x0, x1, s: written(n.startSeconds), e: written(n.startSeconds + n.durationSeconds) };
  });
  // One note at a time: a later onset that snaps onto an earlier one moves a step on.
  for (let k = 1; k < ev.length; k++) if (ev[k]!.s <= ev[k - 1]!.s + 1e-9) ev[k]!.s = ev[k - 1]!.s + step;
  for (let k = 0; k < ev.length; k++) {
    const e = ev[k]!, next = ev[k + 1];
    e.e = Math.max(e.e, e.s + Math.min(minDur, next ? next.s - e.s : minDur));
    if (next) {
      if (next.s - e.e <= step + 1e-9) e.e = next.s; // a small gap closes: legato
      e.e = Math.min(e.e, next.s);
    }
  }
  // Bar lines: long notes and phrase ends on the first beat score most, then the middle of the bar.
  const strong = (pos: number) => (Math.abs(pos) < 1e-6 ? 2 : bpb % 2 === 0 && Math.abs(pos - bpb / 2) < 1e-6 ? 1 : pos % 1 ? -0.5 : 0);
  let best = 0, bestScore = -Infinity;
  for (let o = 0; o < bpb; o++) {
    let v = 0;
    ev.forEach((e, k) => {
      const pos = (((e.s + o) % bpb) + bpb) % bpb;
      if (e.e - e.s >= 1) v += strong(pos) * Math.min(2, e.e - e.s); // a half note says more than a quarter
      const next = ev[k + 1];
      if (!next || next.s - e.e >= 1) v += Math.abs(pos) < 1e-6 || (bpb % 2 === 0 && Math.abs(pos - bpb / 2) < 1e-6) ? 3 : 0;
    });
    if (v > bestScore + 1e-9) { bestScore = v; best = o; }
  }
  const first = ev[0] ? ev[0].s + best : 0;
  const z = Math.floor(first / bpb + 1e-9) * bpb - best; // beats taken off so the first note falls in bar 1
  let s = 0, over = 0;
  const out: QuantizedNote[] = ev.map((e) => {
    const k = Math.floor(e.s + 1e-9);
    const heard = beatTime(k + reswing(e.s - k, swing), beats);
    const d = e.t - heard;
    s += d * d; if (Math.abs(d) > 0.06) over++;
    return {
      pitch: e.pitch, startTick: Math.round((e.s - z) * tpb), durationTicks: Math.max(1, Math.round((e.e - e.s) * tpb)), source: e.i,
      sung: { startTick: (e.x0 - z) * tpb, durationTicks: Math.max(1, (e.x1 - e.x0) * tpb) },
    };
  });
  return {
    notes: out,
    fit: { ...fit, rmsMs: ev.length ? Math.sqrt(s / ev.length) * 1000 : 0, over60: ev.length ? over / ev.length : 0, grid, barShift: best },
  };
}
