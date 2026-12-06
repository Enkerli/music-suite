import { describe, expect, it } from "vitest";
import {
  createMIDIHeader,
  createSMF,
  encodeTextMeta,
  encodeVariableLength,
  readSmfNotes,
  createMultiTrackSMF,
} from "./index.js";

describe("variable-length quantities (SMF spec)", () => {
  it("encodes spec reference values", () => {
    expect(encodeVariableLength(0)).toEqual([0x00]);
    expect(encodeVariableLength(0x40)).toEqual([0x40]);
    expect(encodeVariableLength(0x7f)).toEqual([0x7f]);
    expect(encodeVariableLength(0x80)).toEqual([0x81, 0x00]);
    expect(encodeVariableLength(0x2000)).toEqual([0xc0, 0x00]);
    expect(encodeVariableLength(0x3fff)).toEqual([0xff, 0x7f]);
    expect(encodeVariableLength(0x4000)).toEqual([0x81, 0x80, 0x00]);
  });
});

describe("meta events", () => {
  it("encodes UTF-8 text with length", () => {
    const bytes = encodeTextMeta(0x06, "Dm7");
    expect(bytes.slice(0, 3)).toEqual([0xff, 0x06, 3]);
    expect(String.fromCharCode(...bytes.slice(3))).toBe("Dm7");
  });
});

describe("createSMF", () => {
  const smf = createSMF(
    [
      { pitch: 60, startTick: 0, durationTicks: 480 },
      { pitch: 64, startTick: 0, durationTicks: 480 },
      { pitch: 62, startTick: 480, durationTicks: 480, velocity: 80, channel: 1 },
    ],
    { bpm: 120, ticksPerBeat: 480, trackName: "Test", markers: [{ tick: 0, text: "Cmaj" }] },
  );

  it("has valid MThd and MTrk chunks", () => {
    expect([...smf.slice(0, 4)]).toEqual([0x4d, 0x54, 0x68, 0x64]); // MThd
    expect(smf[9]).toBe(0); // format 0
    expect((smf[12]! << 8) | smf[13]!).toBe(480); // ticks per beat
    expect([...smf.slice(14, 18)]).toEqual([0x4d, 0x54, 0x72, 0x6b]); // MTrk
    const declared = (smf[18]! << 24) | (smf[19]! << 16) | (smf[20]! << 8) | smf[21]!;
    expect(smf.length).toBe(22 + declared);
  });

  it("contains tempo, name, marker, notes, and end-of-track", () => {
    const bytes = [...smf];
    const find = (pattern: number[]) =>
      bytes.some((_, i) => pattern.every((p, j) => bytes[i + j] === p));
    expect(find([0xff, 0x51, 0x03, 0x07, 0xa1, 0x20])).toBe(true); // 120 bpm
    expect(find([0xff, 0x03])).toBe(true); // track name
    expect(find([0xff, 0x06])).toBe(true); // marker
    expect(find([0x90, 60, 96])).toBe(true); // note on ch0
    expect(find([0x91, 62, 80])).toBe(true); // note on ch1
    expect(find([0x80, 60, 0])).toBe(true); // note off
    expect(bytes.slice(-3)).toEqual([0xff, 0x2f, 0x00]); // EOT
  });

  it("note-offs precede note-ons at the same tick", () => {
    const seq = createSMF([
      { pitch: 60, startTick: 0, durationTicks: 480 },
      { pitch: 62, startTick: 480, durationTicks: 480 },
    ]);
    const bytes = [...seq];
    const offIdx = bytes.findIndex((_, i) => bytes[i] === 0x80 && bytes[i + 1] === 60);
    const onIdx = bytes.findIndex((_, i) => bytes[i] === 0x90 && bytes[i + 1] === 62);
    expect(offIdx).toBeLessThan(onIdx);
  });
});

describe("readSmfNotes (the ingestion half of the codec)", () => {
  it("round-trips createSMF's notes: pitch, onset, duration, velocity", () => {
    const notes = [
      { pitch: 46, startTick: 0, durationTicks: 180, velocity: 112 },
      { pitch: 46, startTick: 360, durationTicks: 90, velocity: 44 },
      { pitch: 53, startTick: 720, durationTicks: 170, velocity: 92 },
    ];
    const back = readSmfNotes(createSMF(notes, { ticksPerBeat: 480 }));
    expect(back.ticksPerBeat).toBe(480);
    expect(back.notes.map(({ pitch, startTick, durationTicks, velocity }) =>
      ({ pitch, startTick, durationTicks, velocity }))).toEqual(notes);
  });

  it("tolerates garbage without throwing", () => {
    expect(readSmfNotes(new Uint8Array([1, 2, 3])).notes).toEqual([]);
  });
});

describe("createMultiTrackSMF (format 1, a lane per part)", () => {
  it("writes a conductor track plus one named track per part, and reads back every note", () => {
    const bytes = createMultiTrackSMF([
      { name: "Alto 1", notes: [{ pitch: 75, startTick: 0, durationTicks: 480, channel: 0 }] },
      { name: "Baritone", notes: [{ pitch: 48, startTick: 0, durationTicks: 480, channel: 4 }] },
    ], { ticksPerBeat: 480 });
    expect(bytes[9]).toBe(1);   // format 1
    expect(bytes[11]).toBe(3);  // conductor + 2 tracks
    const back = readSmfNotes(bytes);
    // readSmfNotes reports channels 1-based
    expect(back.notes.map((n) => [n.pitch, n.channel])).toEqual([[48, 5], [75, 1]]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("Alto 1");
    expect(text).toContain("Baritone");
  });
  it("writes the meter when given (a 3/4 tune opens in 3/4)", () => {
    const has = (b: Uint8Array, seq: number[]) => b.some((_, i) => seq.every((x, k) => b[i + k] === x));
    const notes = [{ pitch: 60, startTick: 0, durationTicks: 480, channel: 0 }];
    expect(has(createMultiTrackSMF([{ name: "Lead", notes }], { timeSignature: { beats: 3, beatType: 4 } }), [0xff, 0x58, 0x04, 3, 2, 24, 8])).toBe(true);
    expect(has(createMultiTrackSMF([{ name: "Lead", notes }], { timeSignature: { beats: 6, beatType: 8 } }), [0xff, 0x58, 0x04, 6, 3, 24, 8])).toBe(true);
    expect(has(createMultiTrackSMF([{ name: "Lead", notes }]), [0xff, 0x58])).toBe(false);
    expect(readSmfNotes(createMultiTrackSMF([{ name: "Lead", notes }], { timeSignature: { beats: 3, beatType: 4 } })).notes).toHaveLength(1);
  });
});
