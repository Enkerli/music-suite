/**
 * The Take Player's chord lane: which chords a take holds, and when.
 *
 * Nothing new is invented here. Names come from the suite's own theory core (@enkerli/theory): chord
 * markers are read with parseChordSymbol, chords in notes are found with detectChord (the detection
 * MIDIcurator, the Learner and Consort use) and shown in the suite's stored spelling
 * (canonicalChordSymbol). The chord channel is the suite's (docs/SUITE_MAP.md §4): 16 by default, or 1.
 *
 * Where a take's chords come from, first found wins:
 *   1. "file":    chord markers in the MIDI file (GloriArp takes, ProgGenie and MIDIcurator exports,
 *                 the small local model's answers). Markers that aren't chords, such as Vane's
 *                 "Vane take: …", are left out.
 *   2. "channel": notes on the chord channel, when the take also has notes elsewhere: a new chord
 *                 wherever new chord notes start, named from what sounds there (as the Learner does).
 *   3. "notes":   the take's own notes, when they hold chords (an Exquis take, comping): a new chord
 *                 wherever the notes sounding together change, named the same way. Legato overlaps and
 *                 quick strums are not chords of their own.
 * A single line (a wind take) holds no chords, and the lane says so rather than guessing a harmony.
 *
 * Pure: plain notes and markers in, spans in seconds out. docs/excerpts/chords.js is this module
 * bundled with the theory core, for player.js (tools/player-kit/chords-bundle.mjs makes it).
 */
import { canonicalChordSymbol, detectChord, isNoChord, parseChordSymbol, prettyChordText } from "@enkerli/theory";

/** Notes starting this close together (seconds) count as one onset: about a 32nd note at 120 BPM. */
const TOGETHER = 0.04;
/** A note held over an onset counts only if it goes on this long after it (seconds): legato isn't harmony. */
const HELD = 0.08;
/** A chord shorter than this (seconds) is a strum or a passing overlap: it joins the chord after it. */
const SHORTEST = 0.12;

/** A marker's text as a chord name, or null when it isn't one ("Vane take: …", "Verse"). */
export function chordFromMarker(text) {
  const s = String(text || "").trim();
  if (!s || s.length > 24) return null;
  if (isNoChord(s)) return "NC";
  const p = parseChordSymbol(s);
  return p && p.qualityKey ? prettyChordText(s) : null;
}

/** A chord name for MIDI pitches sounding together, or null (one pitch class, or no chord known). */
export function chordOf(pitches) {
  const m = pitches.length >= 2 ? detectChord(pitches) : null;
  return m ? canonicalChordSymbol(m.symbol) : null;
}

/**
 * Chords from notes: a new span wherever new notes start and the chord they make changes.
 * `notes` are [{ t, end, n }] in seconds. Returns [{ t, end, name }].
 */
export function chordsFromNotes(notes, end) {
  const ns = [...notes].sort((a, b) => a.t - b.t);
  const onsets = [];
  for (const n of ns) if (!onsets.length || n.t - onsets[onsets.length - 1] > TOGETHER) onsets.push(n.t);
  const raw = [];
  for (const t of onsets) {
    // Sounding here: started at this onset, or held over from before and going on for a while yet.
    const here = ns.filter((n) => (n.t >= t - 1e-9 && n.t <= t + TOGETHER) || (n.t < t && n.end > t + HELD));
    const name = chordOf(here.map((n) => n.n));
    // Where these notes stop sounding: the chord ends there, or at the next onset, whichever comes first.
    const until = here.length ? Math.max(...here.map((n) => n.end)) : t;
    raw.push({ t, until, name });
  }
  const spans = [];
  raw.forEach((r, i) => {
    if (!r.name) return;
    // A strum's first note makes no chord alone: the chord starts with it all the same.
    const before = raw[i - 1], start = before && !before.name && r.t - before.t < SHORTEST && before.until > r.t ? before.t : r.t;
    // The next onset that makes a chord of its own (a lone note over a held chord doesn't cut it).
    const after = raw.slice(i + 1).find((x) => x.name), next = after ? after.t : end;
    spans.push({ t: start, made: r.t, end: Math.min(next, Math.max(r.until, r.t + 0.01)), name: r.name });
  });
  return tidy(spans);
}

/** Short chords join the one after them (a strum building up); the same chord twice in a row is one. */
function tidy(spans) {
  const out = spans.slice();
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    // (how long it lasted counts from the onset that made it, not from a strum's first note)
    if (a.end - (a.made ?? a.t) < SHORTEST && b.t - a.end < TOGETHER * 2) { out[i + 1] = { ...b, t: a.t }; out.splice(i, 1); i--; }
  }
  const merged = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && last.name === s.name && s.t - last.end < 0.25) last.end = Math.max(last.end, s.end);
    else merged.push({ t: s.t, end: s.end, name: s.name });
  }
  return merged;
}

/** Chords from markers: each runs to the next chord marker, the last to the end of the take. */
export function chordsFromMarkers(markers, end) {
  const named = markers.map((m) => ({ t: m.t, name: chordFromMarker(m.text) })).filter((m) => m.name).sort((a, b) => a.t - b.t);
  const spans = named.map((m, i) => ({ t: m.t, end: i + 1 < named.length ? named[i + 1].t : end, name: m.name }));
  return tidy(spans.filter((s) => s.end > s.t)).filter((s) => s.name !== "NC");
}

/**
 * The chord lane of a take. `take` is { notes: [{ t, end, n, ch }], markers: [{ t, text }], end },
 * channels 0–15 as in the MIDI bytes; `chordChannel` is 1–16, or 0 for none.
 * Returns { from: "file" | "channel" | "notes" | "none", spans: [{ t, end, name }], single }.
 * `single` is true when the take is one line at a time (nothing to read chords from).
 */
export function chordLane(take, { chordChannel = 16 } = {}) {
  const notes = take.notes || [], end = Math.max(take.end || 0, ...notes.map((n) => n.end), 0);
  const fromFile = chordsFromMarkers(take.markers || [], end);
  if (fromFile.length) return { from: "file", spans: fromFile, single: false };
  const ch = chordChannel - 1;
  const onChannel = chordChannel ? notes.filter((n) => n.ch === ch) : [];
  const others = onChannel.length ? notes.filter((n) => n.ch !== ch) : notes;
  if (onChannel.length && others.length) {
    const spans = chordsFromNotes(onChannel, end);
    if (spans.length) return { from: "channel", spans, single: false };
  }
  const spans = chordsFromNotes(others, end);
  if (spans.length) return { from: "notes", spans, single: false };
  return { from: "none", spans: [], single: isSingleLine(others) };
}

/** True when no two notes sound together for long: a melody, a wind take, a bass line. */
export function isSingleLine(notes) {
  const ns = [...notes].sort((a, b) => a.t - b.t);
  for (let i = 0; i < ns.length; i++)
    for (let j = i + 1; j < ns.length && ns[j].t < ns[i].end; j++)
      if (Math.min(ns[i].end, ns[j].end) - ns[j].t > HELD) return false;
  return true;
}

/** The span sounding at time t, or null. */
export function chordAt(spans, t) {
  for (const s of spans) if (t >= s.t && t < s.end) return s;
  return null;
}

/** Where the chords came from, in a few words, for the lane's heading. */
export function describeSource(lane, chordChannel = 16) {
  if (lane.from === "file") return "Chords written in the file";
  if (lane.from === "channel") return `Chords played on the chord channel (${chordChannel})`;
  if (lane.from === "notes") return "Chords read from the notes";
  return lane.single ? "No chords: the take is a single line" : "No chords found in the notes";
}
