import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, voiceLeading, voiceLeadingSummary, moveWords, moveShort, changeWords, voiceLeadingSummaryWords } from "./index.js";

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const m = (s: string) => {
  const r = /^([A-G](?:b|#)?)(-?\d)$/.exec(s)!;
  return NAMES[r[1]!]! + 12 * (Number(r[2]) + 1);
};
const BAR = 1920;
/** One whole note per bar; "-" holds the bar before. */
const part = (name: string, bars: string[]) => {
  const notes: { pitch: number; startTick: number; durationTicks: number }[] = [];
  bars.forEach((b, i) => {
    if (b === "-") notes[notes.length - 1]!.durationTicks += BAR;
    else if (b !== "r") notes.push({ pitch: m(b), startTick: i * BAR, durationTicks: BAR });
  });
  return { name, notes };
};

describe("voice leading", () => {
  it("names the ii–V–I guide tones", () => {
    const frames = framesFromLeadsheet("Dm7 | G7 | Cmaj7");
    const parts = [part("Alto", ["C4", "B3", "B3"]), part("Tenor", ["F3", "F3", "E3"])];
    const vl = voiceLeading(parts, frames);
    expect(vl).toHaveLength(2);
    const [a, b] = vl;
    // Dm7 → G7: C (♭7) falls to B (3); F (♭3) is struck again and becomes the ♭7.
    expect(a!.moves.map((x) => x.tag)).toEqual(["seventh-resolves", "third-to-seventh"]);
    // G7 → Cmaj7: B (3) held as the 7th; F (♭7) falls to E (3).
    expect(b!.moves[0]!.kind).toBe("common");
    expect(b!.moves[1]!.tag).toBe("seventh-resolves");
    expect(moveShort(b!.moves[1]!)).toBe("7→3");
    expect(moveWords(a!.moves[0]!)).toBe("Alto steps down a half step (♭7 → 3): the 7th resolves to the 3rd");
  });

  it("tells a held note from a struck one, and skips resting parts", () => {
    const frames = framesFromLeadsheet("C | F | G7");
    const parts = [part("Lead", ["C4", "-", "B3"]), part("Bass", ["r", "F2", "G2"])];
    const vl = voiceLeading(parts, frames);
    expect(vl[0]!.moves.map((x) => [x.name, x.kind])).toEqual([["Lead", "held"]]);
    expect(vl[1]!.moves.map((x) => [x.name, x.kind, x.semis])).toEqual([["Lead", "step", -1], ["Bass", "step", 2]]);
  });

  it("names the leading tone rising out of a dominant", () => {
    const vl = voiceLeading([part("Lead", ["B3", "C4"])], framesFromLeadsheet("G7 | C"));
    expect(vl[0]!.moves[0]!.tag).toBe("leading-tone");
  });

  it("warns of parallel fifths and octaves, and of crossings", () => {
    const frames = framesFromLeadsheet("C | D");
    const fifths = voiceLeading([part("A", ["G4", "A4"]), part("B", ["C4", "D4"])], frames)[0]!;
    expect(fifths.warnings).toEqual([{ kind: "parallel-fifths", parts: [0, 1] }]);
    const octaves = voiceLeading([part("A", ["C5", "D5"]), part("B", ["C4", "D4"])], frames)[0]!;
    expect(octaves.warnings[0]!.kind).toBe("parallel-octaves");
    const contrary = voiceLeading([part("A", ["G4", "F#4"]), part("B", ["C4", "D4"])], frames)[0]!;
    expect(contrary.warnings).toEqual([]);
    const crossing = voiceLeading([part("A", ["E4", "D4"]), part("B", ["C4", "F#4"])], frames)[0]!;
    expect(crossing.warnings.map((w) => w.kind)).toEqual(["crossing"]);
    expect(changeWords(crossing, ["A", "B"])).toContain("crossing (A, B)");
  });

  it("counts an arrangement's moves", () => {
    const frames = framesFromLeadsheet("Dm7 | G7 | Cmaj7");
    const s = voiceLeadingSummary(voiceLeading([part("Alto", ["C4", "B3", "B3"]), part("Bass", ["D2", "G2", "C2"])], frames));
    // The alto: ♭7 → 3, then the 3rd held into the 7th.
    expect(s).toMatchObject({ changes: 2, common: 1, step: 1, leap: 2, named: 2, parallels: 0, crossings: 0 });
    expect(s.meanSemis).toBeGreaterThan(0);
    expect(voiceLeadingSummaryWords(s)).toBe("2 chord changes: 1 common tone, 1 by step, 2 leaps; 2 named moves");
  });
});
