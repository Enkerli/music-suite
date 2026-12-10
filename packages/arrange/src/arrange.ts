/**
 * The arranger as one call (docs/ARRANGE.md §5): a melody and its harmonic
 * frames in, a section's parts, a trace and the path's features out. No
 * file I/O, no DOM: `msuite arrange` and any page call this same function.
 */

import { parseLeadsheet, realizeLeadsheet, intervalsAbove, mod12, parseChordSymbol } from "@enkerli/theory";
import { createMultiTrackSMF, type MidiNote } from "@enkerli/midi";
import { candidatesFor, categorize, TECHNIQUES, type Candidate, type CandidateOptions, type Chord, type NoteContext } from "./candidates.js";
import { jitter, recordChoice, rng, trySeed, type PreferenceModel } from "./preference.js";
import { SAX_SOLI, leadIndex, sectionStyle, type Part } from "./section.js";
import { spiceTransition } from "./spices.js";
import { defaultWeights, search, pathFeatures, transitionFeatures, satbTransition, shapeTransition, dot, addInto, type Weights, type Transition } from "./search.js";

export const ENGINE = "arrange";
export const ENGINE_VERSION = "0.1.0";

export interface MelodyNote {
  startTick: number;
  durationTicks: number;
  pitch: number;
  velocity?: number;
}

/** One span of the harmonic timeline, in ticks [start, end). */
export interface Frame {
  start: number;
  end: number;
  chord: Chord;
}

/** Bar notation ("Cm7 | F7 | Bbmaj7") to frames; a bar with several chords splits evenly. */
export function framesFromLeadsheet(
  text: string, opts: { ticksPerBeat?: number; beatsPerBar?: number; tonic?: string; mode?: "major" | "minor" } = {},
): Frame[] {
  const tpb = opts.ticksPerBeat ?? 480;
  const prog = parseLeadsheet(text, { tonic: opts.tonic ?? "C", mode: opts.mode ?? "major" });
  const bars = realizeLeadsheet(prog);
  const beats = prog.meta?.timeSig?.[0] ?? opts.beatsPerBar ?? 4;
  const barTicks = beats * tpb;
  const frames: Frame[] = [];
  bars.forEach((chords, b) => {
    const span = barTicks / Math.max(1, chords.length);
    chords.forEach((c, i) => frames.push({
      start: b * barTicks + i * span, end: b * barTicks + (i + 1) * span,
      chord: { symbol: c.symbol, rootPc: c.rootPc, pcs: c.pcs },
    }));
  });
  if (!frames.length) throw new Error("arrange: no chords in the leadsheet");
  return frames;
}

/**
 * Frames from chord symbols at exact positions (a lead sheet read from
 * MusicXML): each symbol holds until the next. "No chord" (null) keeps the
 * chord before it, since every note needs a frame to be voiced in; the first
 * chord reaches back to tick 0 (a pickup has none of its own), and the last
 * runs to `endTick`. Symbols the theory package can't read are skipped, and
 * the previous chord holds.
 */
export function framesFromChordTimes(
  harmonies: readonly { tick: number; symbol: string | null }[], endTick: number,
): Frame[] {
  const frames: Frame[] = [];
  for (const h of [...harmonies].sort((a, b) => a.tick - b.tick)) {
    if (!h.symbol) continue;
    let chord: Chord;
    // (the strict parser first: bar notation reads almost anything as some chord)
    try {
      if (!parseChordSymbol(h.symbol)?.qualityKey) continue;
      chord = framesFromLeadsheet(h.symbol)[0]!.chord;
    } catch { continue; }
    const prev = frames[frames.length - 1];
    if (prev && prev.chord.symbol === chord.symbol) continue;
    const start = prev ? Math.max(h.tick, prev.start + 1) : 0;
    if (prev) prev.end = start;
    frames.push({ start, end: Math.max(endTick, start + 1), chord });
  }
  if (!frames.length) throw new Error("arrange: no chords");
  return frames;
}

