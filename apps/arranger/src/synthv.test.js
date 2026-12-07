import { describe, expect, it } from "vitest";
import { writeSvp } from "@enkerli/midi";
import { SYNTHV_VOICES, svpTracks } from "./synthv.js";
import { sanitizeSettings } from "./settings.js";

describe("SynthV from Consort", () => {
  const parts = [{ name: "Lead", channel: 0 }, { name: "Bass", channel: 3 }];
  const heard = [
    { pitch: 40, startTick: 2.5, durationTicks: 470, channel: 3, cents: -2 },
    { pitch: 67, startTick: -4, durationTicks: 240, channel: 0, cents: -31.2 },
    { pitch: 69, startTick: 241, durationTicks: 230, channel: 0, velocity: 90 },
  ];

  it("gives each part its own notes, as heard, in score order", () => {
    const t = svpTracks(parts, heard, { voice: "Choir Voices #1", parts: {} });
    expect(t.map((x) => x.name)).toEqual(["Lead", "Bass"]);
    expect(t[0].notes).toEqual([{ pitch: 67, startTick: -4, durationTicks: 240, cents: -31.2 }, { pitch: 69, startTick: 241, durationTicks: 230 }]);
    expect(t[1].notes).toHaveLength(1);
  });

  it("uses a part's own voice, else the one for all", () => {
    const t = svpTracks(parts, heard, { voice: "Liam", parts: { Bass: "ASTERIAN II" } });
    expect(t.map((x) => x.voice)).toEqual(["Liam", "ASTERIAN II"]);
  });

  it("makes a project SynthV reads: detune from the tuning, played onsets", () => {
    const { project } = writeSvp(svpTracks(parts, heard, sanitizeSettings(null).synthv), { bpm: 132 });
    const lead = project.library[0].notes;
    expect(lead[0]).toMatchObject({ onset: 0, pitch: 67, detune: -31, lyrics: "la" });
    expect(lead[1].onset).toBe(241 * 1_470_000);
    expect(project.tracks[1].mainRef.database.name).toBe("Choir Voices #1");
  });

  it("keeps voices in the settings, sanitized", () => {
    expect(SYNTHV_VOICES[0]).toBe("Choir Voices #1");
    expect(sanitizeSettings(null).synthv).toEqual({ voice: "Choir Voices #1", parts: {} });
    expect(sanitizeSettings({ synthv: { voice: "  Liam ", parts: { Bass: "NYL II", Tenor: "", X: 3 } } }).synthv)
      .toEqual({ voice: "Liam", parts: { Bass: "NYL II" } });
  });
});
