import { describe, expect, it } from "vitest";
import { capture, lastPhrase, resample, toCSV, toJSON, toMidi, type Sample } from "./capture.js";
import { readSmfNotes } from "../../../packages/midi/src/index.ts";

/** Two phrases of breath, sampled every 3 ms. */
function breath(): Sample[] {
  const s: Sample[] = [];
  for (let t = 0; t <= 3000; t += 3) {
    const a = t > 100 && t < 900 ? Math.sin(((t - 100) / 800) * Math.PI) : 0;
    const b = t > 1500 && t < 2600 ? 0.8 * Math.sin(((t - 1500) / 1100) * Math.PI) : 0;
    s.push([t, Math.max(a, b)]);
  }
  return s;
}

describe("capture", () => {
  it("finds the last phrase, with margins", () => {
    const p = lastPhrase(breath())!;
    expect(p.from).toBeGreaterThan(1400);
    expect(p.from).toBeLessThan(1520);
    expect(p.to).toBeGreaterThan(2590);
    expect(p.to).toBeLessThan(2660);
    expect(lastPhrase([[0, 0], [10, 0]])).toBeNull();
  });

  it("resamples to 256 points for DrawnQurve", () => {
    const c = resample([[0, 0], [100, 1]], 0, 100, 256);
    expect(c.length).toBe(256);
    expect(c[0]).toBe(0);
    expect(c[255]).toBe(1);
    expect(c[128]).toBeCloseTo(128 / 255, 3);
  });

  it("keeps notes that overlap the phrase and exports JSON, CSV and MIDI", () => {
    const out = breath();
    const notes = [
      { t: 1550, note: 62, vel: 90, on: true }, { t: 2000, note: 64, vel: 80, on: true },
      { t: 2004, note: 62, vel: 0, on: false }, { t: 2550, note: 64, vel: 0, on: false },
    ];
    const p = capture(out, out, notes, "test phrase", new Date("2026-11-28T12:00:00Z"))!;
    expect(p.notes.map((n) => n.note)).toEqual([62, 64]);
    expect(p.curve256.length).toBe(256);
    expect(Math.max(...p.curve256)).toBeGreaterThan(0.75);
    const j = JSON.parse(toJSON(p));
    expect(j.format).toBe("suite-breath-phrase");
    expect(toCSV(p).split("\n")[0]).toBe("t_ms,source,value");
    const smf = toMidi(p);
    const back = readSmfNotes(smf);
    expect(back.notes.map((n) => n.pitch)).toEqual([62, 64]);
    // 14-bit breath: both CC2 and CC34 present
    const bytes = Array.from(smf);
    const has = (cc: number) => bytes.some((b, i) => (b & 0xf0) === 0xb0 && bytes[i + 1] === cc);
    expect(has(2) && has(34)).toBe(true);
  });
  it("keeps the bend too when there is some: raw and sent, in JSON and CSV", () => {
    const out = breath();
    const p = capture(out, out, [], "bend", new Date(0), { raw: [[1000, 0], [1600, 0.25], [2000, -0.1]], out: [[1600, 0.5]] })!;
    expect(p.bendRaw!.map(([, v]) => v)).toEqual([0.25, -0.1]);   // inside the phrase only
    expect(p.bendOut!.length).toBe(1);
    expect(toCSV(p)).toContain(",bend_raw,0.25");
    expect(JSON.parse(toJSON(p)).bendOut[0][1]).toBe(0.5);
    expect(capture(out, out, [], "none", new Date(0))!.bendRaw).toBeUndefined();
  });
});
