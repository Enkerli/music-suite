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
import { leadIndex, type Part } from "./section.js";

export const TECHNIQUES = [
  "close", "drop2", "drop3", "drop24", "five", "spread", "quartal", "four", "trio", "unison",
  "approach-chromatic", "approach-diatonic", "approach-dominant", "approach-diminished",
  "bb-root", "bb-fifth", "bb-passing", "bb-dominant",
  "satb-root", "satb-inv1", "satb-inv2", "satb-inv3", "satb-passing",
  "soli-passing",
  // Spices (spices.ts): offered only when a spice asks for them.
  "augmented", "fifths", "upper-triad", "pedal",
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
  /** The chord this candidate voices (SATB: voice leading checks resolutions against it). */
  chord?: Chord;
}

export interface CandidateOptions {
  /** Spectral crowding threshold, Hz (theory's crowding). */
  minHz?: number;
  /** Techniques to leave out entirely. */
  exclude?: readonly Technique[];
  /** Allow quartal voicings with diatonic (augmented) fourths. */
  quartalDiatonic?: boolean;
  /** Score how well the upper voices sit on the bass's harmonics (barbershop's ring). */
  ring?: boolean;
  /** Which voicing generator: block soli (the default), barbershop or SATB. */
  style?: "soli" | "barbershop" | "satb";
  /**
   * Plain harmony (the trad profile, docs/ARRANGING_SPEC.md §3.4): a triad stays a triad (no 6th or 9th
   * added; the lead is doubled an octave below instead), only the chord's own notes are chord tones, and a
   * lead outside the chord passes over the others holding the chord ("soli-passing") rather than being
   * doubled in unison. Approach voicings are kept for a lead moving into a chord change.
   */
  plain?: boolean;
  /** Offer plain triads (no added 6th or 9th) next to the soli's voicings, for the Tension control to choose. */
  triads?: boolean;
  /** Spice techniques to offer too (spices.ts): soli only. */
  spices?: readonly Technique[];
  /** The pedal's pitch class, for the "pedal" spice (arrange takes the first chord's root when absent). */
  pedalPc?: number;
}

/** The odd harmonics up to the 15th, in cents above the fundamental's pitch class. */
const HARMONIC_CENTS = [1, 3, 5, 7, 9, 11, 13, 15].map((h) => (1200 * Math.log2(h)) % 1200);

/**
 * Ring: how far the notes sit, by pitch class, from the odd harmonics (1-15)
 * of a common fundamental, in units of 50 cents, capped at 1 per note
 * (0 = on a harmonic). Each sounding pitch class is tried as the
 * fundamental and the best is kept, so a dominant seventh with its fifth
 * in the bass still rings from its root. A major triad scores about 0.3,
 * the barbershop seventh (4:5:6:7) about 0.9, a minor triad 1 or more: in
 * equal temperament the major third is 14 cents from the 5th harmonic, the
 * minor seventh 31 cents from the 7th, the minor third far from any.
 * Spacing is crowding's job, not this one's.
 */
export function ringCost(notes: readonly number[]): number {
  if (notes.length < 2) return 0;
  const pcs = [...new Set(notes.map((n) => ((n % 12) + 12) % 12))];
  let best = Infinity;
  for (const f of pcs) {
    let c = 0;
    for (const pc of pcs) {
      const cents = (((pc - f) * 100) % 1200 + 1200) % 1200;
      const d = Math.min(...HARMONIC_CENTS.map((h) => Math.min(Math.abs(cents - h), 1200 - Math.abs(cents - h))));
      c += Math.min(1, d / 50);
    }
    best = Math.min(best, c);
  }
  return best;
}

/** Note-length bucket, so technique preferences can depend on it. */
export function lengthBucket(beats: number): "short" | "mid" | "long" {
  return beats < 1 ? "short" : beats < 2 ? "mid" : "long";
}

