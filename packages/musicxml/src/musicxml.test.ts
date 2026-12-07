import { describe, expect, it } from "vitest";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { parseChordSymbol } from "@enkerli/theory";
import {
  KIND_SUFFIX, beatOf, child, diatonicSteps, harmonySymbol, isZip, parseXml, playOrder, readLeadsheet, readScoreParts,
  spellInKey, spellOverChord, splitSpan, splitSymbol, spreadHarmonies, transposeSpelled, unzipMxl, writeScore, writtenFifths,
  children, inflateRaw,
} from "./index.js";

// ─── A small lead sheet, written by hand ─────────────────────────────────────

const LEADSHEET = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<!-- a pickup, a tie over the barline, a chord symbol inside a note, a second voice to leave out -->
<score-partwise version="4.0">
  <work><work-title>Test  &amp; Tune</work-title></work>
  <identification><creator type="composer">Nobody</creator></identification>
  <part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><words>Swing</words></direction-type><sound tempo="120"/></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type></note>
    </measure>
    <measure number="1">
      <harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root><kind text="maj7">major-seventh</kind></harmony>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>half</type></note>
      <harmony><root><root-step>G</root-step></root><kind>dominant</kind><degree><degree-value>9</degree-value><degree-alter>-1</degree-alter><degree-type>add</degree-type></degree><offset>2</offset></harmony>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice><type>half</type></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>A</step><octave>3</octave></pitch><duration>8</duration><voice>2</voice><type>whole</type></note>
    </measure>
    <measure number="2">
      <harmony><root><root-step>C</root-step></root><kind>minor-seventh</kind><bass><bass-step>B</bass-step><bass-alter>-1</bass-alter></bass></harmony>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice><type>quarter</type></note>
      <note><grace/><pitch><step>G</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type></note>
      <note><pitch><step>E</step><alter>-1</alter><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type></note>
      <note><rest/><duration>5</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`;

describe("xml", () => {
  it("reads elements, attributes, entities and CDATA, and skips comments and the DOCTYPE", () => {
    const doc = parseXml(`<?xml version="1.0"?><!DOCTYPE a><!-- x --><a b='1 &amp; 2'><c>&lt;d&gt;</c><e/><f><![CDATA[<raw>]]></f></a>`);
    expect(doc.name).toBe("a");
    expect(doc.attrs["b"]).toBe("1 & 2");
    expect(child(doc, "c")?.text).toBe("<d>");
    expect(child(doc, "e")).toBeDefined();
    expect(child(doc, "f")?.text).toBe("<raw>");
  });
});

describe("chord symbols", () => {
  it("names a <harmony>: root, kind, an altered degree, a bass", () => {
    const doc = parseXml(LEADSHEET);
    const hs = children(children(child(doc, "part"), "measure")[1], "harmony");
    expect(harmonySymbol(hs[0]!)).toBe("Bbmaj7");
    expect(harmonySymbol(hs[1]!)).toBe("G7b9");
  });

  it("names added notes the way chord symbols do: 7sus4, 9sus4, m69, 7#11, add9", () => {
    const h = (kind: string, degrees: [number, number][]) => harmonySymbol(parseXml(`<harmony><root><root-step>D</root-step></root>` +
      `<kind>${kind}</kind>${degrees.map(([v, a]) => `<degree><degree-value>${v}</degree-value><degree-alter>${a}</degree-alter>` +
      `<degree-type>add</degree-type></degree>`).join("")}</harmony>`));
    expect(h("suspended-fourth", [[7, 0]])).toBe("D7sus4");
    expect(h("suspended-fourth", [[7, 0], [9, 0]])).toBe("D9sus4");
    expect(h("minor-sixth", [[9, 0]])).toBe("Dm69");
    expect(h("dominant", [[11, 1]])).toBe("D7#11");
    expect(h("major", [[9, 0]])).toBe("Dadd9");
    for (const s of ["D7sus4", "D9sus4", "Dm69", "D7#11", "Dadd9"]) expect(parseChordSymbol(s)?.qualityKey, s).toBeTruthy();
  });

  it("every MusicXML kind becomes a suffix the theory package reads", () => {
    for (const [kind, suffix] of Object.entries(KIND_SUFFIX)) {
      if (kind === "none") continue;
      expect(parseChordSymbol("C" + suffix)?.qualityKey, kind).toBeTruthy();
    }
  });

  it("splits a symbol into root, kind and bass", () => {
    expect(splitSymbol("Bbm7/Ab")).toMatchObject({ step: "B", alter: -1, suffix: "m7", kind: "minor-seventh", bass: { step: "A", alter: -1 } });
    expect(splitSymbol("F#7b9")).toMatchObject({ step: "F", alter: 1, kind: "dominant" });
    expect(splitSymbol("N.C.")).toBeNull();
  });
});

describe("reading a lead sheet", () => {
  const ls = readLeadsheet(LEADSHEET, { ticksPerBeat: 480 });

  it("keeps the title, the key, the time, the tempo and the pickup", () => {
    expect(ls.title).toBe("Test & Tune");
    expect(ls.composer).toBe("Nobody");
    expect(ls.key).toEqual({ fifths: -1, mode: "major" });
    expect(ls.time).toEqual({ beats: 4, beatType: 4 });
    expect(ls.tempo).toBe(120);
    expect(ls.pickup).toBe(true);
    expect(ls.measures.map((m) => [m.startTick, m.lengthTicks])).toEqual([[0, 480], [480, 1920], [2400, 1920]]);
  });

  it("joins tied notes, leaves out grace notes and the second voice", () => {
    expect(ls.notes).toEqual([
      { pitch: 72, startTick: 0, durationTicks: 480 },
      { pitch: 74, startTick: 480, durationTicks: 960 },
      { pitch: 77, startTick: 1440, durationTicks: 960 + 480 },   // tied over the barline
      { pitch: 75, startTick: 2880, durationTicks: 240 },
    ]);
  });

  it("puts chord symbols where they fall, offsets included", () => {
    expect(ls.harmonies).toEqual([
      { tick: 480, symbol: "Bbmaj7" },
      { tick: 480 + 960 + 480, symbol: "G7b9" },   // after the half note, plus an offset of a quarter
      { tick: 2400, symbol: "Cm7/Bb" },
    ]);
  });

  // OpenEWLD's way: a change on a long note is every symbol written before it, none with an <offset>.
  describe("chord symbols stacked on one note", () => {
    const h = (step: string, kind: string, extra = "") => `<harmony><root><root-step>${step}</root-step></root><kind>${kind}</kind>${extra}</harmony>`;
    const n = (step: string, dur: number, type: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${dur}</duration><voice>1</voice><type>${type}</type></note>`;
    const sheet = (beats: number, beatType: number, ...bars: string[]) => `<score-partwise version="4.0"><part-list><score-part id="P1"/></part-list><part id="P1">${
      bars.map((b, i) => `<measure number="${i + 1}">${i === 0 ? `<attributes><divisions>2</divisions><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time></attributes>` : ""}${b}</measure>`).join("")
    }</part></score-partwise>`;
    const read = (xml: string) => readLeadsheet(xml);

    it("spreads two over a 2/2 whole note, a half note apart", () => {
      const ls = read(sheet(2, 2, h("E", "major-seventh") + h("C", "minor-seventh") + n("B", 8, "whole")));
      expect(ls.harmonies).toEqual([{ tick: 0, symbol: "Emaj7" }, { tick: 960, symbol: "Cm7" }]);
      expect(ls.warnings).toEqual([]);
    });

    it("puts three on a 3/4 dotted half one to a beat, and three on a 4/4 whole note on the nearest beats", () => {
      const waltz = read(sheet(3, 4, h("D", "major") + h("E", "minor") + h("D", "major") + n("A", 6, "half")));
      expect(waltz.harmonies.map((x) => x.tick)).toEqual([0, 480, 960]);
      const four = read(sheet(4, 4, h("E", "major") + h("B", "dominant") + h("B", "dominant") + n("G", 8, "whole")));
      expect(four.harmonies).toEqual([{ tick: 0, symbol: "E" }, { tick: 960, symbol: "B7" }]);   // a copy is one symbol: two, a half note apart
      const three = read(sheet(4, 4, h("E", "major") + h("B", "dominant") + h("A", "dominant") + n("G", 8, "whole")));
      expect(three.harmonies.map((x) => x.tick)).toEqual([0, 480, 1440]);   // thirds of the bar, to beats 2 and 4
      expect(three.warnings).toEqual([]);
    });

    it("spreads over the note that follows, starting where it starts", () => {
      const ls = read(sheet(4, 4, h("F", "major") + n("A", 4, "half") + h("F", "major") + h("C", "dominant") + n("G", 4, "half")));
      expect(ls.harmonies).toEqual([{ tick: 0, symbol: "F" }, { tick: 960, symbol: "F" }, { tick: 1440, symbol: "C7" }]);
    });

    it("keeps an <offset> where it says", () => {
      const ls = read(sheet(4, 4, h("F", "major") + h("C", "dominant", "<offset>1</offset>") + n("G", 8, "whole")));
      expect(ls.harmonies).toEqual([{ tick: 0, symbol: "F" }, { tick: 240, symbol: "C7" }]);
    });

    it("goes off the beat, with a warning, when the note has fewer beats than symbols", () => {
      const ls = read(sheet(4, 4, h("B", "major") + h("F", "dominant") + n("D", 1, "eighth") + n("C", 7, "half")));
      expect(ls.harmonies.map((x) => x.tick)).toEqual([0, 120]);
      expect(ls.warnings).toHaveLength(1);
      expect(ls.warnings[0]).toMatch(/more than its beats/);
    });

    it("counts 6/8 in dotted quarters", () => {
      const beat = beatOf({ beats: 6, beatType: 8 }, 480);
      expect(beat).toEqual({ ticks: 720, division: 3 });
      // Two on a dotted half: a dotted quarter apart.
      expect(spreadHarmonies(["C", "G7"], 0, 1440, 0, beat, 480)).toEqual({ harmonies: [{ tick: 0, symbol: "C" }, { tick: 720, symbol: "G7" }] });
      // Three on it: more than its two beats, so on eighths, with a warning.
      const three = spreadHarmonies(["C", "F", "G7"], 0, 1440, 0, beat, 480);
      expect(three.harmonies.map((x) => x.tick)).toEqual([0, 480, 960]);
      expect(three.warning).toMatch(/more than its beats/);
    });
  });

  it("plays repeats out: |: A :| with first and second endings", () => {
    const m = (n: number, bar = "") => `<measure number="${n}">${bar}</measure>`;
    const doc = parseXml(`<part>${[
      m(1),
      m(2, `<barline location="left"><repeat direction="forward"/></barline>`),
      m(3, `<barline location="left"><ending number="1" type="start"/></barline><barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>`),
      m(4, `<barline location="left"><ending number="2" type="start"/></barline><barline location="right"><ending number="2" type="discontinue"/></barline>`),
      m(5),
    ].join("")}</part>`);
    expect(playOrder(children(doc, "measure")).map((i) => i + 1)).toEqual([1, 2, 3, 2, 4, 5]);
  });

  it("reads every part of a four-part score", () => {
    const four = LEADSHEET.replace(`<part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>`,
      `<part-list><score-part id="P1"><part-name>Soprano</part-name></score-part><score-part id="P2"><part-name>Alto</part-name></score-part></part-list>`)
      .replace("</score-partwise>", `<part id="P2"><measure number="0"><attributes><divisions>1</divisions></attributes>
        <note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration></note></measure></part></score-partwise>`);
    const parts = readScoreParts(four);
    expect(parts.map((p) => p.name)).toEqual(["Soprano", "Alto"]);
    expect(parts[1]!.line.notes).toEqual([{ pitch: 69, startTick: 0, durationTicks: 480 }]);
  });
});

