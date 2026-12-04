/**
 * Candidate voicings for one melody note (docs/ARRANGE.md §6).
 *
 * Each candidate is a full assignment of notes to parts (a part may rest),
 * with the technique that made it and its **features**: named numbers the
 * search multiplies by weights (§7) and the learner adjusts (§9). Hard rules
 * (§6.3) reject a candidate here; everything soft is a feature.
 */

import {
  blockMembers, closeBelow, drop, noteBelow, spread, quartal,
  minorNinths, isDominantFlat9, crowding, outside, chordScaleFor, intervalsAbove, mod12,
} from "@enkerli/theory";
import type { Part } from "./section.js";

export const TECHNIQUES = [
  "close", "drop2", "drop3", "drop24", "five", "spread", "quartal", "four", "trio", "unison",
  "approach-chromatic", "approach-diatonic", "approach-dominant", "approach-diminished",
] as const;
export type Technique = (typeof TECHNIQUES)[number];

/** A chord as the engine needs it. */
export interface Chord {
  symbol: string;
  rootPc: number;
  pcs: number[];
}

/** The note being voiced, with what the engine knows around it. */
export interface NoteContext {
  lead: number;
  /** Duration in beats. */
  beats: number;
  chord: Chord;
  /** The next melody note and its chord, for approach techniques. */
  next?: { lead: number; chord: Chord };
  /** How the lead relates to the chord. */
  category: "chord-tone" | "tension" | "approach";
}

export interface Candidate {
  technique: Technique;
  /** One entry per part, top to bottom; null = the part rests. */
  notes: (number | null)[];
  features: Record<string, number>;
  /** Short reason, for the trace. */
  why: string;
}

export interface CandidateOptions {
  /** Spectral crowding threshold, Hz (theory's crowding). */
  minHz?: number;
  /** Techniques to leave out entirely. */
  exclude?: readonly Technique[];
  /** Allow quartal voicings with diatonic (augmented) fourths. */
  quartalDiatonic?: boolean;
}

/** Note-length bucket, so technique preferences can depend on it. */
export function lengthBucket(beats: number): "short" | "mid" | "long" {
  return beats < 1 ? "short" : beats < 2 ? "mid" : "long";
}

/** How the lead relates to the chord: a member, a usable tension, or neither. */
export function categorize(lead: number, chord: Chord): NoteContext["category"] {
  const iv = intervalsAbove(chord.rootPc, chord.pcs);
  const li = mod12(lead - chord.rootPc);
  if (iv.includes(li)) return "chord-tone";
  return blockMembers(chord.rootPc, chord.pcs, lead) ? "tension" : "approach";
}

/** Assign a voicing (highest first) to parts top-down; extra parts rest. */
function assign(voicing: number[], parts: readonly Part[]): (number | null)[] {
  return parts.map((_, i) => voicing[i] ?? null);
}

/** Score and check one assignment. Returns null when a hard rule breaks. */
function finish(
  technique: Technique, notes: (number | null)[], why: string,
  ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions, chordForChecks: Chord,
): Candidate | null {
  const sounding = notes.filter((n): n is number => n !== null);
  // Hard: every sounding note inside its part's full range; parts ordered.
  let outsideComfort = 0;
  for (let i = 0; i < parts.length; i++) {
    const n = notes[i];
    if (n === null || n === undefined) continue;
    const p = parts[i]!;
    if (i === 0) continue; // the lead is given: every candidate shares it
    if (n < p.range[0] || n > p.range[1]) return null;
    outsideComfort += outside(n, p.comfortable[0], p.comfortable[1]);
  }
  for (let i = 1; i < notes.length; i++) {
    const a = notes[i - 1], b = notes[i];
    if (a != null && b != null && b > a) return null;
  }
  // Hard: no minor ninths, except a dominant's own b9.
  let flat9 = 0;
  for (const [lo, hi] of minorNinths(sounding)) {
    if (isDominantFlat9(chordForChecks.rootPc, chordForChecks.pcs, lo, hi)) flat9++;
    else return null;
  }
  const crowd = crowding(sounding, { ...(opts.minHz !== undefined && { minHz: opts.minHz }) });
  const rests = notes.filter((n) => n === null).length;
  const bucket = lengthBucket(ctx.beats);
  const features: Record<string, number> = {
    [`tech:${technique}@${bucket}`]: 1,
    range: outsideComfort,
    crowd: crowd.cost,
    rests,
    flat9,
  };
  return { technique, notes, features, why };
}

