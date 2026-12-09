import { describe, expect, it } from "vitest";
import { framesFromLeadsheet, applyEdits, editNotes, editChoices, editWords, sanitizeEdits, type NoteEdit } from "./index.js";

const n = (pitch: number, startTick: number, durationTicks = 480) => ({ pitch, startTick, durationTicks });
// E4 F4 G4 E4, a beat each, over C: F4 passes from E4 to G4.
const notes = [n(64, 0), n(65, 480), n(67, 960), n(64, 1440)];
const frames = framesFromLeadsheet("C | G7");

describe("edits", () => {
  it("changes a pitch, rests a note, holds the one before over it", () => {
    const e: NoteEdit[] = [
      { part: "t", tick: 480, op: { kind: "pitch", pitch: 67 } },
      { part: "t", tick: 1440, op: { kind: "hold" } },
    ];
    expect(editNotes(notes, e, "t")).toEqual([n(64, 0), n(67, 480), n(67, 960, 960)]);
    expect(editNotes(notes, [{ part: "t", tick: 0, op: { kind: "rest" } }], "t")).toEqual(notes.slice(1));
    expect(editNotes(notes, e, "other")).toEqual(notes);
    expect(notes[1]!.pitch).toBe(65); // a copy
  });

  it("skips an edit whose note is gone", () => {
    const e: NoteEdit[] = [{ part: "t", tick: 480, op: { kind: "rest" } }, { part: "t", tick: 480, op: { kind: "pitch", pitch: 60 } }];
    expect(editNotes(notes, e, "t")).toHaveLength(3);
  });

  it("applies edits to an arrangement's parts, by part id", () => {
    const r = { parts: [{ part: { id: "a" }, notes }, { part: { id: "b" }, notes }] } as never;
    const out = applyEdits(r, [{ part: "b", tick: 0, op: { kind: "rest" } }]) as unknown as { parts: { notes: unknown[] }[] };
    expect(out.parts[0]!.notes).toBe(notes);
    expect(out.parts[1]!.notes).toHaveLength(3);
    expect(applyEdits(r, [])).toBe(r);
  });

  it("offers the chord's degrees, steps, a passing note, a hold and a rest", () => {
    const c = editChoices(notes, 1, frames);
    expect(c[0]!.current).toBe(true);
    expect(c[0]!.label).toBe("11 (F4), as it is");
    const labels = c.map((x) => x.label);
    expect(labels).toContain("5 (G4)");
    expect(labels).toContain("3 (E4)");
    // E4 to G4 is a minor third: F4 (as it is) or F♯4 between them.
    expect(labels.filter((l) => l.startsWith("passing:"))).toEqual(["passing: ♯11 (F♯4), between E4 and G4"]);
    expect(labels).toContain("hold E4 over (3)");
    expect(labels[labels.length - 1]).toBe("rest");
  });

  it("offers a passing note between neighbours a third apart", () => {
    // C4 then (x) then E4: the passing note is D4.
    const line = [n(60, 0), n(67, 480), n(64, 960)];
    const c = editChoices(line, 1, framesFromLeadsheet("C"));
    expect(c.find((x) => x.label.startsWith("passing"))?.label).toBe("passing: 9 (D4), between C4 and E4");
  });

  it("keeps choices in a range", () => {
    const c = editChoices(notes, 1, frames, { low: 64, high: 66 });
    expect(c.filter((x) => x.op.kind === "pitch").every((x) => x.op.kind === "pitch" && x.op.pitch >= 64 && x.op.pitch <= 66)).toBe(true);
  });

  it("says an edit in words", () => {
    expect(editWords({ part: "t", tick: 480, op: { kind: "pitch", pitch: 67 } }, "Tenor", notes[1], frames[0], 1)).toBe("Tenor, bar 1 (C): F4 → G4 (5)");
    expect(editWords({ part: "t", tick: 480, op: { kind: "hold" } }, "Tenor", notes[1], frames[0])).toBe("Tenor (C): F4 → the note before, held over");
  });
});

describe("saved edits", () => {
  it("keeps the well-formed ones", () => {
    expect(sanitizeEdits([{ part: "a", tick: 0, op: { kind: "rest" } }, { part: "a", tick: 0, op: { kind: "pitch", pitch: 300 } }, null, { tick: 1 }]))
      .toEqual([{ part: "a", tick: 0, op: { kind: "rest" } }]);
    expect(sanitizeEdits("x")).toEqual([]);
  });
});

describe("spelling in the choices", () => {
  it("spells each choice from the chord", () => {
    const c = editChoices([n(62, 0)], 0, framesFromLeadsheet("Dm7"));
    expect(c.map((x) => x.label)).toContain("7 (C♯4)");
    expect(c.map((x) => x.label)).not.toContain("7 (D♭4)");
  });
});

describe("spelling in the key", () => {
  it("spells a choice by the key when it is in it", () => {
    // Over A7 in C: the passing note between C♯4 and E4 is D4, and A7's 3rd is C♯4.
    const line = [n(61, 0), n(63, 480), n(64, 960)];
    const c = editChoices(line, 1, framesFromLeadsheet("A7"), { key: { tonicPc: 0, mode: "major" } });
    const labels = c.map((x) => x.label);
    expect(labels).toContain("passing: 11 (D4), between C♯4 and E4");
    expect(labels).toContain("3 (C♯4)");
    expect(labels[0]).toBe("♯11 (D♯4), as it is");
  });
});