describe("chords over another part", () => {
  it("a part with no chord symbols takes the first part's that has some", () => {
    const notes = [{ pitch: 60, startTick: 0, durationTicks: 1920 }, { pitch: 62, startTick: 1920, durationTicks: 1920 }];
    const { xml } = writeScore({
      title: "Two", ticksPerBeat: 480, key: { fifths: 0, mode: "major" }, time: { beats: 4, beatType: 4 },
      harmonies: [{ tick: 0, symbol: "C" }, { tick: 1920, symbol: "G7" }], harmonyPart: "b",
      parts: [{ id: "a", name: "Top", transposition: 0, notes }, { id: "b", name: "Lead", transposition: 0, notes }],
    });
    const top = readLeadsheet(xml, { ticksPerBeat: 480 });
    expect(top.harmonies.filter((h) => h.symbol).map((h) => [h.symbol, h.tick])).toEqual([["C", 0], ["G7", 1920]]);
    expect(top.warnings.join(" ")).toContain("another part");
    expect(readLeadsheet(xml, { ticksPerBeat: 480, part: 1 }).warnings.join(" ")).not.toContain("another part");
  });

  it("takes the part with the most chord symbols, not the first that has one", () => {
    const notes = [{ pitch: 60, startTick: 0, durationTicks: 1920 }, { pitch: 62, startTick: 1920, durationTicks: 1920 }];
    let { xml } = writeScore({
      title: "Three", ticksPerBeat: 480, key: { fifths: 0, mode: "major" }, time: { beats: 4, beatType: 4 },
      harmonies: [{ tick: 0, symbol: "C" }, { tick: 1920, symbol: "G7" }], harmonyPart: "c",
      parts: [{ id: "a", name: "Top", transposition: 0, notes }, { id: "b", name: "Horn", transposition: 0, notes },
        { id: "c", name: "Piano", transposition: 0, notes }],
    });
    // A stray chord symbol over the horn part, ahead of the piano's two.
    const stray = xml.match(/<harmony>[\s\S]*?<\/harmony>/)![0];
    xml = xml.replace(/(<part id="P2">\s*<measure[^>]*>)/, `$1${stray}`);
    const top = readLeadsheet(xml, { ticksPerBeat: 480 });
    expect(xml.match(/<harmony>/g)).toHaveLength(3);
    expect(top.harmonies.filter((h) => h.symbol).map((h) => h.symbol)).toEqual(["C", "G7"]);
    expect(top.warnings.join(" ")).toContain("(P3)");
  });
});

