/**
 * MusicXML in Consort: lead sheets in (Synthesizer V, MuseScore, OpenEWLD), and
 * the chosen arrangement or the melody with its chords out, as scores
 * (packages/musicxml). Pure functions, so the page and the tests share them.
 *
 * A sheet opened from a file keeps its chords where the file puts them, its
 * time signature and its pickup. Its bars are also shown as text in step 1;
 * once that text is edited, the chords are spread evenly in each bar again
 * (as anything typed there is), still in the file's metre and after its pickup.
 */
import { inflateRaw, isZip, readLeadsheet, unzipMxl, writeScore } from "@enkerli/musicxml";
import { framesFromChordTimes, framesFromLeadsheet } from "@enkerli/arrange";

/** What the file pickers offer. */
export const MUSICXML_ACCEPT = ".musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml";
export const MUSICXML_PATTERNS = "*.musicxml;*.xml;*.mxl";
export const isMusicXmlName = (name) => /\.(musicxml|mxl|xml)$/i.test(name ?? "");

/** The score's text, from a .mxl (zipped) or a .musicxml / .xml file (UTF-8 or UTF-16). */
export function musicXmlText(bytes) {
  if (isZip(bytes)) return unzipMxl(bytes, inflateRaw);
  const le = bytes[0] === 0xff && bytes[1] === 0xfe, be = bytes[0] === 0xfe && bytes[1] === 0xff;
  return new TextDecoder(le ? "utf-16le" : be ? "utf-16be" : "utf-8").decode(bytes);
}

/** Ticks in a bar of this time signature (ticks per quarter note). */
export const barTicksOf = (time, tpb) => Math.round((time.beats * 4 * tpb) / time.beatType);

/** Major-key tonics by fifths, as the page names them (flats, like its key menu). */
const MAJOR_PC = (fifths) => (((fifths * 7) % 12) + 12) % 12;
/** The tonic's pitch class (0-11) of a key signature. */
export const tonicPcOf = ({ fifths, mode }) => (MAJOR_PC(fifths) + (mode === "minor" ? 9 : 0)) % 12;
/** A key signature for a tonic and mode: flats from D♭ / B♭ minor down, as the page spells them. */
export function fifthsOf(pc, mode) {
  const major = mode === "minor" ? (pc + 3) % 12 : pc;
  return [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5][major];
}

/**
 * A sheet from a file's bytes: what Consort keeps of a lead sheet.
 * { title, composer?, key, time, tempo?, pickup (ticks, 0 if none), measures, endTick,
 *   harmonies, notes, warnings, bars (the chords as step 1's text) }
 */
export function readSheet(bytes, { ticksPerBeat = 480 } = {}) {
  return sheetOf(readLeadsheet(musicXmlText(bytes), { ticksPerBeat }));
}

/** A sheet from a lead sheet as the readers give it (MusicXML's, or an ABC tune's). */
export function sheetOf(ls) {
  const last = ls.measures[ls.measures.length - 1];
  const endTick = Math.max(last ? last.startTick + last.lengthTicks : 0, ...ls.notes.map((n) => n.startTick + n.durationTicks));
  const sheet = {
    title: ls.title,
    ...(ls.composer && !/^unknown$/i.test(ls.composer.trim()) && { composer: ls.composer.trim() }),
    key: ls.key, time: ls.time,
    ...(ls.tempo && { tempo: ls.tempo }),
    pickup: ls.pickup && ls.measures.length ? ls.measures[0].lengthTicks : 0,
    measures: ls.measures.map((m) => ({ startTick: m.startTick, lengthTicks: m.lengthTicks })),
    endTick,
    harmonies: ls.harmonies,
    notes: ls.notes.map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks })),
    warnings: [...ls.warnings],
  };
  const frames = exactFrames(sheet);
  sheet.bars = frames ? barsText(frames, sheet) : "";
  return sheet;
}

/** The sheet's chords where the file puts them; null when it has none the page can read. */
export function exactFrames(sheet) {
  if (!sheet.harmonies.some((h) => h.symbol)) return null;
  try { return framesFromChordTimes(sheet.harmonies, sheet.endTick); } catch { return null; }
}

/** The chords as bars of text, from the first full bar: the chord sounding as each bar starts, then each change in it. */
export function barsText(frames, sheet) {
  const bars = sheet.measures.slice(sheet.pickup ? 1 : 0).map((m) => {
    const end = m.startTick + m.lengthTicks;
    const out = [];
    for (const f of frames) {
      if (f.end <= m.startTick || f.start >= end) continue;
      if (out[out.length - 1] !== f.chord.symbol) out.push(f.chord.symbol);
    }
    return out.join(" ");
  }).filter(Boolean);
  return bars.join(" | ");
}

/**
 * Step 1's chords as frames. With a sheet: where the file puts them while the
 * text is the sheet's own; else the text's bars in the sheet's metre, after its pickup.
 */
export function framesFor(text, { sheet, ticksPerBeat, tonic, mode }) {
  if (sheet && text === sheet.bars) {
    const fr = exactFrames(sheet);
    if (fr) return fr;
  }
  const time = sheet?.time ?? { beats: 4, beatType: 4 };
  const fr = framesFromLeadsheet(text, { ticksPerBeat: (ticksPerBeat * 4) / time.beatType, beatsPerBar: time.beats, tonic, mode });
  const lead = sheet?.pickup ?? 0;
  if (!lead) return fr;
  return fr.map((f, i) => ({ ...f, start: i ? f.start + lead : 0, end: f.end + lead }));
}

