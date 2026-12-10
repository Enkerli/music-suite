/**
 * The shape of an arrangement, as numbers a listener can check against (docs/ARRANGING_SPEC.md §2.1):
 * how much of the parts under the lead sits outside the chord, rests, moves with the lead, or holds.
 * Measured on the trace (one voicing per melody note), so held notes count once per melody note.
 */

import { intervalsAbove, mod12 } from "@enkerli/theory";
import type { Frame } from "./arrange.js";
import { leadIndex } from "./section.js";
import type { ArrangeResult } from "./arrange.js";

export interface Shape {
  /** Of the notes under the lead, the share outside the chord sounding (0-1). */
  outsideChord: number;
  /** Of the parts under the lead, at each melody note, the share resting (0-1). */
  resting: number;
  /** Of the parts under the lead that move when the lead moves, the share moving its way (0-1): homophony. */
  withLead: number;
  /** Of the parts under the lead, from one melody note to the next, the share staying on their note (0-1). */
  held: number;
  /** Of the lead's moves, the share where every part that moves goes the lead's way (0-1). */
  herd: number;
}

export function shapeOf(r: ArrangeResult, frames: readonly Frame[]): Shape {
  const li = leadIndex(r.parts.map((p) => p.part));
  const tn = r.trace.notes;
  let notes = 0, outside = 0, slots = 0, rest = 0, moving = 0, along = 0, pairs = 0, held = 0, leadMoves = 0, herd = 0;
  const chordAt = (tick: number) => {
    let f = frames[0];
    for (const x of frames) if (x.start <= tick) f = x;
    return f;
  };
  tn.forEach((t, k) => {
    const f = chordAt(t.tick);
    const pcs = f ? new Set(intervalsAbove(f.chord.rootPc, f.chord.pcs).map((i) => mod12(f.chord.rootPc + i))) : null;
    t.notes.forEach((p, i) => {
      if (i === li) return;
      slots++;
      if (p === null) { rest++; return; }
      notes++;
      if (pcs && !pcs.has(mod12(p))) outside++;
    });
    if (k === 0) return;
    const prev = tn[k - 1]!;
    const dl = Math.sign(t.lead - prev.lead);
    let movedHere = 0, alongHere = 0;
    t.notes.forEach((p, i) => {
      if (i === li) return;
      const q = prev.notes[i];
      if (p === null || q == null) return;
      pairs++;
      if (p === q) { held++; return; }
      if (dl !== 0) { moving++; movedHere++; if (Math.sign(p - q) === dl) { along++; alongHere++; } }
    });
    if (dl !== 0 && movedHere > 0) { leadMoves++; if (alongHere === movedHere) herd++; }
  });
  const share = (a: number, b: number) => (b ? a / b : 0);
  return {
    outsideChord: share(outside, notes), resting: share(rest, slots), withLead: share(along, moving),
    held: share(held, pairs), herd: share(herd, leadMoves),
  };
}

/** The shape in words, for under a version: "4% outside the chord · 10% resting · 62% moving with the melody · 30% held". */
export function shapeWords(s: Shape): string {
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  return `${pc(s.outsideChord)} outside the chord · ${pc(s.resting)} resting · ${pc(s.withLead)} moving with the melody · ${pc(s.held)} held`;
}

/**
 * The shape controls as weights added to the search's (docs/ARRANGING_SPEC.md §2.5, §3.2). Each is 0-1;
 * tension's middle (0.5) and the others' 0 leave the arrangement as the taste has it.
 * - tension: below 0.5 a note outside the chord costs more (and plain triads are offered, see
 *   shapeCandidateOptions), above it costs less and then is sought;
 * - space: resting parts cost less, then are sought (sections with parts that can rest: the saxes);
 * - independence: parts moving the same way as the melody cost more (contrary and oblique motion);
 * - holds: a part staying on its note is rewarded (and the arrangement ties it).
 */
export interface ShapeControls { tension?: number; space?: number; independence?: number; holds?: number }

