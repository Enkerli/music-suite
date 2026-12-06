/**
 * A pulse line: a part that stays on its pitch but gets a rhythm of its own,
 * the barbershop bass's swung "dm dm" rather than a note held, or repeated
 * on every syllable of the melody.
 *
 * The pitches are the line's own (each run of one pitch is one span: the
 * chord's root or fifth, as the voicing chose it). Only the rhythm changes:
 *
 *  - "answer": the downbeat and every new pitch sound; where the lead holds,
 *    the line fills the beat with a swung "dm-dm"; where the lead moves, it
 *    leaves room (holding its note). Just before a change of pitch, the last
 *    swung eighth pushes into the new pitch (an anticipation).
 *  - "steady": the same pitch on every beat, whatever the lead does (an
 *    oom-pah-pah, the ostinato to compare against).
 */
import type { MelodyNote } from "./arrange.js";

export type PulseMode = "answer" | "steady";

export interface PulseOptions {
  ticksPerBeat?: number;
  beatsPerBar?: number;
  mode?: PulseMode;
  /** Where the offbeat falls in the beat: 2/3 a triplet swing (default), 0.5 straight. */
  swing?: number;
  /** Push into a new pitch on the last offbeat before it (answer only; default true). */
  push?: boolean;
  /** A "dm" lasts this much of the time to the next note (default 0.75): short, so it bounces. */
  short?: number;
}

interface Span { pitch: number; start: number; end: number; velocity: number }

/** Runs of one pitch: each a span, from its first note's start to its last note's end. */
export function pitchSpans(line: readonly MelodyNote[], ticksPerBeat = 480): Span[] {
  const notes = [...line].sort((a, b) => a.startTick - b.startTick);
  const spans: Span[] = [];
  for (const n of notes) {
    const last = spans[spans.length - 1];
    if (last && last.pitch === n.pitch && n.startTick - last.end <= ticksPerBeat / 4) {
      last.end = Math.max(last.end, n.startTick + n.durationTicks);
    } else {
      spans.push({ pitch: n.pitch, start: n.startTick, end: n.startTick + n.durationTicks, velocity: n.velocity ?? 90 });
    }
  }
  return spans;
}

/** The line, re-rhythmed against the lead (see above). */
export function pulseLine(line: readonly MelodyNote[], lead: readonly MelodyNote[], opts: PulseOptions = {}): MelodyNote[] {
  const tpb = opts.ticksPerBeat ?? 480;
  const bar = (opts.beatsPerBar ?? 4) * tpb;
  const mode = opts.mode ?? "answer";
  const off = Math.round((opts.swing ?? 2 / 3) * tpb);
  const push = opts.push ?? true;
  const short = opts.short ?? 0.75;
  const tol = tpb / 8;
  const leadOn = (t: number) => lead.some((n) => Math.abs(n.startTick - t) <= tol);
  const leadOnWithin = (a: number, b: number) => lead.some((n) => n.startTick > a + tol && n.startTick < b - tol);

  const spans = pitchSpans(line, tpb);
  type Hit = { tick: number; pitch: number; velocity: number; kind: "anchor" | "dm" };
  const hits: Hit[] = [];
  spans.forEach((s, i) => {
    const next = spans[i + 1];
    const v = s.velocity;
    for (let b = Math.ceil(s.start / tpb) * tpb; b < s.end; b += tpb) {
      const anchor = b === s.start || b % bar === 0;
      if (mode === "steady") {
        hits.push({ tick: b, pitch: s.pitch, velocity: anchor ? v : Math.round(v * 0.8), kind: anchor ? "anchor" : "dm" });
        continue;
      }
      const leadHolds = !leadOn(b) && !leadOnWithin(b, b + tpb);
      if (anchor) hits.push({ tick: b, pitch: s.pitch, velocity: v, kind: "anchor" });
      else if (leadHolds) hits.push({ tick: b, pitch: s.pitch, velocity: Math.round(v * 0.75), kind: "dm" });
      // The swung offbeat: in a beat the lead holds through, or as the push into the next pitch.
      const o = b + off;
      if (o >= s.end) continue;
      const lastBeat = b + tpb >= s.end;
      if (push && lastBeat && next && next.start === s.end && next.pitch !== s.pitch && !leadOn(o)) {
        hits.push({ tick: o, pitch: next.pitch, velocity: Math.round(v * 0.85), kind: "dm" });
      } else if (leadHolds) {
        hits.push({ tick: o, pitch: s.pitch, velocity: Math.round(v * 0.85), kind: "dm" });
      }
    }
  });
  hits.sort((a, b) => a.tick - b.tick);

  // Durations: to the next hit; a "dm" is short, so it bounces; an anchor holds (legato under a moving lead).
  const end = spans.length ? spans[spans.length - 1]!.end : 0;
  const out: MelodyNote[] = [];
  hits.forEach((h, k) => {
    const nextTick = k + 1 < hits.length ? hits[k + 1]!.tick : end;
    const gap = nextTick - h.tick;
    if (gap <= 0) return;
    // The pushed note ties over into its span: the next hit there is its own pitch's anchor, dropped.
    const prev = out[out.length - 1];
    if (prev && prev.pitch === h.pitch && h.kind === "anchor" && prev.startTick + prev.durationTicks >= h.tick - tol && pushedInto(prev, h, off, tpb)) {
      prev.durationTicks = Math.max(prev.durationTicks, h.tick - prev.startTick + Math.round(gap * 0.95));
      return;
    }
    const dur = h.kind === "dm" ? Math.max(tpb / 8, Math.round(gap * short)) : Math.max(tpb / 8, gap - Math.round(tpb / 16));
    out.push({ startTick: h.tick, durationTicks: dur, pitch: h.pitch, velocity: h.velocity });
  });
  return out;
}

/** A note on the offbeat just before `h`, at h's pitch: the push into h's span. */
function pushedInto(prev: MelodyNote, h: { tick: number }, off: number, tpb: number): boolean {
  return h.tick - prev.startTick === tpb - off;
}
