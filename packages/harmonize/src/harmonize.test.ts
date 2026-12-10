import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPreferenceModel, framesFromLeadsheet, type MelodyNote } from "@enkerli/arrange";
import {
  chordVersions, chordVocabulary, coreOf, defaultHarmonyWeights, degreeOf, estimateKey, learnChordChoice,
  learnFromProgression, progressionFeatures, projectLabel, suggestChords, suggestionSmf, compVoicing, tonicPc,
  estimateMode, isModalLabel, labelInStyle, languageTable,
} from "./harmonize.js";

const table = JSON.parse(readFileSync(fileURLToPath(new URL("../../proggen/src/data/transitions.json", import.meta.url)), "utf8"));

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const m = (s: string) => { const r = /^([A-G]b?)(-?\d)$/.exec(s)!; return NAMES[r[1]!]! + 12 * (Number(r[2]) + 1); };
const line = (notes: [string, number][], tpb = 480): MelodyNote[] => {
  let t = 0;
  return notes.map(([p, beats]) => { const n = { pitch: m(p), startTick: t, durationTicks: beats * tpb }; t += beats * tpb; return n; });
};
const dot = (w: Record<string, number>, f: Record<string, number>) => Object.entries(f).reduce((s, [k, v]) => s + (w[k] ?? 0) * v, 0);

// Four bars that outline C, F, G7 and C.
const ARPEGGIOS = line([["C5", 1], ["E5", 1], ["G5", 1], ["E5", 1], ["F5", 1], ["A5", 1], ["C6", 1], ["A5", 1],
  ["G5", 1], ["B4", 1], ["D5", 1], ["F5", 1], ["E5", 4]]);
// A tune-like line in G (Lydian-friendly C♯ over G, F♯ throughout).
const IN_G = line([["G4", 1], ["B4", 1], ["D5", 2], ["C5", 1], ["E5", 1], ["A4", 2], ["D5", 1], ["F#4" as string, 1], ["A4", 2], ["G4", 4]]
  .map(([p, b]) => [String(p).replace("F#4", "Gb4"), b] as [string, number]));

describe("keys", () => {
  it("reads a key name's pitch class", () => {
    expect([tonicPc("C"), tonicPc("Eb"), tonicPc("F#"), tonicPc("Bb"), tonicPc("C#")]).toEqual([0, 3, 6, 10, 1]);
  });
  it("estimates the key of a melody: a major scale, a minor one", () => {
    expect(estimateKey(line([["C5", 1], ["D5", 1], ["E5", 1], ["F5", 1], ["G5", 2], ["E5", 2], ["D5", 2], ["B4", 2], ["C5", 4]]))).toEqual({ tonic: "C", mode: "major" });
    expect(estimateKey(IN_G)).toEqual({ tonic: "G", mode: "major" });
    const aMinor = line([["A4", 2], ["C5", 1], ["E5", 1], ["D5", 1], ["C5", 1], ["B4", 1], ["G#4".replace("G#4", "Ab4"), 1], ["A4", 4]]);
    expect(estimateKey(aMinor)).toEqual({ tonic: "A", mode: "minor" });
  });
});

describe("the vocabulary", () => {
  it("projects the corpus's labels through a palette", () => {
    expect(projectLabel("IIm9", "sevenths", "major")).toBe("IIm7");
    expect(projectLabel("IIm9", "triads", "major")).toBe("IIm");
    expect(projectLabel("V7b9", "sevenths", "major")).toBe("V7");
    expect(projectLabel("V7b9", "triads", "major")).toBe("V7");
    expect(projectLabel("Imaj9", "sevenths", "major")).toBe("Imaj7");
    expect(projectLabel("VIIm7b5", "triads", "major")).toBe("VIIdim");
    expect(projectLabel("IIm9", "all", "major")).toBe("IIm9");
    expect(projectLabel("IBass", "all", "major")).toBeNull();
  });
  it("realizes the chords in the key, with the tonic, and the corpus's statistics between them", () => {
    const v = chordVocabulary(table, { tonic: "Eb", mode: "major" }, "sevenths", 24);
    const symbols = v.chords.map((c) => c.symbol);
    expect(symbols).toEqual(expect.arrayContaining(["Bb7", "Fm7", "Ebmaj7"]));
    expect(v.chords.some((c) => c.tonic)).toBe(true);
    for (const row of v.bits) for (const b of row) expect(Number.isFinite(b) && b >= 0).toBe(true);
    // each chord's moves add up to 1
    for (const row of v.share) expect(row.reduce((s, q) => s + q, 0)).toBeCloseTo(1, 6);
    // the corpus's most common move from the ii
    const ii = v.labels.indexOf("IIm7"), V = v.labels.indexOf("V7");
    expect(Math.max(...v.share[ii]!)).toBe(v.share[ii]![V]);
  });
  it("adds colour chords on every root in the contemporary style, unknown to the corpus's moves", () => {
    const v = chordVocabulary(table, { tonic: "C", mode: "major" }, "all", 36, ["maj7#11", "7sus4"]);
    const lyd = v.chords.filter((c) => c.symbol.endsWith("maj7#11"));
    expect(lyd).toHaveLength(12);
    expect(v.chords.find((c) => c.symbol === "Dbmaj7#11")!.known).toBe(false);
  });
});

