/**
 * A small Web Audio voice for previews: a filtered sawtooth per note, reedy
 * enough to tell five horns apart. Real sounds come from your own synths via
 * the MIDI files (or later the plugin); this is only for choosing versions.
 */

import { tuneNotes } from "@enkerli/theory";

let ctx = null;

function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/**
 * Tunings for the preview (docs/INTONATION.md): equal temperament, or adaptive just intonation, each chord a
 * slice of one harmonic series, with the three settings of its seventh rule; or the voices tuning to one
 * another as they sound (docs/CONSORT_TUNING.md), which also reaches MIDI out on the bends.
 */
export const TUNINGS = {
  equal: "Equal temperament",
  all: "Just: minor sevenths 7/4",
  dominant: "Just: dominant sevenths 7/4",
  none: "Just: sevenths free (9/5 in m7)",
  adaptive: "Adaptive: voices tune to each other (lead holds)",
  "adaptive-bass": "Adaptive: voices tune to each other (bass holds)",
};

/** Adaptive tunings (@enkerli/arrange tune.ts): listening to what sounds, not to the chord symbols; the
 *  performance carries them on its bends. Their option for `perform`, or null. */
export function adaptiveOf(tuning) {
  return tuning === "adaptive" ? { reference: "lead" } : tuning === "adaptive-bass" ? { reference: "bass" } : null;
}

/**
 * Notes (parts and pad together, so they tune to one another) with each one's offset from equal
 * temperament in cents, over the frames' chords. Equal temperament: the notes as they are.
 */
export function tuned(notes, frames, tuning) {
  if (tuning === "equal" || adaptiveOf(tuning) || !TUNINGS[tuning] || !frames.length) return { notes, readings: [] };
  const spans = frames.map((f) => ({ start: f.start, end: f.end, rootPc: f.chord.rootPc, pcs: f.chord.pcs }));
  const { cents, readings } = tuneNotes(notes, spans, { harmonicSeventh: tuning });
  return { notes: notes.map((n, i) => ({ ...n, cents: cents[i] })), readings };
}

/**
 * Each note's cents away from equal temperament, after a chord tuning (tuned): a singer's note
 * (a converted take) keeps its own, and a played note's adaptive or singer cents stay as perform
 * gave them; the others take the chord tuning's.
 */
export function noteCents(heard, tunedNotes) {
  return tunedNotes.map((n, i) => (heard[i].singer || (heard[i].curve && heard[i].cents !== undefined) ? { ...n, cents: heard[i].cents } : n));
}
/** For the page's sound: as noteCents, but cents already in a played note's bend aren't added to its pitch again. */
export function soundCents(heard, tunedNotes) {
  return noteCents(heard, tunedNotes).map((n, i) => (heard[i].curve && heard[i].cents !== undefined ? { ...n, cents: 0 } : n));
}

/**
 * Play notes: [{ pitch, startTick, durationTicks, velocity?, pan?, level?, cents?, curve? }] (cents: away from equal
 * temperament; curve: a played note's curves from @enkerli/arrange's perform, { stepTicks, bend (cents),
 * pressure, slide } — heard as the oscillator's detune, a gain and the filter's cutoff).
 * Returns { stop(), done: Promise } — stop() silences at once.
 */
export function play(notes, { bpm = 120, ticksPerBeat = 480 } = {}) {
  const ac = audio();
  const secPerTick = 60 / bpm / ticksPerBeat;
  const t0 = ac.currentTime + 0.08;
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(ac.destination);
  const voices = [];
  let end = t0;
  for (const n of notes) {
    const start = t0 + n.startTick * secPerTick;
    const dur = Math.max(0.05, n.durationTicks * secPerTick);
    const osc = ac.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 440 * 2 ** ((n.pitch - 69 + (n.cents ?? 0) / 100) / 12);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900 + 14 * (n.velocity ?? 96) + 4 * (n.pitch - 48);
    lp.Q.value = 0.9;
    const g = ac.createGain();
    const level = (n.level ?? 0.07) * ((n.velocity ?? 96) / 127);
    let tail = g;
    if (n.curve) tail = automate(ac, n, start, dur, osc, lp, g, secPerTick);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(level, start + 0.035);
    g.gain.setValueAtTime(level, start + Math.max(0.04, dur - 0.06));
    g.gain.linearRampToValueAtTime(0, start + dur);
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    osc.connect(lp).connect(g);
    if (pan) { pan.pan.value = n.pan ?? 0; tail.connect(pan).connect(out); } else tail.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    voices.push(osc);
    end = Math.max(end, start + dur);
  }
  let timer;
  const done = new Promise((resolve) => { timer = setTimeout(resolve, (end - ac.currentTime) * 1000 + 50); });
  return {
    done,
    stop() {
      clearTimeout(timer);
      out.gain.setTargetAtTime(0, ac.currentTime, 0.01);
      for (const v of voices) { try { v.stop(ac.currentTime + 0.05); } catch { /* already stopped */ } }
    },
  };
}

/**
 * A played note's curves on its voice: bend on the detune, pressure (relative to the velocity,
 * which already sets the level) on a gain after the envelope, slide on the cutoff.
 * Returns the node to connect onward.
 */
function automate(ac, n, start, dur, osc, lp, g, secPerTick) {
  const { stepTicks, bend, pressure, slide } = n.curve;
  const step = stepTicks * secPerTick;
  const pg = ac.createGain();
  g.connect(pg);
  const base = Math.max(0.15, (n.velocity ?? 96) / 127);
  const cut = lp.frequency.value;
  osc.detune.setValueAtTime(bend[0] ?? 0, start);
  pg.gain.setValueAtTime((pressure[0] ?? base) / base, start);
  lp.frequency.setValueAtTime(cut * (0.6 + 0.8 * (slide[0] ?? 0.5)), start);
  for (let k = 1; k < bend.length; k++) {
    const t = start + Math.min(dur, k * step);
    osc.detune.linearRampToValueAtTime(bend[k], t);
    pg.gain.linearRampToValueAtTime(pressure[k] / base, t);
    lp.frequency.linearRampToValueAtTime(cut * (0.6 + 0.8 * slide[k]), t);
    if (k * step >= dur) break;
  }
  return pg;
}

/** A quiet chord pad under a line: each frame's chord in close position around C4. */
export function padNotes(frames) {
  return frames.flatMap((f) => {
    const pcs = [...new Set(f.chord.pcs.map((p) => ((p % 12) + 12) % 12))].slice(0, 4);
    const root = 48 + ((f.chord.rootPc % 12) + 12) % 12;
    return pcs.map((pc) => ({
      pitch: root + ((pc - root % 12 + 12) % 12), startTick: f.start, durationTicks: f.end - f.start,
      velocity: 60, level: 0.035, pan: 0,
    }));
  });
}