/** Bass note for a voicing: the root, below its lowest note. */
function rootBass(voicing: number[], rootPc: number): number[] {
  return [...voicing, noteBelow(rootPc, Math.min(...voicing))];
}

/** Block techniques over one chord (chord tones and tensions, §6.1). */
function blockCandidates(
  lead: number, chord: Chord, ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions,
  label: (t: Technique) => Technique = (t) => t,
): Candidate[] {
  const out: Candidate[] = [];
  const add = (t: Technique, v: number[] | null, why: string) => {
    if (!v) return;
    const c = finish(label(t), assign(v, parts), why, ctx, parts, opts, chord);
    if (c) out.push(c);
  };
  const m = blockMembers(chord.rootPc, chord.pcs, lead);
  if (!m) return out;
  const sub = m.substituted ? `, ${m.reason}` : "";
  const close = closeBelow(lead, m.pcs);
  if (close) {
    add("close", rootBass(close, chord.rootPc), `four-way close over the root${sub}`);
    add("drop2", rootBass(drop(close, [2]), chord.rootPc), `drop 2 over the root${sub}`);
    add("drop3", rootBass(drop(close, [3]), chord.rootPc), `drop 3 over the root${sub}`);
    add("drop24", rootBass(drop(close, [2, 4]), chord.rootPc), `drop 2 and 4 over the root${sub}`);
    if (parts.length >= 5) add("four", drop(close, [2]), `drop 2, four parts, the bottom part rests${sub}`);
  }
  // Trio: the lead, a guide tone under it, the root in the bass; the middle parts rest.
  if (parts.length >= 3) {
    for (const g of [m.pcs[1], m.pcs[3]]) {
      if (g === undefined || g === mod12(lead)) continue;
      const gn = noteBelow(g, lead);
      const bass = noteBelow(chord.rootPc, gn);
      const notes: (number | null)[] = parts.map((_, i) => (i === 0 ? lead : i === 1 ? gn : i === parts.length - 1 ? bass : null));
      const c = finish(label("trio"), notes, `trio: the lead, guide tone ${g} under it, the root in the bass${sub}`, ctx, parts, opts, chord);
      if (c) out.push(c);
    }
  }
  // Five different notes: the four members plus a tension of the chord-scale.
  const scale = chordScaleFor(chord.rootPc, chord.pcs);
  if (scale) {
    const pref = [2, 9, 5, 6, 1, 3, 8].map((i) => mod12(chord.rootPc + i));
    const t = pref.find((pc) => scale.tensions.includes(pc) && !m.pcs.includes(pc) && pc !== mod12(lead));
    if (t !== undefined) {
      const five = closeBelow(lead, [...m.pcs, t]);
      if (five) add("five", drop(five, [2, 4]), `five notes with a tension, drop 2 and 4${sub}`);
    }
  }
  // Spread: root in the bass, a guide tone (third or seventh) above it.
  // m.pcs keeps the members' order: root, third, fifth, seventh (or what replaced them).
  for (const g of [m.pcs[1], m.pcs[3]]) {
    if (g === undefined || g === mod12(lead)) continue;
    add("spread", spread(lead, chord.rootPc, m.pcs, g), `spread, root bass, guide tone ${g}${sub}`);
  }
  // Quartal: fourths down from the lead in the chord-scale, root under them.
  if (scale) {
    const q = quartal(lead, scale.scalePcs, Math.max(1, parts.length - 1), { perfectOnly: !(opts.quartalDiatonic ?? true) });
    if (q) add("quartal", rootBass(q, chord.rootPc), "fourths in the chord-scale over the root");
  }
  return out;
}

/** Every part on the lead, by octaves, as near its comfortable range as it goes. */
function unison(lead: number, parts: readonly Part[]): number[] {
  return parts.map((p, i) => {
    let n = lead;
    if (i === 0) return n; // the lead stays where it is
    while (n > p.comfortable[1] && n - 12 >= p.range[0]) n -= 12;
    return n;
  }).map((n, i, a) => (i > 0 && n > a[i - 1]! ? a[i - 1]! : n));
}

