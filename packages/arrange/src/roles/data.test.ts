import { describe, expect, it } from "vitest";
import {
  applyRoles, framesFromLeadsheet, modeScale, readRole, realizeRole, sanitizeRoles, ROLE_LIBRARY, ROLE_MODES, ROLES, ROLE_WORDS, BARBERSHOP,
  type MelodyNote, type RoleSpec,
} from "../index.js";

const T = 480;
const n = (beat: number, beats: number, pitch: number): MelodyNote => ({ startTick: beat * T, durationTicks: beats * T, pitch, velocity: 90 });
const spec = (id: string) => ROLE_LIBRARY.find((r) => r.id === id)! as RoleSpec;
const bass = { range: [28, 60] as [number, number], comfortable: [36, 55] as [number, number] };
const mid = { range: [48, 76] as [number, number], comfortable: [52, 72] as [number, number] };

describe("role schema", () => {
  it("accepts every shipped role", () => {
    for (const r of ROLE_LIBRARY) expect(readRole(r)).toMatchObject({ ok: true });
  });
  it("rejects unknown fields and kinds, with their paths", () => {
    const bad = { ...spec("pulse"), colour: "red", rhythm: { kind: "answer", swung: true }, pitch: { kind: "chromatic" } };
    const r = readRole(bad);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.path).sort()).toEqual(["$.colour", "$.pitch.kind", "$.rhythm.swung"]);
  });
  it("checks numbers, degrees and UPI", () => {
    const r = readRole({
      ...spec("funky"), id: "Funky Bass",
      rhythm: { kind: "pattern", upi: "x..x", cycleBeats: 0 },
      pitch: { kind: "degrees", cycle: ["R", "b7"] },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.path).sort()).toEqual(["$.id", "$.pitch.cycle[1]", "$.rhythm.cycleBeats", "$.rhythm.upi"]);
  });
  it("needs a schema version it knows", () => {
    expect(readRole({ ...spec("held"), schemaVersion: 2 }).ok).toBe(false);
    expect(readRole([]).ok).toBe(false);
  });
  it("lists the library in the page's words", () => {
    expect(ROLES[0]).toBe("voiced");
    expect(ROLES).toContain("walking");
    expect(ROLE_WORDS.tamdilam).toBe("tamdilam thirds");
    expect(sanitizeRoles({ s: { bass: "walking", x: "nope" } })).toEqual({ s: { bass: "walking" } });
  });
});

