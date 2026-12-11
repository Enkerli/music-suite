// Listen and choose: the ear's logic, on Consort's real engine (no mocks).
import { describe, expect, it } from "vitest";
import {
  TUNES, readTune, NEUTRAL_EAR, DIMENSIONS, ENSEMBLES, pairFor, nextPair, nextDimension, choose, forget,
  earLines, pickWords, settingsOf, difference, AUDIBLE, otherEnsemble, notesOf, arrangeFor,
} from "./ear.js";

const tunes = TUNES.map((t) => readTune(t.text, t.title));

describe("the tunes", () => {
  it("every built-in tune reads, with its own chords", () => {
    for (const t of tunes) {
      expect(t.notes.length).toBeGreaterThan(10);
      expect(t.frames.length).toBeGreaterThan(3);
      expect(t.bpm).toBeGreaterThan(40);
    }
  });
  it("a tune without chord symbols is refused with a plain reason", () => {
    expect(() => readTune("X:1\nT:Bare\nM:4/4\nL:1/4\nK:C\nC D E F|G4|]")).toThrow(/no chord symbols/);
  });
});

describe("a pair differs in one way only", () => {
  it("its two ears differ only on the dimension asked", () => {
    for (const d of DIMENSIONS) {
      const p = pairFor(tunes[0], NEUTRAL_EAR, d.id);
      const [a, b] = p.options.map((o) => o.ear);
      const differing = Object.keys(a).filter((k) => k !== "decided" && a[k] !== b[k]);
      expect(differing).toEqual([d.id]);
    }
  });
  it("the ensemble pair sets this ensemble against another", () => {
    const p = pairFor(tunes[0], NEUTRAL_EAR, "section");
    expect(p.options.map((o) => o.value)).toEqual(["satb", otherEnsemble("satb")]);
    expect(p.difference).toBe(1);
  });
  it("a question with no audible difference is skipped, and said to be", () => {
    // A choir arranges Ode to Joy on chord notes either way, so plain-or-richer has nothing to tell apart.
    const { pair, quiet } = nextPair(tunes[0], NEUTRAL_EAR);
    expect(pair.difference).toBeGreaterThanOrEqual(AUDIBLE);
    expect(quiet).toContain("tension");
    expect(pair.dim).not.toBe("tension");
  });
  it("difference is 0 for the same arrangement and positive for a real change", () => {
    const a = arrangeFor(tunes[0], NEUTRAL_EAR);
    expect(difference(a, a)).toBe(0);
    expect(difference(a, arrangeFor(tunes[0], { ...NEUTRAL_EAR, smooth: 0.3 }))).toBeGreaterThan(0);
  });
});

describe("choosing", () => {
  it("a pick moves the ear, marks the question decided, and names the workbench control", () => {
    const p = pairFor(tunes[0], NEUTRAL_EAR, "smooth");
    const ear = choose(NEUTRAL_EAR, p, 0);
    expect(ear.smooth).toBe(2.5);
    expect(ear.decided).toEqual(["smooth"]);
    expect(pickWords(p, 0)).toBe("Noted: you chose smoother. In the full workbench, this is Smooth, in the Texture layer.");
    expect(earLines(ear)).toEqual([{ id: "smooth", words: "You like smooth inner voices", workbench: "Smooth, in the Texture layer" }]);
  });
  it("the next question is a new one, and none is left once all are decided", () => {
    let ear = NEUTRAL_EAR;
    expect(nextDimension(ear)).toBe("tension");
    for (const d of DIMENSIONS) ear = choose(ear, pairFor(tunes[0], ear, d.id), 1);
    expect(nextDimension(ear)).toBe(null);
    expect(earLines(ear)).toHaveLength(DIMENSIONS.length);
  });
  it("choosing another ensemble says so in your ear", () => {
    const p = pairFor(tunes[1], NEUTRAL_EAR, "section");
    const ear = choose(NEUTRAL_EAR, p, 1);
    expect(ear.section).toBe(otherEnsemble("satb"));
    expect(earLines(ear)[0].words).toBe(`You chose the ${ENSEMBLES[ear.section].name.toLowerCase()} for this tune`);
  });
  it("forgetting a line puts it back to neutral and opens the question again", () => {
    const ear = choose(NEUTRAL_EAR, pairFor(tunes[0], NEUTRAL_EAR, "holds"), 1);
    const back = forget(ear, "holds");
    expect(back.holds).toBe(NEUTRAL_EAR.holds);
    expect(back.decided).toEqual([]);
    expect(earLines(back)).toEqual([]);
  });
});

describe("the ear stands for workbench settings", () => {
  it("settingsOf carries the ensemble and the five controls, and nothing else changes", () => {
    const st = settingsOf({ ...NEUTRAL_EAR, section: "barbershop", tension: 0.15, smooth: 2.5, holds: 0.9 });
    expect(st.section).toBe("barbershop");
    expect(st.shape).toMatchObject({ tension: 0.15, holds: 0.9, independence: 0, space: 0 });
    expect(st.voicing.smooth).toBe(2.5);
  });
  it("what's heard is every part, spread across the stereo field", () => {
    const notes = notesOf(arrangeFor(tunes[0], NEUTRAL_EAR));
    const pans = [...new Set(notes.map((n) => n.pan))];
    expect(pans).toHaveLength(4);
    expect(Math.min(...pans)).toBeLessThan(0);
    expect(Math.max(...pans)).toBeGreaterThan(0);
  });
});