/** Approach techniques for a lead outside the chord (§6.2). */
function approachCandidates(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions): Candidate[] {
  const out: Candidate[] = [];
  const { lead, next } = ctx;
  if (next) {
    const delta = lead - next.lead;
    // Chromatic: the target's voicings moved in parallel by the lead's half step.
    if (Math.abs(delta) === 1) {
      for (const t of blockCandidates(next.lead, next.chord, ctx, parts, opts)) {
        if (!["close", "drop2", "drop24"].includes(t.technique)) continue;
        const moved = t.notes.map((n) => (n === null ? null : n + delta));
        const c = finish("approach-chromatic", moved, `the next voicing (${t.technique}) a half step ${delta > 0 ? "above" : "below"}`,
          ctx, parts, opts, { symbol: "", rootPc: next.chord.rootPc + delta, pcs: next.chord.pcs.map((p) => p + delta) });
        if (c) out.push(c);
      }
    }
    // Diatonic: the target's voicing moved by scale steps, each voice as the lead moves.
    const scale = chordScaleFor(ctx.chord.rootPc, ctx.chord.pcs);
    if (scale && scale.scalePcs.includes(mod12(lead)) && Math.abs(delta) <= 2) {
      const steps = (n: number, k: number) => {
        let x = n;
        const dir = Math.sign(k);
        for (let s = 0; s < Math.abs(k); s++) {
          do x += dir; while (!scale.scalePcs.includes(mod12(x)));
        }
        return x;
      };
      for (const t of blockCandidates(next.lead, next.chord, ctx, parts, opts)) {
        if (!["close", "drop2"].includes(t.technique)) continue;
        if (steps(next.lead, Math.sign(delta)) !== lead) continue;
        const moved = t.notes.map((n, i) => (n === null ? null : i === parts.length - 1 ? n : steps(n, Math.sign(delta))));
        const c = finish("approach-diatonic", moved, `the next voicing (${t.technique}) a scale step ${delta > 0 ? "above" : "below"}, bass held`,
          ctx, parts, opts, ctx.chord);
        if (c) out.push(c);
      }
    }
    // Dominant: the lead as part of the next chord's V7 (with b9 available).
    const domRoot = mod12(next.chord.rootPc + 7);
    const dom: Chord = { symbol: "V7", rootPc: domRoot, pcs: [0, 4, 7, 10, 1].map((i) => mod12(domRoot + i)) };
    for (const c of blockCandidates(lead, dom, ctx, parts, opts, () => "approach-dominant")) {
      c.why = `as the next chord's dominant: ${c.why}`;
      out.push(c);
    }
  }
  // Diminished: a diminished seventh chord on the lead, with the bass held.
  const dim = [0, 3, 6, 9].map((i) => mod12(lead + i));
  const close = closeBelow(lead, dim);
  if (close) {
    for (const [v, name] of [[close, "close"], [drop(close, [2]), "drop 2"]] as const) {
      const c = finish("approach-diminished", assign(rootBass(v, ctx.chord.rootPc), parts),
        `a diminished seventh on the lead (${name}) over the root`, ctx, parts, opts, ctx.chord);
      if (c) out.push(c);
    }
  }
  return out;
}

/** All candidates for one note: block techniques, approaches, and unison (always there). */
export function candidatesFor(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions = {}): Candidate[] {
  const out = ctx.category === "approach"
    ? approachCandidates(ctx, parts, opts)
    : blockCandidates(ctx.lead, ctx.chord, ctx, parts, opts);
  const u = finish("unison", unison(ctx.lead, parts), "every part on the lead, in octaves", ctx, parts, opts, ctx.chord);
  if (u) out.push(u);
  if (!out.length) {
    // Nothing fits (a lead outside the section's ranges): the lead alone.
    const notes = parts.map((_, i) => (i === 0 ? ctx.lead : null));
    out.push({
      technique: "unison", notes, why: "the lead alone: no voicing fits these ranges",
      features: { [`tech:unison@${lengthBucket(ctx.beats)}`]: 1, rests: parts.length - 1, range: 0, crowd: 0, flat9: 0 },
    });
  }
  const ex = new Set(opts.exclude ?? []);
  const kept = out.filter((c) => !ex.has(c.technique) || c.technique === "unison");
  // Drop exact duplicates (two techniques can land on the same notes).
  const seen = new Set<string>();
  return kept.filter((c) => {
    const k = c.notes.join(",");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
