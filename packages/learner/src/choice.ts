/**
 * The choice record — one shape for every moment a musicker shows what they
 * want, wherever in the suite it happens (docs/SMALL_LOCAL_MODEL.md, "Where to
 * build it").
 *
 * A choice is: at some point, in some context, for one dimension, some
 * options were offered and one was kept (or none was), with a signal saying
 * how the keep was shown. ProgGenie's likes and cuts, Consort's version picks,
 * GloriArp's tap-to-play holds and skips, a slider moved by hand, a take kept
 * in the suite library: each becomes the same record, so one small local
 * model can learn from all of them.
 *
 * Three things this module is careful about, because the goal is adapting,
 * not one fixed taste:
 *
 *   1. CONTEXT TRAVELS WITH EVERY CHOICE. The idea, the take, the mood, the
 *      key, where in the phrase. `profile()` weighs each past choice by how
 *      close its context is to the one at hand, so a stepwise session and a
 *      falling-fifths session don't average each other away.
 *   2. SIGNALS HAVE DIFFERENT STRENGTHS. Picking from offered versions is a
 *      clear keep; holding a chord through a phrase is a softer one; a quick
 *      skip is a soft no; coming back to a chord is the strongest keep. Saving
 *      something to the library is the weakest signal of all, since a library
 *      also holds things one keeps without enjoying them.
 *   3. STEERING FADES UNLESS PINNED. A slider is a direct instruction, so it
 *      starts strong, but it gives way to what playing shows as choices build
 *      up, unless the musicker pins it.
 *
 * Choice logs are private, like models (INTENT D7): as library items they carry
 * `localOnly: true` and license NOASSERTION. Private means they sync between
 * the musicker's own devices (LIBRARY_SPEC §9) and leave them only when asked.
 *
 * Headless and storage-free: where a log lives is the app's concern.
 */
import { newId, nowIso, type AppId as App, type LibraryItem } from "@enkerli/library";

// ─── The record ────────────────────────────────────────────────────────────

