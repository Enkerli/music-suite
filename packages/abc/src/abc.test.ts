import { describe, expect, it } from "vitest";
import { abcTuneMatches, listAbcTunes, parseKey, parseMeter, parseTempo, playOrder, readAbcTune } from "./index.js";

const TPB = 480;
const Q = TPB, E = TPB / 2;

const BOOK = `%abc-2.1
B: A small book for tests
L: 1/8

X: 0
T: A title page
K:

X: 1
T: The First Reel
T: Reel number one
R: reel
M: 4/4
K: D
|: "D"DEFG "A"A2 AB | "G"BAGF "A"E4 :|

X: 2
T: A Jig in Dorian
C: Anon.
R: jig
M: 6/8
Q: 3/8=100
K: Edor
B>cB (3EFG A | e3 E3 |]
`;

describe("listing a tune book", () => {
  const tunes = listAbcTunes(BOOK);
  it("keeps the tunes that have music, with their headers", () => {
    expect(tunes.map((t) => t.title)).toEqual(["The First Reel", "A Jig in Dorian"]);
    expect(tunes[0]).toMatchObject({ x: "1", rhythm: "reel", meter: "4/4", key: "D", book: "A small book for tests", titles: ["The First Reel", "Reel number one"] });
    expect(tunes[1]).toMatchObject({ x: "2", composer: "Anon.", key: "Edor" });
  });
  it("carries the file header in front of each tune", () => {
    expect(tunes[1]!.text.startsWith("B: A small book for tests\nL: 1/8\nX: 2")).toBe(true);
  });
  it("searches every word across the fields", () => {
    expect(tunes.filter((t) => abcTuneMatches(t, "jig dor")).map((t) => t.x)).toEqual(["2"]);
    expect(tunes.filter((t) => abcTuneMatches(t, "number one")).map((t) => t.x)).toEqual(["1"]);
    expect(tunes.filter((t) => abcTuneMatches(t, "")).length).toBe(2);
    expect(tunes.filter((t) => abcTuneMatches(t, "waltz")).length).toBe(0);
  });
});

describe("reading a tune", () => {
  const tunes = listAbcTunes(BOOK);
  it("plays a repeat out, with chords where they are written", () => {
    const t = readAbcTune(tunes[0]!.text, { ticksPerBeat: TPB });
    expect(t.title).toBe("The First Reel");
    expect(t.key).toEqual({ fifths: 2, mode: "major" });
    expect(t.time).toEqual({ beats: 4, beatType: 4 });
    expect(t.measures.map((m) => m.number)).toEqual(["1", "2", "1", "2"]);
    expect(t.notes.slice(0, 4).map((n) => n.pitch)).toEqual([62, 64, 66, 67]); // D E F♯ G
    expect(t.notes.length).toBe(2 * 12);
    expect(t.harmonies.slice(0, 4)).toEqual([
      { tick: 0, symbol: "D" }, { tick: 2 * Q, symbol: "A" }, { tick: 4 * Q, symbol: "G" }, { tick: 6 * Q, symbol: "A" },
    ]);
    expect(t.harmonies[4]).toEqual({ tick: 8 * Q, symbol: "D" });
    expect(t.pickup).toBe(false);
  });
  it("reads broken rhythm, triplets, a mode and a tempo", () => {
    const t = readAbcTune(tunes[1]!.text, { ticksPerBeat: TPB });
    expect(t.key).toEqual({ fifths: 1, mode: "minor" }); // E dorian, read as E minor
    expect(t.modeName).toBe("dorian");
    expect(t.warnings.join()).toMatch(/E dorian, read as E minor/);
    expect(t.tempo).toBe(150); // dotted quarter = 100 is 150 quarters
    const durs = t.notes.map((n) => n.durationTicks);
    expect(durs.slice(0, 3)).toEqual([E * 1.5, E / 2, E]); // B>c B
    expect(durs.slice(3, 6)).toEqual([Q / 3, Q / 3, Q / 3]); // (3EFG: three in the time of two eighths
    expect(t.notes[1]!.pitch).toBe(73); // c♯ from the dorian signature
    expect(t.measures.map((m) => m.lengthTicks)).toEqual([3 * Q, 3 * Q]);
  });
});

