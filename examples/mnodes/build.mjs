#!/usr/bin/env node
/**
 * Build the MNodes versions: each one Script's code, and the project
 * description that Claude Desktop's MNodes extension turns into a .mnprt.
 *
 *   node examples/mnodes/build.mjs
 *
 * Writes, for Rosette:
 *   rosette/rosette.js     the Script's code, readable, to paste or to link with
 *                          the Script node's File (it reloads on every save)
 *   rosette/project.json   the create_project description (nodes, settings,
 *                          cables, Front Panel), the code inside it
 *
 * The harmony comes from the suite itself, so there is one source of truth:
 * ProgGenie's corpus transitions (@enkerli/proggen's data), pruned to the
 * common chords and their likeliest successors, each realized in C with
 * @enkerli/theory; and the chord dictionary's qualities, for naming held notes.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { realizeLabel, splitLabel, startLabel, labelMass } from "@enkerli/proggen";
import { getAllQualities, displaySuffix } from "@enkerli/theory";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const TABLE = JSON.parse(readFileSync(join(ROOT, "packages/proggen/src/data/transitions.json"), "utf8"));

const KEEP_LABELS = 36;   // the commonest chords of each mode
const KEEP_NEXT = 6;      // each one's likeliest successors among them

/** Chord text in ASCII: MNodes is a JUCE app, and plain ASCII is safe in every String it makes. */
export const ascii = (s) => s.replace(/♭/g, "b").replace(/♯/g, "#").replace(/°/g, "dim").replace(/ø/g, "m7b5")
  .replace(/Δ/g, "maj").replace(/[^\x20-\x7e]/g, "");

/** The pruned table for one mode: { start, next: {label: [[label, weight]]}, pcs: {label: [rootPc, pcs, suffix]} }. */
export function pruneMode(table, mode) {
  const mass = [...labelMass(table)].sort((a, b) => b[1] - a[1]);   // [[label, total], ...] most common first
  const kept = mass.slice(0, KEEP_LABELS).map(([l]) => l).filter((l) => realizeLabel(l, { tonic: "C", mode }));
  const keep = new Set(kept);
  const next = {}, pcs = {};
  for (const l of kept) {
    const row = Object.entries(table[l] || {}).filter(([n]) => keep.has(n) && n !== l)
      .sort((a, b) => b[1] - a[1]).slice(0, KEEP_NEXT);
    if (row.length) next[ascii(l)] = row.map(([n, w]) => [ascii(n), w]);
    const r = realizeLabel(l, { tonic: "C", mode });
    pcs[ascii(l)] = [r.rootPc, r.pcs, ascii(splitLabel(l).suffix)];
  }
  let start = startLabel(table, mode);
  if (!next[ascii(start)]) start = kept.find((l) => next[ascii(l)]);
  return { start: ascii(start), next, pcs };
}