/** Where a clip's bars are: its bar length, and how far its first note sits into a bar (a pickup's lead-in). */
export function clipBars(sheet, tpb) {
  if (!sheet) return { barTicks: 4 * tpb, lead: 0 };
  const barTicks = barTicksOf(sheet.time, tpb);
  return { barTicks, lead: sheet.pickup ? Math.max(0, barTicks - sheet.pickup) : 0 };
}

// ── Out ──

/** How each section's parts are written: a clef, a General MIDI program (1-128), a short name (as `msuite arrange --musicxml`). */
export const SCORE_LOOK = {
  "sax-soli": {
    alto1: { clef: "treble", program: 66, abbr: "A1" }, alto2: { clef: "treble", program: 66, abbr: "A2" },
    tenor1: { clef: "treble", program: 67, abbr: "T1" }, tenor2: { clef: "treble", program: 67, abbr: "T2" },
    bari: { clef: "treble", program: 68, abbr: "Bari" },
  },
  barbershop: {
    tenor: { clef: "treble-8vb", program: 54, abbr: "T" }, lead: { clef: "treble-8vb", program: 54, abbr: "L" },
    bari: { clef: "bass", program: 54, abbr: "Bari" }, bass: { clef: "bass", program: 54, abbr: "B" },
  },
  satb: {
    soprano: { clef: "treble", program: 53, abbr: "S" }, alto: { clef: "treble", program: 53, abbr: "A" },
    tenor: { clef: "treble-8vb", program: 53, abbr: "T" }, bass: { clef: "bass", program: 53, abbr: "B" },
  },
};

/**
 * What every score from the page shares: title, key, time, bars, tempo, chord symbols.
 * `exact`: the chords are the sheet's own (step 1's text unedited), so its symbols go out as written.
 */
function frame({ sheet, frames, exact, tonicPc, mode, bpm, ticksPerBeat, subtitle }) {
  const time = sheet?.time ?? { beats: 4, beatType: 4 };
  const fifths = sheet && tonicPcOf(sheet.key) === tonicPc && sheet.key.mode === mode ? sheet.key.fifths : fifthsOf(tonicPc, mode);
  let measures;
  if (sheet && exact) measures = sheet.measures;
  else if (sheet?.pickup) {
    // the pickup, then whole bars to the end of the chords
    const bar = barTicksOf(time, ticksPerBeat);
    const end = Math.max(frames[frames.length - 1]?.end ?? 0, sheet.pickup + bar);
    measures = [{ startTick: 0, lengthTicks: sheet.pickup }];
    for (let t = sheet.pickup; t < end; t += bar) measures.push({ startTick: t, lengthTicks: bar });
  }
  return {
    title: sheet?.title || "Consort",
    ...(subtitle && { subtitle }),
    ...(sheet?.composer && { composer: sheet.composer }),
    arranger: "Consort",
    ticksPerBeat,
    key: { fifths, mode },
    time,
    ...(measures && { measures }),
    ...(bpm > 0 && { tempo: bpm }),
    harmonies: sheet && exact ? sheet.harmonies : frames.map((f) => ({ tick: f.start, symbol: f.chord.symbol })),
  };
}

/** A note's lyric as a score shows it: a word or syllable; not SynthV's phonemes (".iy d") or its "-" (hold) and "+" (word goes on). */
export const scoreLyric = (lyric) => (typeof lyric === "string" && lyric.trim() && !/^[.+-]/.test(lyric.trim()) ? lyric.trim() : undefined);
const clean = (notes) => notes.map((n) => {
  const lyric = scoreLyric(n.lyric);
  return { pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, ...(lyric && { lyric }) };
});

/**
 * An arrangement as a score: a part per voice (transposing instruments in
 * their written keys), the chord symbols over the top staff.
 * opts: { result, sectionId, sheet, frames, exact, tonicPc, mode, bpm, ticksPerBeat, subtitle }
 */
export function arrangementScore(opts) {
  const look = SCORE_LOOK[opts.sectionId] ?? {};
  const parts = opts.result.parts.map((p) => {
    const l = look[p.part.id];
    return {
      id: p.part.id, name: p.part.name, transposition: p.part.transposition ?? 0,
      ...(l && { clef: l.clef, midiProgram: l.program, abbreviation: l.abbr }),
      notes: clean(p.notes),
    };
  });
  // The chord symbols over the top staff, where a score has them and where readers look first
  // (the lead is not always on top: a barbershop tenor sings over it).
  return writeScore({ ...frame(opts), ...(parts[0] && { harmonyPart: parts[0].id }), parts });
}

/** The melody and its chords: a lead sheet. opts: { notes, sheet, frames, exact, tonicPc, mode, bpm, ticksPerBeat, subtitle } */
export function leadsheetScore(opts) {
  const parts = [{ id: "melody", name: "Melody", transposition: 0, notes: clean(opts.notes) }];
  return writeScore({ ...frame(opts), parts });
}
