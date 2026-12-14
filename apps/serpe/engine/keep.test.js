import { describe, it, expect } from "vitest";
import { keepMemory, rememberHit, rememberTap, rememberPattern, rememberPlay, forget, lastPatternChange,
  keepWindow, keepTake, takeMidi, takeZip, takeStamp } from "./keep.js";
import { upiFamily, patternFacets } from "../library-facets.js";

const describeUPI = (u) => ({ family: upiFamily(u), ...patternFacets(u) });
const ids = () => { let n = 0; return () => `id-${String(++n).padStart(4, "0")}`; };
const text = (bytes) => new TextDecoder().decode(bytes);
const files = (zip) => {               // the names in a stored zip, from its local headers
  const v = new DataView(zip.buffer), out = [];
  for (let o = 0; v.getUint32(o, true) === 0x04034b50;) {
    const size = v.getUint32(o + 18, true), n = v.getUint16(o + 26, true);
    out.push(text(zip.slice(o + 30, o + 30 + n)));
    o += 30 + n + size;
  }
  return out;
};

// Serpe playing E(3,8) at 120 BPM (16ths: 125 ms a step), then two lanes from t = 2000.
function played() {
  const m = keepMemory();
  rememberPlay(m, 0);
  rememberPattern(m, { t: 0, upi: "E(3,8)", label: "E(3,8)", tempo: 120, group: 4, swing: 0 });
  for (const t of [0, 375, 750, 1000, 1375, 1750]) rememberHit(m, { t, lane: 0, name: "Pattern", note: 38, ch: 1, vel: t % 1000 ? 72 : 112, accent: t % 1000 === 0, ms: 110 });
  rememberPattern(m, { t: 2000, upi: "kick=E(3,8) / hat=E(5,8)", label: "kick=E(3,8) / hat=E(5,8)", tempo: 120, group: 4, swing: 0 });
  for (const t of [2000, 2375, 2750]) rememberHit(m, { t, lane: 0, name: "kick", note: 36, ch: 10, vel: 100, ms: 110 });
  for (const t of [2000, 2250, 2375, 2625, 2750]) rememberHit(m, { t, lane: 1, name: "hat", note: 42, ch: 10, vel: 80, ms: 110 });
  rememberTap(m, { t: 2010 }); rememberTap(m, { t: 2510, note: 60, vel: 90 });
  return m;
}

describe("Serpe's memory", () => {
  it("forgets what is older than two minutes, but keeps the pattern that was on stage", () => {
    const m = played();
    rememberHit(m, { t: 125000, lane: 0, name: "kick", note: 36, ch: 10, vel: 100, ms: 110 });
    expect(m.hits.map((h) => h.t)).toEqual([125000]);
    expect(m.changes.map((c) => c.upi)).toEqual(["kick=E(3,8) / hat=E(5,8)"]);
    expect(m.oldest).toBe(5000);
  });
  it("keeps a pattern only when something about it changed", () => {
    const m = keepMemory();
    rememberPattern(m, { t: 0, upi: "E(3,8)", label: "E(3,8)", tempo: 120 });
    rememberPattern(m, { t: 10, upi: "E(3,8)", label: "E(3,8)", tempo: 120 });
    rememberPattern(m, { t: 20, upi: "E(3,8)", label: "E(3,8)", tempo: 100 });
    expect(m.changes.map((c) => c.t)).toEqual([0, 20]);
    expect(lastPatternChange(m)).toBe(null);   // a tempo change isn't a new pattern
  });
  it("takes a change that settles over a render or two as one change", () => {
    const m = keepMemory();
    rememberPattern(m, { t: 0, upi: "E(5,8)", label: "E(5,8)", tempo: 120 });
    rememberPattern(m, { t: 1000, upi: "a=E(3,8) / b=E(5,8)", label: "E(5,8)", tempo: 120 });
    rememberPattern(m, { t: 1009, upi: "a=E(3,8) / b=E(5,8)", label: "a=E(3,8) / b=E(5,8)", tempo: 120 });
    expect(m.changes.map((c) => [c.t, c.label])).toEqual([[0, "E(5,8)"], [1000, "a=E(3,8) / b=E(5,8)"]]);
  });
});

describe("how far back Keep reaches", () => {
  const m = played(), bar = 2000;
  it("since the last pattern change", () => expect(keepWindow("since-change", m, 3000, bar)).toEqual({ from: 2000, to: 3000 }));
  it("the last bars, as far as memory goes", () => {
    expect(keepWindow("bars4", m, 3000, bar)).toEqual({ from: 0, to: 3000 });
    expect(keepWindow("bars4", m, 9000, 1000)).toBe(null);   // nothing played in those bars
  });
  it("since Play, and everything", () => {
    expect(keepWindow("since-play", m, 3000, bar)).toEqual({ from: 0, to: 3000 });
    expect(keepWindow("everything", m, 3000, bar)).toEqual({ from: 0, to: 3000 });
  });
  it("nothing before anything played", () => expect(keepWindow("everything", keepMemory(), 10, bar)).toBe(null));
});