/** How the lead relates to the chord: a member, a usable tension, or neither. */
export function categorize(lead: number, chord: Chord, plain = false): NoteContext["category"] {
  const iv = intervalsAbove(chord.rootPc, chord.pcs);
  const li = mod12(lead - chord.rootPc);
  if (iv.includes(li)) return "chord-tone";
  if (plain) return "approach";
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
  /** Count minor ninths as a cost ("clash") instead of rejecting (a melody's passing tone). */
  softMinor9 = false,
): Candidate | null {
  const sounding = notes.filter((n): n is number => n !== null);
  const li = leadIndex(parts);
  // Hard: every sounding note inside its part's full range; parts ordered.
  let outsideComfort = 0;
  for (let i = 0; i < parts.length; i++) {
    const n = notes[i];
    if (n === null || n === undefined) continue;
    const p = parts[i]!;
    if (i === li) continue; // the lead is given: every candidate shares it
    if (n < p.range[0] || n > p.range[1]) return null;
    outsideComfort += outside(n, p.comfortable[0], p.comfortable[1]);
  }
  // Parts that don't cross stay in order; a crossing part stays above the bottom part.
  let prev: number | null = null;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (n == null || parts[i]?.crossing) continue;
    if (prev !== null && n > prev) return null;
    prev = n;
  }
  const bottom = notes[notes.length - 1];
  for (let i = 0; i < notes.length - 1; i++) {
    const n = notes[i];
    if (parts[i]?.crossing && n != null && bottom != null && n < bottom) return null;
  }
  // Hard: no minor ninths, except a dominant's own b9.
  let flat9 = 0, clash = 0;
  for (const [lo, hi] of minorNinths(sounding)) {
    if (isDominantFlat9(chordForChecks.rootPc, chordForChecks.pcs, lo, hi)) flat9++;
    else if (softMinor9) clash++;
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
  if (opts.ring) features.ring = ringCost(sounding);
  if (clash) features.clash = clash;
  // Tension (the shape controls, docs/ARRANGING_SPEC.md §3.2): parts under the lead on a note outside the
  // chord heard. No weight by default; the Tension control gives it one, either way.
  const chordPcs = new Set(intervalsAbove(ctx.chord.rootPc, ctx.chord.pcs).map((i) => mod12(ctx.chord.rootPc + i)));
  let outsideChord = 0;
  notes.forEach((n, i) => { if (i !== li && n !== null && !chordPcs.has(mod12(n))) outsideChord++; });
  if (outsideChord) features.outsideChord = outsideChord;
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
  const triad = intervalsAbove(chord.rootPc, chord.pcs).length === 3;
  const plainTriad = opts.plain && triad;
  const m = plainTriad
    ? { pcs: intervalsAbove(chord.rootPc, chord.pcs).map((i) => mod12(chord.rootPc + i)), reason: "", substituted: undefined }
    : blockMembers(chord.rootPc, chord.pcs, lead);
  if (!m) return out;
  const sub = m.substituted ? `, ${m.reason}` : "";
  // A plain triad in four: its three notes closed under the lead, and the lead again an octave below.
  const three = plainTriad ? closeBelow(lead, m.pcs) : null;
  const close = plainTriad ? (three ? [...three, lead - 12] : null) : closeBelow(lead, m.pcs);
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
  // Five notes with a tension: the root in the baritone (§14: the baritone takes the root), and over it four
  // notes in drop 2: the other members and a tension of the chord-scale (with the root on top, the tension
  // takes the fifth's place).
  const scale = chordScaleFor(chord.rootPc, chord.pcs);
  if (scale && !opts.plain) {
    const r = mod12(chord.rootPc);
    const pref = [2, 9, 5, 6, 1, 3, 8].map((i) => mod12(chord.rootPc + i));
    const t = pref.find((pc) => scale.tensions.includes(pc) && !m.pcs.includes(pc) && pc !== mod12(lead));
    // (when a tension already stands in for the root, drop 2 over the root is this voicing: nothing to add)
    if (t !== undefined && m.pcs.includes(r)) {
      const upper = mod12(lead) === r
        ? [r, ...m.pcs.filter((pc, i) => pc !== r && i !== 2), t]
        : [...m.pcs.filter((pc) => pc !== r), t];
      const four = closeBelow(lead, upper);
      if (four) add("five", rootBass(drop(four, [2]), chord.rootPc), `five notes: the root in the baritone, a tension above, drop 2${sub}`);
    }
  }
  // Spread: root in the bass, a guide tone (third or seventh) above it.
  // m.pcs keeps the members' order: root, third, fifth, seventh (or what replaced them).
  for (const g of [m.pcs[1], m.pcs[3]]) {
    if (g === undefined || g === mod12(lead)) continue;
    add("spread", spread(lead, chord.rootPc, m.pcs, g), `spread, root bass, guide tone ${g}${sub}`);
  }
  // Quartal: fourths down from the lead in the chord-scale, root under them.
  if (scale && !opts.plain) {
    const q = quartal(lead, scale.scalePcs, Math.max(1, parts.length - 1), { perfectOnly: !(opts.quartalDiatonic ?? true) });
    if (q) add("quartal", rootBass(q, chord.rootPc), "fourths in the chord-scale over the root");
  }
  // Plain triads too, when asked (the Tension control turned down).
  if (opts.triads && !opts.plain && triad && ctx.category === "chord-tone") {
    for (const c of blockCandidates(lead, chord, ctx, parts, { ...opts, plain: true, triads: false }, label)) {
      if (c.technique === "trio") continue;
      c.why = `${c.why}, a plain triad`;
      out.push(c);
    }
  }
  return out;
}

