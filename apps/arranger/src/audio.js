/**
 * A small Web Audio voice for previews: a filtered sawtooth per note, reedy
 * enough to tell five horns apart. Real sounds come from your own synths via
 * the MIDI files (or later the plugin); this is only for choosing versions.
 */

let ctx = null;

function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/**
 * Play notes: [{ pitch, startTick, durationTicks, velocity?, pan?, level? }].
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
    osc.frequency.value = 440 * 2 ** ((n.pitch - 69) / 12);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900 + 14 * (n.velocity ?? 96) + 4 * (n.pitch - 48);
    lp.Q.value = 0.9;
    const g = ac.createGain();
    const level = (n.level ?? 0.07) * ((n.velocity ?? 96) / 127);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(level, start + 0.035);
    g.gain.setValueAtTime(level, start + Math.max(0.04, dur - 0.06));
    g.gain.linearRampToValueAtTime(0, start + dur);
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    osc.connect(lp).connect(g);
    if (pan) { pan.pan.value = n.pan ?? 0; g.connect(pan).connect(out); } else g.connect(out);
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
