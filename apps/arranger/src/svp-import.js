/**
 * A SynthV Studio project (.svp) as a line for Consort (docs/CONSORT_SVP.md): a track's notes,
 * read with @enkerli/midi's readSvp, put on a beat by @enkerli/arrange's quantizeLine (a converted
 * take has none: SynthV writes it at 120 bpm), each note keeping the singer's tuning (`detune`,
 * cents), its lyric and where it was sung (`sung`, ticks on the same grid).
 */
import { readSvp } from "@enkerli/midi";
import { quantizeLine } from "@enkerli/arrange";

export const SVP_ACCEPT = ".svp";
export const isSvpName = (name) => /\.svp$/i.test(name ?? "");

/** The project's tracks that have notes: [{ index, name, count }], and the read project. */
export function svpLines(bytes) {
  const project = readSvp(bytes);
  const tracks = project.tracks.map((t, index) => ({ index, name: t.name, count: t.notes.length })).filter((t) => t.count > 0);
  return { project, tracks };
}

/**
 * One track as a melody: notes { pitch, startTick, durationTicks, velocity, detune, lyric, phonemes?, sung },
 * the beat found (fit), and a sentence saying how well it fits.
 */
export function svpLine(project, trackIndex, { grid = "sixteenths", beatsPerBar = 4, ticksPerBeat = 480 } = {}) {
  const track = project.tracks[trackIndex];
  if (!track?.notes.length) return null;
  const q = quantizeLine(track.notes, { grid, beatsPerBar, ticksPerBeat });
  const notes = q.notes.map((n) => {
    const src = track.notes[n.source];
    return {
      pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: 96,
      detune: src.detuneCents, lyric: src.lyric, ...(src.phonemes && { phonemes: src.phonemes }),
      sung: { startTick: Math.round(n.sung.startTick * 10) / 10, durationTicks: Math.round(n.sung.durationTicks * 10) / 10 },
    };
  });
  return { name: track.name, notes, fit: q.fit, report: fitReport(q.fit, notes) };
}

const GRID_WORDS = { eighths: "eighths", sixteenths: "sixteenths", triplets: "sixteenths or triplet eighths" };

/** The fit in words, numbers first: tempo, its range, the offbeat, the timing error. */
export function fitReport(fit, notes) {
  const r = (x) => Math.round(x);
  const sw = fit.swing;
  const tuned = notes.filter((n) => n.detune).length;
  return `a quarter at ${r(fit.bpm)} bpm (${r(fit.tempoRange[0])}–${r(fit.tempoRange[1])} beat to beat), `
    + `the offbeat at ${sw.toFixed(2)} of the beat (${(sw / (1 - sw)).toFixed(2)}:1); `
    + `snapped to ${GRID_WORDS[fit.grid] ?? fit.grid}, the onsets are ${r(fit.rmsMs)} ms from their places (root mean square), `
    + `${r(fit.over60 * 100)}% more than 60 ms off; ${tuned} of ${notes.length} notes are tuned away from equal temperament`;
}

/** Each melody note's singer data, by its start: for the lead part of a version (whose notes are copies). */
export function singerMap(melody) {
  const m = new Map();
  for (const n of melody ?? []) if (n.detune !== undefined || n.sung) m.set(n.startTick, n);
  return m;
}
