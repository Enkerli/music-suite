/**
 * A role spec (schema.ts) played: rhythm gives the onsets, pitch a pitch for each,
 * duration how long it lasts. The four roles that were code before (#104) take
 * the same paths they took then (pitchSpans, pulseLine), so their notes do not
 * change; the rest go through the general path below.
 */
import { parseUPI } from "@enkerli/upi";
import type { Frame, MelodyNote } from "../arrange.js";
import { chordRoles, type Chord } from "../candidates.js";
import { pitchSpans, pulseLine } from "../pulse.js";
import type { Part } from "../section.js";
import type { RoleSpec } from "./schema.js";

export interface RealizeContext {
  frames: readonly Frame[];
  /** The part being played and the lead it answers. */
  part: Pick<Part, "range" | "comfortable">;
  lead: readonly MelodyNote[];
  ticksPerBeat?: number;
  beatsPerBar?: number;
  /** Swing when the role gives none: 2/3 a triplet swing (default), 0.5 straight. */
  swing?: number;
  /** The key, for diatonic motion: tonic pitch class and mode (default C major). A church
   *  mode on the tonic (A mixolydian: A B C# D E F# G) suits a modal tune whose chords are
   *  read in major or minor. */
  key?: RoleKey;
}

/** Scales for diatonic motion: major and minor, and the church modes on the tonic. */
export const ROLE_MODES = ["major", "minor", "ionian", "dorian", "phrygian", "lydian", "mixolydian", "aeolian", "locrian"] as const;
export type RoleMode = (typeof ROLE_MODES)[number];
export interface RoleKey { tonicPc: number; mode: RoleMode }

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
/** The major scale started on its k-th degree, as steps above that degree. */
const rotate = (k: number) => MAJOR.map((_, i) => mod12(MAJOR[(i + k) % 7]! - MAJOR[k]!));
const SCALES: Record<RoleMode, readonly number[]> = {
  major: MAJOR, ionian: MAJOR, dorian: rotate(1), phrygian: rotate(2), lydian: rotate(3),
  mixolydian: rotate(4), minor: rotate(5), aeolian: rotate(5), locrian: rotate(6),
};
/** A mode's scale, as semitones above its tonic. */
export const modeScale = (mode: RoleMode): readonly number[] => SCALES[mode] ?? MAJOR;
/** Semitones above the root for degrees that are not the chord's own. */
const INTERVALS: Record<string, number> = {
  "♭2": 1, "2": 2, "9": 2, "♭3": 3, "3": 4, "4": 5, "11": 5, "♯11": 6, "♭5": 6, "5": 7, "♯5": 8,
  "♭6": 8, "6": 9, "13": 9, "♭7": 10, "7": 11, "8": 0,
};

/** The pitch class of a degree over a chord: R, 3, 5, 7 are the chord's own members. */
export function degreePc(degree: string, chord: Chord): number {
  const r = chordRoles(chord);
  switch (degree) {
    case "R": case "8": return r.root;
    case "3": return r.third;
    case "5": return r.fifth;
    // A triad's 7, as a jazz player reads it: major seventh over a major triad, minor over a minor one.
    case "7": return r.seventh ?? mod12(r.root + (mod12(r.third - r.root) === 4 ? 11 : 10));
    default: return mod12(r.root + (INTERVALS[degree] ?? 0));
  }
}

/** The pitch of class `pc` nearest to `near`, inside [lo, hi] when it can be. */
function nearest(pc: number, near: number, [lo, hi]: readonly [number, number]): number {
  let p = near + ((mod12(pc - near) + 6) % 12) - 6;
  while (p < lo && p + 12 <= hi) p += 12;
  while (p > hi && p - 12 >= lo) p -= 12;
  return p;
}

/**
 * The pitch of class `pc` for a line that should stay home: near the last note,
 * pulled toward the middle of [lo, hi], never the same pitch again when another will do.
 */
function centred(pc: number, prev: number, [lo, hi]: readonly [number, number]): number {
  const mid = (lo + hi) / 2;
  let best = nearest(pc, prev, [lo, hi]), cost = Infinity;
  for (let q = lo + mod12(pc - lo); q <= hi; q += 12) {
    const c = Math.abs(q - prev) + 0.6 * Math.abs(q - mid) + (q === prev ? 100 : 0);
    if (c < cost) { cost = c; best = q; }
  }
  return best;
}

