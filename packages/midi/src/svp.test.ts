import { describe, expect, it } from "vitest";
import { BLICKS_PER_QUARTER, DEFAULT_SVP_VOICE, pitchAndDetune, svpVoice, ticksToBlicks, writeSvp } from "./svp.js";

const counter = () => { let i = 0; return () => `id-${++i}`; };

describe("blicks", () => {
  it("are 705,600,000 to a quarter note", () => {
    expect(ticksToBlicks(480, 480)).toBe(BLICKS_PER_QUARTER);
    expect(ticksToBlicks(240, 480)).toBe(352_800_000);
    expect(ticksToBlicks(1, 480)).toBe(1_470_000);
    expect(ticksToBlicks(96, 96)).toBe(BLICKS_PER_QUARTER);
  });
  it("round a played (fractional) tick to whole blicks", () => {
    expect(ticksToBlicks(10.5, 480)).toBe(15_435_000);
    expect(Number.isInteger(ticksToBlicks(1 / 3, 480))).toBe(true);
  });
});

describe("pitch and detune", () => {
  it("keeps small offsets as cents on the written key", () => {
    expect(pitchAndDetune(64, -14)).toEqual({ pitch: 64, detune: -14 });
    expect(pitchAndDetune(70, -31.2)).toEqual({ pitch: 70, detune: -31 });
  });
  it("moves to the nearest key past half a semitone", () => {
    expect(pitchAndDetune(60, 70)).toEqual({ pitch: 61, detune: -30 });
    expect(pitchAndDetune(60, -120)).toEqual({ pitch: 59, detune: -20 });
  });
});

describe("voices", () => {
  it("defaults to Choir Voices #1", () => {
    expect(svpVoice(undefined)).toEqual(DEFAULT_SVP_VOICE);
    expect(svpVoice("").name).toBe("Choir Voices #1");
  });
  it("names any voice, filling in the rest", () => {
    expect(svpVoice("Liam")).toMatchObject({ name: "Liam", language: "english", backendType: "SVR3", version: "201" });
    expect(svpVoice("Someone New")).toMatchObject({ name: "Someone New", language: "english" });
    expect(svpVoice({ name: "Liam", language: "japanese" }).language).toBe("japanese");
  });
});

describe("writeSvp", () => {
  const tracks = [
    { name: "Lead", notes: [{ pitch: 64, startTick: 0, durationTicks: 480 }, { pitch: 67, startTick: 480, durationTicks: 960, cents: -14 }] },
    { name: "Bass", voice: "ASTERIAN II", notes: [{ pitch: 40, startTick: 0, durationTicks: 1440, lyrics: ".d uw" }] },
  ];
  const { project, text, warnings } = writeSvp(tracks, { bpm: 132, timeSignature: { beats: 3, beatType: 4 }, newId: counter() }) as
    { project: any; text: string; warnings: string[] };

  it("is JSON with SynthV's top-level keys", () => {
    expect(JSON.parse(text)).toEqual(project);
    expect(Object.keys(project)).toEqual(["version", "uuid", "time", "library", "tracks", "renderConfig", "projectMixer", "loopBegin", "loopEnd", "loopEnabled"]);
    expect(project.version).toBe(204);
    expect(warnings).toEqual([]);
  });

  it("carries the tempo and the metre", () => {
    expect(project.time).toEqual({ meter: [{ index: 0, numerator: 3, denominator: 4 }], tempo: [{ position: 0, bpm: 132 }], startTimeSeconds: 0 });
  });

  it("writes a track per part, named after it, its notes in a library group it refers to", () => {
    expect(project.tracks.map((t: any) => t.name)).toEqual(["Lead", "Bass"]);
    expect(project.library.map((g: any) => g.name)).toEqual(["Lead", "Bass"]);
    for (const [i, t] of project.tracks.entries()) {
      expect(t.groups).toHaveLength(1);
      expect(t.groups[0].groupID).toBe(project.library[i].uuid);
      expect(t.mainRef.groupID).toBe(t.mainGroup.uuid);
      expect(t.mainGroup.notes).toEqual([]);
      expect(Object.keys(t.mainGroup.parameters)).toEqual(["pitchDelta", "vibratoEnv", "loudness", "tension", "breathiness", "voicing", "gender", "toneShift", "mouthOpening"]);
    }
  });

  it("names each track's voice database", () => {
    expect(project.tracks[0].mainRef.database).toEqual({ name: "Choir Voices #1", language: "english", languageOverride: "", backendType: "SVR3", version: "205" });
    expect(project.tracks[1].mainRef.database.name).toBe("ASTERIAN II");
  });

  it("writes notes in blicks, cents as detune, a neutral syllable unless given one", () => {
    const [a, b] = project.library[0].notes;
    expect(a).toMatchObject({ musicalType: "singing", lyrics: "la", onset: 0, duration: BLICKS_PER_QUARTER, pitch: 64, detune: 0 });
    expect(b).toMatchObject({ onset: BLICKS_PER_QUARTER, duration: 2 * BLICKS_PER_QUARTER, pitch: 67, detune: -14 });
    expect(Object.keys(a)).toEqual(["uuid", "musicalType", "lyrics", "phonemes", "accent", "onset", "duration", "pitch", "detune", "attributes", "takes"]);
    expect(project.library[1].notes[0]).toMatchObject({ lyrics: ".d uw", duration: 3 * BLICKS_PER_QUARTER });
  });

  it("gives every id once", () => {
    const ids = [project.uuid, ...project.library.flatMap((g: any) => [g.uuid, ...g.notes.map((n: any) => n.uuid)]),
      ...project.tracks.flatMap((t: any) => [t.mainRef.uuid, t.mainGroup.uuid, t.groups[0].uuid])];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("makes random ids of SynthV's shapes without newId", () => {
    const p = writeSvp(tracks).project as any;
    expect(p.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(p.library[0].notes[0].uuid).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("played notes", () => {
  it("keeps fractional timing, cuts an overlap at the next onset, and clamps before zero", () => {
    const { project } = writeSvp([{ name: "Lead", notes: [
      { pitch: 60, startTick: -6.2, durationTicks: 500 },
      { pitch: 62, startTick: 483.7, durationTicks: 470 },
    ] }], { newId: counter() }) as { project: any };
    const [a, b] = project.library[0].notes;
    expect(a.onset).toBe(0);
    expect(b.onset).toBe(ticksToBlicks(483.7));
    expect(a.duration).toBe(b.onset);
    expect(b.duration).toBe(ticksToBlicks(483.7 + 470) - b.onset);
  });

  it("sings one of two notes that start together, and says so", () => {
    const { project, warnings } = writeSvp([{ name: "Pad", notes: [
      { pitch: 60, startTick: 0, durationTicks: 480 }, { pitch: 64, startTick: 0, durationTicks: 480 },
    ] }]) as { project: any; warnings: string[] };
    expect(project.library[0].notes).toHaveLength(1);
    expect(project.library[0].notes[0].pitch).toBe(64);
    expect(warnings[0]).toMatch(/Pad: 1 note/);
  });

  it("moves a pickup so the first full bar starts on a bar line", () => {
    const { project } = writeSvp([{ name: "Lead", notes: [{ pitch: 60, startTick: 0, durationTicks: 480 }] }],
      { barStart: 480, timeSignature: { beats: 4, beatType: 4 } }) as { project: any };
    expect(project.library[0].notes[0].onset).toBe(3 * BLICKS_PER_QUARTER);
  });
});