describe(".mxl", () => {
  /** A zip with a container and one deflated score, as MuseScore writes them. */
  function zip(files: [string, string, boolean][]): Uint8Array {
    const enc = new TextEncoder();
    const locals: Uint8Array[] = [];
    const centrals: Uint8Array[] = [];
    let offset = 0;
    for (const [name, text, deflate] of files) {
      const raw = enc.encode(text);
      const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
      const nm = enc.encode(name);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, deflate ? 8 : 0, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
      const local = new Uint8Array([...new Uint8Array(lh.buffer), ...nm, ...data]);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, deflate ? 8 : 0, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(new Uint8Array([...new Uint8Array(ch.buffer), ...nm]));
      locals.push(local);
      offset += local.length;
    }
    const cd = centrals.reduce((a, b) => new Uint8Array([...a, ...b]), new Uint8Array());
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cd.length, true); end.setUint32(16, offset, true);
    return new Uint8Array([...locals.reduce((a, b) => new Uint8Array([...a, ...b]), new Uint8Array()), ...cd, ...new Uint8Array(end.buffer)]);
  }
  const inflate = (d: Uint8Array) => new Uint8Array(inflateRawSync(d));

  it("finds the score through META-INF/container.xml", () => {
    const z = zip([
      ["META-INF/container.xml", `<container><rootfiles><rootfile full-path="song.xml"/></rootfiles></container>`, false],
      ["other.xml", "<nope/>", false],
      ["song.xml", LEADSHEET, true],
    ]);
    expect(isZip(z)).toBe(true);
    expect(readLeadsheet(unzipMxl(z, inflate)).title).toBe("Test & Tune");
  });

  it("falls back to the first score when container.xml can't be read (a name with an apostrophe in single quotes)", () => {
    const z = zip([
      ["META-INF/container.xml", `<container><rootfiles><rootfile full-path='Ain't It.xml'/></rootfiles></container>`, false],
      ["Ain't It.xml", LEADSHEET, true],
    ]);
    expect(readLeadsheet(unzipMxl(z, inflate)).notes).toHaveLength(4);
  });

  it("opens with the package's own inflate, where there is no zlib (a web page)", () => {
    const z = zip([
      ["META-INF/container.xml", `<container><rootfiles><rootfile full-path="song.xml"/></rootfiles></container>`, true],
      ["song.xml", LEADSHEET, true],
    ]);
    expect(unzipMxl(z, inflateRaw)).toBe(LEADSHEET);
  });
});

