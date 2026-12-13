/**
 * `msuite chords` as a user's shell runs it: piped, it prints only the bars (so they can go straight to
 * `arrange --chords`); in versions, a pick teaches a taste file.
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { framesFromLeadsheet } from "@enkerli/arrange";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [CLI, "chords", ...args], { encoding: "utf8" });
const LINE = "C5:1 E5:1 G5:1 E5:1 F5:1 A5:1 C6:1 A5:1 D5:1 F5:1 B5:1 G5:1 C5:4";

describe("msuite chords", () => {
  it("prints only the bars when piped, and they read back as chords", () => {
    const r = run("--line", LINE, "--key", "C", "--style", "functional");
    expect(r.status).toBe(0);
    const bars = r.stdout.trim();
    expect(bars.split("\n")).toHaveLength(1);
    const frames = framesFromLeadsheet(bars, { ticksPerBeat: 480 });
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[frames.length - 1]!.chord.rootPc % 12).toBe(0);   // it ends on C
  });

  it("explains each chord: the melody's notes on it, and what came second", () => {
    const r = run("--line", LINE, "--key", "C", "--explain");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/chord tone/);
    expect(r.stdout).toMatch(/over \S+ \(\+[\d.]+\)/);
  });

  it("writes versions to hear, and learns from a pick", () => {
    const dir = mkdtempSync(join(tmpdir(), "msuite-chords-"));
    const r = run("--line", LINE, "--key", "C", "--versions", "3", "-o", join(dir, "c.mid"));
    expect(r.status).toBe(0);
    expect(existsSync(join(dir, "c.v0.mid"))).toBe(true);
    const saved = JSON.parse(readFileSync(join(dir, "c.versions.json"), "utf8")) as { versions: { index: number }[] };
    expect(saved.versions.length).toBeGreaterThan(1);
    const taste = join(dir, "taste.json");
    const pick = run("--choose", String(saved.versions[1]!.index), "--versions-file", join(dir, "c.versions.json"), "--model", taste);
    expect(pick.status).toBe(0);
    const model = JSON.parse(readFileSync(taste, "utf8")) as { kind: string; choices: number };
    expect(model).toMatchObject({ kind: "harmonize", choices: 1 });
    // the pick also goes into the choice record beside the taste, one choice per pick
    run("--choose", String(saved.versions[0]!.index), "--versions-file", join(dir, "c.versions.json"), "--model", taste);
    const record = JSON.parse(readFileSync(join(dir, "taste.choices.json"), "utf8")) as {
      kind: string; facets: { localOnly: boolean };
      payload: { choices: { app: string; dimension: string; signal: string; offered: { id: string; traits?: object }[]; kept: string; context: { tags: string[]; key?: { tonic: number } } }[] };
    };
    expect(record).toMatchObject({ kind: "choice-log", facets: { localOnly: true } });
    expect(record.payload.choices).toHaveLength(2);
    const [first] = record.payload.choices;
    expect(first).toMatchObject({ app: "consort", dimension: "progression", signal: "pick" });
    expect(first!.offered.map((o) => o.id)).toContain(first!.kept);
    expect(first!.offered[0]!.traits).toBeDefined();
    expect(first!.context.tags).toContain("harmonize");
    expect(first!.context.key?.tonic).toBe(0);
    // the taste is then used
    expect(run("--line", LINE, "--key", "C", "--model", taste).status).toBe(0);
  });

  it("refuses a key it cannot read", () => {
    const r = run("--line", LINE, "--key", "H");
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/--key like Eb, Cm/);
  });
});