/** Every part on the lead, by octaves, as near its comfortable range as it goes:
 *  parts below the lead only go down, parts above it only go up. */
function unison(lead: number, parts: readonly Part[]): number[] {
  const li = leadIndex(parts);
  const out = parts.map((p, i) => {
    let n = lead;
    if (i < li) while (n < p.comfortable[0] && n + 12 <= p.range[1]) n += 12;
    if (i > li) while (n > p.comfortable[1] && n - 12 >= p.range[0]) n -= 12;
    return n;
  });
  for (let i = li + 1; i < out.length; i++) if (out[i]! > out[i - 1]!) out[i] = out[i - 1]!;
  for (let i = li - 1; i >= 0; i--) if (out[i]! < out[i + 1]!) out[i] = out[i + 1]!;
  return out;
}

// ─── Barbershop (docs/ARRANGE.md §16) ───────────────────────────────────────

/** The chord members a barbershop voicing must cover, and the lead's place among them.
 *  A seventh chord needs all four; a triad needs three, one doubled (root or fifth,
 *  never the third). A lead on a tension replaces the fifth (an 11th replaces the
 *  third), so the bass keeps the root. Null: the lead is outside the chord. */
export function barbershopMembers(chord: Chord, leadPc: number): { pcs: number[]; triad: boolean; reason: string } | null {
  const r = mod12(chord.rootPc);
  const iv = intervalsAbove(r, chord.pcs);
  const has = (i: number) => iv.includes(i);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) ? 5 : has(2) ? 2 : 4;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  const seventh = has(10) ? 10 : has(11) ? 11 : fifth === 6 && has(9) ? 9 : null;
  const members = [0, third, fifth, ...(seventh === null ? [] : [seventh])];
  if (seventh === null && has(9)) members.push(9); // a sixth chord keeps its sixth
  const lead = mod12(leadPc - r);
  const abs = (ivs: number[]) => ivs.map((i) => mod12(i + r));
  if (members.includes(lead)) return { pcs: abs(members), triad: members.length === 3, reason: "chord member" };
  const scale = chordScaleFor(r, [...chord.pcs]);
  const tension = has(lead) || (scale?.tensions.includes(mod12(leadPc)) ?? false);
  if (!tension) return null;
  const replaces = lead === 5 ? third : fifth;
  const m = members.map((x) => (x === replaces ? lead : x));
  return { pcs: abs(m), triad: m.length === 3, reason: `tension ${lead} replaces ${replaces === fifth ? "the fifth" : "the third"}` };
}

/** Pitches of a pitch class inside [lo, hi]. */
function pitchesOf(pc: number, lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let n = lo + mod12(pc - lo); n <= hi; n += 12) out.push(n);
  return out;
}

/**
 * Barbershop voicings under one lead note: the bass on the root or the
 * fifth, the tenor above the lead (within an octave), the baritone on
 * whatever completes the chord, above or below the lead. Every candidate
 * covers the chord; a triad doubles its root (or, at a cost, its fifth).
 */