describe("inflateRaw", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  // Stored, fixed-Huffman and dynamic-Huffman blocks, long back-references, and several blocks in a row.
  const cases: [string, Uint8Array, object?][] = [
    ["empty", new Uint8Array()],
    ["short text (fixed codes)", enc("<note><pitch><step>C</step></pitch></note>")],
    ["a score (dynamic codes)", enc(LEADSHEET.repeat(20))],
    ["stored", enc(LEADSHEET), { level: 0 }],
    ["random bytes", Uint8Array.from({ length: 70000 }, (_, i) => (i * 2654435761) >>> 24)],
    ["long runs", new Uint8Array(200000).fill(65)],
    ["many small blocks", enc(LEADSHEET.repeat(40)), { strategy: 1, memLevel: 1 }],
  ];
  for (const [name, raw, opts] of cases) {
    it(`gives back what zlib deflated: ${name}`, () => {
      expect(inflateRaw(new Uint8Array(deflateRawSync(raw, opts)))).toEqual(raw);
    });
  }
  it("throws on cut-short data", () => {
    const d = new Uint8Array(deflateRawSync(enc(LEADSHEET)));
    expect(() => inflateRaw(d.subarray(0, d.length >> 1))).toThrow(/inflate/);
  });
});

describe("spelling", () => {
  it("spells by the chord: the seventh of C7 is Bb, a #9 is D#, the fifth of Bdim is F, a dim7's seventh is Bbb", () => {
    const c7 = { step: "C", alter: 0, suffix: "7" };
    expect(spellOverChord(70, c7, 0)).toMatchObject({ step: "B", alter: -1, octave: 4 });
    expect(spellOverChord(63, c7, 0)).toMatchObject({ step: "D", alter: 1, octave: 4 });
    expect(spellOverChord(65, { step: "B", alter: 0, suffix: "dim" }, 0)).toMatchObject({ step: "F", alter: 0 });
    expect(spellOverChord(69, { step: "C", alter: 0, suffix: "dim7" }, 0)).toMatchObject({ step: "B", alter: -2 });
    expect(spellOverChord(61, { step: "A", alter: 0, suffix: "7" }, 0)).toMatchObject({ step: "C", alter: 1 });
  });

  it("spells by the key with no chord", () => {
    expect(spellInKey(70, -1)).toMatchObject({ step: "B", alter: -1 });
    expect(spellInKey(66, 1)).toMatchObject({ step: "F", alter: 1 });
    expect(spellInKey(61, 0)).toMatchObject({ step: "C", alter: 1 });
    expect(spellInKey(61, -2)).toMatchObject({ step: "D", alter: -1 });
  });

  it("moves letters with the instrument: concert F for an alto is a written D, for a tenor a G, a ninth up", () => {
    const f4 = { step: "F", alter: 0, octave: 4 };
    expect(transposeSpelled(f4, diatonicSteps(9), 9)).toEqual({ step: "D", alter: 0, octave: 5 });
    expect(transposeSpelled(f4, diatonicSteps(14), 14)).toEqual({ step: "G", alter: 0, octave: 5 });
    expect(transposeSpelled({ step: "B", alter: -1, octave: 3 }, diatonicSteps(21), 21)).toEqual({ step: "G", alter: 0, octave: 5 });
  });

  it("finds the written key: concert F is D for altos and baritone, G for tenors", () => {
    expect(writtenFifths(-1, 9)).toBe(2);
    expect(writtenFifths(-1, 14)).toBe(1);
    expect(writtenFifths(-1, 21)).toBe(2);
    expect(writtenFifths(-3, 9)).toBe(0);
  });
});

