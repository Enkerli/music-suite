/**
 * tapChords.js — tap to play, ProgGenie's side (docs/SMALL_LOCAL_MODEL.md,
 * "Playflows: where chords are chosen").
 *
 * The suite map gives each piece one question: ProgGenie says what the
 * harmony is, GloriArp says how a part moves through it. So choosing chords
 * by tapping lives here. ProgGenie offers eight chords that could come next,
 * the musicker taps one, it sounds on the chord channel (GloriArp follows
 * it there), and the pads refill with what could follow *that* chord.
 *
 * This module is the pure part, with no React and no MIDI:
 *
 *   padsFor()          the eight chords on offer after a given chord
 *   tapDurations()     how long each tap was held, in beats (half-bar steps)
 *   leadsheetFromTaps() the taps as bar notation, ready for the leadsheet
 *   choicesFromTaps()  the taps as choice records for the learner
 *   choiceLogItem()    those choices as a local-only library item
 *
 * Each tap remembers what was on offer when it was made, so a choice record
 * says "picked V7 over these seven", which is what the model learns from.
 */
import { nextChordSuggestions, realizeLabel, voiceChord, multiplierFor } from "@enkerli/proggen";
import { fromVersionPick, emptyLog, wrapChoiceLog } from "@enkerli/learner";

/** How many chords are on offer at once (GloriArp's tap to play has eight too). */
export const PADS = 8;

/** Taps are held in half-bar steps: 2 beats is the shortest, 8 the longest. */
export const STEP_BEATS = 2;
export const MAX_BEATS = 8;
/** The last tap has no next tap to end it; it gets a bar. */
export const LAST_BEATS = 4;

/** The bass under a chord: its root in the octave from C2 (MIDI 36), as the generator voices it. */
const bassFor = (rootPc) => 36 + (((rootPc % 12) + 12) % 12);

/** A label as a pad: { id, label, symbol, notes, bass }, or null when the label can't be realized. */
function padFromLabel(label, key, notes) {
  const ch = realizeLabel(label, key);
  if (!ch) return null;
  return {
    id: label,
    label,
    symbol: ch.symbol,
    notes: notes ?? voiceChord(ch.pcs, ch.rootPc, "close"),
    bass: bassFor(ch.rootPc),
  };
}

/**
 * The chords on offer after `last` (a pad or tap, or null at the start).
 *
 * After a chord: the corpus's continuations, voice-led from it, reordered by
 * the musicker's taste profile (the same curation ledger the generator
 * uses), then topped up with common openers if the corpus offers fewer than
 * eight. At the start: the openers.
 *
 * `table` is the transition table for the key's mode (table[mode]).
 */
export function padsFor({ table, key, last = null, curation = null, openers = [], count = PADS }) {
  const out = [];
  const seen = new Set();
  const push = (pad) => {
    if (!pad || seen.has(pad.id) || out.length >= count) return;
    seen.add(pad.id);
    out.push(pad);
  };
  if (last && last.label) {
    const suggestions = nextChordSuggestions(table, key, last.label, last.notes, { fallback: openers, max: 16 });
    const taste = (s) => (curation ? multiplierFor(curation, last.label, s.label) : 1);
    const ranked = suggestions
      .map((s, i) => ({ s, i, w: (s.fromCorpus ? s.weight : 1) * taste(s) }))
      // Taste reorders the corpus's order, it doesn't replace it: ties keep the corpus's rank.
      .sort((a, b) => b.w - a.w || a.i - b.i);
    for (const { s } of ranked) {
      const pad = padFromLabel(s.label, key, s.notes);
      push(pad);
    }
  }
  for (const label of openers) {
    if (last && label === last.label) continue;
    push(padFromLabel(label, key));
  }
  return out;
}

/**
 * How long each tap sounded, in beats: the time to the next tap at `bpm`,
 * rounded to half bars, between 2 and 8 beats. The last tap gets a bar.
 * `taps` are { at } in milliseconds.
 */
export function tapDurations(taps, bpm) {
  const msPerBeat = 60000 / (bpm > 0 ? bpm : 120);
  return taps.map((t, i) => {
    const next = taps[i + 1];
    if (!next) return LAST_BEATS;
    const beats = (next.at - t.at) / msPerBeat;
    const steps = Math.round(beats / STEP_BEATS);
    return Math.min(MAX_BEATS, Math.max(STEP_BEATS, steps * STEP_BEATS));
  });
}

/**
 * The taps as bar notation ("IIm7 V7 | Imaj7 | %"), with labels (degrees),
 * so the leadsheet reads them in its key. Rests (taps with no label) let the
 * chord before them carry on; rests before any chord are dropped.
 *
 * Bars are four beats in two halves. A bar whose halves hold the same chord
 * is written once; a bar that repeats the bar before it as one chord is "%".
 */
export function leadsheetFromTaps(taps, durations) {
  const halves = [];
  let current = null;
  taps.forEach((t, i) => {
    if (t.label) current = t.label;
    if (!current) return; // a rest before the first chord
    const n = Math.max(1, Math.round((durations[i] ?? LAST_BEATS) / STEP_BEATS));
    for (let k = 0; k < n; k++) halves.push(current);
  });
  if (!halves.length) return "";
  if (halves.length % 2) halves.push(halves[halves.length - 1]);
  const bars = [];
  let prevSingle = null;
  for (let i = 0; i < halves.length; i += 2) {
    const [a, b] = [halves[i], halves[i + 1]];
    if (a === b) {
      bars.push(prevSingle === a ? "%" : a);
      prevSingle = a;
    } else {
      bars.push(`${a} ${b}`);
      prevSingle = null;
    }
  }
  return bars.join(" | ");
}

/**
 * The taps as choice records: each one a pick among the pads on offer when
 * it was made (a rest is a pick of none). Context: the key, where in the
 * run it came (0 to 1), the idea and take, and a "tap to play" tag.
 *
 * `taps` are { label, offered: [label…], at }; `ctx` is
 * { tonicPc, mode, idea?, take?, section?, sound? }.
 */
export function choicesFromTaps(taps, ctx = {}) {
  const n = taps.length;
  return taps.map((t, i) => {
    const context = {
      ...(Number.isFinite(ctx.tonicPc) ? { key: { tonic: ctx.tonicPc, mode: ctx.mode ?? "major" } } : {}),
      phrase: n > 1 ? Math.round((i / (n - 1)) * 1000) / 1000 : 0,
      tags: ["tap to play"],
      ...(ctx.idea ? { idea: ctx.idea } : {}),
      ...(ctx.take ? { take: ctx.take } : {}),
      ...(ctx.section ? { section: ctx.section } : {}),
      ...(ctx.sound ? { sound: ctx.sound } : {}),
    };
    const offered = (t.offered ?? []).map((id) => ({ id }));
    const at = new Date(t.at > 1e12 ? t.at : Date.now()).toISOString();
    return fromVersionPick("proggenie", "chord", offered, t.label ?? null, context, at);
  });
}

/** The choices as a library item (kind "choice-log", local only). */
export function choiceLogItem(choices, { idea = "", take = 1 } = {}) {
  const log = { ...emptyLog(idea || undefined), choices };
  return wrapChoiceLog(log, { name: `${idea || "Tapped chords"}, take ${take}`, app: "proggenie" });
}
