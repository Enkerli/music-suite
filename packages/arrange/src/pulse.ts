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
import type { Frame, MelodyNote } from "./arrange.js";
import { chordRoles } from "./candidates.js";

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
  /**
   * Root and fifth, as a barbershop bass sings them: over a span on the chord's
   * root or fifth, every other "dm" takes the other one (the fifth a fourth
   * below the root, the root a fourth above the fifth; the other way when that
   * leaves the range). Spans on another chord member keep their pitch.
   */
  alternate?: { frames: readonly Frame[]; range?: [number, number] };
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
  type Hit = { tick: number; pitch: number; velocity: number; kind: "anchor" | "dm"; span: number; pushed?: boolean };
  const hits: Hit[] = [];
  spans.forEach((s, i) => {
    const next = spans[i + 1];
    const v = s.velocity;
    for (let b = Math.ceil(s.start / tpb) * tpb; b < s.end; b += tpb) {
      const anchor = b === s.start || b % bar === 0;
      if (mode === "steady") {
        hits.push({ tick: b, pitch: s.pitch, velocity: anchor ? v : Math.round(v * 0.8), kind: anchor ? "anchor" : "dm", span: i });
        continue;
      }
      const leadHolds = !leadOn(b) && !leadOnWithin(b, b + tpb);
      if (anchor) hits.push({ tick: b, pitch: s.pitch, velocity: v, kind: "anchor", span: i });
      else if (leadHolds) hits.push({ tick: b, pitch: s.pitch, velocity: Math.round(v * 0.75), kind: "dm", span: i });
      // The swung offbeat: in a beat the lead holds through, or as the push into the next pitch.
      const o = b + off;
      if (o >= s.end) continue;
      const lastBeat = b + tpb >= s.end;
      if (push && lastBeat && next && next.start === s.end && next.pitch !== s.pitch && !leadOn(o)) {
        hits.push({ tick: o, pitch: next.pitch, velocity: Math.round(v * 0.85), kind: "dm", span: i, pushed: true });
      } else if (leadHolds) {
        hits.push({ tick: o, pitch: s.pitch, velocity: Math.round(v * 0.85), kind: "dm", span: i });
      }
    }
  });
  hits.sort((a, b) => a.tick - b.tick);
  if (opts.alternate) alternateRootFifth(hits, spans, opts.alternate);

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

/** Root and fifth taking turns over each span on one of them (PulseOptions.alternate). */
function alternateRootFifth(
  hits: { tick: number; pitch: number; kind: string; span: number; pushed?: boolean }[],
  spans: readonly Span[],
  alt: NonNullable<PulseOptions["alternate"]>,
): void {
  const [lo, hi] = alt.range ?? [28, 72];
  const mod12 = (n: number) => ((n % 12) + 12) % 12;
  const other = spans.map((s) => {
    const f = alt.frames.find((fr) => s.start >= fr.start && s.start < fr.end);
    if (!f) return null;
    const r = chordRoles(f.chord);
    const pc = mod12(s.pitch);
    // From the root, the fifth a fourth below (a fifth above if that's too low); from the fifth, the root a fourth above.
    const [first, second] = pc === r.root ? [s.pitch - 5, s.pitch + 7] : pc === r.fifth ? [s.pitch + 5, s.pitch - 7] : [null, null];
    if (first === null) return null;
    return first >= lo && first <= hi ? first : second! >= lo && second! <= hi ? second : null;
  });
  let k = 0, lastSpan = -1;
  for (const h of hits) {
    if (h.span !== lastSpan) { k = 0; lastSpan = h.span; }
    if (h.kind === "anchor" || h.pushed) continue;
    const o = other[h.span];
    if (o !== null && o !== undefined && k++ % 2 === 0) h.pitch = o;
  }
}

/** A note on the offbeat just before `h`, at h's pitch: the push into h's span. */
function pushedInto(prev: MelodyNote, h: { tick: number }, off: number, tpb: number): boolean {
  return h.tick - prev.startTick === tpb - off;
}
