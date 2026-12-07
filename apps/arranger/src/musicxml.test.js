import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { readLeadsheet, readScoreParts } from "@enkerli/musicxml";
import { arrangeVersions, counterVersions, SECTIONS } from "@enkerli/arrange";
import {
  readSheet, framesFor, exactFrames, clipBars, tonicPcOf, fifthsOf, arrangementScore, leadsheetScore, musicXmlText, isMusicXmlName, scoreLyric,
} from "./musicxml.js";

const TPB = 480;

// A waltz in G minor (2 flats) at 96: a one-beat pickup, a change on beat 3, a bar with no symbol of its own.
const WALTZ = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Little Waltz</work-title></work>
  <identification><creator type="composer">Someone</creator></identification>
  <part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>1</divisions><key><fifths>-2</fifths><mode>minor</mode></key><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction><sound tempo="96"/></direction>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
    <measure number="1">
      <harmony><root><root-step>G</root-step></root><kind>minor</kind></harmony>
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice></note>
      <harmony><root><root-step>D</root-step></root><kind>dominant</kind></harmony>
      <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note><pitch><step>A</step><octave>5</octave></pitch><duration>3</duration><voice>1</voice></note>
    </measure>
    <measure number="3">
      <harmony><root><root-step>G</root-step></root><kind>minor</kind></harmony>
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>3</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`;

const enc = (s) => new TextEncoder().encode(s);

/** A .mxl as MuseScore writes one: a container, then the score, deflated. */
function mxl(xml) {
  const files = [["META-INF/container.xml", enc(`<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>`), false],
    ["score.xml", enc(xml), true]];
  const parts = [], centrals = [];
  let offset = 0;
  for (const [name, raw, deflate] of files) {
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw, nm = enc(name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, deflate ? 8 : 0, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, deflate ? 8 : 0, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    centrals.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + data.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, 2, true); end.setUint16(10, 2, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Uint8Array([...parts, ...centrals, new Uint8Array(end.buffer)].flatMap((a) => [...a]));
}

describe("opening a lead sheet", () => {
  const sheet = readSheet(enc(WALTZ), { ticksPerBeat: TPB });

  it("keeps the key, time, tempo, pickup, melody and chords", () => {
    expect(sheet.title).toBe("Little Waltz");
    expect(sheet.composer).toBe("Someone");
    expect(sheet.key).toEqual({ fifths: -2, mode: "minor" });
    expect(tonicPcOf(sheet.key)).toBe(7); // G
    expect(sheet.time).toEqual({ beats: 3, beatType: 4 });
    expect(sheet.tempo).toBe(96);
    expect(sheet.pickup).toBe(TPB);
    expect(sheet.notes.map((n) => [n.pitch, n.startTick, n.durationTicks])).toEqual([
      [74, 0, 480], [79, 480, 960], [78, 1440, 480], [81, 1920, 1440], [79, 3360, 1440],
    ]);
    expect(sheet.endTick).toBe(4800);
  });

  it("shows the chords as bars of text: the chord a bar starts on, then each change", () => {
    expect(sheet.bars).toBe("Gm D7 | D7 | Gm");
  });

  it("puts the chords where the file does while the text is the file's", () => {
    const fr = framesFor(sheet.bars, { sheet, ticksPerBeat: TPB, tonic: "G", mode: "minor" });
    expect(fr.map((f) => [f.chord.symbol, f.start, f.end])).toEqual([["Gm", 0, 1440], ["D7", 1440, 3360], ["Gm", 3360, 4800]]);
  });

  it("spreads edited bars evenly in the file's metre, after its pickup", () => {
    const fr = framesFor("Gm | D7 | Cm D7", { sheet, ticksPerBeat: TPB, tonic: "G", mode: "minor" });
    // 3/4 bars of 1440 ticks from the pickup's end (480); the first chord reaches back over the pickup.
    expect(fr.map((f) => [f.chord.symbol, f.start, f.end])).toEqual([
      ["Gm", 0, 1920], ["D7", 1920, 3360], ["Cm", 3360, 4080], ["D7", 4080, 4800],
    ]);
  });

  it("plays in the host's bars: 3/4, the pickup ending on a bar line", () => {
    expect(clipBars(sheet, TPB)).toEqual({ barTicks: 1440, lead: 960 });
    expect(clipBars(null, TPB)).toEqual({ barTicks: 1920, lead: 0 });
  });

  it("opens a .mxl through the page's own inflate", () => {
    const z = mxl(WALTZ);
    expect(musicXmlText(z)).toBe(WALTZ);
    expect(readSheet(z, { ticksPerBeat: TPB }).bars).toBe("Gm D7 | D7 | Gm");
  });

  it("reads UTF-16 files", () => {
    const s = "﻿" + WALTZ;
    const le = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) { le[2 * i] = s.charCodeAt(i) & 255; le[2 * i + 1] = s.charCodeAt(i) >> 8; }
    expect(readSheet(le).title).toBe("Little Waltz");
  });

  it("says so when there are no chord symbols, and passes the reader's warnings on", () => {
    const bare = WALTZ.replace(/<harmony>.*?<\/harmony>/gs, "").replace("<direction>", `<direction><sound dacapo="yes"/></direction><direction>`);
    const s = readSheet(enc(bare));
    expect(exactFrames(s)).toBeNull();
    expect(s.bars).toBe("");
    expect(s.warnings.join(" ")).toMatch(/da capo/);
  });

  it("knows its file names", () => {
    expect(["a.mxl", "B.MusicXML", "c.xml"].every(isMusicXmlName)).toBe(true);
    expect(isMusicXmlName("d.mid")).toBe(false);
  });
});

describe("saving scores", () => {
  const sheet = readSheet(enc(WALTZ), { ticksPerBeat: TPB });
  const frames = framesFor(sheet.bars, { sheet, ticksPerBeat: TPB, tonic: "G", mode: "minor" });
  const base = { sheet, frames, exact: true, tonicPc: 7, mode: "minor", bpm: 96, ticksPerBeat: TPB };

  it("writes a converted take's word lyrics, not its phonemes or holds", () => {
    expect([".iy d", "-", "+", " la ", "", undefined].map(scoreLyric)).toEqual([undefined, undefined, undefined, "la", undefined, undefined]);
    const notes = sheet.notes.map((n, i) => ({ ...n, lyric: ["di", ".aa d", "-"][i % 3] }));
    const xml = leadsheetScore({ ...base, notes }).xml;
    expect((xml.match(/<lyric /g) ?? []).length).toBe(notes.filter((_, i) => i % 3 === 0).length);
    expect(xml).not.toContain(".aa d");
  });

  it("writes the melody and its chords as a lead sheet that reads back the same", () => {
    const w = leadsheetScore({ ...base, notes: sheet.notes });
    const back = readLeadsheet(w.xml, { ticksPerBeat: TPB });
    expect(back.title).toBe("Little Waltz");
    expect(back.key).toEqual(sheet.key);
    expect(back.time).toEqual(sheet.time);
    expect(back.tempo).toBe(96);
    expect(back.pickup).toBe(true);
    expect(back.notes).toEqual(sheet.notes);
    expect(back.harmonies.filter((h) => h.symbol)).toEqual(sheet.harmonies.filter((h) => h.symbol));
  });

  it("writes a choir arrangement with a part per voice, at sounding pitch", () => {
    const [v] = arrangeVersions(sheet.notes, frames, { count: 1, seed: 1, ticksPerBeat: TPB, section: SECTIONS.satb });
    const w = arrangementScore({ ...base, result: v.result, sectionId: "satb", subtitle: "Choir SATB, version 1" });
    const parts = readScoreParts(w.xml, { ticksPerBeat: TPB });
    expect(parts.map((p) => p.name)).toEqual(SECTIONS.satb.map((p) => p.name));
    parts.forEach((p, i) => {
      const want = v.result.parts[i].notes.map((n) => [n.pitch, n.startTick]);
      expect(p.line.notes.map((n) => [n.pitch, n.startTick])).toEqual(want);
    });
    expect(w.xml).toContain("<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>");
    expect(parts[0].line.harmonies.filter((h) => h.symbol).map((h) => h.symbol)).toEqual(["Gm", "D7", "Gm"]);
  });

  it("puts the chords over the top staff, where readers find them, even when the lead isn't on top (barbershop)", () => {
    const [v] = arrangeVersions(sheet.notes, frames, { count: 1, seed: 1, ticksPerBeat: TPB, section: SECTIONS.barbershop });
    const w = arrangementScore({ ...base, result: v.result, sectionId: "barbershop" });
    const parts = readScoreParts(w.xml, { ticksPerBeat: TPB });
    expect(parts[0].name).toBe("Tenor");
    expect(parts[0].line.harmonies.filter((h) => h.symbol).map((h) => h.symbol)).toEqual(["Gm", "D7", "Gm"]);
    expect(readLeadsheet(w.xml, { ticksPerBeat: TPB }).harmonies.filter((h) => h.symbol)).toHaveLength(3);
  });

  it("writes saxes in their written keys, with a transpose element", () => {
    const [v] = arrangeVersions(sheet.notes, frames, { count: 1, seed: 1, ticksPerBeat: TPB, section: SECTIONS["sax-soli"] });
    const w = arrangementScore({ ...base, result: v.result, sectionId: "sax-soli" });
    const parts = readScoreParts(w.xml, { ticksPerBeat: TPB });
    expect(parts).toHaveLength(5);
    expect((w.xml.match(/<transpose>/g) ?? []).length).toBe(5);
    const alto = v.result.parts[0];
    // The reader gives written pitch: an alto sounds a major sixth below it.
    expect(parts[0].line.notes.map((n) => n.pitch)).toEqual(alto.notes.map((n) => n.pitch + alto.part.transposition));
  });

  it("writes counterlines as parts too, with bars of 4/4 when there is no sheet", () => {
    const fr = framesFor("Cmaj7 | Dm7 G7", { sheet: null, ticksPerBeat: TPB, tonic: "C", mode: "major" });
    const line = [60, 64, 67, 65, 62, 59].map((pitch, i) => ({ pitch, startTick: i * 640, durationTicks: 640 }));
    const [v] = counterVersions(line, fr, { count: 1, seed: 1, ticksPerBeat: TPB, lines: [{ position: "below" }] });
    const w = arrangementScore({ sheet: null, frames: fr, exact: false, tonicPc: 0, mode: "major", bpm: 120, ticksPerBeat: TPB, result: v.result, sectionId: "counter-below" });
    const parts = readScoreParts(w.xml, { ticksPerBeat: TPB });
    expect(parts.map((p) => p.name)).toEqual(["Melody", "Counterline"]);
    expect(parts[0].line.time).toEqual({ beats: 4, beatType: 4 });
    expect(parts[0].line.title).toBe("Consort");
    expect(parts[0].line.notes.map((n) => n.pitch)).toEqual(line.map((n) => n.pitch));
  });

  it("keeps the pickup when the bars were edited", () => {
    const fr = framesFor("Gm | D7 | Cm D7", { sheet, ticksPerBeat: TPB, tonic: "G", mode: "minor" });
    const w = leadsheetScore({ ...base, frames: fr, exact: false, notes: sheet.notes });
    const back = readLeadsheet(w.xml, { ticksPerBeat: TPB });
    expect(back.pickup).toBe(true);
    expect(back.notes).toEqual(sheet.notes);
    expect(back.harmonies.filter((h) => h.symbol).map((h) => [h.symbol, h.tick])).toEqual([["Gm", 0], ["D7", 1920], ["Cm", 3360], ["D7", 4080]]);
  });

  it("spells a key the page chose itself", () => {
    expect(fifthsOf(10, "major")).toBe(-2);  // Bb
    expect(fifthsOf(7, "minor")).toBe(-2);   // G minor
    expect(fifthsOf(4, "major")).toBe(4);    // E
    expect(fifthsOf(9, "minor")).toBe(0);    // A minor
    const w = leadsheetScore({ ...base, tonicPc: 2, mode: "major", notes: sheet.notes }); // moved to D major
    expect(readLeadsheet(w.xml).key).toEqual({ fifths: 2, mode: "major" });
  });
});