function barbershopVoicings(
  lead: number, chord: Chord, ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions,
  label?: Technique, keepLead = true,
): Candidate[] {
  const li = leadIndex(parts);
  if (parts.length !== 4 || li !== 1) return [];
  const m = barbershopMembers(chord, lead);
  const members = m ? m.pcs : null;
  if (!members) return [];
  const [tenorP, , bariP, bassP] = parts as [Part, Part, Part, Part];
  const root = mod12(chord.rootPc);
  const fifthPc = members.find((pc) => [6, 7, 8].includes(mod12(pc - root)));
  const out: Candidate[] = [];
  for (const bassPc of [root, fifthPc]) {
    if (bassPc === undefined || !members.includes(bassPc)) continue;
    for (const bass of pitchesOf(bassPc, bassP.range[0], Math.min(bassP.range[1], lead - 1))) {
      for (const tpc of members) {
        for (const tenor of pitchesOf(tpc, Math.max(tenorP.range[0], lead + 1), Math.min(tenorP.range[1], lead + 12))) {
          for (const bpc of members) {
            for (const bari of pitchesOf(bpc, Math.max(bariP.range[0], bass + 1), bariP.range[1])) {
              if (bari === lead || bari === tenor) continue;
              const pcs = [tenor, lead, bari, bass].map(mod12);
              if (!members.every((pc) => pcs.includes(pc))) continue;
              const counts = new Map<number, number>();
              for (const pc of pcs) counts.set(pc, (counts.get(pc) ?? 0) + 1);
              const third = members[1]!;
              if ((counts.get(third) ?? 0) > 1) continue; // never double the third
              const double5 = fifthPc !== undefined && (counts.get(fifthPc) ?? 0) > 1 ? 1 : 0;
              const tech: Technique = label ?? (bassPc === root ? "bb-root" : "bb-fifth");
              const where = bari > lead ? "baritone above the lead" : "baritone under the lead";
              const c = finish(tech, [tenor, keepLead ? lead : ctx.lead, bari, bass],
                `${bassPc === root ? "root" : "fifth"} in the bass, ${where}${m!.reason === "chord member" ? "" : `, ${m!.reason}`}`,
                ctx, parts, { ...opts, ring: opts.ring ?? true }, chord);
              if (!c) continue;
              c.features.double5 = double5;
              // Barbershop sits close: upper voices within an octave of each other,
              // the bass within an octave and a fifth of the voice above it.
              const s = [tenor, ctx.lead, bari, bass].sort((x, y) => y - x);
              c.features.gap = Math.max(0, s[0]! - s[1]! - 12) + Math.max(0, s[1]! - s[2]! - 12) + Math.max(0, s[2]! - s[3]! - 19);
              c.features.bariAbove = bari > lead ? 1 : 0;
              out.push(c);
            }
          }
        }
      }
    }
  }
  return out;
}

// ─── SATB (docs/ARRANGE.md §18) ─────────────────────────────────────────────

/** A chord's members by role, as pitch classes. Triads have no seventh. */
export interface ChordRoles { root: number; third: number; fifth: number; seventh: number | null }

export function chordRoles(chord: Chord): ChordRoles {
  const r = mod12(chord.rootPc);
  const iv = intervalsAbove(r, chord.pcs);
  const has = (i: number) => iv.includes(i);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) ? 5 : has(2) ? 2 : 4;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  const seventh = has(10) ? 10 : has(11) ? 11 : fifth === 6 && third === 3 && has(9) ? 9 : null;
  return { root: r, third: mod12(r + third), fifth: mod12(r + fifth), seventh: seventh === null ? null : mod12(r + seventh) };
}

/** Does this chord's third lead up to the next chord's root (a dominant, applied or not)? */
export function leadingTonePc(chord: Chord, next?: Chord): number | null {
  const roles = chordRoles(chord);
  if (mod12(roles.third - roles.root) !== 4) return null;
  const dominant7 = roles.seventh !== null && mod12(roles.seventh - roles.root) === 10;
  const resolves = next !== undefined && mod12(next.rootPc - roles.root) === 5;
  return dominant7 || resolves ? roles.third : null;
}

