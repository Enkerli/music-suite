#!/usr/bin/env node
/**
 * How alike are the melodies Consort writes? A baseline number to watch.
 *
 *   node tools/melody-sameness.mjs [--seeds N] [--variety 0..1] [--json]
 *
 * --variety 0 gives the lines the generator wrote before lines had habits of their own (2026-12-13).
 *
 * Over five progressions in different idioms, it writes N lines each (default
 * 20) three ways, and reports how alike they are with `sameness` from
 * @enkerli/melody (docs/MELODY_SAMENESS.md says what the numbers mean):
 *
 *   - raw: one candidate per seed, no ranking (what the recipe alone makes);
 *   - ranked: the best of 64 per seed (what "write a melody" gives you);
 *   - versions: the 3 versions Consort shows on one screen, per seed
 *     (similarity inside each set of three, averaged).
 *
 * It also counts zig-zag turns (four moves that turn at every note) and how long runs in one
 * direction last, since a line that turns at every note was the clearest sameness, and how
 * often a note is repeated straight away.
 *
 * For scale, the same measure over the first eight bars of Twirl's fifteen
 * public-domain tunes (apps/twirl/tunes), which come from many places and
 * should be far from each other.
 *
 * Needs the packages built (`npm run build-packages`).
 */
import { framesFromLeadsheet } from "@enkerli/arrange";
import { generateMelody, melodyVersions, melodyFeatures, sameness } from "@enkerli/melody";
import { readAbcTune } from "@enkerli/abc";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const SEEDS = flag("--seeds", 20);
const JSON_OUT = args.includes("--json");
const VARIETY = flag("--variety", 1);

export const PROGRESSIONS = {
  "jazz ii-V-I": "Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7",
  "minor blues": "Cm7 | Fm7 | Cm7 | Cm7 | Fm7 | Fm7 | Cm7 | Cm7 | Abmaj7 | G7 | Cm7 | G7",
  "four chords": "C | G | Am | F | C | G | Am | F",
  "dorian vamp": "Dm7 | Dm7 | G7 | G7 | Dm7 | Dm7 | G7 | Dm7",
  "fiddle tune": "G | G | C | D | G | C | D | G",
};

const pct = (x) => `${Math.round(x * 100)}%`;
const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1);

function measure(frames) {
  const raw = sameness(seeds.map((seed) => generateMelody(frames, { seed, tries: 1, variety: VARIETY })));
  const ranked = sameness(seeds.map((seed) => generateMelody(frames, { seed, variety: VARIETY })));
  const sets = seeds.map((seed) => sameness(melodyVersions(frames, { seed, count: 3, variety: VARIETY }).map((v) => v.melody)));
  const meanOf = (k) => sets.reduce((s, r) => s + r.similarity[k], 0) / sets.length;
  const versions = {
    similarity: { intervals: meanOf("intervals"), rhythm: meanOf("rhythm"), contour: meanOf("contour"), overall: meanOf("overall") },
    nearTwins: sets.reduce((s, r) => s + r.nearTwins, 0) / sets.length,
  };
  return { raw, ranked, versions };
}

const results = {};
const everyRanked = [];
for (const [name, text] of Object.entries(PROGRESSIONS)) {
  const frames = framesFromLeadsheet(text);
  results[name] = measure(frames);
  for (const seed of seeds) everyRanked.push(generateMelody(frames, { seed, variety: VARIETY }));
}
const across = sameness(everyRanked);

const NO_CHORDS = framesFromLeadsheet("C");
const CHORD_FREE = ["contour", "climax", "density", "sync", "span", "steps"];

/** The first eight bars of each tune in an abc file, as lines. */
function abcOpenings(path, bars = 8) {
  const text = readFileSync(new URL(path, import.meta.url), "utf8");
  return text.split(/\n(?=X:)/).filter((t) => /^X:/m.test(t)).map((t) => {
    const tune = readAbcTune(t, { ticksPerBeat: 480 });
    const end = tune.measures[bars]?.startTick ?? Infinity;
    const notes = tune.notes.filter((n) => n.startTick < end);
    // No chords here: only the chord-free buckets (contour, climax, density, sync, span, steps) mean anything.
    const features = notes.length ? melodyFeatures(notes, NO_CHORDS, { ticksPerBeat: 480, beatsPerBar: tune.time.beats }) : undefined;
    return { title: tune.title, notes, features };
  }).filter((l) => l.notes.length > 3);
}
const tunes = abcOpenings("../apps/twirl/tunes/twirl-tunes.abc");
const reference = sameness(tunes);

/** How a set of lines moves: the share of four-move stretches that turn at every note
 *  (up, down, up, down or the reverse), the share of lines with at least one, and how many
 *  moves a run in one direction lasts on average. Repeated notes are skipped. */