describe("new roles", () => {
  // Two bars of C, then two of G7 and back to C, in 4/4.
  const frames = framesFromLeadsheet("C | F | G7 | C", { beatsPerBar: 4 });
  const lead = [n(0, 2, 72), n(2, 2, 74), n(4, 4, 76), n(8, 1, 74), n(9, 1, 72), n(10, 2, 71), n(12, 4, 72)];
  const voicedBass = [n(0, 4, 48), n(4, 4, 41), n(8, 4, 43), n(12, 4, 48)];
  const ctx = { frames, lead, part: bass, beatsPerBar: 4 };

  it("walking: a note a beat, the root on each change, a half step into the next root", () => {
    const w = realizeRole(spec("walking"), voicedBass, ctx);
    expect(w.map((x) => x.startTick / T)).toEqual([...Array(16).keys()]);
    for (const bar of [0, 1, 2, 3]) expect(w[bar * 4]!.pitch % 12).toBe(frames[bar]!.chord.rootPc);
    for (const bar of [0, 1, 2]) {
      const next = w[(bar + 1) * 4]!.pitch;
      expect(Math.abs(w[bar * 4 + 3]!.pitch - next)).toBe(1);
    }
    // Legato: each note lasts to the next.
    expect(w[0]!.durationTicks).toBeGreaterThan(T * 0.9);
    for (const x of w) expect(x.pitch).toBeGreaterThanOrEqual(28);
  });

  it("funky: the UPI figure, root, root, flat seven, octave", () => {
    const f = realizeRole(spec("funky"), voicedBass.slice(0, 1), { ...ctx });
    // 10010110 over two beats: steps of an eighth of two beats (a sixteenth).
    expect(f.slice(0, 4).map((x) => x.startTick)).toEqual([0, 3, 5, 6].map((s) => s * T / 4));
    const [r, r2, b7, oct] = f.slice(0, 4).map((x) => x.pitch);
    expect(r).toBe(48);
    expect(r2).toBe(48);
    expect(((b7! - 48) % 12 + 12) % 12).toBe(10);
    expect(oct).toBe(60);
    expect(f[0]!.durationTicks).toBe(Math.round((3 * T / 4) * 0.5));
  });

  it("comping: thirds and sevenths on the offbeats", () => {
    const c = realizeRole(spec("comping"), [n(0, 4, 64), n(8, 4, 65)], { ...ctx, part: mid });
    expect(c.slice(0, 2).map((x) => x.startTick)).toEqual([T / 2, 3 * T / 2]);
    // Over C: E then B; over G7 (bar 3): B then F.
    expect(c.slice(0, 2).map((x) => x.pitch % 12)).toEqual([4, 11]);
    const g7 = c.filter((x) => x.startTick >= 8 * T && x.startTick < 12 * T);
    expect(g7.slice(0, 2).map((x) => x.pitch % 12)).toEqual([11, 5]);
  });

  it("tamdilam: with the lead, a diatonic third below", () => {
    const t = realizeRole(spec("tamdilam"), [n(0, 16, 64)], { ...ctx, part: mid, key: { tonicPc: 0, mode: "major" } });
    expect(t.map((x) => x.startTick)).toEqual(lead.map((x) => x.startTick));
    // C5 E5 D5 ... a third below in C major: A4 B4 C5 B4 A4 G4 A4.
    expect(t.map((x) => x.pitch)).toEqual([69, 71, 72, 71, 69, 67, 69]);
  });

  it("tamdilam above: a third above in the mode, not the chords' key", () => {
    const wide = { range: [40, 90] as [number, number], comfortable: [40, 90] as [number, number] };
    // C5 D5 E5 D5 C5 B4 C5, a third above in G mixolydian (G A B C D E F): E5 F5 G5 F5 E5 D5 E5.
    const mixo = realizeRole(spec("tamdilam-above"), [n(0, 16, 76)], { ...ctx, part: wide, key: { tonicPc: 7, mode: "mixolydian" } });
    expect(mixo.map((x) => x.pitch)).toEqual([76, 77, 79, 77, 76, 74, 76]);
    // In G major the same line takes F#.
    const major = realizeRole(spec("tamdilam-above"), [n(0, 16, 76)], { ...ctx, part: wide, key: { tonicPc: 7, mode: "major" } });
    expect(major.map((x) => x.pitch)).toEqual([76, 78, 79, 78, 76, 74, 76]);
  });

  it("unison: the lead's notes, an octave or two away in a lower part", () => {
    const u = realizeRole(spec("unison"), voicedBass, ctx);
    expect(u.map((x) => x.startTick)).toEqual(lead.map((x) => x.startTick));
    expect(u.map((x) => x.pitch)).toEqual(lead.map((x) => x.pitch - 24));
  });

  it("Éthiopiques: the lead an octave below", () => {
    const e = realizeRole(spec("ethiopiques"), [n(0, 16, 60)], { ...ctx, part: mid });
    expect(e.map((x) => x.pitch)).toEqual(lead.map((x) => x.pitch - 12));
  });

  it("an imported role plays through applyRoles", () => {
    const pedal: RoleSpec = { schemaVersion: 1, id: "pedal", name: "tonic pedal", rhythm: { kind: "changes" }, duration: { kind: "untilChord" }, pitch: { kind: "pcs", mask: 1, relative: "tonic" } };
    expect(readRole(pedal).ok).toBe(true);
    const parts = BARBERSHOP.map((part, i) => ({ part, notes: i === 1 ? lead : voicedBass.map((x) => ({ ...x, pitch: x.pitch + 5 * i, channel: part.channel })) }));
    const r = applyRoles({ parts }, { bass: "pedal" }, { frames, beatsPerBar: 4, extra: [pedal] });
    const b = r.parts.find((p) => p.part.id === "bass")!.notes;
    expect(new Set(b.map((x) => x.pitch % 12))).toEqual(new Set([0]));
  });
});

describe("modes for diatonic roles", () => {
  it("the church modes are the major scale from each degree; minor is aeolian", () => {
    expect(ROLE_MODES).toContain("mixolydian");
    expect(modeScale("major")).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(modeScale("dorian")).toEqual([0, 2, 3, 5, 7, 9, 10]);
    expect(modeScale("phrygian")).toEqual([0, 1, 3, 5, 7, 8, 10]);
    expect(modeScale("lydian")).toEqual([0, 2, 4, 6, 7, 9, 11]);
    expect(modeScale("mixolydian")).toEqual([0, 2, 4, 5, 7, 9, 10]);
    expect(modeScale("minor")).toEqual([0, 2, 3, 5, 7, 8, 10]);
    expect(modeScale("aeolian")).toEqual(modeScale("minor"));
    expect(modeScale("locrian")).toEqual([0, 1, 3, 5, 6, 8, 10]);
  });
});
