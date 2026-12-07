import { describe, expect, it } from "vitest";
import { noteCents, soundCents } from "./audio.js";

describe("cents for the page's sound and for files", () => {
  const curve = { stepTicks: 10, bend: [0], pressure: [1], slide: [0.5] };
  // A played singer's note, a played adaptive note, a played plain note, an as-written singer's note.
  const heard = [
    { pitch: 60, curve, singer: true, cents: -25 },
    { pitch: 64, curve, cents: -14 },
    { pitch: 67, curve },
    { pitch: 62, singer: true, cents: 50 },
  ];
  const chordTuned = heard.map((n) => ({ ...n, cents: 2 })); // a just tuning gave every note 2 cents

  it("keeps a singer's cents and perform's, and the chord tuning's for the rest", () => {
    expect(noteCents(heard, chordTuned).map((n) => n.cents)).toEqual([-25, -14, 2, 50]);
  });
  it("doesn't add cents already in a played note's bend to its pitch", () => {
    expect(soundCents(heard, chordTuned).map((n) => n.cents)).toEqual([0, 0, 2, 50]);
  });
});