function motion(lines) {
  let zig = 0, grams = 0, withZig = 0, runs = 0, moves = 0, repeats = 0, gaps = 0;
  for (const l of lines) {
    const ps = l.notes.map((n) => n.pitch), dirs = [];
    for (let i = 1; i < ps.length; i++, gaps++) if (ps[i] === ps[i - 1]) repeats++;
    for (let i = 1; i < ps.length; i++) { const d = Math.sign(ps[i] - ps[i - 1]); if (d) dirs.push(d); }
    let has = false;
    for (let i = 0; i + 3 < dirs.length; i++) {
      grams++;
      if (dirs[i] !== dirs[i + 1] && dirs[i + 1] !== dirs[i + 2] && dirs[i + 2] !== dirs[i + 3]) { zig++; has = true; }
    }
    if (has) withZig++;
    for (let i = 0; i < dirs.length; i++) if (i === 0 || dirs[i] !== dirs[i - 1]) runs++;
    moves += dirs.length;
  }
  return { zigzag: zig / Math.max(1, grams), linesWithZigzag: withZig / Math.max(1, lines.length), meanRun: moves / Math.max(1, runs), repeated: repeats / Math.max(1, gaps) };
}
const acrossMotion = motion(everyRanked), tuneMotion = motion(tunes);

if (JSON_OUT) {
  console.log(JSON.stringify({ seeds: SEEDS, variety: VARIETY, results, across: { ...across, motion: acrossMotion }, reference: { tunes: tunes.length, ...reference, motion: tuneMotion } }, null, 2));
} else {
  console.log(`Melody sameness, ${SEEDS} seeds per progression, variety ${VARIETY} (overall = mean of interval, rhythm and contour overlap).\n`);
  console.log("progression    | raw overall | ranked overall | ranked int/rhy/con | 3 versions overall | common motif (ranked)");
  for (const [name, r] of Object.entries(results)) {
    const s = r.ranked.similarity;
    console.log(`${name.padEnd(14)} | ${pct(r.raw.similarity.overall).padStart(11)} | ${pct(s.overall).padStart(14)} | ${`${pct(s.intervals)}/${pct(s.rhythm)}/${pct(s.contour)}`.padStart(18)} | ${pct(r.versions.similarity.overall).padStart(18)} | ${r.ranked.commonMotif.gram} in ${pct(r.ranked.commonMotif.share)}`);
  }
  const r = reference.similarity, a = across.similarity;
  console.log(`\nAll ${everyRanked.length} ranked lines together, beside ${tunes.length} public-domain tunes (first 8 bars):`);
  console.log(`                 | generated | tunes`);
  const row = (label, x, y) => console.log(`${label.padEnd(16)} | ${x.padStart(9)} | ${y}`);
  row("overall", pct(a.overall), pct(r.overall));
  row("intervals", pct(a.intervals), pct(r.intervals));
  row("rhythm", pct(a.rhythm), pct(r.rhythm));
  row("contour", pct(a.contour), pct(r.contour));
  row("near-twins", pct(across.nearTwins), pct(reference.nearTwins));
  row("top motif", `${pct(across.commonMotif.share)}`, `${pct(reference.commonMotif.share)}  (${across.commonMotif.gram} / ${reference.commonMotif.gram})`);
  row("top rhythm", `${pct(across.commonRhythm.share)}`, `${pct(reference.commonRhythm.share)}  (${across.commonRhythm.gram} / ${reference.commonRhythm.gram})`);
  row("top contour", `${pct(across.commonContour.share)}`, `${pct(reference.commonContour.share)}  (${across.commonContour.gram} / ${reference.commonContour.gram})`);
  row("zig-zag turns", pct(acrossMotion.zigzag), pct(tuneMotion.zigzag));
  row("lines with one", pct(acrossMotion.linesWithZigzag), pct(tuneMotion.linesWithZigzag));
  row("mean run", acrossMotion.meanRun.toFixed(2), tuneMotion.meanRun.toFixed(2));
  row("repeated notes", pct(acrossMotion.repeated), pct(tuneMotion.repeated));
  console.log("\nBucket spread (0 = every line in one bucket, 1 = even) and the most common bucket:");
  for (const g of Object.keys(across.spread)) {
    const d = across.dominant[g], t = CHORD_FREE.includes(g) ? reference.dominant[g] : undefined;
    row(g, `${across.spread[g].toFixed(2)}`, `${t ? reference.spread[g].toFixed(2) : "  - "}   generated: ${d.bucket} ${pct(d.share)}${t ? `, tunes: ${t.bucket} ${pct(t.share)}` : ""}`);
  }
}