describe("rhythm", () => {
  const bar44 = { beats: 4, beatType: 4, lengthTicks: 1920 };
  const types = (s: number, e: number, bar = bar44) => splitSpan(s, e, bar, 480).map((p) => p.type + (p.dots ? "." : ""));

  it("writes notes on the beat whole", () => {
    expect(types(0, 1920)).toEqual(["whole"]);
    expect(types(0, 1440)).toEqual(["half."]);
    expect(types(0, 720)).toEqual(["quarter."]);
  });

  it("ties a note that starts off the beat over the next beat", () => {
    expect(types(240, 960)).toEqual(["eighth", "quarter"]);
  });

  it("does not hide the middle of a 4/4 bar, but a 3/4 bar has none", () => {
    expect(types(480, 1440)).toEqual(["quarter", "quarter"]);
    expect(types(480, 1440, { beats: 3, beatType: 4, lengthTicks: 1440 })).toEqual(["half"]);
  });
});

describe("writing a score", () => {
  const spec = {
    title: "Two Bars", ticksPerBeat: 480, key: { fifths: -1, mode: "major" as const }, time: { beats: 4, beatType: 4 },
    harmonies: [{ tick: 0, symbol: "F" }, { tick: 1920, symbol: "C7" }],
    parts: [
      { id: "lead", name: "Lead", transposition: 0, notes: [
        { pitch: 69, startTick: 0, durationTicks: 1440 },
        { pitch: 72, startTick: 1440, durationTicks: 960 },        // over the barline
        { pitch: 70, startTick: 2400, durationTicks: 480 },
      ] },
      { id: "alto", name: "Alto", transposition: 9, notes: [{ pitch: 65, startTick: 0, durationTicks: 1920 }] },
    ],
  };
  const { xml, warnings } = writeScore(spec);
  const doc = parseXml(xml);
  const parts = children(doc, "part");

  it("writes concert parts at pitch and reads back the same notes and chords", () => {
    expect(warnings).toEqual([]);
    const back = readLeadsheet(xml);
    expect(back.notes).toEqual(spec.parts[0]!.notes);
    expect(back.harmonies).toEqual(spec.harmonies);
    expect(back.key.fifths).toBe(-1);
  });

  it("ties a note over the barline", () => {
    const m1 = children(parts[0], "measure")[0]!;
    const last = children(m1, "note").at(-1)!;
    expect(children(last, "tie").map((t) => t.attrs["type"])).toEqual(["start"]);
  });

  it("writes an alto in its own key, with its transposition, and a whole-bar rest where it rests", () => {
    const [m1, m2] = children(parts[1], "measure");
    const attrs = child(m1, "attributes")!;
    expect(child(child(attrs, "key"), "fifths")?.text).toBe("2");
    expect(child(child(attrs, "transpose"), "diatonic")?.text).toBe("-5");
    expect(child(child(attrs, "transpose"), "chromatic")?.text).toBe("-9");
    const note = child(m1!, "note")!;
    expect(child(child(note, "pitch"), "step")?.text).toBe("D");
    expect(child(child(note, "pitch"), "octave")?.text).toBe("5");
    expect(child(child(m2!, "note"), "rest")?.attrs["measure"]).toBe("yes");
  });

  it("marks a pickup bar as implicit, numbered 0", () => {
    const { xml: x } = writeScore({
      ...spec, parts: [spec.parts[0]!],
      measures: [{ startTick: 0, lengthTicks: 480 }, { startTick: 480, lengthTicks: 1920 }],
    });
    const m0 = children(child(parseXml(x), "part"), "measure")[0]!;
    expect(m0.attrs).toMatchObject({ number: "0", implicit: "yes" });
  });
});