describe("a kept Serpe take", () => {
  const m = played(), when = new Date(2026, 11, 13, 17, 40, 5);
  const k = keepTake({ mem: m, w: { from: 0, to: 3000 }, when, reach: "since-play", describe: describeUPI, id: ids(), count: 3 });

  it("has a notes lane per lane that played, your taps, and the patterns", () => {
    expect(k.take).toMatchObject({ format: "mtilt-take", piece: "serpe", title: "Take 3", seconds: 3, clock: { bpm: 120, meter: "4/4" }, keep: { reach: "since-play" } });
    expect(k.take.lanes.map((l) => [l.id, l.kind, l.name])).toEqual([
      ["lane-1", "notes", "Pattern"], ["lane-2", "notes", "kick"], ["lane-3", "notes", "hat"], ["taps", "notes", "Your taps"],
      ["patterns", "markers", "Patterns"], ["patterns-played", "seed", "Patterns as played"]]);
    expect(k.take.lanes.filter((l) => l.kind === "notes").every((l) => l.role === "drums")).toBe(true);   // the Take Player shows them as drums
    expect(k.folderName).toBe(`${takeStamp(when)} Take 3`);
    expect(k.notes).toBe(6 + 3 + 5 + 2);
  });

  it("keeps each pattern with when it played and what Serpe reads in it", () => {
    const f = k.files.find((x) => x.name.endsWith("state/patterns.json"));
    const { patterns } = JSON.parse(text(f.data));
    expect(patterns.map((p) => [p.at, p.seconds, p.upi])).toEqual([[0, 2, "E(3,8)"], [2, 1, "kick=E(3,8) / hat=E(5,8)"]]);
    expect(patterns[0]).toMatchObject({ tempo: 120, group: 4, family: "Euclidean", readings: ["E(3,8)"] });
    expect(patterns[1].layers).toContain("poly 2");
  });

  it("writes take.mid with a track per lane and a marker per pattern", () => {
    const mid = k.files.find((x) => x.name.endsWith("take.mid")).data;
    expect(text(mid.slice(0, 4))).toBe("MThd");
    expect(mid[11]).toBe(5);                                   // the conductor and four tracks
    const s = text(mid);
    expect(s).toContain("Pattern: E(3,8)");             // not "E(3,8)" alone, which reads as an E chord
    expect(s).toContain("Pattern: kick=E(3,8) / hat=E(5,8)");
    expect(mid.includes(0x9e)).toBe(true);                // taps go on channel 15 (0x9E), not the chord channel
    expect(s).toContain("Your taps");
  });

  it("gives the library the take and one item per pattern, each pointing at the take", () => {
    expect(k.item).toMatchObject({ id: "id-0001", kind: "clip", format: "mtilt-take", app: "serpe", title: "Serpe, Take 3",
      facets: { piece: "serpe", patterns: 2, taps: 2, lanes: "notes,markers,seed", families: "Euclidean" },
      payload: { folder: `~/Music/MTILT/Takes/Serpe/${k.folderName}`, patterns: ["id-0002", "id-0003"] } });
    expect(k.patternItems.map((p) => [p.kind, p.format, p.payload.upi, p.facets.seconds, p.provenance.derivedFrom[0].id]))
      .toEqual([["pattern", "upi", "E(3,8)", 2, "id-0001"], ["pattern", "upi", "kick=E(3,8) / hat=E(5,8)", 1, "id-0001"]]);
  });

  it("hands over one zip: the take folder for ~/Music/MTILT, the items for the suite library", () => {
    expect(files(takeZip(k.files, when))).toEqual([
      `Takes/Serpe/${k.folderName}/take.json`, `Takes/Serpe/${k.folderName}/take.mid`, `Takes/Serpe/${k.folderName}/state/patterns.json`,
      "Library/items/id-0001.json", "Library/items/id-0002.json", "Library/items/id-0003.json"]);
  });

  it("follows a tempo change, and keeps only the stretch asked for", () => {
    const m2 = played();
    rememberPattern(m2, { t: 2500, upi: "kick=E(3,8) / hat=E(5,8)", label: "kick=E(3,8) / hat=E(5,8)", tempo: 60, group: 4, swing: 0 });
    const k2 = keepTake({ mem: m2, w: { from: 2000, to: 3000 }, when, reach: "since-change", describe: describeUPI, id: ids() });
    expect(k2.take.lanes.map((l) => l.name)).toEqual(["kick", "hat", "Your taps", "Patterns", "Patterns as played"]);
    const mid = k2.files.find((x) => x.name.endsWith("take.mid")).data;
    const tempos = [...mid].reduce((n, b, i) => n + (b === 0xff && mid[i + 1] === 0x51 && mid[i + 2] === 3 ? 1 : 0), 0);
    expect(tempos).toBe(2);
    expect(k2.patternItems).toHaveLength(1);
  });

  it("is nothing when nothing played in the stretch", () => {
    expect(keepTake({ mem: played(), w: { from: 4000, to: 5000 }, when, reach: "bars4", id: ids() })).toBe(null);
  });
});

describe("takeMidi", () => {
  it("ends a note where its own next one starts", () => {
    const mid = takeMidi({ tracks: [{ name: "a", ch: 0, notes: [{ b: 0, len: 2, note: 60, vel: 100 }, { b: 1, len: 1, note: 60, vel: 100 }] }] });
    expect(text(mid.slice(0, 4))).toBe("MThd");
    expect(mid[11]).toBe(2);
  });
});