const INVERSION: Record<string, Technique> = { root: "satb-root", third: "satb-inv1", fifth: "satb-inv2", seventh: "satb-inv3" };
const INVERSION_WORDS: Record<string, string> = {
  root: "root position", third: "first inversion", fifth: "second inversion", seventh: "third inversion (the seventh in the bass)",
};

/**
 * Four-part chorale voicings under a soprano note: alto, tenor and bass on
 * chord members, each in its range, no crossing, at most an octave between
 * soprano and alto and between alto and tenor, at most a twelfth between
 * tenor and bass. Every chord is complete except that a fifth may go; the
 * leading tone and the seventh are never doubled. A soprano outside the
 * chord is a passing note over the chord (technique satb-passing).
 */
function satbCandidates(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions): Candidate[] {
  if (parts.length !== 4) return [];
  const s = ctx.lead;
  const sp = mod12(s);
  let chord = ctx.chord;
  let roles = chordRoles(chord);
  let sixth = "";
  // The root on top of a major seventh chord: the seventh would sit a half step
  // under it (or a minor ninth below). The sixth takes its place, as in the soli.
  if (roles.seventh !== null && mod12(roles.seventh - roles.root) === 11 && sp === roles.root) {
    const six = mod12(roles.root + 9);
    chord = { ...chord, pcs: [...chord.pcs.map(mod12).filter((pc) => pc !== roles.seventh), six] };
    roles = { ...roles, seventh: six };
    sixth = "the sixth for the major seventh under a root on top";
  }
  const members = [roles.root, roles.third, roles.fifth, ...(roles.seventh === null ? [] : [roles.seventh])];
  const sopranoMember = members.includes(sp);
  const lt = leadingTonePc(chord, ctx.next?.chord);
  const [, altoP, tenorP, bassP] = parts as [Part, Part, Part, Part];
  const roleOf = (pc: number) => (pc === roles.root ? "root" : pc === roles.third ? "third" : pc === roles.fifth ? "fifth" : pc === roles.seventh ? "seventh" : null);
  const out: Candidate[] = [];
  for (const bpc of members) {
    for (const bass of pitchesOf(bpc, bassP.range[0], Math.min(bassP.range[1], s - 1))) {
      for (const tpc of members) {
        for (const tenor of pitchesOf(tpc, Math.max(tenorP.range[0], bass + 1), Math.min(tenorP.range[1], bass + 19, s - 1))) {
          for (const apc of members) {
            for (const alto of pitchesOf(apc, Math.max(altoP.range[0], tenor + 1, s - 12, tenor), Math.min(altoP.range[1], s - 1, tenor + 12))) {
              const voiced = sopranoMember ? [s, alto, tenor, bass] : [alto, tenor, bass];
              const count = new Map<number, number>();
              for (const n of voiced) count.set(mod12(n), (count.get(mod12(n)) ?? 0) + 1);
              const c = (pc: number | null) => (pc === null ? 0 : count.get(pc) ?? 0);
              // Complete: root and third always, the seventh when there is one; the fifth may go.
              if (!c(roles.root) || !c(roles.third) || (roles.seventh !== null && !c(roles.seventh))) continue;
              if (c(roles.seventh) > 1) continue;
              if (lt !== null && c(lt) > 1) continue;
              const bassRole = roleOf(bpc)!;
              const features: Record<string, number> = {};
              if (!c(roles.fifth)) features.omit5 = 1;
              if (c(roles.third) > 1) features.double3 = 1;
              if (c(roles.fifth) > 1) features.double5 = 1;
              if (s - alto === 1) features.topSecond = 1; // a minor second right under the melody
              // A soprano off the chord (a tension or not) is a melodic note over the chord: chorales pass over it.
              const tech: Technique = sopranoMember ? INVERSION[bassRole]! : "satb-passing";
              const why = [
                INVERSION_WORDS[bassRole],
                c(roles.root) > 1 ? "root doubled" : c(roles.third) > 1 ? "third doubled" : c(roles.fifth) > 1 ? "fifth doubled" : "",
                features.omit5 ? "no fifth" : "",
                sixth,
                !sopranoMember ? (ctx.category === "tension" ? "the soprano on a tension" : "the soprano passes over the chord") : "",
              ].filter(Boolean).join(", ");
              const cand = finish(tech, [s, alto, tenor, bass], why, ctx, parts, opts, chord, !sopranoMember);
              if (!cand) continue;
              Object.assign(cand.features, features);
              cand.chord = chord;
              out.push(cand);
            }
          }
        }
      }
    }
  }
  return out;
}

