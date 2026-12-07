/**
 * Voicing primitives: the pitch-level building blocks of block-chord writing
 * (docs/ARRANGE.md §6, slice 1). Everything here is pure: notes in, notes out,
 * no section, no timing. The arranger (@enkerli/arrange) generates candidates
 * with these and chooses among them; ProgGenie, PickPCS or a firmware can use
 * them alone.
 *
 * Conventions
 * - A **voicing** is an array of MIDI notes, **highest first** (the lead is
 *   index 0). Notes may be fractional (microtuning); the shape functions
 *   below place whole semitones, the checks accept any number.
 * - Chords arrive as a root pitch class plus the chord's pitch classes, the
 *   same pair `chordScaleFor` and a `RealizedChord` use.
 * - Intervals above the root are 0..11.
 *
 * The reference implementation for the Lua and C ports; they must reproduce
 * vectors/voicing.json.
 */

import { mod12 } from "./pitch.js";
import { chordScaleFor } from "./chordScale.js";

// ─── Pitch and frequency ─────────────────────────────────────────────────────

/** Frequency of a (possibly fractional) MIDI note, equal temperament. */
export function midiToHz(note: number, a4 = 440): number {
  return a4 * 2 ** ((note - 69) / 12);
}

/** Unique intervals (0..11) above a root, ascending. */
export function intervalsAbove(rootPc: number, pcs: Iterable<number>): number[] {
  const r = mod12(rootPc);
  return [...new Set([...pcs].map((p) => mod12(p - r)))].sort((a, b) => a - b);
}

// ─── Which four notes ───────────────────────────────────────────────────────

/**
 * The four chord members a block voicing is built from, as intervals above the
 * root: root, third, fifth and seventh (or sixth). A triad gains a sixth
 * (major, minor, diminished: so a diminished triad becomes a diminished
 * seventh) or a minor seventh (augmented). Extensions written in the symbol
 * (9, 11, 13) are left out here: they enter as tensions (`blockMembers`).
 *
 * - third: 4, else 3, else 5 (sus4), else 2 (sus2), else 4 (implied)
 * - fifth: 7, else 6, else 8, else 7 (implied)
 * - seventh: 10, else 11, else 9, else the triad's added note
 */
export function fourPartMembers(intervals: readonly number[]): number[] {
  const has = (i: number) => intervals.includes(i);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) ? 5 : has(2) ? 2 : 4;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  let seventh: number;
  if (has(10)) seventh = 10;
  else if (has(11)) seventh = 11;
  else if (has(9)) seventh = 9;
  else seventh = fifth === 8 ? 10 : 9;
  return [0, third, fifth, seventh];
}

/** Why a lead note can or cannot be block-voiced over a chord. */
export interface BlockMembers {
  /** The four absolute pitch classes to voice, the lead's among them. */
  pcs: number[];
  /** The lead's interval above the root. */
  lead: number;
  /** When the lead is a tension: which member it replaced (intervals). */
  substituted?: { tension: number; replaces: number };
  /** Plain-language reason, for traces. */
  reason: string;
}

/**
 * Choose the four pitch classes for a block voicing under a lead note.
 *
 * - Lead on a chord member: the four members, except that a major seventh
 *   gives way to the sixth when the lead is the root (the seventh would sit a
 *   half step under the lead).
 * - Lead on a tension (a pitch of the chord-scale that isn't an avoid note,
 *   or an extension written in the chord): the tension replaces a member.
 *   ♭9, 9 and ♯9 replace the root; 11 replaces the third; ♯11, ♭13 and 13
 *   replace the fifth; anything else replaces the nearest member.
 * - Anything else (an avoid note, a chromatic note): `null`. That note needs
 *   an approach technique, not a block voicing.
 */
