import { describe, it, expect } from "vitest";
import {
  readIndex, writeIndex, toIndexEntry, isEnvelope, wrapClip, unwrapClip,
  wrapProgression, validateEnvelope, type ClipLike, type LibraryItem,
} from "./index.js";

const isClip = (x: unknown): x is ClipLike =>
  !!x && typeof x === "object" &&
  typeof (x as ClipLike).id === "string" && typeof (x as ClipLike).filename === "string";

const spec = { kind: "clip" as const, unwrap: unwrapClip, isBare: isClip };

function clip(id = "11111111-aaaa-bbbb-cccc-000000000001"): ClipLike {
  return { id, filename: "a.mid", imported_at: 1751630400000, bpm: 100, rating: 3 };
}

describe("readIndex / writeIndex", () => {
  it("round-trips values through envelopes", () => {
    const entries = writeIndex([clip()], (c) => wrapClip(c));
    expect(isEnvelope(entries[0])).toBe(true);
    const { values, carried } = readIndex(entries, spec);
    expect(values.map((v) => v.value)).toEqual([clip()]);
    expect(values[0]!.item?.kind).toBe("clip");
    expect(carried).toEqual([]);
  });

  it("reads bare legacy values", () => {
    const { values, carried } = readIndex([clip()], spec);
    expect(values).toEqual([{ value: clip() }]);
    expect(carried).toEqual([]);
  });

  it("carries other kinds, invalid envelopes and junk verbatim, in order", () => {
    const prog = wrapProgression({ title: "x", prog: {} as never, savedAt: "2026-01-01T00:00:00Z" });
    const broken = { ...wrapClip(clip()), kind: "clip", id: "x" }; // id too short: invalid
    const junk = { hello: "from a newer build" };
    const { values, carried } = readIndex([prog, broken, junk, 42], spec);
    expect(values).toEqual([]);
    expect(carried).toEqual([prog, broken, junk, 42]);
    // …and they come back out after the values on write.
    expect(writeIndex([clip()], (c) => wrapClip(c), carried).slice(1)).toEqual(carried);
  });

  it("stores a value bare rather than as an invalid envelope", () => {
    const bad = (_: ClipLike): LibraryItem => ({ ...wrapClip(clip()), title: 7 as never });
    expect(validateEnvelope(bad(clip())).ok).toBe(false);
    expect(toIndexEntry(clip(), bad)).toEqual(clip());
    const throws = (): LibraryItem => { throw new Error("no"); };
    expect(toIndexEntry(clip(), throws)).toEqual(clip());
  });

  it("wrapClip takes extra facets, but its own win on a clash", () => {
    const item = wrapClip(clip(), { facets: { chord: "C∆", bars: 4, bpm: 999 } });
    expect(item.facets).toEqual({ chord: "C∆", bars: 4, bpm: 100, rating: 3 });
    expect(validateEnvelope(item).ok).toBe(true);
  });
});
