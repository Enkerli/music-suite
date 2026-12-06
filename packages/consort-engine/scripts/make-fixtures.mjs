// Writes fixtures/*.request.json: real Consort settings (the engine's own
// sections), a short tune, the three textures the page offers today.
// Run after `npm run build` (reads dist). node scripts/make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { SAX_SOLI, SATB, BARBERSHOP } from "@enkerli/arrange";

const TPB = 480;
// Original 4-bar line (not from any song): quarter and eighth notes, one held note.
const steps = [[0, 1, 76], [1, 0.5, 74], [1.5, 0.5, 72], [2, 1, 71], [3, 1, 72],
  [4, 1.5, 74], [5.5, 0.5, 72], [6, 2, 69],
  [8, 1, 71], [9, 1, 74], [10, 0.5, 77], [10.5, 0.5, 76], [11, 1, 74],
  [12, 3, 72]];
const melody = steps.map(([b, d, p]) => ({ startTick: b * TPB, durationTicks: d * TPB, pitch: p, velocity: 96 }));
const harmony = { kind: "leadsheet", text: "Cmaj7 | Am7 | Dm7 G7 | Cmaj7", tonic: "C", mode: "major" };
const base = { schemaVersion: 1, material: { ticksPerBeat: TPB, melody, harmony }, seed: 42, versions: 3 };

const fixtures = {
  "sax-soli": { ...base, texture: { kind: "block", parts: SAX_SOLI } },
  "satb": { ...base, seed: 7, texture: { kind: "block", parts: SATB } },
  "barbershop": { ...base, seed: 3, texture: { kind: "block", parts: BARBERSHOP } },
  "counter-two-lines": { ...base, seed: 11, texture: { kind: "counter", lines: [{ position: "below" }, { position: "above" }], grid: 0.5 } },
};
mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
for (const [name, req] of Object.entries(fixtures))
  writeFileSync(new URL(`../fixtures/${name}.request.json`, import.meta.url), JSON.stringify(req, null, 1) + "\n");
console.log(Object.keys(fixtures).join(", "));
