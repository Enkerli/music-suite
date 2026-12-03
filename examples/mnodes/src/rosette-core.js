/**
 * Rosette: the core: a harmonic phase sequencer, as pure functions.
 *
 * The picture: petals turn round a centre, each at its own speed, and gates sit
 * at fixed angles. A petal passing a gate plays a note. Each petal makes a
 * whole number of turns per cycle (base + i x spread), so the polyrhythm comes
 * round again every cycle; the speeds spreading outward (Harmony Bloom's speed
 * offset) is what makes the patterns bloom and close.
 *
 * What the notes are comes from the suite:
 *   - ProgGenie: the chords are a progression walked from corpus transition
 *     statistics (pruned at build time, see build.mjs), voice-led as ProgGenie
 *     voices them, and a petal plays a tone of the chord sounding at its beat:
 *     inner petals low, outer petals high.
 *   - MIDIcurator: density thins the notes by keeping the strongest
 *     (metrically, then by a fixed per-event roll), so every lower density is a
 *     subset of the higher ones: a variant, not a reshuffle. Notes held on the
 *     input replace the progression, named as a chord.
 *
 * Time is derived, never counted (the rule rhythm_pattern_explorer learned the
 * hard way): every event's beat is solved from the petal's phase, so a window
 * of beats [b0, b1) always gives the same events, ticks can be any length, and
 * a jump in the transport cannot drift anything.
 *
 * No imports and no exports at run time: build.mjs strips `export` and
 * concatenates this file into one MNodes Script, which has no modules.
 * Kept to plain modern JavaScript (no optional chaining, no nullish operator) for the Script engine.
 */

// ---------------------------------------------------------------- numbers