/** All barbershop candidates for one note. */
function barbershopCandidates(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions): Candidate[] {
  const out = barbershopVoicings(ctx.lead, ctx.chord, ctx, parts, opts);
  if (ctx.category !== "approach") return out;
  // Passing: the other three hold the chord while the lead moves through.
  // Built as voicings of the chord under a chord-tone neighbour, with the lead swapped in.
  const pcs = intervalsAbove(ctx.chord.rootPc, ctx.chord.pcs).map((i) => mod12(ctx.chord.rootPc + i));
  const seen = new Set<string>();
  for (const d of [-2, -1, 1, 2]) {
    const nb = ctx.lead + d;
    if (!pcs.includes(mod12(nb))) continue;
    for (const c of barbershopVoicings(nb, ctx.chord, ctx, parts, opts, "bb-passing", false)) {
      const k = c.notes.join();
      if (seen.has(k) || c.notes[0]! <= ctx.lead) continue;
      seen.add(k);
      c.why = `the lead passes; the others hold ${ctx.chord.symbol || "the chord"} (${c.why})`;
      out.push(c);
    }
  }
  // Dominant: the lead as a member of the next chord's dominant seventh,
  // the secondary dominants barbershop leans on.
  if (ctx.next) {
    const domRoot = mod12(ctx.next.chord.rootPc + 7);
    const dom: Chord = { symbol: "V7", rootPc: domRoot, pcs: [0, 4, 7, 10].map((i) => mod12(domRoot + i)) };
    for (const c of barbershopVoicings(ctx.lead, dom, ctx, parts, opts, "bb-dominant")) {
      c.why = `as the next chord's dominant seventh: ${c.why}`;
      out.push(c);
    }
  }
  return out;
}

/**
 * Plain harmony, a lead outside the chord: the others hold the chord while it passes. Built as the chord's
 * voicings under a neighbouring chord tone (a step either way), with the lead put back on top. The search's
 * motion costs then keep the voicing that was already sounding; the arrangement ties the held notes.
 */