/** The dictionary's qualities as [12-bit interval mask, ASCII suffix], the common ones first (they win a tie). */
export function qualities() {
  const FIRST = ["maj", "min", "7", "maj7", "min7", "dim", "m7b5", "dim7", "6", "m6", "sus4", "sus2", "aug", "9", "min9", "maj9"];
  const all = getAllQualities().slice().sort((a, b) => {
    const ia = FIRST.indexOf(a.key), ib = FIRST.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const seen = new Set(), out = [];
  for (const q of all) {
    const mask = q.pcs.reduce((m, pc) => m | (1 << (((pc % 12) + 12) % 12)), 0);
    if (seen.has(mask)) continue;
    seen.add(mask);
    out.push([mask, ascii(displaySuffix(q.key))]);
  }
  return out;
}

/** Plain JavaScript from an ES module: its `export` keywords taken off (the Script has no modules). */
const unexport = (src) => src.replace(/^export (const|function|let)/gm, "$1");

export function rosetteCode() {
  const harmony = { major: pruneMode(TABLE.major, "major"), minor: pruneMode(TABLE.minor, "minor") };
  const head = [
    "// Rosette: a harmonic phase sequencer for MNodes, from the Enkerli music suite (Public Domain, CC0).",
    "// Built by examples/mnodes/build.mjs from src/rosette-core.js and src/rosette-mnodes.js: edit those, not this.",
    "// The harmony: ProgGenie's corpus transitions (pruned) and the suite's chord dictionary.",
    "",
    "const HARMONY = " + JSON.stringify(harmony) + ";",
    "const QUALITIES = " + JSON.stringify(qualities()) + ";",
    "",
  ].join("\n");
  const code = head + unexport(readFileSync(join(HERE, "src/rosette-core.js"), "utf8")) + "\n" +
    readFileSync(join(HERE, "src/rosette-mnodes.js"), "utf8");
  if (/[^\x00-\x7e\n]/.test(code)) throw new Error("rosette: the Script must be plain ASCII (MNodes is a JUCE app)");
  return code;
}

/** The create_project description: the Script, its Scene, the input notes, two voices, a reverb, MIDI out to the DAW. */
export function rosetteProject(code) {
  return {
    name: "Rosette",
    type: "Instrument",
    category: "Sequencer",
    description: "A harmonic phase sequencer: petals turn at speeds that spread outward and play as they cross lines " +
      "you draw across the rosette, as Harmony Bloom has them; " +
      "the notes are tones of a corpus-driven progression (ProgGenie), thinned by density as MIDIcurator varies a clip. " +
      "Hold two or more notes to play over your own chord. From the Enkerli music suite.",
    tags: "sequencer, generative, polyrhythm, harmony, progression",
    bpm: 100,
    open: "perform",
    nodes: [
      { id: "midi_in", type: "MIDI In" },
      { id: "to_data", type: "MIDI To Data" },
      { id: "rosette", type: "Script", params: { inputs: 2, outputs: 2, midiOutputs: 2, tick: "60 a second", code } },
      { id: "scene", type: "Scene" },
      {
        id: "petal_voice", type: "Poly Module", voices: 8,
        graph: {
          ports: [{ dir: "in", kind: "midi", name: "Sub In (MIDI)" }, { dir: "out", kind: "audio", name: "Sub Out (Audio)" }],
          nodes: [
            { id: "pitch", type: "Voice Pitch" },
            { id: "gate", type: "Voice Gate" },
            { id: "hz", type: "Note To Freq" },
            { id: "string", type: "Karplus-Strong", params: { decay: 2.5, brightness: 0.7, damping: 0.2 } },
            { id: "level", type: "Volume", params: { gain: 0.3 } },
          ],
          connections: [
            "pitch.Note -> hz.Note",
            "hz.Hz -> string.Freq",
            "gate.Gate -> string.Trigger",
            "string.Out -> level.In",
            "level.Out -> out.Sub Out (Audio)",
          ],
        },
      },
      {
        id: "pad_voice", type: "Poly Module", voices: 6,
        graph: {
          ports: [{ dir: "in", kind: "midi", name: "Sub In (MIDI)" }, { dir: "out", kind: "audio", name: "Sub Out (Audio)" }],
          nodes: [
            { id: "pitch", type: "Voice Pitch" },
            { id: "gate", type: "Voice Gate" },
            { id: "hz", type: "Note To Freq" },
            { id: "osc", type: "Triangle" },
            { id: "env", type: "Envelope", params: { attack: 400, decay: 600, sustain: 0.7, release: 900 } },
            { id: "amp", type: "Volume" },
            { id: "level", type: "Volume", params: { gain: 0.12 } },
          ],
          connections: [
            "pitch.Note -> hz.Note",
            "hz.Hz -> osc.Frequency",
            "gate.Gate -> env.Gate",
            "env.CV -> amp.Gain",
            "osc.Out -> amp.In",
            "amp.Out -> level.In",
            "level.Out -> out.Sub Out (Audio)",
          ],
        },
      },
      { id: "room", type: "Reverb", params: { mix: 0.28, room: 0.6 } },
      { id: "audio_out", type: "Audio Out" },
      { id: "merge", type: "MIDI Merge" },
      { id: "midi_out", type: "MIDI Out" },
    ],
    connections: [
      "midi_in.In -> to_data.In",
      "to_data.Note Number -> rosette.In 1",
      "to_data.Gate -> rosette.In 2",
      "rosette.Out 1 -> scene.Objects",
      "rosette.MIDI 1 -> petal_voice.Sub In (MIDI)",
      "rosette.MIDI 2 -> pad_voice.Sub In (MIDI)",
      "rosette.MIDI 1 -> merge.A",
      "rosette.MIDI 2 -> merge.B",
      "merge.MIDI Out -> midi_out.Out",
      "petal_voice.Sub Out (Audio) -> room.L",
      "petal_voice.Sub Out (Audio) -> room.R",
      "pad_voice.Sub Out (Audio) -> room.L",
      "pad_voice.Sub Out (Audio) -> room.R",
      "room.L -> audio_out.Out 1",
      "room.R -> audio_out.Out 2",
    ],
    panel: { width: 520, height: 620, background: "#f4efe4", items: [{ node: "scene", x: 0, y: 0, w: 520, h: 620 }] },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const code = rosetteCode();
  mkdirSync(join(HERE, "rosette"), { recursive: true });
  writeFileSync(join(HERE, "rosette/rosette.js"), code);
  writeFileSync(join(HERE, "rosette/project.json"), JSON.stringify(rosetteProject(code), null, 2) + "\n");
  console.log(`rosette: ${code.length} characters of Script; rosette/project.json`);
}