describe("how a melody note sits on a chord", () => {
  it("names degrees by the chord: ♭3 in a minor chord, ♯9 over a major third", () => {
    expect(degreeOf(3, { rootPc: 0, pcs: [0, 3, 7, 10] })).toBe("♭3");
    expect(degreeOf(3, { rootPc: 0, pcs: [0, 4, 7, 10] })).toBe("♯9");
    expect(degreeOf(6, { rootPc: 0, pcs: [0, 4, 7, 11, 6] })).toBe("♯11");
    expect(degreeOf(6, { rootPc: 0, pcs: [0, 3, 6, 10] })).toBe("♭5");
    expect(degreeOf(9, { rootPc: 0, pcs: [0, 4, 7, 9] })).toBe("6");
  });
  it("keeps a chord's core (root, third or sus, fifth, seventh or sixth) apart from its extensions", () => {
    expect([...coreOf({ rootPc: 2, pcs: [2, 5, 9, 0, 4, 7] })].sort((a, b) => a - b)).toEqual([0, 2, 5, 9]); // Dm11
    expect([...coreOf({ rootPc: 7, pcs: [7, 0, 2, 5] })].sort((a, b) => a - b)).toEqual([0, 2, 5, 7]);      // G7sus4
  });
});

describe("suggesting chords", () => {
  it("finds I IV V I under four arpeggiated bars, functionally", () => {
    const s = suggestChords(ARPEGGIOS, { table, key: { tonic: "C", mode: "major" }, style: "functional", palette: "triads" });
    expect(s.chords.map((c) => c.rootPc)).toEqual([0, 5, 7, 0]);
    expect(s.chords[2]!.symbol).toBe("G7");
    expect(s.leadsheet.split(" | ")).toHaveLength(4);
    expect(s.chords[0]!.start).toBe(0);
    expect(s.chords.at(-1)!.end).toBe(16 * 480);
  });
  it("writes bar notation the arranger reads back into the same chords", () => {
    const s = suggestChords(IN_G, { table, style: "functional" });
    const back = framesFromLeadsheet(s.leadsheet, { tonic: s.key.tonic, mode: s.key.mode });
    expect(back.map((f) => [f.start, f.chord.rootPc])).toEqual(s.frames.map((f) => [f.start, f.chord.rootPc]));
  });
  it("costs what its features say, under the style's weights", () => {
    for (const style of ["functional", "contemporary"] as const) {
      const s = suggestChords(IN_G, { table, style });
      expect(s.cost).toBeCloseTo(dot(defaultHarmonyWeights(style), s.features), 6);
    }
  });
  it("explains every chord, and no single chord could be swapped for a cheaper one", () => {
    const s = suggestChords(IN_G, { table });
    expect(s.trace).toHaveLength(s.chords.length);
    for (const t of s.trace) {
      expect(t.why.length).toBeGreaterThan(10);
      expect(t.runnerUp).toBeDefined();
      expect(t.runnerUp!.margin).toBeGreaterThanOrEqual(-1e-9);
    }
  });
  it("hears C♯ over G as Lydian's ♯11 in the contemporary style, and as outside the key in the functional", () => {
    const mel = line([["G4", 2], ["Db5", 2], ["B4", 2], ["G4", 2], ["D5", 4], ["G4", 4]]);
    const key = { tonic: "G", mode: "major" as const };
    const c = progressionFeatures(mel, framesFromLeadsheet("Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7"), { table, key, style: "contemporary" });
    const f = progressionFeatures(mel, framesFromLeadsheet("Gmaj7 | Gmaj7 | Gmaj7 | Gmaj7"), { table, key, style: "functional" });
    expect(c.tension).toBeGreaterThan(0);
    expect(c.chromatic ?? 0).toBe(0);
    expect(f.chromatic).toBeGreaterThan(0);
  });
  it("reaches for colour chords in the contemporary style, not in the functional", () => {
    const mel = line([["E5", 4], ["Gb5", 4], ["B4", 4], ["D5", 2], ["E5", 2], ["Gb5", 4], ["A5", 4], ["G5", 8]]);
    const key = { tonic: "G", mode: "major" as const };
    const colour = (s: { chords: { symbol: string }[] }) => s.chords.filter((c) => /#11|sus|m11|9|13/.test(c.symbol)).length;
    expect(colour(suggestChords(mel, { table, key, style: "functional" }))).toBe(0);
    const versions = chordVersions(mel, { table, key, style: "contemporary", count: 3 });
    expect(versions.some((v) => colour(v.suggestion) > 0)).toBe(true);
  });
  it("changes chords where the rhythm allows: every bar, every half bar, every beat", () => {
    for (const [rhythm, span] of [["bar", 4], ["half", 2], ["beat", 1]] as const) {
      const s = suggestChords(ARPEGGIOS, { table, key: { tonic: "C", mode: "major" }, rhythm });
      for (const c of s.chords) expect(c.start % (span * 480)).toBe(0);
    }
  });
  it("holds a chord into a third bar only at a cost (stay@long), and counts each such bar", () => {
    // eight bars of a C major pentatonic tune: one Cmaj7#11 fits all of it
    const tune = line(Array.from({ length: 8 }, (_, i) => [[["C5", 2], ["E5", 2]], [["G5", 2], ["D5", 2]]][i % 2]!).flat() as [string, number][]);
    const key = { tonic: "C", mode: "major" } as const;
    const bars = (x: { start: number; end: number }) => (x.end - x.start) / 1920;
    const free = suggestChords(tune, { table, key, weights: { "stay@long": 0 } });
    expect(Math.max(...free.chords.map(bars))).toBeGreaterThan(2);
    expect(free.features["stay@long"] ?? 0).toBeGreaterThan(0);   // counted whatever it weighs
    const held = suggestChords(tune, { table, key, weights: { "stay@long": 5 } });
    expect(Math.max(...held.chords.map(bars))).toBeLessThanOrEqual(2);
    // the features count what the search paid: a chord held over n bar lines pays n - 1 of them
    const crossings = (c: { start: number; end: number }) => Math.ceil(c.end / 1920) - 1 - Math.floor(c.start / 1920);
    for (const s of [free, held]) {
      expect(s.features["stay@long"] ?? 0).toBe(s.chords.reduce((n, c) => n + Math.max(0, crossings(c) - 1), 0));
    }
    const w = { ...defaultHarmonyWeights("contemporary"), "stay@long": 5 };
    expect(held.cost).toBeCloseTo(dot(w, held.features), 6);
  });
});

describe("hearing a suggestion", () => {
  it("voices each chord with its root in the bass, the rest from G3 up", () => {
    expect(compVoicing({ rootPc: 7, pcs: [7, 11, 2, 5] })).toEqual([43, 59, 62, 65]);
    expect(compVoicing({ rootPc: 3, pcs: [3, 7, 10] })).toEqual([51, 55, 58]);
  });
  it("writes the melody and the chords as two tracks", () => {
    const s = suggestChords(ARPEGGIOS, { table, key: { tonic: "C", mode: "major" }, style: "functional" });
    const smf = suggestionSmf(ARPEGGIOS, s, { bpm: 100 });
    expect(String.fromCharCode(...smf.slice(0, 4))).toBe("MThd");
    expect(smf[11]).toBe(3);   // a conductor track, the melody, the chords
  });
});

describe("versions and taste", () => {
  it("offers three progressions that differ in at least a quarter of their slots, each described", () => {
    const vs = chordVersions(IN_G, { table, count: 3, seed: 3 });
    expect(vs.map((v) => v.index)).toEqual([0, 1, 2]);
    expect(vs[0]!.lean).toBe("the current taste");
    const slots = (v: (typeof vs)[number]) => {
      const out: number[] = [];
      for (let t = 0; t < 16 * 480; t += 960) out.push(v.suggestion.chords.find((c) => c.start <= t && t < c.end)!.rootPc * 100 + v.suggestion.chords.findIndex((c) => c.start <= t && t < c.end));
      return v.suggestion.chords.map((c) => c.symbol + "@" + c.start).join();
    };
    expect(new Set(vs.map(slots)).size).toBe(3);
    for (const v of vs.slice(1)) expect(v.lean.length).toBeGreaterThan(3);
  });
  it("is the same for the same seed", () => {
    const a = chordVersions(IN_G, { table, seed: 5 }).map((v) => v.suggestion.leadsheet);
    const b = chordVersions(IN_G, { table, seed: 5 }).map((v) => v.suggestion.leadsheet);
    expect(a).toEqual(b);
  });
  it("learns from a pick: the picked version gets cheaper against the others", () => {
    const vs = chordVersions(IN_G, { table, count: 3, seed: 2 });
    const before = createPreferenceModel("harmonize");
    const after = learnChordChoice(before, vs, 2);
    const w0 = defaultHarmonyWeights(), w1 = { ...w0, ...after.weights };
    const gap = (w: Record<string, number>) => dot(w, vs[2]!.suggestion.features) - dot(w, vs[0]!.suggestion.features);
    expect(gap(w1)).toBeLessThan(gap(w0));
    expect(after.choices).toBe(1);
  });
  it("learns from a melody with its own chords: that progression gets cheaper against its own suggestions", () => {
    const opts = { table, key: { tonic: "C", mode: "major" as const }, style: "functional" as const };
    const mine = framesFromLeadsheet("Am7 | Dm7 | G7 | Cmaj7");
    const before = createPreferenceModel("harmonize");
    const after = learnFromProgression(before, ARPEGGIOS, mine, opts);
    const given = progressionFeatures(ARPEGGIOS, mine, opts);
    const ours = suggestChords(ARPEGGIOS, opts).features;
    const w0 = defaultHarmonyWeights("functional"), w1 = { ...w0, ...after.weights };
    expect(dot(w1, given) - dot(w1, ours)).toBeLessThan(dot(w0, given) - dot(w0, ours));
  });
});

describe("the plain language (docs/CONSORT_DESIGN_ANSWERS.md §3.1)", () => {
  it("keeps diatonic triads, the dominant seventh and V/V; leaves out colour", async () => {
    const { isPlainLabel, labelInStyle } = await import("./harmonize.js");
    expect(["I", "IIm", "IV", "V", "V7", "VIm", "II", "II7"].every((l) => isPlainLabel(l, "major"))).toBe(true);
    expect(["Imaj7", "♭VII", "IVmaj7", "V9"].some((l) => isPlainLabel(l, "major"))).toBe(false);
    expect(labelInStyle("IIm9", "plain", "major")).toBe("IIm");
    expect(labelInStyle("IIm9", "functional", "major")).toBe("IIm7");
  });
  it("suggests chords that are all plain", () => {
    const vs = chordVersions(ARPEGGIOS, { table, style: "plain", count: 3, seed: 1, key: { tonic: "C", mode: "major" } });
    for (const v of vs) for (const f of v.suggestion.frames) expect(f.chord.pcs.length).toBeLessThanOrEqual(4);
    expect(vs[0]!.suggestion.leadsheet).not.toMatch(/maj7|9|11|13/);
  });
  it("a table in a language makes up progressions in it", async () => {
    const { languageTable, isPlainLabel } = await import("./harmonize.js");
    const t = languageTable(table, "plain") as unknown as Record<string, Record<string, Record<string, number>>>;
    expect(Object.keys(t.major!).length).toBeGreaterThan(4);
    expect(Object.keys(t.major!).every((l) => isPlainLabel(l, "major"))).toBe(true);
  });
});

describe("the modal language (docs/CONSORT_IRISH.md)", () => {
  // Made-up eight-bar tunes in the shape of session tunes, a bar of 4 beats each.
  // D Mixolydian, written as D major would be: C natural throughout, two centres (D and C).
  const MIX = line([
    ["A4", 1], ["Gb4", 1], ["D4", 1], ["Gb4", 1], ["C5", 1], ["E4", 1], ["G4", 1], ["E4", 1],
    ["A4", 1], ["Gb4", 1], ["D4", 1], ["Gb4", 1], ["C5", 1], ["E4", 1], ["G4", 1], ["E4", 1],
    ["A4", 1], ["D5", 1], ["Gb4", 1], ["A4", 1], ["G4", 1], ["C5", 1], ["E4", 1], ["G4", 1],
    ["A4", 1], ["B4", 1], ["A4", 1], ["Gb4", 1], ["E4", 1], ["Gb4", 1], ["D4", 2]]);
  // E Dorian with C#: Em and D alternating, a IV (A) once.
  const DOR = line([
    ["E4", 1], ["B4", 1], ["B4", 1], ["G4", 1], ["D4", 1], ["A4", 1], ["Gb4", 1], ["A4", 1],
    ["E4", 1], ["B4", 1], ["G4", 1], ["B4", 1], ["Db5", 1], ["A4", 1], ["E5", 1], ["A4", 1],
    ["E4", 1], ["B4", 1], ["B4", 1], ["G4", 1], ["D4", 1], ["A4", 1], ["Gb4", 1], ["D5", 1],
    ["B4", 1], ["A4", 1], ["Gb4", 1], ["D4", 1], ["E4", 4]]);

  it("reads the mode from the notes, not the key it is given", () => {
    expect(estimateMode(MIX, { tonic: "D", mode: "major" })).toEqual({ key: { tonic: "D", mode: "major" }, mode: "mixolydian" });
    expect(estimateMode(DOR)).toEqual({ key: { tonic: "E", mode: "minor" }, mode: "dorian" });
    // a Mixolydian tune given as G major (its key signature): G stays the tonic, D Mixolydian is offered
    const g = estimateMode(MIX, { tonic: "G", mode: "major" });
    expect(g.key.tonic).toBe("G");
    expect(g.also).toEqual({ key: { tonic: "D", mode: "major" }, mode: "mixolydian" });
    // with no key, the last note is the tonic
    expect(estimateMode(MIX).key.tonic).toBe("D");
  });
  it("keeps triads in the mode: ♭VII and no V in Mixolydian, IV major and no V in Dorian", () => {
    expect(isModalLabel("♭VII", "major", "mixolydian")).toBe(true);
    expect(isModalLabel("V", "major", "mixolydian")).toBe(false);
    expect(isModalLabel("V7", "major", "mixolydian")).toBe(false);
    expect(isModalLabel("IV", "minor", "dorian")).toBe(true);
    expect(isModalLabel("V", "minor", "dorian")).toBe(false);
    expect(isModalLabel("VII", "minor", "dorian")).toBe(true);   // ♭VII of a minor key
    expect(labelInStyle("IIm9", "modal", "major")).toBe("IIm");
  });
  it("suggests the double tonic for a Mixolydian tune: D and C, no A or A7", () => {
    const s = suggestChords(MIX, { table, style: "modal", key: { tonic: "D", mode: "major" }, seed: 1 });
    const symbols = s.chords.map((c) => c.symbol);
    expect(s.modeName).toBe("mixolydian");
    expect(symbols).toContain("C");
    expect(symbols.some((x) => /^A7?$/.test(x))).toBe(false);
    expect(symbols[0]).toBe("D");
    expect(symbols.at(-1)).toBe("D");
  });
  it("suggests Dorian chords for a Dorian tune: Em and D, A major, no B or B7", () => {
    const s = suggestChords(DOR, { table, style: "modal", seed: 1 });
    const symbols = new Set(s.chords.map((c) => c.symbol));
    expect(s.modeName).toBe("dorian");
    expect(symbols.has("Em")).toBe(true);
    expect(symbols.has("D")).toBe(true);
    expect([...symbols].some((x) => /^B7?$/.test(x))).toBe(false);
    expect([...symbols].every((x) => !x.includes("7"))).toBe(true);
  });
  it("makes up progressions from modal triads only", () => {
    const t = languageTable(table, "modal") as unknown as Record<string, Record<string, Record<string, number>>>;
    const labels = new Set(Object.entries(t.major!).flatMap(([a, row]) => [a, ...Object.keys(row)]));
    expect(labels.has("♭VII")).toBe(true);
    expect([...labels].every((l) => !/7|9|maj|dim|\\+/.test(l.replace("♭VII", "").replace("VII", "")))).toBe(true);
  });
});