/** A fixed hash of up to four integers, as a number in [0, 1). The same event always rolls the same. */
export function hash01(a, b, c, d) {
  let h = 2166136261 >>> 0;
  const words = [a | 0, b | 0, c | 0, d | 0];
  for (let i = 0; i < 4; i++) {
    h ^= words[i];
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

/** mulberry32: a small seeded random number generator (as @enkerli/proggen uses). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mod12 = (n) => ((n % 12) + 12) % 12;

// ---------------------------------------------------------------- the defaults

/** Everything a Rosette is, in one object (the Script keeps it in `state`). */
export function defaultConfig() {
  return {
    petals: 7,          // how many notes turn (2..16)
    base: 3,            // turns per cycle of the innermost petal
    spread: 1,          // more turns per cycle for each petal outward (negative: fewer)
    stagger: 0,         // 0..1: the petals' starting angles fanned round the circle
    cycleBeats: 16,     // the cycle: every petal is back where it started after this many beats
    gates: [            // where notes fire: an angle (0..1 round the circle), an octave, a chance
      { angle: 0, octave: 0, chance: 1, channel: 1 },
      { angle: 0.5, octave: 1, chance: 0.6, channel: 1 },
    ],
    density: 0.8,       // 0..1: how many of the possible notes play (the strongest first)
    loop: true,         // the same rolls every cycle (a loop to keep), or new ones each time
    seed: 1,            // the progression and the rolls
    low: 48,            // the petals' range: from this MIDI note ...
    range: 24,          // ... up this many semitones
    length: 0.5,        // a note's length, in beats
    tonic: 0,           // the key: 0 = C ... 11 = B
    mode: "major",      // "major" or "minor"
    chords: 8,          // chords in the progression
    beatsPerChord: 4,
    padLow: 52,         // the chord pads' centre (ProgGenie voicing)
  };
}

// ---------------------------------------------------------------- harmony (ProgGenie)

/**
 * A progression of `length` labels, walked through the pruned transition table
 * H[mode].next ({ label: [[next, weight], ...] }) from the tonic, with a soft
 * cadence: the last chord is chosen among those that lead back to the first.
 */
export function generateProgression(H, mode, length, seed) {
  const T = H[mode];
  const rng = makeRng(seed * 2654435761 + 1);
  const first = T.start;
  const labels = [first];
  const pick = (row) => {
    let total = 0;
    for (let i = 0; i < row.length; i++) total += row[i][1];
    let r = rng() * total;
    for (let i = 0; i < row.length; i++) {
      r -= row[i][1];
      if (r <= 0) return row[i][0];
    }
    return row[row.length - 1][0];
  };
  while (labels.length < length) {
    const prev = labels[labels.length - 1];
    let row = T.next[prev] || T.next[first];
    if (labels.length === length - 1) {   // the cadence: prefer a chord that goes back to the start
      const back = row.filter(([l]) => (T.next[l] || []).some(([n]) => n === first));
      if (back.length) row = back;
    }
    labels.push(pick(row));
  }
  return labels;
}

/** A label in a key: its root and pitch classes (H[mode].pcs holds them in C, built from @enkerli/theory). */
export function realize(H, mode, label, tonic) {
  const r = H[mode].pcs[label];
  if (!r) return { label, rootPc: mod12(tonic), pcs: [mod12(tonic)] };
  return { label, rootPc: mod12(r[0] + tonic), pcs: r[1].map((pc) => mod12(pc + tonic)) };
}

/** The chord symbol of a label in a key: the root spelled with the key's sharps or flats, then the suffix. */
export function symbolOf(H, mode, label, tonic) {
  const r = H[mode].pcs[label];
  if (!r) return label;
  const flats = [1, 3, 5, 8, 10].indexOf(mod12(tonic)) >= 0 || tonic === 5;
  const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FL = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  return (flats ? FL : SH)[mod12(r[0] + tonic)] + r[2];
}

/**
 * Voice pitch classes near the previous voicing, as ProgGenie leads voices:
 * each tone goes to the octave nearest a voice of the chord before (each voice
 * taken once), so the pads move as little as they can. With no chord before, a
 * close voicing from `centre`.
 */
export function voiceLead(prev, pcs, centre) {
  const tones = [];
  for (const pc of pcs) if (tones.indexOf(mod12(pc)) < 0) tones.push(mod12(pc));
  const near = (pc, around) => around + ((((pc - around) % 12) + 18) % 12) - 6;
  const out = [];
  if (!prev || !prev.length) {
    let cursor = centre - 1;
    for (const pc of tones) {
      let n = near(pc, cursor + 6);
      while (n <= cursor) n += 12;
      out.push(n);
      cursor = n;
    }
    return out.sort((a, b) => a - b);
  }
  // The closest (tone, voice) pairs first, across all of them: each voice and each tone taken once.
  const pairs = [];
  for (let t = 0; t < tones.length; t++)
    for (let v = 0; v < prev.length; v++) {
      const n = near(tones[t], prev[v]);
      pairs.push([Math.abs(n - prev[v]), t, v, n]);
    }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const toneDone = [], voiceDone = [];
  for (const [, t, v, n] of pairs) {
    if (toneDone[t] || voiceDone[v] || out.indexOf(n) >= 0) continue;
    toneDone[t] = voiceDone[v] = true;
    out.push(n);
  }
  for (let t = 0; t < tones.length; t++) {   // more tones than voices: near the middle of the rest
    if (toneDone[t]) continue;
    const mid = Math.round(out.reduce((a, b) => a + b, 0) / Math.max(1, out.length)) || centre;
    let n = near(tones[t], mid);
    while (out.indexOf(n) >= 0) n += 12;
    out.push(n);
  }
  return out.sort((a, b) => a - b);
}

/**
 * The name of a set of held notes (MIDIcurator's chord detection, in small): the
 * commonest quality of the suite's dictionary that some root of the notes
 * matches exactly (QUALITIES: [[12-bit interval mask, suffix], ...], common
 * first, built from @enkerli/theory), with the bass after a slash when it is
 * not the root: E G C is C/E, not Em#5. Null when nothing matches.
 */
export function nameChord(QUALITIES, notes) {
  if (!notes.length) return null;
  const sorted = notes.slice().sort((a, b) => a - b);
  const pcs = [];
  for (const n of sorted) if (pcs.indexOf(mod12(n)) < 0) pcs.push(mod12(n));
  const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const masks = pcs.map((root) => {
    let mask = 0;
    for (const pc of pcs) mask |= 1 << mod12(pc - root);
    return mask;
  });
  for (const q of QUALITIES)
    for (let r = 0; r < pcs.length; r++)
      if (q[0] === masks[r]) return SH[pcs[r]] + q[1] + (r !== 0 ? "/" + SH[pcs[0]] : "");
  return null;
}

// ---------------------------------------------------------------- the rosette (Harmony Bloom's picture, solved)

/** Petal i's turns per cycle: base + i x spread (0 or fewer: it rests). */
export const petalTurns = (cfg, i) => cfg.base + i * cfg.spread;

/** Petal i's angle (0..1) at a beat: where it started plus its turns so far. */
export function petalAngle(cfg, i, beat) {
  const turns = petalTurns(cfg, i);
  const a = (cfg.stagger * i) / cfg.petals + (turns * beat) / cfg.cycleBeats;
  return a - Math.floor(a);
}

/**
 * Every petal-passes-gate event with its beat in [b0, b1), sorted by beat.
 * Solved, not stepped: petal i is at angle g on beats (g - phase + m) x cycle /
 * turns for whole m. Each event carries m (which pass it is), so it can roll
 * the same dice every time it is found.
 */
export function crossings(cfg, b0, b1) {
  const out = [];
  if (!(b1 > b0)) return out;
  for (let i = 0; i < cfg.petals; i++) {
    const turns = petalTurns(cfg, i);
    if (turns <= 0) continue;
    const per = cfg.cycleBeats / turns;           // beats a turn
    const phase = (cfg.stagger * i) / cfg.petals;
    for (let j = 0; j < cfg.gates.length; j++) {
      const g = cfg.gates[j].angle - Math.floor(cfg.gates[j].angle);
      const lo = Math.floor(b0 / per + phase - g) - 1, hi = Math.ceil(b1 / per + phase - g) + 1;
      for (let m = lo; m <= hi; m++) {
        const beat = (g - phase + m) * per;       // the one formula: an event is in exactly one window
        if (beat >= b0 && beat < b1) out.push({ beat, petal: i, gate: j, pass: m });
      }
    }
  }
  out.sort((a, b) => a.beat - b.beat || a.petal - b.petal || a.gate - b.gate);
  return out;
}

/** How strong a beat is in a 4/4 bar (1 on the downbeat ... 0.1 off any sixteenth). */
export function metricWeight(beat) {
  const on = (x) => Math.abs(x - Math.round(x)) < 1e-6;
  if (on(beat / 4)) return 1;
  if (on(beat / 2)) return 0.8;
  if (on(beat)) return 0.6;
  if (on(beat * 2)) return 0.4;
  if (on(beat * 4)) return 0.25;
  return 0.1;
}

/**
 * Whether an event plays. Its gate's chance first (a roll fixed for that event),
 * then density: a strength (the beat's weight, plus a second fixed roll
 * so equal beats are ordered) against a bar that rises as density falls. A
 * lower density keeps a subset of what a higher one kept: thinner, the same
 * pattern. With `loop`, the rolls repeat every cycle.
 */
export function keeps(cfg, ev) {
  const turns = petalTurns(cfg, ev.petal);
  const pass = cfg.loop ? ((ev.pass % turns) + turns) % turns : ev.pass;
  const chanceRoll = hash01(cfg.seed, ev.petal, ev.gate, pass * 2);
  if (chanceRoll >= cfg.gates[ev.gate].chance) return false;
  const strength = (metricWeight(ev.beat) + 0.35 * hash01(cfg.seed, ev.petal, ev.gate, pass * 2 + 1)) / 1.35;
  return strength > 1 - cfg.density;
}

/** The chord tones across the petals' range, low to high. */
export function toneLadder(pcs, low, range) {
  const out = [];
  for (let n = low; n <= low + range; n++) if (pcs.indexOf(mod12(n)) >= 0) out.push(n);
  return out.length ? out : [low];
}

/** Petal i's note against a chord: inner petals low, outer high, spread over the ladder; the gate's octave on top. */
export function pitchFor(cfg, ladder, ev) {
  const k = Math.min(ladder.length - 1, Math.floor((ev.petal * ladder.length) / cfg.petals));
  const n = ladder[k] + 12 * cfg.gates[ev.gate].octave;
  return Math.max(0, Math.min(127, n));
}

/** Velocity: the beat's weight, 50 to 110. */
export const velocityFor = (ev) => Math.round(50 + 60 * metricWeight(ev.beat));

/** Which chord of the progression sounds at a beat (derived from the beat, like everything). */
export function chordIndexAt(cfg, beat, count) {
  const k = Math.floor(beat / cfg.beatsPerChord);
  return ((k % count) + count) % count;
}

/** The beats in [b0, b1) on which a chord starts. */
export function chordStarts(cfg, b0, b1) {
  const out = [];
  for (let k = Math.ceil(b0 / cfg.beatsPerChord); k * cfg.beatsPerChord < b1; k++) out.push(k * cfg.beatsPerChord);
  return out;
}

/**
 * Everything to play in [b0, b1): the notes (each with its beat, pitch,
 * velocity, length in beats, channel) and the chord pads that start there.
 * `harmonyAt(beat)` gives { pcs, pad } for the chord sounding at a beat (the
 * progression, or the held notes).
 */
export function plan(cfg, b0, b1, harmonyAt) {
  const notes = [], seen = {};
  for (const ev of crossings(cfg, b0, b1)) {
    if (!keeps(cfg, ev)) continue;
    const h = harmonyAt(ev.beat);
    const pitch = pitchFor(cfg, toneLadder(h.pcs, cfg.low, cfg.range), ev);
    const key = ev.beat.toFixed(9) + "/" + pitch + "/" + cfg.gates[ev.gate].channel;
    if (seen[key]) continue;           // two petals on one note at one instant: one note
    seen[key] = true;
    notes.push({
      beat: ev.beat,
      pitch,
      velocity: velocityFor(ev),
      length: cfg.length,
      channel: cfg.gates[ev.gate].channel,
      petal: ev.petal,
      gate: ev.gate,
    });
  }
  const pads = chordStarts(cfg, b0, b1).map((beat) => ({ beat, notes: harmonyAt(beat).pad, length: cfg.beatsPerChord }));
  return { notes, pads };
}