/** A line from any notes: the highest note at each onset, cut where the next one starts. */
export function monophonic(notes: readonly MelodyNote[]): MelodyNote[] {
  const byOnset = new Map<number, MelodyNote>();
  for (const n of notes) {
    const o = byOnset.get(n.startTick);
    if (!o || n.pitch > o.pitch) byOnset.set(n.startTick, n);
  }
  const line = [...byOnset.values()].sort((a, b) => a.startTick - b.startTick);
  return line.map((n, i) => {
    const next = line[i + 1];
    const end = next ? Math.min(n.startTick + n.durationTicks, next.startTick) : n.startTick + n.durationTicks;
    return { ...n, durationTicks: Math.max(1, end - n.startTick) };
  });
}

/** The frame a note starts in: the one in force at its onset (the last that
 *  starts at or before it), so a note past the last frame keeps the last
 *  chord and one in a gap keeps the chord before it; a note before the
 *  first frame takes the first. */
function frameAt(tick: number, frames: readonly Frame[]): number {
  let i = 0;
  for (let k = 0; k < frames.length; k++) if (frames[k]!.start <= tick) i = k;
  return i;
}

/** The chord a note is heard against. An anticipation (a note that starts
 *  just before a change and holds across it) takes the next chord. */
export function chordFor(note: MelodyNote, frames: readonly Frame[], ticksPerBeat: number, anticipation = true): Chord {
  const i = frameAt(note.startTick, frames);
  const f = frames[i]!;
  const next = frames[i + 1];
  if (anticipation && next && note.startTick + note.durationTicks > f.end) {
    const before = f.end - note.startTick;
    // before > 0: the note starts before the change (one already past it can't anticipate it).
    if (before > 0 && before <= Math.min(note.durationTicks / 2, ticksPerBeat / 2)) {
      const iv = intervalsAbove(next.chord.rootPc, next.chord.pcs);
      if (iv.includes(mod12(note.pitch - next.chord.rootPc))) return next.chord;
    }
  }
  return f.chord;
}

export interface ArrangeOptions {
  section?: readonly Part[];
  ticksPerBeat?: number;
  weights?: Weights;
  candidates?: CandidateOptions;
  anticipation?: boolean;
  /** Move the melody by octaves into the lead part's comfortable range (default true). */
  fitLead?: boolean;
  /** Tie a part's repeated note into one held note (SATB and plain harmony always do). */
  tie?: boolean;
}

/** Octaves (in semitones) to move a line that doesn't fit a part's full range:
 *  the shift that brings its middle nearest the comfortable range's middle.
 *  A line that already fits stays where it is. */
export function octaveFit(melody: readonly MelodyNote[], part: Part): number {
  if (!melody.length) return 0;
  const lo = Math.min(...melody.map((n) => n.pitch)), hi = Math.max(...melody.map((n) => n.pitch));
  if (lo >= part.range[0] && hi <= part.range[1]) return 0;
  const [cl, ch] = part.comfortable;
  return Math.round(((cl + ch) / 2 - (lo + hi) / 2) / 12) * 12;
}

export interface TraceNote {
  index: number;
  tick: number;
  lead: number;
  chord: string;
  category: NoteContext["category"];
  technique: string;
  /** Per part, top to bottom; null = rests. */
  notes: (number | null)[];
  why: string;
  candidates: number;
  runnerUp?: { technique: string; notes: (number | null)[]; margin: number; decidedBy: string };
}

export interface ArrangeTrace {
  header: { engine: string; engineVersion: string; section: string[]; frames: string[]; options: Record<string, unknown> };
  notes: TraceNote[];
  summary: { notes: number; techniques: Record<string, number>; restingPartNotes: number; cost: number };
}

export interface ArrangeResult {
  parts: { part: Part; notes: MidiNote[] }[];
  trace: ArrangeTrace;
  /** Feature totals of the chosen path (for learning, model.ts). */
  features: Record<string, number>;
  cost: number;
  /** Internal: the candidates and path, so variants and learning can reuse them. */
  candidates: Candidate[][];
  path: number[];
}