/** What a choice decides (the plan's "How the dimensions relate" table). */
export const DIMENSIONS = [
  "chord",           // what sounds
  "rhythm",          // how it moves: comp rhythm, feel, push
  "voicing",         // where the notes sit: width, register, bass or none
  "harmonic-rhythm", // when chords change
  "space",           // whether to play at all
  "expression",      // dynamics, articulation, controller shape
  "sound",           // which patch or preset
  "progression",     // a whole sequence, as ProgGenie and Consort offer it
  "line",            // what a melody or a counterline does (Consort's melody and counterline picks; 2026-12-13)
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** How a keep (or a no) was shown. */
export const SIGNALS = [
  "pick",    // chose one of several offered versions (Consort, the chooser)
  "hold",    // kept playing it (tap-to-play: held through a phrase)
  "return",  // came back to it after moving on
  "skip",    // moved past it quickly
  "like",    // marked it good (ProgGenie's emphasize, a rating up)
  "cut",     // marked it bad (ProgGenie's de-emphasize, a rating down)
  "slider",  // set a weight by hand (steering)
  "saved",   // kept it in the suite library
  "take",    // it was in a take the musicker kept
] as const;
export type Signal = (typeof SIGNALS)[number];

/**
 * How much one signal counts, before context and time. Positive keeps,
 * negative refuses. These are starting values to tune by ear, not findings.
 */
export const SIGNAL_STRENGTH: Readonly<Record<Signal, number>> = {
  pick: 1,
  hold: 0.6,
  return: 1.2,
  skip: -0.4,
  like: 0.8,
  cut: -0.8,
  slider: 1.5,
  saved: 0.15,
  take: 0.35,
};

/** One thing that was offered. `traits` let a learner generalize past the id. */
export interface ChoiceOption {
  /** What it is, in the app's own words: "Dm9", "held", "open", "ii → V". */
  id: string;
  /** Numeric traits a learner can share across options: { rootStep: 2, width: 0.8 }. */
  traits?: Record<string, number>;
}

/**
 * Where a choice was made. Every field is optional: an app fills what it
 * knows, and `profile()` only compares what both contexts have.
 */
export interface ChoiceContext {
  /** The musical idea several takes share ("Dio Smoothie"). The strongest grouping. */
  idea?: string;
  /** Which take of that idea. */
  take?: string;
  /** A mood or label the musicker gave ("late night", "busy"). */
  mood?: string;
  /**
   * The passage within the idea ("A", "the turnaround", "last phrase"). Taste
   * is local: stabs may suit the end of one phrase and held voices another.
   */
  section?: string;
  /**
   * The sound in play (a preset or patch id, "vane:breathy-reed"). The sound
   * of a lead line changes how its line, and what goes with it, is liked.
   */
  sound?: string;
  /** Key as pitch class 0–11 and mode, when known. */
  key?: { tonic: number; mode: "major" | "minor" | string };
  meter?: string;
  /** Where in the phrase, 0 (start) to 1 (end). */
  phrase?: number;
  /** The musicker's own register over the stretch, as MIDI notes. */
  register?: { low: number; high: number };
  /** Notes per beat in the musicker's line over the stretch. */
  density?: number;
  /** True when the musicker is resting or breathing there. */
  breath?: boolean;
  /** Free tags the app wants to match on. */
  tags?: string[];
}

export interface Choice {
  /** When, as an ISO time. */
  at: string;
  /** Which suite piece recorded it. */
  app: App;
  dimension: Dimension;
  context: ChoiceContext;
  /** What was on offer. May be just the kept option when nothing else was shown. */
  offered: ChoiceOption[];
  /** The id of the kept option, or null when the musicker refused them all. */
  kept: string | null;
  signal: Signal;
  /** Overrides SIGNAL_STRENGTH for this one choice (a slider's position, a rating). */
  strength?: number;
  /** For a slider: stays at full weight until unpinned. */
  pinned?: boolean;
  /** For a mark on part of one option (Consort's "keep this bit", "not this bit"). */
  span?: ChoiceSpan;
}

/**
 * The stretch of one option that a choice is about. A meh line can hold two
 * good bars and a liked one a bar to cut; a span mark says which. The offered
 * option is the stretch itself; `rest` keeps the traits of the rest of the same
 * line, so a learner can compare the stretch with its own surroundings (same
 * chords, same register) rather than with other lines.
 */
export interface ChoiceSpan {
  /** The option the stretch belongs to ("melody A"). */
  of: string;
  /** Where the stretch starts and ends, in ticks on the option's own timeline. */
  start: number;
  end: number;
  ticksPerBeat: number;
  /** Traits of the rest of the option, outside the stretch. */
  rest?: Record<string, number>;
}

export const CHOICE_LOG_FORMAT = "enkerli-choice-log";
export const CHOICE_LOG_V = 1;

/** A run of choices, usually one session or one take. */
export interface ChoiceLog {
  format: typeof CHOICE_LOG_FORMAT;
  v: typeof CHOICE_LOG_V;
  /** The idea this log belongs to, when it belongs to one. */
  idea?: string;
  choices: Choice[];
}

export function emptyLog(idea?: string): ChoiceLog {
  return { format: CHOICE_LOG_FORMAT, v: CHOICE_LOG_V, ...(idea ? { idea } : {}), choices: [] };
}

/** The strength a choice counts with, before context and time. */
export function choiceStrength(c: Choice): number {
  return c.strength ?? SIGNAL_STRENGTH[c.signal];
}

/** Basic checks; returns the problems found, empty when the choice is usable. */
export function checkChoice(c: Partial<Choice>): string[] {
  const out: string[] = [];
  if (!c.at || Number.isNaN(Date.parse(c.at))) out.push("at must be an ISO time");
  if (!c.dimension || !(DIMENSIONS as readonly string[]).includes(c.dimension)) out.push("unknown dimension");
  if (!c.signal || !(SIGNALS as readonly string[]).includes(c.signal)) out.push("unknown signal");
  if (!Array.isArray(c.offered)) out.push("offered must be a list");
  else if (c.kept != null && !c.offered.some((o) => o.id === c.kept)) out.push("kept is not among offered");
  if (c.kept === undefined) out.push("kept must be an id or null");
  if (c.span !== undefined) {
    const sp = c.span;
    if (!sp || typeof sp.of !== "string" || !sp.of) out.push("span needs the option it belongs to");
    else if (![sp.start, sp.end, sp.ticksPerBeat].every((x) => typeof x === "number" && Number.isFinite(x))) out.push("span start, end and ticksPerBeat must be numbers");
    else if (!(sp.end > sp.start)) out.push("span must end after it starts");
    else if (!(sp.ticksPerBeat > 0)) out.push("span ticksPerBeat must be positive");
  }
  return out;
}

// ─── Adapters: how each suite piece speaks this record ─────────────────────

/** ProgGenie: one transition emphasized ("this change sounds good") or cut. */
export function fromProgGenieTransition(
  from: string, to: string, liked: boolean, context: ChoiceContext = {}, at: string = nowIso(),
): Choice {
  const id = `${from} → ${to}`;
  return { at, app: "proggenie", dimension: "chord", context, offered: [{ id }], kept: liked ? id : null, signal: liked ? "like" : "cut" };
}

/** ProgGenie: a whole progression rated like or meh. */
export function fromProgGenieRating(
  numerals: string[], liked: boolean, context: ChoiceContext = {}, at: string = nowIso(),
): Choice {
  const id = numerals.join(" ");
  return { at, app: "proggenie", dimension: "progression", context, offered: [{ id }], kept: liked ? id : null, signal: liked ? "like" : "cut" };
}

/** Consort (or any offer-versions page): one version picked from several. */
export function fromVersionPick(
  app: App, dimension: Dimension, versions: ChoiceOption[], picked: string | null,
  context: ChoiceContext = {}, at: string = nowIso(),
): Choice {
  return { at, app, dimension, context, offered: versions, kept: picked, signal: "pick" };
}

/**
 * A mark on part of one option: "keep this bit" (a like) or "not this bit" (a
 * cut). `label` names the stretch as the musicker saw it ("bars 3–4"); the
 * option's id is the option and the label together. `traits` are the
 * stretch's own, `rest` the rest of the option's.
 */
export function fromSpanMark(
  app: App, dimension: Dimension, of: string,
  span: { start: number; end: number; ticksPerBeat: number; label?: string },
  keep: boolean,
  opts: { traits?: Record<string, number>; rest?: Record<string, number>; context?: ChoiceContext; at?: string } = {},
): Choice {
  const id = `${of}, ${span.label ?? `ticks ${span.start}–${span.end}`}`;
  const option = versionOption(id, opts.traits);
  const rest = opts.rest ? versionOption(id, opts.rest).traits : undefined;
  return {
    at: opts.at ?? nowIso(), app, dimension, context: opts.context ?? {},
    offered: [option], kept: keep ? id : null, signal: keep ? "like" : "cut",
    span: { of, start: span.start, end: span.end, ticksPerBeat: span.ticksPerBeat, ...(rest ? { rest } : {}) },
  };
}

/**
 * A version from an engine that offers several (harmonize's chords, Consort's
 * melodies, voicings and counterpoint) as an option: its id names it, and its
 * feature totals, the numbers the engine's own taste learns from, become its
 * traits, so a learner can generalize past this one batch. Only finite numbers
 * are kept.
 */
export function versionOption(id: string, features?: Record<string, number>): ChoiceOption {
  const traits: Record<string, number> = {};
  for (const [k, v] of Object.entries(features ?? {})) if (typeof v === "number" && Number.isFinite(v)) traits[k] = v;
  return Object.keys(traits).length ? { id, traits } : { id };
}

/**
 * Tap-to-play: what happened to one chord from the memory. `heldBeats` is how
 * long it sounded before the next tap. A chord that came back after being
 * left reads as a return; one that lasted under `skipBeats` reads as a skip.
 */
export function fromTap(
  memory: ChoiceOption[], played: string, heldBeats: number,
  opts: { returned?: boolean; skipBeats?: number; context?: ChoiceContext; at?: string; app?: App } = {},
): Choice {
  const skipBeats = opts.skipBeats ?? 1;
  const signal: Signal = opts.returned ? "return" : heldBeats < skipBeats ? "skip" : "hold";
  // A longer hold counts a little more, up to twice the base, over two bars of 4.
  const base = SIGNAL_STRENGTH[signal];
  const strength = signal === "hold" ? base * Math.min(2, 1 + heldBeats / 8) : undefined;
  return {
    at: opts.at ?? nowIso(), app: opts.app ?? "gloriarp", dimension: "chord",
    context: opts.context ?? {}, offered: memory,
    kept: signal === "skip" ? null : played, signal,
    ...(strength !== undefined ? { strength } : {}),
  };
}

/**
 * A steering slider. `position` runs from -1 to 1 between its two ends
 * (`toward[0]` at -1, `toward[1]` at 1), e.g. ["held", "busy"].
 */
export function fromSlider(
  app: App, dimension: Dimension, toward: [string, string], position: number,
  opts: { pinned?: boolean; context?: ChoiceContext; at?: string } = {},
): Choice {
  const p = Math.max(-1, Math.min(1, position));
  const kept = p >= 0 ? toward[1] : toward[0];
  return {
    at: opts.at ?? nowIso(), app, dimension, context: opts.context ?? {},
    offered: [{ id: toward[0] }, { id: toward[1] }], kept, signal: "slider",
    strength: SIGNAL_STRENGTH.slider * Math.abs(p), ...(opts.pinned ? { pinned: true } : {}),
  };
}

/**
 * A library item the musicker saved. Deliberately weak: a library holds what
 * one keeps, not only what one enjoys. Its tags and facets become context so
 * the model can tell kinds of material apart rather than average them.
 */
export function fromLibraryItem(item: LibraryItem, dimension: Dimension = "progression"): Choice {
  const facets = (item.facets ?? {}) as Record<string, unknown>;
  const tags = [...(item.tags ?? []), ...["mode", "style", "role"].map((k) => facets[k]).filter((v): v is string => typeof v === "string")];
  const id = item.title || item.id;
  return {
    at: item.savedAt, app: item.app, dimension,
    context: { ...(tags.length ? { tags } : {}), ...(typeof facets.meter === "string" ? { meter: facets.meter } : {}) },
    offered: [{ id }], kept: id, signal: "saved",
  };
}

// ─── Learning from it: a profile for the context at hand ───────────────────

export interface ProfileOptions {
  /** Days for a choice's weight to halve. Default 30. Pinned sliders never fade. */
  halfLifeDays?: number;
  /**
   * How many later choices on the same dimension it takes to halve an
   * unpinned slider's pull. Default 12.
   */
  sliderFadeAfter?: number;
  /** The time to measure age from. Default now. */
  now?: Date;
}

/**
 * How close two contexts are, 0 to 1. Only fields both have are compared;
 * with nothing to compare the answer is 0.5 (neither close nor far). The same
 * idea counts most, then mood and passage, then key, sound and where in the phrase.
 */
export function contextSimilarity(a: ChoiceContext, b: ChoiceContext): number {
  let num = 0;
  let den = 0;
  const add = (w: number, s: number): void => { num += w * s; den += w; };
  if (a.idea && b.idea) add(3, a.idea === b.idea ? 1 : 0);
  if (a.mood && b.mood) add(1.5, a.mood === b.mood ? 1 : 0);
  if (a.section && b.section) add(1.5, a.section === b.section ? 1 : 0);
  if (a.sound && b.sound) add(1, a.sound === b.sound ? 1 : 0);
  if (a.key && b.key) add(1, a.key.tonic === b.key.tonic && a.key.mode === b.key.mode ? 1 : a.key.mode === b.key.mode ? 0.4 : 0.2);
  if (a.meter && b.meter) add(0.5, a.meter === b.meter ? 1 : 0);
  if (a.phrase != null && b.phrase != null) add(1, 1 - Math.min(1, Math.abs(a.phrase - b.phrase) * 2));
  if (a.register && b.register) {
    const mid = (r: { low: number; high: number }): number => (r.low + r.high) / 2;
    add(0.5, 1 - Math.min(1, Math.abs(mid(a.register) - mid(b.register)) / 24));
  }
  if (a.density != null && b.density != null) add(0.5, 1 - Math.min(1, Math.abs(a.density - b.density) / 4));
  if (a.breath != null && b.breath != null) add(1, a.breath === b.breath ? 1 : 0);
  if (a.tags?.length && b.tags?.length) {
    const sa = new Set(a.tags);
    const shared = b.tags.filter((t) => sa.has(t)).length;
    add(0.5, shared / new Set([...a.tags, ...b.tags]).size);
  }
  return den ? num / den : 0.5;
}

export interface OptionScore {
  id: string;
  /** Weighted sum of keeps minus refusals. Higher means more wanted here. */
  score: number;
  /** How much evidence went into it (sum of absolute weights). */
  evidence: number;
}

/**
 * What the record says is wanted for one dimension, in this context. Each past
 * choice counts its signal strength × how close its context is × how recent
 * it is. A kept option gains; when nothing was kept (a skip, a cut, a refusal),
 * every option offered loses a share.
 */
export function profile(
  choices: readonly Choice[], dimension: Dimension, here: ChoiceContext = {}, opts: ProfileOptions = {},
): OptionScore[] {
  const now = (opts.now ?? new Date()).getTime();
  const halfLife = (opts.halfLifeDays ?? 30) * 86_400_000;
  const fadeAfter = opts.sliderFadeAfter ?? 12;
  const relevant = choices.filter((c) => c.dimension === dimension)
    .slice().sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const scores = new Map<string, OptionScore>();
  const bump = (id: string, w: number): void => {
    const s = scores.get(id) ?? { id, score: 0, evidence: 0 };
    s.score += w;
    s.evidence += Math.abs(w);
    scores.set(id, s);
  };
  relevant.forEach((c, i) => {
    const age = Math.max(0, now - Date.parse(c.at));
    let w = choiceStrength(c) * contextSimilarity(c.context, here);
    if (c.signal === "slider") {
      // Steering gives way to playing, unless pinned.
      if (!c.pinned) w *= Math.pow(0.5, (relevant.length - 1 - i) / fadeAfter);
    } else {
      w *= Math.pow(0.5, age / halfLife);
    }
    if (c.kept != null) {
      bump(c.kept, w);
    } else if (c.offered.length) {
      const share = -Math.abs(w) / c.offered.length;
      for (const o of c.offered) bump(o.id, share);
    }
  });
  return [...scores.values()].sort((x, y) => y.score - x.score);
}

/**
 * Across takes of one idea: which options keep being chosen (stable) and
 * which change from take to take (free). Stable options are what the idea is;
 * free ones are where the model may wander. Needs `context.take` on choices.
 */
export function stability(
  choices: readonly Choice[], dimension: Dimension, idea: string,
): { stable: string[]; free: string[]; takes: number } {
  const byTake = new Map<string, Set<string>>();
  for (const c of choices) {
    if (c.dimension !== dimension || c.context.idea !== idea || !c.context.take || c.kept == null) continue;
    if (choiceStrength(c) <= 0) continue;
    const set = byTake.get(c.context.take) ?? new Set<string>();
    set.add(c.kept);
    byTake.set(c.context.take, set);
  }
  const takes = byTake.size;
  const count = new Map<string, number>();
  for (const set of byTake.values()) for (const id of set) count.set(id, (count.get(id) ?? 0) + 1);
  const stable: string[] = [];
  const free: string[] = [];
  for (const [id, n] of count) (takes >= 2 && n === takes ? stable : free).push(id);
  return { stable: stable.sort(), free: free.sort(), takes };
}

// ─── As a suite library item ───────────────────────────────────────────────

export interface WrapChoiceLogOptions {
  name: string;
  app: App;
  id?: string;
  savedAt?: string;
}

/** A choice log as a library item (kind `choice-log`), kept local. */
export function wrapChoiceLog(log: ChoiceLog, opts: WrapChoiceLogOptions): LibraryItem {
  const dims = [...new Set(log.choices.map((c) => c.dimension))].sort();
  const apps = [...new Set(log.choices.map((c) => c.app))].sort();
  return {
    envelope: "enkerli-library-item",
    envelopeVersion: 1,
    id: opts.id ?? newId(),
    kind: "choice-log",
    format: CHOICE_LOG_FORMAT,
    formatVersion: CHOICE_LOG_V,
    title: opts.name.trim() || "Choices",
    app: opts.app,
    savedAt: opts.savedAt ?? nowIso(),
    provenance: { license: "NOASSERTION", generator: { app: opts.app } },
    facets: {
      ...(log.idea ? { idea: log.idea } : {}),
      dimensions: dims.join(","),
      apps: apps.join(","),
      choices: log.choices.length,
      localOnly: true,
    },
    tags: ["choices", "local-only", ...dims],
    payload: log as unknown as Record<string, unknown>,
  };
}

/** The log inside a `choice-log` item, or null when it isn't one. */
export function unwrapChoiceLog(item: LibraryItem): ChoiceLog | null {
  if (item.kind !== "choice-log" || item.format !== CHOICE_LOG_FORMAT) return null;
  const p = item.payload as Partial<ChoiceLog> | undefined;
  if (!p || !Array.isArray(p.choices)) return null;
  return { format: CHOICE_LOG_FORMAT, v: CHOICE_LOG_V, ...(p.idea ? { idea: p.idea } : {}), choices: p.choices };
}