function soliPassingCandidates(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions): Candidate[] {
  const out: Candidate[] = [];
  const li = leadIndex(parts);
  const pcs = intervalsAbove(ctx.chord.rootPc, ctx.chord.pcs).map((i) => mod12(ctx.chord.rootPc + i));
  for (const d of [-2, -1, 1, 2]) {
    const nb = ctx.lead + d;
    if (!pcs.includes(mod12(nb))) continue;
    for (const c of blockCandidates(nb, ctx.chord, { ...ctx, lead: nb, category: "chord-tone" }, parts, opts)) {
      if (c.technique === "trio") continue;
      const notes = [...c.notes];
      notes[li] = ctx.lead;
      // The parts under the lead stay under it.
      if (notes.some((p, i) => i > li && p !== null && p >= ctx.lead)) continue;
      const f = finish("soli-passing", notes, `the lead passes; the others hold ${ctx.chord.symbol || "the chord"} (${c.why})`, ctx, parts, opts, ctx.chord, true);
      if (f) out.push(f);
    }
  }
  return out;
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
        // (the baritone on this chord's root, under the moved voices)
        const upper = t.notes.slice(0, -1).map((n) => (n === null ? null : steps(n, Math.sign(delta))));
        const low = Math.min(...upper.filter((n): n is number => n !== null));
        const moved = [...upper, noteBelow(ctx.chord.rootPc, low)];
        const c = finish("approach-diatonic", moved, `the next voicing (${t.technique}) a scale step ${delta > 0 ? "above" : "below"}, the root in the baritone`,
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

/**
 * Spice voicings (spices.ts) under the lead, over the chord's root; where the root makes a minor ninth,
 * over the voicing's own lowest note an octave down instead.
 */
function spiceCandidates(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions): Candidate[] {
  const out: Candidate[] = [];
  const want = new Set(opts.spices ?? []);
  const upperCount = Math.max(1, parts.length - 1);
  const { lead, chord } = ctx;
  const add = (t: Technique, upper: number[], why: string, extra: Record<string, number> = {}) => {
    for (const [bass, how] of [[noteBelow(chord.rootPc, Math.min(...upper)), "over the root"],
      [Math.min(...upper) - 12, "over its own lowest note"]] as const) {
      const c = finish(t, assign([...upper, bass], parts), `${why}, ${how}`, ctx, parts, opts, chord);
      if (c) { Object.assign(c.features, extra); out.push(c); return; }
    }
  };
  // Offsets below the lead, taken as far as there are upper parts (repeated an octave down if needed).
  const stack = (offs: readonly number[]) =>
    Array.from({ length: upperCount }, (_, i) => lead - offs[i % offs.length]! - 12 * Math.floor(i / offs.length));
  if (want.has("augmented")) {
    add("augmented", stack([0, 4, 8]), "an augmented triad under the lead");
    add("augmented", stack([0, 8, 16]), "an augmented triad under the lead, open (drop 2)");
  }
  if (want.has("fifths")) {
    add("fifths", stack([0, 7]), "the lead doubled a fifth and an octave below");
    add("fifths", Array.from({ length: upperCount }, (_, i) => lead - 7 * i), "fifths stacked down from the lead");
  }
  if (want.has("upper-triad")) {
    // A major triad with the lead on top: as its root (a fourth under it), its third, or its fifth.
    for (const [offs, top] of [[[0, 5, 8], "root"], [[0, 4, 9], "third"], [[0, 3, 7], "fifth"]] as const)
      add("upper-triad", stack(offs), `a major triad with the lead on top as its ${top}`, top === "root" ? {} : { notRootTop: 1 });
  }
  if (want.has("pedal") && opts.pedalPc !== undefined && ctx.category !== "approach") {
    for (const c of blockCandidates(lead, chord, ctx, parts, { ...opts, spices: [] })) {
      if (c.technique !== "close" && c.technique !== "drop2") continue;
      const upper = c.notes.slice(0, -1).filter((n): n is number => n != null);
      if (upper.length !== parts.length - 1) continue;
      const bass = noteBelow(opts.pedalPc, Math.min(...upper));
      const f = finish("pedal", [...upper, bass], `${c.technique === "close" ? "close" : "drop 2"} over the pedal`, ctx, parts, opts, chord, true);
      if (f) out.push(f);
    }
  }
  return out;
}

/** All candidates for one note: block techniques, approaches, and unison (always there). */
export function candidatesFor(ctx: NoteContext, parts: readonly Part[], opts: CandidateOptions = {}): Candidate[] {
  const out = opts.style === "barbershop"
    ? barbershopCandidates(ctx, parts, opts)
    : opts.style === "satb"
      ? satbCandidates(ctx, parts, opts)
    : ctx.category === "approach" && opts.plain
      ? [
          ...soliPassingCandidates(ctx, parts, opts),
          // Approaches only where the lead moves into another chord.
          ...(ctx.next && ctx.next.chord.symbol !== ctx.chord.symbol ? approachCandidates(ctx, parts, opts) : []),
        ]
    : ctx.category === "approach"
      ? approachCandidates(ctx, parts, opts)
      : blockCandidates(ctx.lead, ctx.chord, ctx, parts, opts);
  if (opts.spices?.length && opts.style !== "barbershop" && opts.style !== "satb") out.push(...spiceCandidates(ctx, parts, opts));
  // Unison is always on offer to the soli; barbershop keeps it for when no chord fits. Plain harmony keeps
  // it off a lead outside the chord (every part would double the passing note), unless nothing else fits.
  const plainPassing = opts.plain && ctx.category === "approach";
  if ((opts.style !== "barbershop" && opts.style !== "satb" && !plainPassing) || !out.length) {
    const u = finish("unison", unison(ctx.lead, parts), "every part on the lead, in octaves", ctx, parts, opts, ctx.chord);
    if (u) out.push(u);
  }
  if (!out.length) {
    // Nothing fits (a lead outside the section's ranges): the lead alone.
    const li = leadIndex(parts);
    const notes = parts.map((_, i) => (i === li ? ctx.lead : null));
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