/** Octaves up or down until it fits [lo, hi] (as near as it can). */
function into(p: number, [lo, hi]: readonly [number, number]): number {
  while (p < lo && p + 12 <= hi) p += 12;
  while (p > hi && p - 12 >= lo) p -= 12;
  return p;
}

/** The notes of `spec` for one part (its voiced notes), against the lead and the chords. */
export function realizeRole(spec: RoleSpec, voiced: readonly MelodyNote[], ctx: RealizeContext): MelodyNote[] {
  if (!voiced.length) return [];
  const tpb = ctx.ticksPerBeat ?? 480;
  const { rhythm, duration, pitch } = spec;

  // The paths the coded roles took (golden tests hold these to their old notes).
  if (rhythm.kind === "changes" && duration.kind === "hold" && pitch.kind === "voiced") {
    return pitchSpans(voiced, tpb).map((s) => ({ startTick: s.start, durationTicks: s.end - s.start, pitch: s.pitch, velocity: s.velocity }));
  }
  if (rhythm.kind === "voiced" && pitch.kind === "voiced") return voiced.map((n) => ({ ...n }));
  const rootFifth = pitch.kind === "degrees" && pitch.cycle.length === 2 && pitch.cycle[0] === "R" && pitch.cycle[1] === "5";
  if ((rhythm.kind === "answer" || (rhythm.kind === "beats" && (rhythm.every ?? 1) === 1))
      && duration.kind === "gate" && (pitch.kind === "voiced" || rootFifth)) {
    const swing = rhythm.swing ?? ctx.swing;
    return pulseLine(voiced, ctx.lead, {
      ticksPerBeat: tpb,
      beatsPerBar: ctx.beatsPerBar ?? 4,
      mode: rhythm.kind === "beats" ? "steady" : "answer",
      short: duration.fraction,
      ...(swing !== undefined ? { swing } : {}),
      ...(rhythm.kind === "answer" && rhythm.push !== undefined ? { push: rhythm.push } : {}),
      ...(rootFifth ? { alternate: { frames: ctx.frames, range: register(spec, ctx) } } : {}),
    });
  }

  const onsets = onsetsOf(spec, voiced, ctx, tpb);
  if (!onsets.length) return [];
  const pitches = pitchesOf(spec, onsets, voiced, ctx);
  return durationsOf(spec, onsets, pitches, voiced, ctx, tpb);
}

function register(spec: RoleSpec, ctx: RealizeContext): [number, number] {
  return spec.register === "range" ? ctx.part.range : ctx.part.comfortable;
}

interface Onset { tick: number; velocity: number; strong: boolean }

/** The span the part covers: from its first note to the end of its last. */
function extent(voiced: readonly MelodyNote[]): [number, number] {
  let a = Infinity, b = -Infinity;
  for (const n of voiced) { a = Math.min(a, n.startTick); b = Math.max(b, n.startTick + n.durationTicks); }
  return [a, b];
}

/** The note sounding at `t` (or the last one before it, or the first). */
function soundingAt(notes: readonly MelodyNote[], t: number): MelodyNote | undefined {
  let best: MelodyNote | undefined;
  for (const n of notes) {
    if (n.startTick <= t && (!best || n.startTick >= best.startTick)) best = n;
  }
  return best ?? notes[0];
}

function frameAt(frames: readonly Frame[], t: number): number {
  const i = frames.findIndex((f) => t >= f.start && t < f.end);
  return i >= 0 ? i : t < (frames[0]?.start ?? 0) ? 0 : frames.length - 1;
}

