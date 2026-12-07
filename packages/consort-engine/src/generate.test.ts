import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arrangeVersions, counterVersions, framesFromLeadsheet, SAX_SOLI } from "@enkerli/arrange";
import { canonicalJson, fnv1a, generate, validateRequest, type EngineRequest } from "./index.js";

const dir = new URL("../fixtures/", import.meta.url);
const fixtures: Record<string, EngineRequest> = Object.fromEntries(
  readdirSync(dir).filter((f) => f.endsWith(".request.json"))
    .map((f) => [f.replace(".request.json", ""), JSON.parse(readFileSync(new URL(f, dir), "utf8"))]),
);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe("generate (E0)", () => {
  it("has the four fixtures", () => {
    expect(Object.keys(fixtures).sort()).toEqual(["barbershop", "counter-two-lines", "satb", "sax-soli"]);
  });

  it.each(Object.keys(fixtures))("%s: ok, and every version is in the engine's channel convention", (name) => {
    const r = generate(fixtures[name]!);
    expect(r.status, JSON.stringify(r.diagnostics)).toBe("ok");
    expect(r.versions.length).toBeGreaterThanOrEqual(1);
    for (const v of r.versions) for (const p of v.parts) {
      expect(p.channel).toBeGreaterThanOrEqual(0);
      expect(p.channel).toBeLessThanOrEqual(15);
      for (const n of p.notes) expect(Number.isInteger(n.startTick) && n.pitch >= 0 && n.pitch <= 127).toBe(true);
    }
  });

  it("T01 baseline: with no recipe, the same notes the page gets from arrangeVersions today", () => {
    const req = fixtures["sax-soli"]!;
    const frames = framesFromLeadsheet(req.material.harmony.text, { ticksPerBeat: 480, tonic: "C", mode: "major" });
    const direct = arrangeVersions(req.material.melody, frames, { count: 3, seed: 42, ticksPerBeat: 480, section: SAX_SOLI });
    const viaContract = generate(req);
    expect(viaContract.versions.map((v) => v.lean)).toEqual(direct.map((v) => v.lean));
    const notesOf = (parts: { notes: { startTick: number; pitch: number; durationTicks: number }[] }[]) =>
      parts.map((p) => p.notes.map((n) => [n.startTick, n.pitch, n.durationTicks]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
    viaContract.versions.forEach((v, i) => expect(notesOf(v.parts)).toEqual(notesOf(direct[i]!.result.parts)));
    expect(viaContract.versions[0]!.cost).toBe(direct[0]!.result.cost);
  });

  it("T01 baseline for counterlines too", () => {
    const req = fixtures["counter-two-lines"]!;
    const frames = framesFromLeadsheet(req.material.harmony.text, { ticksPerBeat: 480, tonic: "C", mode: "major" });
    const t = req.texture as Extract<EngineRequest["texture"], { kind: "counter" }>;
    const direct = counterVersions(req.material.melody, frames, { count: 3, seed: 11, ticksPerBeat: 480, lines: t.lines, grid: 0.5 });
    expect(generate(req).versions.map((v) => v.cost)).toEqual(direct.map((v) => v.result.cost));
  });

  it("is deterministic: the same request twice gives byte-identical canonical results", () => {
    for (const req of Object.values(fixtures)) expect(canonicalJson(generate(req))).toBe(canonicalJson(generate(clone(req))));
  });

  it("different seeds give different versions", () => {
    const a = generate(fixtures["sax-soli"]!), b = generate({ ...fixtures["sax-soli"]!, seed: 43 });
    expect(canonicalJson(a.versions.slice(1))).not.toBe(canonicalJson(b.versions.slice(1)));
  });

  it("the request hash ignores key order and changes with content", () => {
    const req = fixtures["satb"]!;
    const reordered = Object.fromEntries(Object.entries(req).reverse()) as unknown as EngineRequest;
    expect(generate(reordered).requestHash).toBe(generate(req).requestHash);
    expect(generate({ ...req, seed: 8 }).requestHash).not.toBe(generate(req).requestHash);
    expect(fnv1a("")).toBe("811c9dc5");
  });
});

describe("answers instead of guessing", () => {
  it("invalid input: every problem, each with a path", () => {
    const bad = clone(fixtures["sax-soli"]!) as EngineRequest;
    bad.material.melody[2]!.pitch = 130;
    (bad.texture as { parts: { channel: number }[] }).parts[1]!.channel = 16;
    bad.versions = 0;
    const r = generate(bad);
    expect(r.status).toBe("invalidInput");
    expect(r.versions).toEqual([]);
    expect(r.diagnostics.map((d) => d.path).sort()).toEqual(["material.melody[2].pitch", "texture.parts[1].channel", "versions"]);
    expect(r.diagnostics.find((d) => d.path === "texture.parts[1].channel")!.message).toMatch(/0 to 15/);
  });

  it("a recipe is refused in E0, never ignored", () => {
    const r = generate({ ...fixtures["sax-soli"]!, recipe: { schemaVersion: 1, rules: [] } });
    expect(r.status).toBe("unsupportedRule");
    expect(r.diagnostics[0]!.path).toBe("recipe");
  });

  it("cancelled before starting", () => {
    expect(generate(fixtures["satb"]!, { shouldCancel: () => true }).status).toBe("cancelled");
  });

  it("nothing fits: searchExhausted, not a silent bad arrangement", () => {
    const req = clone(fixtures["satb"]!) as EngineRequest;
    for (const p of (req.texture as { parts: { range: [number, number]; comfortable: [number, number] }[] }).parts) { p.range = [20, 21]; p.comfortable = [20, 21]; }
    // The kernel itself returns "the lead alone", octave-moved outside the range
    // (candidates.ts fallback); the validator must catch it.
    const r = generate(req);
    expect(r.status).toBe("searchExhausted");
    expect(r.versions).toEqual([]);
    expect(r.diagnostics.some((d) => d.code === "validator.outsideFullRange")).toBe(true);
    expect(r.diagnostics.at(-1)!.code).toBe("arrange.noValidVersion");
  });

  it("unreadable chords are reported on the harmony", () => {
    const req = clone(fixtures["satb"]!) as EngineRequest;
    req.material.harmony.text = "Xq9 | ??";
    const r = generate(req);
    expect(r.status).toBe("invalidInput");
    expect(r.diagnostics[0]!.path).toBe("material.harmony.text");
  });

  it("every version of every fixture passes the validator, and indexes stay 0..n-1", () => {
    for (const req of Object.values(fixtures)) {
      const r = generate(req);
      r.versions.forEach((v, i) => expect(v.index).toBe(i));
      expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }
  });

  it("validateRequest on junk", () => {
    expect(validateRequest(null)[0]!.code).toBe("request.notObject");
    expect(validateRequest({}).length).toBeGreaterThan(3);
  });
});