export function blockMembers(
  rootPc: number,
  chordPcs: readonly number[],
  leadPc: number,
  opts: { majorSeventhUnderRoot?: "sixth" | "keep" } = {},
): BlockMembers | null {
  const r = mod12(rootPc);
  const intervals = intervalsAbove(r, chordPcs);
  const members = fourPartMembers(intervals);
  const lead = mod12(leadPc - r);
  const abs = (ivs: number[]) => ivs.map((i) => mod12(i + r));

  if (members.includes(lead)) {
    if (lead === 0 && members[3] === 11 && (opts.majorSeventhUnderRoot ?? "sixth") === "sixth") {
      const m = [...members];
      m[3] = 9;
      return { pcs: abs(m), lead, reason: "root lead: the sixth replaces the major seventh" };
    }
    return { pcs: abs(members), lead, reason: "chord member" };
  }

  const scale = chordScaleFor(r, [...chordPcs]);
  const inChord = intervals.includes(lead);
  const isTension = inChord || (scale?.tensions.includes(mod12(leadPc)) ?? false);
  if (!isTension) return null;

  let replaces: number;
  if (lead === 1 || lead === 2 || (lead === 3 && members[1] === 4)) replaces = 0;
  else if (lead === 5) replaces = members[1]!;
  else if ((lead === 6 || lead === 8 || lead === 9) && members.includes(7)) replaces = 7;
  else {
    // The nearest member, circularly; ties go to the lower member.
    let best = members[0]!;
    let bestD = 99;
    for (const m of members) {
      const d = Math.min(mod12(lead - m), mod12(m - lead));
      if (d < bestD || (d === bestD && m < best)) { best = m; bestD = d; }
    }
    replaces = best;
  }
  const m = members.map((x) => (x === replaces ? lead : x));
  return {
    pcs: abs(m), lead, substituted: { tension: lead, replaces },
    reason: `tension ${lead} replaces member ${replaces}`,
  };
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

/**
 * Close position under a lead: each next voice is the highest note below the
 * previous one whose pitch class is still unused. The lead's pitch class must
 * be among `pcs`. Returns highest first; `null` when the lead isn't in `pcs`.
 */
export function closeBelow(lead: number, pcs: readonly number[]): number[] | null {
  const rest = [...new Set(pcs.map(mod12))];
  const li = rest.indexOf(mod12(Math.round(lead)));
  if (li < 0) return null;
  rest.splice(li, 1);
  const out = [lead];
  let prev = lead;
  while (rest.length) {
    let best = -Infinity;
    let bi = -1;
    rest.forEach((pc, i) => {
      // highest note < prev with this pc
      const n = noteBelow(pc, prev);
      if (n > best) { best = n; bi = i; }
    });
    out.push(best);
    rest.splice(bi, 1);
    prev = best;
  }
  return out;
}

/**
 * Drop voicing: lower the voices at the given 1-based positions from the top
 * by an octave, then re-sort highest first. drop 2 = [2], drop 3 = [3],
 * drop 2 and 4 = [2, 4].
 */
export function drop(voicing: readonly number[], positions: readonly number[]): number[] {
  const out = voicing.map((n, i) => (positions.includes(i + 1) ? n - 12 : n));
  return out.sort((a, b) => b - a);
}

/** The highest note of a pitch class strictly below `below`. */
export function noteBelow(pc: number, below: number): number {
  const b = Math.ceil(below);
  return b - 1 - mod12(b - 1 - pc);
}

/** Add a bass note (usually the root): the highest note of `pc` below the voicing's lowest. */
export function withBass(voicing: readonly number[], pc: number): number[] {
  const low = Math.min(...voicing);
  return [...voicing, noteBelow(pc, low)];
}

/**
 * Spread voicing: the root in the bass, one guide tone a seventh or more
 * above it, and the remaining members in close position under the lead.
 *
 * - The bass is the highest root at or below `bassAtMost` (default: two
 *   octaves under the lead).
 * - The guide tone is the lowest note of `guidePc` more than a tritone above
 *   the bass (so a seventh, a tenth, never a second or a third).
 * - The other members (the root among them, doubling the bass) sit in close
 *   position under the lead, so a four-member chord gives five notes.
 * - `null` when the close part would reach down to the guide tone.
 */
export function spread(
  lead: number, rootPc: number, pcs: readonly number[], guidePc: number,
  opts: { bassAtMost?: number } = {},
): number[] | null {
  const bassMax = opts.bassAtMost ?? lead - 24;
  const bass = noteBelow(rootPc, bassMax + 1);
  const guide = bass + 7 + mod12(guidePc - (bass + 7));
  const upper = pcs.map(mod12).filter((pc) => pc !== mod12(guidePc) || pc === mod12(lead));
  const close = closeBelow(lead, upper);
  if (!close || Math.min(...close) <= guide) return null;
  return [...close, guide, bass];
}

/**
 * Quartal voicing: fourths stacked down from the lead, `n` notes in all,
 * every note in `scalePcs`. Each step is a perfect fourth, or (unless
 * `perfectOnly`) an augmented fourth when the perfect one leaves the scale,
 * as diatonic fourths do. `null` when no fourth fits.
 */
export function quartal(
  lead: number, scalePcs: readonly number[], n: number, opts: { perfectOnly?: boolean } = {},
): number[] | null {
  const scale = new Set(scalePcs.map(mod12));
  if (!scale.has(mod12(Math.round(lead)))) return null;
  const out = [lead];
  while (out.length < n) {
    const prev = out[out.length - 1]!;
    if (scale.has(mod12(Math.round(prev) - 5))) out.push(prev - 5);
    else if (!opts.perfectOnly && scale.has(mod12(Math.round(prev) - 6))) out.push(prev - 6);
    else return null;
  }
  return out;
}

// ─── Checks ──────────────────────────────────────────────────────────────────

/** Pairs [low, high] a minor ninth apart (or a minor ninth plus octaves). */
export function minorNinths(voicing: readonly number[]): [number, number][] {
  const s = [...voicing].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i < s.length; i++)
    for (let j = i + 1; j < s.length; j++) {
      const d = s[j]! - s[i]!;
      if (Number.isInteger(d) && d >= 13 && d % 12 === 1) out.push([s[i]!, s[j]!]);
    }
  return out;
}

