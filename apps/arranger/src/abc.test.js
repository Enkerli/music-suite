import { describe, expect, it } from "vitest";
import { abcText, addAbcFile, abcTuneLine, isAbcName, randomTune, readAbcSheet, searchAbc } from "./abc.js";
import { exactFrames } from "./musicxml.js";

const enc = (s) => new TextEncoder().encode(s);
const BOOK = `X:1
T:Reel of the Tests
R:reel
M:4/4
L:1/8
K:G
|:"G"GABc "D"d2 dB|"C"c2 ec "D"d4:|

X:2
T:Jig in Mixolydian
R:jig
M:6/8
L:1/8
K:Amix
A2B c2d|e3 a3|]
`;

describe("ABC tune books on the page", () => {
  it("names its files", () => {
    expect(isAbcName("Mackintosh.abc")).toBe(true);
    expect(isAbcName("song.musicxml")).toBe(false);
  });
  it("reads Latin-1 as well as UTF-8", () => {
    const latin = new Uint8Array([...enc("X:1\nT:Caf"), 0xe9, ...enc("\nK:C\nC\n")]);
    expect(abcText(latin)).toContain("Café");
    expect(abcText(enc("T:Café"))).toBe("T:Café");
  });
  it("adds a file's tunes, replacing that file's earlier ones", () => {
    let { book, added } = addAbcFile([], "a.abc", enc(BOOK));
    expect(added).toBe(2);
    expect(book.map((t) => t.id)).toEqual(["a.abc#0", "a.abc#1"]);
    ({ book } = addAbcFile(book, "b.abc", enc(BOOK)));
    ({ book } = addAbcFile(book, "a.abc", enc(BOOK)));
    expect(book.map((t) => t.file)).toEqual(["b.abc", "b.abc", "a.abc", "a.abc"]);
  });
  it("searches titles, keys, rhythms and file names", () => {
    const { book } = addAbcFile([], "tests.abc", enc(BOOK));
    expect(searchAbc(book, "jig").map((t) => t.x)).toEqual(["2"]);
    expect(searchAbc(book, "amix").map((t) => t.x)).toEqual(["2"]);
    expect(searchAbc(book, "tests reel").map((t) => t.x)).toEqual(["1"]);
    expect(abcTuneLine(book[0])).toBe("K: G · 4/4 · reel · tests.abc");
  });
  it("picks at random, not the same tune twice in a row when there is another", () => {
    const { book } = addAbcFile([], "t.abc", enc(BOOK));
    expect(randomTune(book, "t.abc#0", () => 0).id).toBe("t.abc#1");
    expect(randomTune([book[0]], "t.abc#0", () => 0).id).toBe("t.abc#0");
    expect(randomTune([], null)).toBeNull();
  });
  it("turns a tune into a sheet with its chords where they are written", () => {
    const { book } = addAbcFile([], "t.abc", enc(BOOK));
    const sh = readAbcSheet(book[0], { ticksPerBeat: 480 });
    expect(sh.title).toBe("Reel of the Tests");
    expect(sh.notes.length).toBe(2 * 11);
    expect(sh.bars).toBe("G D | C D | G D | C D");
    expect(exactFrames(sh).map((f) => f.chord.symbol)).toEqual(["G", "D", "C", "D", "G", "D", "C", "D"]);
    const jig = readAbcSheet(book[1], { ticksPerBeat: 480 });
    expect(jig.modeName).toBe("mixolydian");
    expect(jig.key.mode).toBe("major");
    expect(jig.bars).toBe("");
  });
});