describe("repeats and endings", () => {
  it("takes first and second endings by pass", () => {
    const t = readAbcTune(`X:1\nM:2/4\nL:1/4\nK:C\n|: C D |1 E F :|2 G A || B c |]\n`, { ticksPerBeat: TPB });
    expect(t.notes.map((n) => n.pitch)).toEqual([60, 62, 64, 65, 60, 62, 67, 69, 71, 72]);
  });
  it("repeats from just after the last repeat played out", () => {
    expect(playOrder([
      { startRepeat: false, endRepeat: true, endings: null },
      { startRepeat: false, endRepeat: false, endings: null },
      { startRepeat: false, endRepeat: true, endings: null },
    ])).toEqual([0, 0, 1, 2, 1, 2]);
  });
  it("reads :: as an end and a start", () => {
    const t = readAbcTune(`X:1\nM:2/4\nL:1/2\nK:C\n|: C :: D :|\n`, { ticksPerBeat: TPB });
    expect(t.notes.map((n) => n.pitch)).toEqual([60, 60, 62, 62]);
  });
});

describe("notes", () => {
  const one = (body: string, key = "C", head = "M:4/4\nL:1/4\n") => readAbcTune(`X:1\n${head}K:${key}\n${body}\n`, { ticksPerBeat: TPB });
  it("keeps an accidental to the end of its bar, in its octave only", () => {
    expect(one("^F F f F | F").notes.map((n) => n.pitch)).toEqual([66, 66, 77, 66, 65]);
  });
  it("lets a natural cancel the key", () => {
    expect(one("F =F F G", "G").notes.map((n) => n.pitch)).toEqual([66, 65, 65, 67]);
  });
  it("reads octaves and lengths", () => {
    const t = one("C, c' C2 C/ C// C3/2");
    expect(t.notes.map((n) => n.pitch)).toEqual([48, 84, 60, 60, 60, 60]);
    expect(t.notes.map((n) => n.durationTicks)).toEqual([Q, Q, 2 * Q, Q / 2, Q / 4, 1.5 * Q]);
  });
  it("ties notes, across a bar too", () => {
    const t = one("C2 D2- | D C3");
    expect(t.notes.map((n) => [n.pitch, n.durationTicks])).toEqual([[60, 2 * Q], [62, 3 * Q], [60, 3 * Q]]);
  });
  it("keeps a chord's top note, and rests as time", () => {
    const t = one("[CEG]2 z G [C2E2]");
    expect(t.notes.map((n) => [n.pitch, n.startTick, n.durationTicks])).toEqual([[67, 0, 2 * Q], [67, 3 * Q, Q], [64, 4 * Q, 2 * Q]]);
  });
  it("leaves out grace notes, decorations, annotations and lyrics", () => {
    const t = readAbcTune(`X:1\nM:4/4\nL:1/4\nK:C\n{d}C !trill!D ~E "^loud"F |\nw: la la la la\n`, { ticksPerBeat: TPB });
    expect(t.notes.map((n) => n.pitch)).toEqual([60, 62, 64, 65]);
    expect(t.harmonies).toEqual([]);
  });
  it("finds a pickup", () => {
    const t = one("G | c2 e2 | g4 |]");
    expect(t.pickup).toBe(true);
    expect(t.measures[0]!.lengthTicks).toBe(Q);
  });
  it("defaults the unit to a sixteenth under 3/4", () => {
    const t = readAbcTune(`X:1\nM:2/4\nK:C\nC4 D4\n`, { ticksPerBeat: TPB });
    expect(t.notes.map((n) => n.durationTicks)).toEqual([Q, Q]);
  });
});