/** A dominant chord's own ♭9: the root under its minor ninth, the chord having a major third and a minor seventh. */
export function isDominantFlat9(rootPc: number, chordPcs: readonly number[], low: number, high: number): boolean {
  const iv = intervalsAbove(rootPc, chordPcs);
  return iv.includes(4) && iv.includes(10)
    && mod12(Math.round(low) - rootPc) === 0 && mod12(Math.round(high) - rootPc) === 1;
}

/**
 * Spectral crowding: pairs of notes closer than `minHz` in frequency. Low in
 * the spectrum even a third crowds (C3 and E♭3 are 25 Hz apart); high up, a
 * minor second stops crowding just above C5 (B4 to C5 is 29 Hz,
 * C6 to C♯6 is 62 Hz). With
 * the default 30 Hz this lands close to the usual low-interval limits (a
 * major third clears from B♭2, a fifth from B1, as the tables have it; a
 * minor third only from E3, a little stricter than their C3), from one
 * number instead of a table, and it works for any tuning.
 *
 * Exact unisons don't count: two instruments on one pitch reinforce it
 * rather than crowd it.
 *
 * `cost` sums (1 − Δf / minHz) over the crowded pairs: 0 when nothing
 * crowds, close to 1 for a pair almost in unison.
 */
export function crowding(
  notes: readonly number[], opts: { minHz?: number; a4?: number } = {},
): { pairs: { low: number; high: number; hz: number }[]; cost: number } {
  const minHz = opts.minHz ?? 30;
  const s = [...notes].sort((a, b) => a - b);
  const pairs: { low: number; high: number; hz: number }[] = [];
  let cost = 0;
  for (let i = 0; i < s.length; i++)
    for (let j = i + 1; j < s.length; j++) {
      if (s[j] === s[i]) continue;
      const hz = midiToHz(s[j]!, opts.a4) - midiToHz(s[i]!, opts.a4);
      if (hz < minHz) { pairs.push({ low: s[i]!, high: s[j]!, hz }); cost += 1 - hz / minHz; }
    }
  return { pairs, cost };
}

/** Distance (in semitones) of a note outside [lo, hi]; 0 inside. */
export function outside(note: number, lo: number, hi: number): number {
  return note < lo ? lo - note : note > hi ? note - hi : 0;
}