export function shapeWeights(base: Record<string, number>, c: ShapeControls): Record<string, number> {
  const w = { ...base };
  const t = c.tension ?? 0.5, sp = c.space ?? 0, ind = c.independence ?? 0, h = c.holds ?? 0;
  if (t !== 0.5) w.outsideChord = (w.outsideChord ?? 0) + (0.5 - t) * 3;
  if (sp > 0) w.rests = (w.rests ?? 0) - sp * 1.2;
  if (ind > 0) w.withLead = (w.withLead ?? 0) + ind * 0.6;
  if (h > 0) w.held = (w.held ?? 0) - h * 0.5;
  return w;
}

/** The candidate options the shape controls add: plain triads on offer when tension is turned down. */
export function shapeCandidateOptions(c: ShapeControls): { triads?: boolean } {
  return (c.tension ?? 0.5) < 0.5 ? { triads: true } : {};
}

/**
 * Tension's three zones (docs/CONSORT_DESIGN_ANSWERS.md §3.3): consonant below 0.25 (triads stay triads,
 * parts hold under passing notes), jazz to 0.75 (0.5: as the taste has it), out above.
 */
export type TensionZone = "consonant" | "jazz" | "out";
export const tensionZone = (t: number): TensionZone => (t < 0.25 ? "consonant" : t > 0.75 ? "out" : "jazz");
/**
 * The one set of words for tension, on the slider, the headlines and the meters alike (Consort UX test P2.1):
 * plain (triads, notes in the chord), jazzy (sixths, ninths, passing notes), tense (notes well outside).
 */
export const TENSION_WORDS: Record<TensionZone, string> = { consonant: "plain", jazz: "jazzy", out: "tense" };

/** Whether the parts spell chords plainly at this tension: in the consonant zone. */
export const tensionPlain = (t: number) => t < 0.25;

/**
 * A version in one sentence, from its measures (docs/CONSORT_DESIGN_ANSWERS.md §7.1): texture first, then
 * motion, then a notable fact. No numbers: they stay in the meters.
 *   extras.techniques: the trace's count per voicing technique; extras.planed: the share of moves planed;
 *   extras.roles: what parts do besides being voiced ("the bari walks").
 */
export function shapeHeadline(s: Shape, extras: { techniques?: Record<string, number>; planed?: number; roles?: readonly string[] } = {}): string {
  const tech = Object.entries(extras.techniques ?? {}).sort((a, b) => b[1] - a[1]);
  const total = tech.reduce((n, [, k]) => n + k, 0) || 1;
  const top = tech[0];
  const TECH: Record<string, string> = {
    close: "close", drop2: "drop 2", drop3: "drop 3", drop24: "drop 2 and 4", spread: "spread", quartal: "fourths",
    five: "five-note", augmented: "augmented triads", fifths: "open fifths", "upper-triad": "upper-structure triads",
    "satb-root": "root position", "bb-root": "barbershop chords", "bb-dominant": "barbershop sevenths",
  };
  // Texture: calm or tense, and the voicing that rules.
  const zone: TensionZone = s.outsideChord < 0.04 ? "consonant" : s.outsideChord > 0.18 ? "out" : "jazz";
  const word = TENSION_WORDS[zone];
  const texture = word.charAt(0).toUpperCase() + word.slice(1);
  const voicing = top && top[1] / total >= 0.5 && TECH[top[0]] ? ` and ${TECH[top[0]]}` : "";
  // Motion: with the tune, against it, or held.
  const motion = s.held > 0.45 ? "the parts holding while the tune moves"
    : s.withLead > 0.7 ? "the parts moving with the tune"
    : s.withLead < 0.4 ? "lines of their own, the lower parts moving against the tune"
    : "the parts moving with the tune and against it";
  const notable: string[] = [];
  if (s.resting > 0.25) notable.push("parts rest often");
  if ((extras.planed ?? 0) > 0.3) notable.push("blocks planed");
  for (const r of extras.roles ?? []) notable.push(r);
  return `${texture}${voicing}: ${motion}${notable.length ? `; ${notable.join("; ")}` : ""}.`;
}

/** Whether the shape controls ask for held notes to be tied. */
export const shapeTies = (c: ShapeControls) => (c.holds ?? 0) > 0;