const WORDS: Record<string, string> = {
  range: "keeps the parts in their comfortable ranges",
  crowd: "less crowding low in the spectrum",
  rests: "more of the section playing",
  flat9: "avoids the b9 against the root",
  motion: "smoother movement in the parts under the lead",
  leap: "fewer leaps in the parts under the lead",
  switch: "stays with the same technique",
  divisi: "fewer parts entering or leaving",
  parallel: "avoids parallel octaves",
  ring: "rings: the upper notes sit closer to the bass's harmonics",
  double5: "doubles the root rather than the fifth",
  bariAbove: "keeps the baritone under the lead",
  gap: "keeps the voices close together",
  clash: "avoids a minor ninth against the melody",
  omit5: "keeps the chord complete",
  double3: "doubles something other than the third",
  topSecond: "keeps a half step away from just under the melody",
  par58: "avoids parallel fifths and octaves",
  hidden58: "avoids hidden fifths and octaves in the outer voices",
  overlap: "keeps the voices from overlapping",
  leadingTone: "the leading tone rises to the next root",
  seventhRes: "the seventh falls by step",
  innerLeap: "fewer leaps in the inner voices",
  awkward: "no tritone or augmented-second leaps",
  bassMotion: "a smoother bass",
  outerSimilar: "more contrary motion between soprano and bass",
  moveOnPassing: "the lower voices hold under a passing note",
};
function explain(feature: string): string {
  if (feature.startsWith("tech:")) {
    const [t, b] = feature.slice(5).split("@");
    return `the technique suits a ${b} note (${t})`;
  }
  return WORDS[feature] ?? feature;
}