function onsetsOf(spec: RoleSpec, voiced: readonly MelodyNote[], ctx: RealizeContext, tpb: number): Onset[] {
  const [start, end] = extent(voiced);
  const bar = (ctx.beatsPerBar ?? 4) * tpb;
  const vel = (t: number) => soundingAt(voiced, t)?.velocity ?? 90;
  const r = spec.rhythm;
  const swingAt = (t: number, swing: number) => {
    // An eighth on the offbeat falls at the swing point of its beat.
    const inBeat = t % tpb;
    return inBeat === tpb / 2 ? t - inBeat + Math.round(swing * tpb) : t;
  };
  switch (r.kind) {
    case "voiced":
      return voiced.map((n) => ({ tick: n.startTick, velocity: n.velocity ?? 90, strong: n.startTick % bar === 0 }));
    case "changes":
      return pitchSpans(voiced, tpb).map((s) => ({ tick: s.start, velocity: s.velocity, strong: true }));
    case "lead":
      return ctx.lead.filter((n) => n.startTick >= start && n.startTick < end)
        .map((n) => ({ tick: n.startTick, velocity: vel(n.startTick), strong: n.startTick % tpb === 0 }));
    case "answer": {
      const swing = r.swing ?? ctx.swing;
      return pulseLine(voiced, ctx.lead, {
        ticksPerBeat: tpb, beatsPerBar: ctx.beatsPerBar ?? 4, mode: "answer",
        ...(swing !== undefined ? { swing } : {}), ...(r.push !== undefined ? { push: r.push } : {}),
      }).map((n) => ({ tick: n.startTick, velocity: n.velocity ?? 90, strong: n.startTick % tpb === 0 }));
    }
    case "beats": {
      const step = Math.round((r.every ?? 1) * tpb);
      const swing = r.swing ?? ctx.swing ?? 2 / 3;
      const out: Onset[] = [];
      for (let t = Math.ceil(start / step) * step; t < end; t += step) {
        out.push({ tick: swingAt(t, swing), velocity: t % bar === 0 ? vel(t) : Math.round(vel(t) * 0.85), strong: t % tpb === 0 });
      }
      return out;
    }
    case "pattern": {
      const steps = parseUPI(r.upi).steps;
      const n = steps.length;
      if (!n) return [];
      const stepTicks = (r.cycleBeats * tpb) / n;
      const phase = r.phase ?? 0;
      const out: Onset[] = [];
      const cycle = Math.round(r.cycleBeats * tpb);
      // Each cycle starts again at the bar line (reset: bar, the default) or runs on (none).
      const firstBar = Math.floor(start / bar) * bar;
      for (let from = r.reset === "none" ? start : firstBar; from < end; from += r.reset === "none" ? cycle : bar) {
        const until = r.reset === "none" ? from + cycle : from + bar;
        for (let k = 0; from + k * stepTicks < until; k++) {
          const t = Math.round(from + k * stepTicks);
          if (t < start || t >= end) continue;
          if (steps[(k + phase) % n]) out.push({ tick: t, velocity: t % tpb === 0 ? vel(t) : Math.round(vel(t) * 0.85), strong: t % tpb === 0 });
        }
      }
      return out;
    }
  }
}

function pitchesOf(spec: RoleSpec, onsets: readonly Onset[], voiced: readonly MelodyNote[], ctx: RealizeContext): number[] {
  const reg = register(spec, ctx);
  const p = spec.pitch;
  const frames = ctx.frames;
  const key = ctx.key ?? { tonicPc: 0, mode: "major" as const };
  const voicedAt = (t: number) => soundingAt(voiced, t)?.pitch ?? Math.round((reg[0] + reg[1]) / 2);
  const out: number[] = [];
  let prev = voicedAt(onsets[0]!.tick);
  let lastFrame = -1, k = 0, lastRoot = prev;
  onsets.forEach((o, i) => {
    const fi = frameAt(frames, o.tick);
    const chord = frames[fi]?.chord;
    if (fi !== lastFrame) { k = 0; lastFrame = fi; }
    let q: number;
    switch (p.kind) {
      case "voiced":
        q = voicedAt(o.tick);
        break;
      case "degrees": {
        const d = p.cycle[k % p.cycle.length]!;
        if (!chord) { q = voicedAt(o.tick); break; }
        if (d === "8") q = into(lastRoot + 12, reg) === lastRoot + 12 ? lastRoot + 12 : nearest(degreePc("R", chord), prev, reg);
        else q = nearest(degreePc(d, chord), d === "R" ? voicedAt(o.tick) : prev, reg);
        if (d === "R") lastRoot = q;
        break;
      }
      case "walk": {
        const tones = p.tones ?? ["R", "3", "5"];
        const next = onsets[i + 1];
        const nf = next ? frameAt(frames, next.tick) : fi;
        const nextChord = frames[nf]?.chord;
        if (!chord) { q = voicedAt(o.tick); break; }
        if (k === 0) {
          // The root on the change, nearest the last note (the first one from the voicing).
          q = i === 0 ? nearest(chord.rootPc, voicedAt(o.tick), reg) : centred(chord.rootPc, prev, reg);
        } else if (nf !== fi && nextChord) {
          const target = centred(nextChord.rootPc, prev, reg);
          const from = prev <= target ? -1 : 1;
          const approach = p.approach ?? "chromatic";
          q = approach === "chromatic" ? target + from
            : approach === "scale" ? scaleNeighbour(target, from, key)
            : nearest(mod12(nextChord.rootPc + 7), prev, reg);
          if (q === prev) q = target - from;
        } else {
          q = centred(degreePc(tones[k % tones.length]!, chord), prev, reg);
        }
        break;
      }
      case "parallel": {
        const l = soundingAt(ctx.lead, o.tick)?.pitch ?? voicedAt(o.tick);
        q = p.scale === "chromatic" ? l + p.interval : diatonicStep(l, p.interval, key);
        break;
      }
      case "pcs": {
        const base = p.relative === "absolute" ? 0 : p.relative === "tonic" ? key.tonicPc : chord?.rootPc ?? key.tonicPc;
        q = snapToMask(voicedAt(o.tick), p.mask, base);
        break;
      }
    }
    q = into(q, reg);
    out.push(q);
    prev = q;
    k++;
  });
  return out;
}