describe("voices", () => {
  const T = `X:1\nT:Melody and bass\nM:C|\nL:1/8\nK:F\nV:1\nf2c2 A2c2 |]\nV:2 clef=bass middle=d\nf4 c'4 |]\n`;
  it("takes the first voice as the melody and keeps the bass, at its sounding pitch", () => {
    const t = readAbcTune(T, { ticksPerBeat: TPB });
    expect(t.notes.map((n) => n.pitch)).toEqual([77, 72, 69, 72]);
    expect(t.voices.map((v) => v.id)).toEqual(["1", "2"]);
    expect(t.voices[1]!.clef).toBe("bass");
    expect(t.voices[1]!.notes.map((n) => n.pitch)).toEqual([53, 60]); // F3, C4
    expect(t.time).toEqual({ beats: 2, beatType: 2 });
  });
  it("reads chord symbols from another voice when the melody has none", () => {
    const t = readAbcTune(`X:1\nM:4/4\nL:1/4\nK:C\nV:1\nC D E F |]\nV:2\n"C"C,4 |]\n`, { ticksPerBeat: TPB });
    expect(t.harmonies).toEqual([{ tick: 0, symbol: "C" }]);
    expect(t.warnings.join()).toMatch(/voice 2/);
  });
});

describe("fields", () => {
  it("reads keys and modes", () => {
    expect(parseKey("G")).toMatchObject({ tonicPc: 7, mode: "major", fifths: 1 });
    expect(parseKey("Am")).toMatchObject({ tonicPc: 9, mode: "minor", fifths: 0 });
    expect(parseKey("ADor")).toMatchObject({ tonicPc: 9, mode: "minor", modeName: "dorian", fifths: 1 });
    expect(parseKey("D mixolydian")).toMatchObject({ tonicPc: 2, mode: "major", modeName: "mixolydian", fifths: 1 });
    expect(parseKey("Bb")).toMatchObject({ tonicPc: 10, fifths: -2 });
    expect(parseKey("F#m")).toMatchObject({ tonicPc: 6, mode: "minor", fifths: 3 });
    expect(parseKey("HP")).toMatchObject({ tonicPc: 9, fifths: 2 });
    expect(parseKey("none")).toMatchObject({ fifths: 0 });
    expect(parseKey("D clef=bass").clef).toEqual({ clef: "bass" });
    expect(parseKey("D exp ^f").acc).toEqual({ F: 1 });
  });
  it("reads metres and tempi", () => {
    expect(parseMeter("C")).toMatchObject({ beats: 4, beatType: 4 });
    expect(parseMeter("C|")).toMatchObject({ beats: 2, beatType: 2 });
    expect(parseMeter("(2+3)/8")).toMatchObject({ beats: 5, beatType: 8 });
    expect(parseTempo("1/4=120", 1 / 8)).toBe(120);
    expect(parseTempo('"Allegro" 1/2=60', 1 / 8)).toBe(120);
    expect(parseTempo("120", 1 / 8)).toBe(60);
  });
  it("refuses a tune with no notes", () => {
    expect(() => readAbcTune("X:1\nT:Empty\nK:C\n")).toThrow(/no notes/);
  });
});

describe("text", () => {
  it("makes ABC's accents and ligatures plain", async () => {
    const { abcPlainText } = await import("./list.js");
    expect(abcPlainText("l'Et\\`e")).toBe("l'Eté".replace("é", "è"));
    expect(abcPlainText("Caf\\'e au lait, Gr\\\"u\\sse, Fran\\ccais")).toBe("Café au lait, Grüße, Français");
    expect(abcPlainText("&eacute;t&eacute; \\u00e0")).toBe("été à");
    expect(listAbcTunes("X:1\nT:R\\'eel \\`a Jos\\'eph\nK:D\nDEF\n")[0]!.title).toBe("Réel à Joséph");
  });
});