/** Voice a melody over its frames for a section. */
export function arrange(melodyIn: readonly MelodyNote[], frames: readonly Frame[], opts: ArrangeOptions = {}): ArrangeResult {
  const parts = opts.section ?? SAX_SOLI;
  const li = leadIndex(parts);
  const tpb = opts.ticksPerBeat ?? 480;
  const w = { ...defaultWeights(), ...(opts.weights ?? {}) };
  const line = monophonic(melodyIn);
  const shift = opts.fitLead === false ? 0 : octaveFit(line, parts[li]!);
  const melody = shift ? line.map((n) => ({ ...n, pitch: n.pitch + shift })) : line;
  const style = opts.candidates?.style ?? sectionStyle(parts);
  const copts: CandidateOptions = {
    style,
    ...(style === "barbershop" ? { ring: true } : {}),
    ...(opts.candidates ?? {}),
  };
  // The pedal spice holds the first chord's root unless told otherwise.
  if (copts.spices?.includes("pedal") && copts.pedalPc === undefined && frames[0]) copts.pedalPc = frames[0].chord.rootPc;
  const base: Transition = style === "satb" ? satbTransition : transitionFeatures;
  // The shape controls' move features, only when a control weighs them (so the defaults stay as they were).
  const shaped = !!(w.withLead || w.held);
  // The spices' move features, likewise only when a spice weighs them.
  const spiced = !!(w.planed || w.outerContrary);
  const trans: Transition = shaped || spiced
    ? (a, b, l) => ({ ...base(a, b, l), ...(shaped ? shapeTransition(a, b, l) : {}), ...(spiced ? spiceTransition(a, b, l) : {}) })
    : base;

  const chords = melody.map((n) => chordFor(n, frames, tpb, opts.anticipation ?? true));
  const ctxs: NoteContext[] = melody.map((n, i) => ({
    lead: n.pitch,
    beats: n.durationTicks / tpb,
    chord: chords[i]!,
    category: categorize(n.pitch, chords[i]!, copts.plain ?? false),
    ...(melody[i + 1] && { next: { lead: melody[i + 1]!.pitch, chord: chords[i + 1]! } }),
  }));
  const cands = ctxs.map((c) => candidatesFor(c, parts, copts));
  const { path, cost, through } = search(cands, w, li, trans);

  const notes: TraceNote[] = melody.map((n, i) => {
    const ci = path[i]!;
    const c = cands[i]![ci]!;
    const t: TraceNote = {
      index: i, tick: n.startTick, lead: n.pitch, chord: chords[i]!.symbol, category: ctxs[i]!.category,
      technique: c.technique, notes: c.notes, why: c.why, candidates: cands[i]!.length,
    };
    // Runner-up: the best whole path through another candidate.
    let ri = -1;
    through[i]!.forEach((v, k) => { if (k !== ci && (ri < 0 || v < through[i]![ri]!)) ri = k; });
    if (ri >= 0) {
      const r = cands[i]![ri]!;
      const local = (x: Candidate) => {
        const f: Record<string, number> = { ...x.features };
        if (i > 0) addInto(f, trans(cands[i - 1]![path[i - 1]!]!, x, li));
        if (i < melody.length - 1) addInto(f, trans(x, cands[i + 1]![path[i + 1]!]!, li));
        return f;
      };
      const fc = local(c), fr = local(r);
      let best = "", bestD = 0;
      for (const k of new Set([...Object.keys(fc), ...Object.keys(fr)])) {
        const d = (w[k] ?? 0) * ((fr[k] ?? 0) - (fc[k] ?? 0));
        if (d > bestD) { bestD = d; best = k; }
      }
      t.runnerUp = {
        technique: r.technique, notes: r.notes,
        margin: Math.round((through[i]![ri]! - through[i]![ci]!) * 1000) / 1000,
        decidedBy: best ? explain(best) : "a tie, broken by order",
      };
    }
    return t;
  });

  // In SATB a voice that stays on a pitch is tied, not struck again (the melody keeps its own notes).
  const tie = style === "satb" || (copts.plain ?? false) || (opts.tie ?? false);
  const outParts = parts.map((part, pi) => {
    const out: MidiNote[] = [];
    melody.forEach((n, i) => {
      const pitch = cands[i]![path[i]!]!.notes[pi];
      if (pitch == null) return;
      const prev = out[out.length - 1];
      if (tie && pi !== li && prev && prev.pitch === pitch && prev.startTick + prev.durationTicks === n.startTick) {
        prev.durationTicks += n.durationTicks;
        return;
      }
      out.push({ pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: n.velocity ?? 96, channel: part.channel });
    });
    return { part, notes: out };
  });
  const techniques: Record<string, number> = {};
  for (const t of notes) techniques[t.technique] = (techniques[t.technique] ?? 0) + 1;
  const trace: ArrangeTrace = {
    header: {
      engine: ENGINE, engineVersion: ENGINE_VERSION, section: parts.map((p) => p.name),
      frames: frames.map((f) => f.chord.symbol),
      options: { ticksPerBeat: tpb, anticipation: opts.anticipation ?? true, ...(shift && { leadShift: shift }), ...copts },
    },
    notes,
    summary: {
      notes: notes.length, techniques,
      restingPartNotes: notes.reduce((s, t) => s + t.notes.filter((x) => x === null).length, 0),
      cost: Math.round(cost * 1000) / 1000,
    },
  };
  return { parts: outParts, trace, features: pathFeatures(cands, path, li, trans), cost, candidates: cands, path };
}

/** The arrangement as a format-1 SMF: one named track per part, chord symbols as markers. */
export function arrangementSmf(
  r: ArrangeResult, frames: readonly Frame[], opts: { bpm?: number; ticksPerBeat?: number } = {},
): Uint8Array {
  return createMultiTrackSMF(
    r.parts.map((p) => ({ name: p.part.name, notes: p.notes })),
    {
      ...(opts.bpm !== undefined && { bpm: opts.bpm }),
      ticksPerBeat: opts.ticksPerBeat ?? 480,
      markers: frames.map((f) => ({ tick: f.start, text: f.chord.symbol })),
    },
  );
}