describe("writing triplets", () => {
  const base = { title: "Triplets", ticksPerBeat: 480, key: { fifths: 0, mode: "major" as const }, time: { beats: 4, beatType: 4 } };
  const line = (notes: [number, number, number][]) => [{ id: "lead", name: "Lead", transposition: 0,
    notes: notes.map(([pitch, startTick, durationTicks]) => ({ pitch, startTick, durationTicks })) }];
  const roundTrip = (xml: string) => readScoreParts(xml)[0]!.line.notes;

  it("writes a beat of triplet eighths as a 3:2 group, and reads back the same ticks", () => {
    const notes: [number, number, number][] = [[60, 0, 160], [62, 160, 160], [64, 320, 160], [65, 480, 480], [67, 960, 960]];
    const { xml, warnings } = writeScore({ ...base, parts: line(notes) });
    expect(warnings).toEqual([]);
    expect(xml.match(/<time-modification>/g)?.length).toBe(3);
    expect(xml.match(/<tuplet type="start" bracket="yes"\/>/g)?.length).toBe(1);
    expect(xml.match(/<tuplet type="stop"\/>/g)?.length).toBe(1);
    expect(xml).toContain("<duration>160</duration><voice>1</voice><type>eighth</type>");
    expect(roundTrip(xml)).toEqual(notes.map(([pitch, startTick, durationTicks]) => ({ pitch, startTick, durationTicks })));
  });
  it("long-short triplets, sixteenth triplets and a quarter-note triplet (tied across the beat)", () => {
    const notes: [number, number, number][] = [
      [60, 0, 320], [62, 320, 160],                                // quarter + eighth under one bracket
      [64, 480, 80], [65, 560, 80], [67, 640, 80], [69, 720, 240], // sixteenth triplets, then an eighth
      [71, 960, 320], [72, 1280, 320], [74, 1600, 320],            // a quarter-note triplet over beats 3-4
    ];
    const { xml, warnings } = writeScore({ ...base, parts: line(notes) });
    expect(warnings).toEqual([]);
    expect(xml).toContain("<duration>320</duration><voice>1</voice><type>quarter</type>");
    expect(xml).toContain("<duration>80</duration><voice>1</voice><type>16th</type>");
    expect(xml.match(/<tied type="start"\/>/g)?.length).toBe(1);   // the middle quarter-triplet note, split at beat 4
    expect(roundTrip(xml)).toEqual(notes.map(([pitch, startTick, durationTicks]) => ({ pitch, startTick, durationTicks })));
  });
  it("binary beats stay as they were: no brackets", () => {
    const { xml } = writeScore({ ...base, parts: line([[60, 0, 240], [62, 240, 120], [64, 360, 120], [65, 480, 1440]]) });
    expect(xml).not.toContain("time-modification");
  });
  it("a beat that would mix triplets and sixteenths goes to 32nds, with a warning", () => {
    const { xml, warnings } = writeScore({ ...base, parts: line([[60, 0, 160], [62, 160, 200], [64, 360, 120], [65, 480, 1440]]) });
    expect(warnings[0]).toMatch(/32nd note or triplet/);
    expect(xml).not.toContain("time-modification");
  });
  it("after a pickup, triplets are counted from the bars' own beats", () => {
    const { xml, warnings } = writeScore({
      ...base, measures: [{ startTick: 0, lengthTicks: 480 }, { startTick: 480, lengthTicks: 1920 }],
      parts: line([[60, 0, 160], [62, 160, 160], [64, 320, 160], [65, 480, 1920]]),
    });
    expect(warnings).toEqual([]);
    expect(xml.match(/<time-modification>/g)?.length).toBe(3);
  });
});