/** A degree-number interval (-3 a third below, 2 a second above) in the key's scale. */
function diatonicStep(pitch: number, interval: number, key: RoleKey): number {
  if (interval === 0 || Math.abs(interval) === 1) return pitch;
  const scale = modeScale(key.mode);
  const rel = mod12(pitch - key.tonicPc);
  // The scale degree at or just below the pitch (a chromatic note moves from there).
  let idx = 0;
  for (let j = 0; j < 7; j++) if (scale[j]! <= rel) idx = j;
  const steps = Math.sign(interval) * (Math.abs(interval) - 1);
  const to = idx + steps;
  const oct = Math.floor(to / 7);
  const deg = ((to % 7) + 7) % 7;
  return pitch - rel + scale[deg]! + 12 * oct;
}

/** The scale tone next to `target`, on the side `from` (-1 below, 1 above). */
function scaleNeighbour(target: number, from: number, key: RoleKey): number {
  const scale = modeScale(key.mode);
  for (let d = 1; d <= 2; d++) {
    const q = target + from * d;
    if (scale.includes(mod12(q - key.tonicPc))) return q;
  }
  return target + from * 2;
}

/** The nearest pitch whose class is in `mask` (bit i: pc base+i), from `pitch`. */
function snapToMask(pitch: number, mask: number, base: number): number {
  for (let d = 0; d <= 6; d++) {
    for (const q of d ? [pitch - d, pitch + d] : [pitch]) {
      if (mask & (1 << mod12(q - base))) return q;
    }
  }
  return pitch;
}

function durationsOf(
  spec: RoleSpec, onsets: readonly Onset[], pitches: readonly number[], voiced: readonly MelodyNote[], ctx: RealizeContext, tpb: number,
): MelodyNote[] {
  const [, end] = extent(voiced);
  const d = spec.duration;
  const out: MelodyNote[] = [];
  onsets.forEach((o, i) => {
    const next = i + 1 < onsets.length ? onsets[i + 1]!.tick : end;
    const gap = next - o.tick;
    if (gap <= 0) return;
    const pitch = pitches[i]!;
    let dur: number;
    switch (d.kind) {
      case "gate": dur = Math.max(tpb / 8, Math.round(gap * d.fraction)); break;
      case "beats": dur = Math.min(gap, Math.round(d.beats * tpb)); break;
      case "untilNext": dur = Math.max(tpb / 8, gap - Math.round(tpb / 32)); break;
      case "untilChord": {
        const f = ctx.frames[frameAt(ctx.frames, o.tick)];
        dur = Math.max(tpb / 8, Math.min(gap, (f?.end ?? next) - o.tick));
        break;
      }
      case "hold": {
        // One note for each run of one pitch.
        const prev = out[out.length - 1];
        if (prev && prev.pitch === pitch && prev.startTick + prev.durationTicks >= o.tick - tpb / 8) {
          prev.durationTicks = next - prev.startTick;
          return;
        }
        dur = gap;
        break;
      }
    }
    out.push({ startTick: o.tick, durationTicks: dur, pitch, velocity: o.velocity });
  });
  return out;
}