/** Cost of a path under some weights (used by model.ts to compare versions). */
export function costUnder(w: Weights, features: Record<string, number>): number {
  return dot(w, features);
}

// ─── Versions to choose from (docs/ARRANGE.md §9) ────────────────────────────

export interface ArrangeVersion {
  /** 0 is what the current weights choose; the others explore around it. */
  index: number;
  /** What this version leaned toward, in words. */
  lean: string;
  result: ArrangeResult;
  /** How to make this version again with other settings: its try (0: the taste itself) and the technique it leaned toward. */
  recipe: VersionRecipe;
}

/** A version's recipe: the try it came from (its jitter, seeded by the batch's seed and this number) and its lean. */
export interface VersionRecipe { k: number; lean: string | null }

/**
 * Several distinct arrangements of one line: the first with the given
 * weights, the others with the weights jittered and one technique favoured,
 * kept only when at least a fifth of the notes differ from every earlier
 * version. Seeded, so the same call gives the same versions.
 */
export function arrangeVersions(
  melody: readonly MelodyNote[], frames: readonly Frame[],
  opts: ArrangeOptions & { count?: number; seed?: number; recipes?: readonly VersionRecipe[] } = {},
): ArrangeVersion[] {
  const count = Math.max(1, opts.count ?? 3);
  const base = { ...defaultWeights(), ...(opts.weights ?? {}) };
  const seed = opts.seed ?? 1;
  /** One try: the taste itself (k 0, no lean), or its weights jittered by the try's own seed and leaning toward a technique. */
  const make = (k: number, lean: string | null) => {
    if (!lean) return arrange(melody, frames, { ...opts, weights: base });
    const w = jitter(base, rng(trySeed(seed, k)));
    for (const b of ["short", "mid", "long"]) w[`tech:${lean}@${b}`] = (w[`tech:${lean}@${b}`] ?? 0) - 1.5;
    return arrange(melody, frames, { ...opts, weights: w });
  };
  // Made again: each version from its recipe, so "Version 2" stays version 2 (docs/CONSORT_DESIGN_ANSWERS.md §2).
  if (opts.recipes?.length) {
    return opts.recipes.map((r, index) => ({
      index, lean: r.lean ? `leaning toward ${r.lean}` : "the current taste", result: make(r.k, r.lean), recipe: { k: r.k, lean: r.lean },
    }));
  }
  const versions: ArrangeVersion[] = [{ index: 0, lean: "the current taste", result: make(0, null), recipe: { k: 0, lean: null } }];
  const differs = (r: ArrangeResult) => versions.every((v) => {
    const a = v.result.trace.notes, b = r.trace.notes;
    const diff = a.filter((t, i) => t.notes.join() !== b[i]!.notes.join()).length;
    return diff >= Math.max(1, Math.ceil(a.length / 5));
  });
  // Lean only toward techniques this line can actually use.
  const used = new Set(versions[0]!.result.candidates.flat().map((c) => c.technique));
  const leanable = TECHNIQUES.filter((t) => used.has(t) && !t.startsWith("approach-") && t !== "unison" && t !== "bb-passing" && t !== "soli-passing");
  for (let k = 1; versions.length < count && k <= 24 && leanable.length; k++) {
    const t = leanable[Math.floor(rng(trySeed(seed, -k))() * leanable.length)]!;
    const r = make(k, t);
    if (differs(r)) versions.push({ index: versions.length, lean: `leaning toward ${t}`, result: r, recipe: { k, lean: t } });
  }
  return versions;
}

/** Learn from a pick among versions: `chosen` (an index) over all the others. */
export function learnFromChoice(model: PreferenceModel, versions: readonly ArrangeVersion[], chosen: number): PreferenceModel {
  const c = versions.find((v) => v.index === chosen);
  if (!c) throw new Error(`arrange: no version ${chosen}`);
  return recordChoice(model, c.result.features, versions.filter((v) => v !== c).map((v) => v.result.features),
    { base: defaultWeights() });
}
