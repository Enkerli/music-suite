/**
 * Twirl's behaviour, held in place before the roadmap starts changing things.
 *
 * The first block is the one that matters most: "draw and hear it" (ROADMAP:
 * "Preserve the immediate draw-and-hear interaction"). Every experiment on the
 * roadmap — collisions, personalities, other pitch spaces — has to keep it
 * passing. The rest pins what mutation, saving and sharing promise, and holds
 * Twirl to the suite's shared contracts (Barlow vectors, leftmost-LSB masks).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { readFileSync } from "node:fs";
import { frenchLeft } from "./french-left.mjs";
import { launch, openTwirl, drawStroke, listen, heard, loopPoint, PAGE } from "./harness.js";

const browser = await launch();
// These tests run in real time (sound, playheads, meetings), some for several
// beats: Vitest's 5-second default is too short for them, on a busy CI runner most.
vi.setConfig({ testTimeout: 30_000 });
afterAll(() => browser?.close());

describe.skipIf(!browser)("Twirl · first contact", () => {
  it("opens with no errors, three example loops and the hint", async () => {
    const { page, context, errors } = await openTwirl(browser);
    expect(await page.evaluate(() => loops.length)).toBe(3);
    expect(await page.isVisible("#hint")).toBe(true);
    expect(await page.title()).toBe("Twirl");
    expect(await page.getAttribute("html", "lang")).toBe("en");
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a stroke sounds while it is being drawn, within a grid step of the touch", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await listen(page);
    let duringStroke = 0;
    await drawStroke(page, { beforeUp: async () => { duringStroke = (await heard(page)).length; } });
    const notes = await heard(page);
    expect(await page.evaluate(() => ctx && ctx.state)).toBe("running");
    expect(duringStroke).toBeGreaterThan(2);                 // heard as drawn, not after release
    // "Immediate": each note is scheduled no later than one grid step (1/16 at
    // 96 bpm = 0.156 s) after it was drawn, plus a little scheduling slack.
    const step = await page.evaluate(() => 60 / state.bpm / (perBeat() || 4));
    for (const n of notes) expect(n.at - n.asked).toBeLessThanOrEqual(step + 0.03);
    expect(await page.isVisible("#hint")).toBe(false);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the stroke becomes a loop that plays again on its own", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { ensureAudio(); loops.forEach((l) => (l.muted = true)); });   // only the new loop should sound
    await drawStroke(page, { ms: 600 });
    const { n, beats, bpm } = await page.evaluate(() => ({ n: loops.length, beats: loopBeats(loops.at(-1)), bpm: state.bpm }));
    expect(n).toBe(4);
    await listen(page);
    await page.waitForTimeout(((beats * 60) / bpm) * 1000 + 600);   // one full pass, and then some
    expect((await heard(page)).length).toBeGreaterThan(0);
    await context.close();
  });

  it("with Lock on, a stroke still sounds as it is drawn (read on the grid)", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { ensureAudio(); $("lockBtn").click(); });
    await listen(page);
    let during = 0;
    await drawStroke(page, { beforeUp: async () => { during = (await heard(page)).length; } });
    expect(during).toBeGreaterThan(0);
    await context.close();
  });

  it("a tap on a loop mutes it rather than drawing a new one", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { state.morph = false; ensureAudio(); });    // hold still while we aim
    const [x, y] = await loopPoint(page, 0, 40);
    await page.mouse.click(x, y);
    await page.waitForTimeout(450);                                          // past the double-tap window
    expect(await page.evaluate(() => [loops.length, loops[0].muted])).toEqual([3, true]);
    await context.close();
  });

  it("the toybox makes sound from the keyboard alone (no drawing needed)", async () => {
    const { page, context } = await openTwirl(browser);
    await page.keyboard.press("t");
    await page.keyboard.press("Tab");          // tablist → Close
    await page.focus('[data-toy="ring"]');
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => loops.length)).toBe(4);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · mutation and inheritance", () => {
  let page, context;
  beforeAll(async () => ({ page, context } = await openTwirl(browser)));
  afterAll(() => context?.close());

  it("a child inherits the parent's musical identity and leaves the parent untouched", async () => {
    const r = await page.evaluate(() => {
      const parent = loops[0];
      Object.assign(parent, { chord: "triad", rhythm: "euclid", dir: "pingpong", every: 2, wait: 1, range: "low", gain: 0.7, pen: "bell" });
      const before = JSON.stringify(loopData(parent));
      mutateLoop(parent);
      const child = loops.at(-1);
      const pick = (l) => ({ pen: l.pen, chord: l.chord, rhythm: l.rhythm, dir: l.dir, every: l.every, wait: l.wait, range: l.range, gain: l.gain, ts: l.ts, temper: l.temper, trigger: l.trigger, L: l.L });
      return { same: JSON.stringify(loopData(parent)) === before, parent: pick(parent), child: pick(child),
        gen: child.generation, lineage: child.lineage, uid: parent.uid, nEv: [parent.events.length, child.events.length],
        offsOk: child.events.every((e) => e.off >= 0 && e.off < child.L), sorted: child.events.every((e, i, a) => !i || a[i - 1].off <= e.off) };
    });
    expect(r.same).toBe(true);
    expect(r.child).toEqual(r.parent);
    expect(r.gen).toBe(1);
    expect(r.lineage).toBe(r.uid);
    expect(r.nEv[1]).toBe(r.nEv[0]);
    expect(r.offsOk && r.sorted).toBe(true);
  });

  it("generations count up and keep the family's lineage", async () => {
    const r = await page.evaluate(() => {
      const g1 = loops.at(-1); mutateLoop(g1); const g2 = loops.at(-1); mutateLoop(g2); const g3 = loops.at(-1);
      return [g1, g2, g3].map((l) => [l.generation, l.lineage]);
    });
    expect(r.map((x) => x[0])).toEqual([1, 2, 3]);
    expect(new Set(r.map((x) => x[1])).size).toBe(1);
  });

  it("repeated mutation respects the 14-loop cap and never leaves a stale selection", async () => {
    const r = await page.evaluate(() => {
      for (let i = 0; i < 25; i++) mutateLoop(loops.at(-1));
      return { n: loops.length, cap: MAX_LOOPS, selOk: selected === null || loops.includes(selected) };
    });
    expect(r.n).toBe(r.cap);
    expect(r.selOk).toBe(true);
  });

  it("Mutate is offered from More up, not at Simple", async () => {
    await page.evaluate(() => { setLevel(1); openInspector(loops[0]); });
    expect(await page.isVisible("#inspMutate")).toBe(false);
    await page.evaluate(() => setLevel(2));
    expect(await page.isVisible("#inspMutate")).toBe(true);
    await page.evaluate(() => closeInspector());
  });
});

describe.skipIf(!browser)("Twirl · saving and sharing keep what they promise", () => {
  let page, context;
  beforeAll(async () => {
    ({ page, context } = await openTwirl(browser));
    await page.evaluate(() => { mutateLoop(loops[0]); mutateLoop(loops.at(-1)); loops[1].chord = "seventh"; loops[2].dir = "rev"; });
  });
  afterAll(() => context?.close());

  it("a share code round-trips every loop, including its generation and family", async () => {
    const r = await page.evaluate(async () => {
      const sc = serialize(), back = await decodeScene(await encodeScene(sc));
      const pick = (d) => [d.generation, d.lineage, d.chord, d.rhythm, d.dir, d.every, d.wait, d.events.length, d.L];
      return { a: sc.loops.map(pick), b: back.loops.map(pick), settings: [sc.settings.grid, back.settings.grid] };
    });
    expect(r.b).toEqual(r.a);
    expect(r.settings[1]).toBe(r.settings[0]);
  });

  it("codes made before generations existed still open (as generation 0)", async () => {
    const r = await page.evaluate(async () => {
      const pk = packScene(serialize());
      pk.l = pk.l.map((row) => row.slice(0, 24));             // the 24 fields older codes carried
      const back = unpackScene(pk);
      return back.loops.map((d) => [d.generation, d.lineage]);
    });
    expect(r.every(([g, l]) => g === 0 && l === null)).toBe(true);
  });

  it("a kept toy carries its generation, and brings it back when dropped", async () => {
    const r = await page.evaluate(() => {
      const child = loops.find((l) => l.generation === 2);
      keepToy(child);
      const toy = loadToys()[0];
      dropSavedToy(toy);
      return [child.generation, toy.generation, loops.at(-1).generation];
    });
    expect(r).toEqual([2, 2, 2]);
  });

  it("a scene saves and recalls the same sheet", async () => {
    const r = await page.evaluate(() => {
      const sc = serialize(); const n = sc.loops.length;
      recall(JSON.parse(JSON.stringify(sc)));
      return [n, loops.length, loops.map((l) => l.generation).join(","), sc.loops.map((d) => d.generation).join(",")];
    });
    expect(r[1]).toBe(r[0]);
    expect(r[2]).toBe(r[3]);
  });

  it("a take's code round-trips as a valid playflow", async () => {
    const ok = await page.evaluate(async () => {
      const flow = { v: 1, st: serialize().settings, beats: 8, fr: [{ b: 0, add: [[1, packScene({ settings: {}, loops: [loopData(loops[0])] }).l[0], 0]] }] };
      return validFlow(await unpackToken(await packToken(flow, "f")));
    });
    expect(ok).toBe(true);
  });
});

describe.skipIf(!browser)("Twirl · Keep: takes that reach back, without ● Rec", () => {
  /** Keep now, as the page does, and what came of it (names of the files in its zip included). */
  const keep = (page) => page.evaluate(async () => {
    const t = await keepTake();
    if (!t) return null;
    const bytes = new Uint8Array(await t.zip.arrayBuffer()), text = new TextDecoder("latin1").decode(bytes);
    const files = [...new Set([...text.matchAll(/(Takes\/Twirl\/[^/]+\/(?:take\.json|take\.mid|flow\.json|out\.wav)|Library\/items\/[\w-]+\.json)/g)].map((m) => m[1]))];
    return { ...t.kept, secs: t.secs, name: t.zipName, files, wav: !!t.wav, flows: loadFlows().length };
  });
  /** What Keep's memory holds now (for a failure's message). */
  const memo = (page) => page.evaluate(async () => {
    const g = keepRing ? await keepRing.ask(nowAudio() - 2, nowAudio()) : null;
    return JSON.stringify(keepMem && { now: nowBeat(), oldest: keepMem.base.b, last: keepMem.lastChange, frames: keepMem.frames.length, notes: keepMem.notes.length,
      sound: ctx.state, ring: keepRing ? "on" : String(keepRing), why: keepRingWhy, got: g && g.data.length, peak: g && g.data.reduce((p, x) => Math.max(p, Math.abs(x)), 0) });
  });

  it("before any sound there's nothing to keep, and K doesn't start the sound", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.keyboard.press("k");
    expect(await page.evaluate(() => ctx)).toBeNull();
    expect(await keep(page)).toBeNull();
    expect(errors).toEqual([]);
    await context.close();
  });

  it("keeps what just played as an mtilt-take: a track per voice, what you did, the sound, its library item", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => { store.set("twirl:keepReach", "everything"); ensureAudio(); });
    // Past the second bar line: memory can start a little after the first one on a slow machine, and a take
    // from loops is whole bars once there's a whole bar to keep.
    await page.waitForFunction(() => nowBeat() > 9.5, null, { timeout: 20_000 });
    const m = await memo(page), r = await keep(page);
    expect(r, m).not.toBeNull();
    expect(r.reach).toBe("everything");
    expect(r.from % 4, m).toBe(0);
    expect(r.to % 4, m).toBe(0);                                                          // a take from loops is whole bars
    expect(JSON.parse(m).last, m).toBeNull();                                          // loops changing on their own aren't your change
    expect(await page.evaluate(() => keepMem.frames.some((f) => f.you))).toBe(false);
    expect(r.lanes).toContain("flow");
    expect(r.lanes, m).toContain("out");
    expect(r.lanes.filter((l) => ["pluck", "bell", "blip", "drums"].includes(l)).length).toBeGreaterThan(0);
    expect(r.wav).toBe(true);
    expect(r.flows).toBe(1);                                                           // and it's in Takes
    expect(r.name).toMatch(/^Twirl \d{4}-\d\d-\d\d \d\d-\d\d-\d\d Take 1\.zip$/);
    const folder = r.name.slice("Twirl ".length, -".zip".length);
    for (const f of ["take.json", "take.mid", "flow.json", "out.wav"]) expect(r.files).toContain(`Takes/Twirl/${folder}/${f}`);
    expect(r.files.some((f) => /^Library\/items\/[\w-]+\.json$/.test(f))).toBe(true);
    // Its playflow replays here: the sheet as it stood when the take began.
    const n = await page.evaluate(async () => { await startReplay(loadFlows().at(-1)); await new Promise((ok) => setTimeout(ok, 400)); return loops.length; });
    expect(n).toBe(3);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("to your last change (the default): from the bar a new stroke began in", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => ensureAudio());
    await page.waitForFunction(() => nowBeat() > 6, null, { timeout: 15_000 });
    const before = await page.evaluate(() => nowBeat());
    await drawStroke(page, { ms: 500 });
    const after = await page.evaluate(() => nowBeat());
    await page.waitForFunction((b) => nowBeat() > Math.ceil(b / 4) * 4 + 4.2, after, { timeout: 15_000 });   // a whole bar after it
    const m = await memo(page), r = await keep(page);
    expect(r, m).not.toBeNull();
    expect(r.reach).toBe("since-change");
    expect(r.from % 4).toBe(0);
    expect(r.from).toBeGreaterThanOrEqual(Math.floor(before / 4) * 4 - 4);
    expect(r.from).toBeLessThanOrEqual(after);
    expect(r.to - r.from).toBeGreaterThanOrEqual(4);
    expect(await page.evaluate(() => keepMem.frames.some((f) => f.you && f.add))).toBe(true);   // the stroke is yours in the take's gesture lane
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · the suite's shared contracts", () => {
  let page, context;
  beforeAll(async () => ({ page, context } = await openTwirl(browser)));
  afterAll(() => context?.close());

  it("Air's Barlow indispensability matches packages/theory/vectors/rhythm.json", async () => {
    const vectors = JSON.parse(readFileSync(new URL("../../../packages/theory/vectors/rhythm.json", import.meta.url), "utf8"));
    expect(vectors.barlowTables.length).toBeGreaterThan(0);
    for (const c of vectors.barlowTables) {
      const table = await page.evaluate((n) => [...Array(n)].map((_, i) => indispensability(i, n)), c.length);
      expect(table, `${c.length} steps`).toEqual(c.table);
    }
  });

  it("scale grids are leftmost-LSB masks (CONVENTIONS.md): Ionian 2741, Lydian 2773", async () => {
    const r = await page.evaluate(() => ({ ionian: GRID.ionian.pcs, lydian: GRID.lydian.pcs, mask: fromMask(2741) }));
    expect(r.ionian).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(r.mask).toEqual(r.ionian);
    expect(r.lydian).toEqual([0, 2, 4, 6, 7, 9, 11]);
  });

  it("every grid rises within its period, and every tuning has 12 rising steps from 0", async () => {
    const r = await page.evaluate(() => ({
      grids: GRIDS.map((g) => { const s = stepsOf(g); return [g.id, s[0] === 0 && s.every((v, i) => !i || v > s[i - 1]) && s.at(-1) < periodOf(g)]; }),
      tunings: Object.entries(TUNINGS).map(([k, t]) => [k, t.length === 12 && t[0] === 0 && t.every((v, i) => !i || v > t[i - 1]) && t[11] < 1200]),
    }));
    for (const [id, ok] of [...r.grids, ...r.tunings]) expect(ok, id).toBe(true);
  });

  it("names chords as the suite stores them (packages/theory: canonicalChordSymbol), with the suite's notes", async () => {
    const { canonicalChordSymbol, parseChordSymbol } = await import("../../../packages/theory/src/chordSymbol.ts");
    const { getAllQualities } = await import("../../../packages/theory/src/chords.ts");
    const byKey = new Map(getAllQualities().map((q) => [q.key, q]));
    const shapes = await page.evaluate(() => CHORD_SHAPES);
    expect(shapes.length).toBeGreaterThan(20);
    for (const [suffix, pcs] of shapes) {
      if (suffix.includes("no 5")) continue;                          // Twirl's own: scale-step triads with no fifth
      expect(canonicalChordSymbol("C" + suffix), suffix).toBe("C" + suffix);
      const q = byKey.get(parseChordSymbol("C" + suffix)?.qualityKey);
      expect([...(q?.pcs || [])].sort((a, b) => a - b), suffix).toEqual(pcs);
    }
    expect(await page.evaluate(() => [chordName([2, 5, 9, 0], 2), chordName([11, 2, 5, 9], 11), chordName([9, 0, 4], 0), chordName([10, 2, 5], 10)]))
      .toEqual(["Dm7", "Bm7♭5", "Am/C", "B♭"]);
  });
});

/* Two still lines crossing at the middle of the sheet, drawn to take the same
 * time, starting together: their playheads meet at the crossing, once a pass. */
const crossing = (page, a = {}, b = {}) => page.evaluate(([a, b]) => {
  ensureAudio(); state.morph = false; state.bpm = 120;
  loops.splice(0).forEach(fadeOut);
  // ONE start for both: asked separately, a beat boundary between the two calls
  // started them a beat apart, half a pass out of phase, and they never met (CI).
  const st = nextStart() + 1;
  const line = (x0, y0, x1, y1, extra) => {
    const s = newStroke(st);
    for (let i = 0; i <= 40; i++) { const u = i / 40; s.pts.push({ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, b: u * 1.9 }); }
    s.events.push({ off: 0, x: x0, y: y0, heading: 0, fixed: null, vel: 0.6, ms: 0, flashAt: -1 });
    finishStroke(s, false); Object.assign(s, { temper: "still", dir: "fwd", rhythm: "drawn", meets: "sound" }, extra);
    return s.uid;
  };
  meetLog.length = 0; touchLog.length = 0;
  return [line(0.3, 0.5, 0.7, 0.5, a), line(0.5, 0.3, 0.5, 0.7, b)];
}, [a, b]);
const waitBeats = (page, n) => page.waitForTimeout((n * 60 / 120) * 1000);

describe.skipIf(!browser)("Twirl · contacts (crossing a line, meeting a playhead)", () => {
  it("two playheads that reach the same place at the same time meet, and both sound", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await crossing(page);
    await listen(page);
    await page.waitForFunction(() => meetLog.length > 0, null, { timeout: 20_000 });
    const log = await page.evaluate(() => meetLog.slice());
    expect(log.length).toBeGreaterThanOrEqual(1);
    expect((await heard(page)).length).toBeGreaterThanOrEqual(2);         // one note from each loop
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a new loop meets with 'sound' by default; Meets: no, or Meet off, and nothing happens", async () => {
    const { page, context } = await openTwirl(browser);
    // A new loop's defaults with Surprise off, checked on the stroke itself (on a slow
    // CI machine a drawn stroke may not land, and the last loop was a starting toy).
    expect(await page.evaluate(() => { state.dice = false; const s = newStroke(nextStart()); return [s.meets, s.dir, s.rhythm]; })).toEqual(["sound", "fwd", "drawn"]);
    // The starting sheet is played plainly, Surprise or not.
    expect(await page.evaluate(() => loops.map((l) => [l.meets, l.dir, l.rhythm].join()))).toEqual(Array(3).fill("sound,fwd,drawn"));
    await crossing(page, { meets: "ignore" });
    await waitBeats(page, 5.2);
    expect(await page.evaluate(() => meetLog.length)).toBe(0);
    await page.evaluate(() => { state.meet = false; });                       // off first: under load, the playheads can meet before the next step
    await crossing(page);
    await waitBeats(page, 5.2);
    expect(await page.evaluate(() => meetLog.length)).toBe(0);
    await context.close();
  });

  it("a playhead crossing another loop's line sounds there; 'no' stays out of it", async () => {
    const { page, context } = await openTwirl(browser);
    const [a, b] = await crossing(page, {}, { meets: "ignore" });
    await page.waitForFunction(([a, b]) => touchLog.some((t) => t.x === a && t.y === b), [a, b], { timeout: 20_000 });
    await waitBeats(page, 2);                                              // and a little more, for B to (not) answer
    const log = await page.evaluate(() => touchLog.slice());
    expect(log.some((t) => t.x === a && t.y === b)).toBe(true);
    expect(log.some((t) => t.x === b)).toBe(false);
    await context.close();
  });

  it("bump: the line it crosses is nudged along the playhead's way, and stays on the sheet", async () => {
    const { page, context } = await openTwirl(browser);
    const [, b] = await crossing(page, { meets: "bump" });
    const tx0 = await page.evaluate((b) => loops.find((l) => l.uid === b).tx, b);
    await page.waitForFunction(() => touchLog.some((t) => t.did === "bump"), null, { timeout: 20_000 });
    await waitBeats(page, 1);                                              // let the push ease out
    const r = await page.evaluate((b) => { const B = loops.find((l) => l.uid === b); return { tx: B.tx, ty: B.ty, did: touchLog.map((t) => t.did), cx: B.c.x }; }, b);
    expect(r.did).toContain("bump");
    expect(r.tx).toBeGreaterThan(tx0);                                    // A runs left to right: B goes right
    expect(Math.abs(r.ty)).toBeLessThan(0.01);
    expect(r.cx + r.tx).toBeLessThanOrEqual(0.95);
    await context.close();
  });

  it("lines touching: a contact only when they come into touch, not where they started; bump pushes apart", async () => {
    const { page, context } = await openTwirl(browser);
    const [a, b] = await crossing(page, { muted: true }, { muted: true });     // muted: no playheads, only lines
    await page.evaluate(([a, b]) => { lineLog.length = 0; }, [a, b]);
    await waitBeats(page, 1);
    expect(await page.evaluate(() => lineLog.length)).toBe(0);                // drawn crossing: noted, not a contact
    await page.evaluate((b) => { loops.find((l) => l.uid === b).tx = 0.3; }, b);   // pull B clear of A…
    await waitBeats(page, 1);
    await page.evaluate((b) => { const B = loops.find((l) => l.uid === b); B.tx = 0; B.muted = false; B.meets = "bump"; }, b);   // …and back: contact
    await waitBeats(page, 1.5);
    const r = await page.evaluate((a) => ({ log: lineLog.slice(), tx: loops.find((l) => l.uid === a).tx }), a);
    expect(r.log.length).toBe(1);
    expect(r.log[0].did).toContain("bump");
    expect(Math.abs(r.tx)).toBeGreaterThan(0);                                 // A was pushed away from B
    await context.close();
  });

  it("infect: a child at any contact, then the 8-bar wait; plain breed only when playheads meet", async () => {
    const { page, context } = await openTwirl(browser);
    const [a, b] = await crossing(page, { muted: true }, { muted: true, meets: "breed" });
    await page.evaluate((b) => { loops.find((l) => l.uid === b).tx = 0.3; }, b);
    await waitBeats(page, 1);
    await page.evaluate((b) => { loops.find((l) => l.uid === b).tx = 0; }, b);
    await waitBeats(page, 1.5);
    expect(await page.evaluate(() => [loops.length, lineLog.length])).toEqual([2, 1]);   // breed: lines touching isn't enough
    await page.evaluate(([a, b]) => { const A = loops.find((l) => l.uid === a); A.meets = "infect"; A.muted = false; loops.find((l) => l.uid === b).tx = 0.3; }, [a, b]);
    await waitBeats(page, 1);
    await page.evaluate((b) => { loops.find((l) => l.uid === b).tx = 0; }, b);
    await waitBeats(page, 1.5);
    const r = await page.evaluate((a) => ({ n: loops.length, lineage: loops.at(-1).lineage, meets: loops.at(-1).meets }), a);
    expect(r.n).toBe(3);
    expect(r.lineage).toBe(a);
    expect(r.meets).toBe("sound");                                             // a child never inherits breeding
    await waitBeats(page, 4);                                                  // more contacts, inside the wait
    expect(await page.evaluate(() => loops.length)).toBe(3);
    await context.close();
  });

  it("Vary: no two notes quite alike (loudness, timing, cents, colour); off, every repeat the same; MIDI stays on whole notes", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio();
      const t = ctx.currentTime + 0.5, on = [], off = [];
      state.vary = true; for (let i = 0; i < 20; i++) on.push([...varied(0.6, t, 60), nuance]);
      state.vary = false; for (let i = 0; i < 5; i++) off.push([...varied(0.6, t, 60), nuance]);
      const sent = []; const real = window.sendMidi; window.sendMidi = (...a) => sent.push(a[1]);
      state.vary = true; sound("pluck", 0.5, 0.5, 0.6, t, 0); window.sendMidi = real;
      return { on, off, sent, t };
    });
    expect(new Set(r.on.map((x) => x.join())).size).toBe(20);
    for (const [v, at, m, n] of r.on) {
      expect(Math.abs(v / 0.6 - 1)).toBeLessThanOrEqual(0.16 + 1e-9);
      expect(Math.abs(at - r.t)).toBeLessThanOrEqual(0.007 + 1e-9);
      expect(Math.abs(m - 60)).toBeLessThanOrEqual(0.06 + 1e-9);
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
    }
    expect(r.off.every(([v, at, m, n]) => v === 0.6 && at === r.t && m === 60 && n === 0)).toBe(true);
    expect(r.sent.every(Number.isInteger)).toBe(true);
    await context.close();
  });

  it("Surprise: new loops' direction, rhythm and Meets are drawn at random, mostly the usual; toys keep their feel", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      state.dice = true;
      const n = 600, tally = (f) => { const c = {}; for (let i = 0; i < n; i++) { const v = f(); c[v] = (c[v] || 0) + 1; } return c; };
      const out = { dir: tally(pickDir), rhythm: tally(pickRhythm), meets: tally(pickMeets) };
      loops.splice(0).forEach(fadeOut);
      for (let i = 0; i < 6; i++) { dropToy("shaker", [100 + i * 30, 200]); dropToy("beat", [100 + i * 30, 400]); }
      out.toys = [...new Set(loops.map((l) => l.dir + "/" + l.rhythm))];
      state.dice = false; out.off = [pickDir(), pickRhythm(), pickMeets()];
      return out;
    });
    expect(r.dir.fwd / 600).toBeGreaterThan(0.55);
    expect(Object.keys(r.dir).sort()).toEqual(["fwd", "pingpong", "rev"]);
    expect(Object.keys(r.rhythm).sort()).toEqual(["drawn", "euclid", "even"]);
    expect(Object.keys(r.meets).sort()).toEqual(["bump", "sound", "trade"]);       // never breed or infect: chosen by hand
    expect(r.toys).toEqual(["fwd/drawn"]);
    expect(r.off).toEqual(["fwd", "drawn", "sound"]);
    await context.close();
  });

  it("trade: a loop borrows one thing it doesn't share from the loop it meets", async () => {
    const { page, context } = await openTwirl(browser);
    const [, b] = await crossing(page, { chord: "triad" }, { meets: "trade", chord: "single" });
    await page.waitForFunction((b) => loops.find((l) => l.uid === b).chord === "triad", b, { timeout: 20_000 });   // the event, not a fixed time: CI runs slow
    const r = await page.evaluate((b) => { const B = loops.find((l) => l.uid === b); return [B.chord, meetLog.flatMap((m) => m.did)]; }, b);
    expect(r[0]).toBe("triad");
    expect(r[1].join(" ")).toMatch(/took its chords/);
    await context.close();
  });

  it("breed: a meeting has one child (a mutation of the breeder), then waits before another", async () => {
    const { page, context } = await openTwirl(browser);
    const [a] = await crossing(page, { meets: "breed" });
    await page.waitForFunction(() => loops.length === 3, null, { timeout: 20_000 });
    const one = await page.evaluate((a) => ({ n: loops.length, child: loops.at(-1).generation, lineage: loops.at(-1).lineage, a }), a);
    expect(one.n).toBe(3);
    expect(one.child).toBe(1);
    expect(one.lineage).toBe(a);
    await waitBeats(page, 4.5);                                            // more meetings, inside the 8-bar wait
    expect(await page.evaluate(() => loops.length)).toBe(3);
    await context.close();
  });

  it("at the 14-loop cap, breeding replaces the oldest loop (never a parent), into undo", async () => {
    const { page, context } = await openTwirl(browser);
    await crossing(page, { meets: "breed" });
    await page.evaluate(() => { const two = loops.slice(); loops.splice(0); while (loops.length < MAX_LOOPS - 2) dropToy("ring", [60, 60]); loops.forEach((l) => (l.meets = "ignore")); loops.push(...two); });
    const r = await page.evaluate(() => {
      const W = sheet.clientWidth, H = sheet.clientHeight, p = { x: W / 2, y: H / 2, heading: 0 };
      const oldest = loops[0], A = loops.at(-2), B = loops.at(-1);
      meet(A, p, B, p, nowBeat(), ctx.currentTime, W, H);
      return { n: loops.length, oldestGone: !loops.includes(oldest), inUndo: undone.at(-1) === oldest, parents: loops.includes(A) && loops.includes(B), child: loops.at(-1).lineage === A.uid, said: msgLog[0].msg };
    });
    expect(r).toMatchObject({ n: 14, oldestGone: true, inUndo: true, parents: true, child: true });
    expect(r.said).toMatch(/made room/);
    await context.close();
  });

  it("Meets and Notes travel in share codes; older codes meet with 'sound'", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      loops[1].meets = "breed"; loops[2].meets = "infect"; retrace(loops[1], "dense");    // loops[0] is the chimes: fixed notes
      const back = await decodeScene(await encodeScene(serialize()));
      const pk = packScene(serialize()); pk.l = pk.l.map((row) => row.slice(0, 24));
      return { meets: back.loops.slice(1).map((d) => d.meets), dens: back.loops[1].density, old: unpackScene(pk).loops.map((d) => d.meets) };
    });
    expect(r.meets.slice(0, 2)).toEqual(["breed", "infect"]);
    expect(r.dens).toBe("dense");
    expect(new Set(r.old)).toEqual(new Set(["sound"]));
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · chimes, sounds across banks, Start over", () => {
  it("the starting sheet is chimes, a drop and a shaker; the chimes bring their own sound", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => loops.map((l) => [l.pack || null, l.events.every((e) => e.fixed === "bell"), l.L]));
    expect(r.length).toBe(3);
    expect(r[0][0]).toBe("chimes");
    expect(r[0][1]).toBe(true);
    expect(r[0][2]).toBeGreaterThanOrEqual(11);                              // a long, odd cycle
    expect(r.slice(1).map((x) => x[0])).toEqual([null, null]);
    await context.close();
  });

  it("a loop with its own sounds plays them, whatever the sheet's pack; they travel in codes", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      ensureAudio(); state.pack = "chip";
      const used = []; const keep = { ...PACKS };
      for (const k of Object.keys(PACKS)) PACKS[k] = new Proxy(keep[k], { get: (o, v) => (used.push(k + "." + String(v)), o[v]) });
      const lp = loops[1]; lp.pack = "mallets";
      sound("pluck", 0.5, 0.5, 0.5, ctx.currentTime + 0.2, 0, undefined, "single", lp.pack);
      sound("pluck", 0.5, 0.5, 0.5, ctx.currentTime + 0.2, 0);
      Object.assign(PACKS, keep);
      const back = await decodeScene(await encodeScene(serialize()));
      return { used, packs: back.loops.map((d) => d.pack) };
    });
    expect(r.used).toEqual(["mallets.pluck", "chip.pluck"]);
    expect(r.packs).toEqual(["chimes", "mallets", null]);
    await context.close();
  });

  it("the sheet never keeps stale pixels: a buffer that's the wrong size is fixed on the next frame, and every pixel is cleared", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      sheet.height = sheet.height + 240;                          // a size change the page wasn't told about
      g2.fillStyle = "#ff0000"; g2.setTransform(1, 0, 0, 1, 0, 0); g2.fillRect(0, 0, sheet.width, sheet.height);
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const dpr = Math.min(2, window.devicePixelRatio || 1), px = g2.getImageData(2, sheet.height - 2, 1, 1).data;
      return { fits: sheet.height === Math.round(sheet.clientHeight * dpr), red: px[0] > 200 && px[1] < 60 && px[2] < 60 };
    });
    expect(r).toEqual({ fits: true, red: false });
    await context.close();
  });

  it("Start over is a first visit: Simple level, no Edit, no numbers, nothing selected, the hint, the drawer closed; Bring it back restores the view too", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { setLevel(3); setNumbers(true); $("editBtn").click(); select(loops[0]); hint.hidden = true; setDrawer(true); });
    const r = await page.evaluate(() => { $("initBtn").click(); $("initBtn").click();
      return { level, numbers: showNumbers, edit: state.edit, sel: selected, hint: !hint.hidden, drawer: document.body.classList.contains("drawer-open"), n: loops.length }; });
    expect(r).toEqual({ level: 1, numbers: false, edit: false, sel: null, hint: true, drawer: false, n: 3 });
    const b = await page.evaluate(() => { $("initBtn").click(); return { level, numbers: showNumbers, edit: state.edit }; });
    expect(b).toEqual({ level: 3, numbers: true, edit: true });
    await context.close();
  });

  it("Start over: the starting sheet and default settings, two taps; Bring it back undoes it", async () => {
    const { page, context } = await openTwirl(browser);
    const before = await page.evaluate(() => { state.bpm = 140; state.grid = "chromatic"; dropToy("ring", [200, 200]); return loops.map((l) => l.uid).join(); });
    await page.evaluate(() => { $("initBtn").click(); });
    expect(await page.evaluate(() => [loops.length, state.bpm, $("initBtn").textContent])).toEqual([4, 140, "Start over?"]);   // one tap only arms it
    const after = await page.evaluate(() => { $("initBtn").click(); return { n: loops.length, bpm: state.bpm, grid: state.grid, root: state.root, chimes: loops[0].pack, label: $("initBtn").textContent }; });
    expect(after).toMatchObject({ n: 3, chimes: "chimes", label: "Bring it back" });
    expect(after.bpm).toBeGreaterThanOrEqual(84); expect(after.bpm).toBeLessThanOrEqual(112);          // a fresh sheet: its own key and tempo, within reason
    expect(["pentMaj", "pentMin"]).toContain(after.grid);
    expect([0, 2, 3, 5, 7, 9, 10]).toContain(after.root);
    const back = await page.evaluate(() => { $("initBtn").click(); return { n: loops.length, bpm: state.bpm, grid: state.grid, label: $("initBtn").textContent }; });
    expect(back).toEqual({ n: 4, bpm: 140, grid: "chromatic", label: "Start over" });
    expect(before.split(",").length).toBe(4);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · Life: loops that change over the passes", () => {
  const ring = (page) => page.evaluate(() => {
    loops.splice(0).forEach(fadeOut); state.morph = false;
    dropToy("ring", [sheet.clientWidth / 2, sheet.clientHeight / 2]); const lp = loops[0];
    retrace(lp, "dense", 0); lp.temper = "still"; return lp.events.length;
  });

  it("bloom: notes beyond the drawn ones come in and leave again; the drawn ones always play and never change", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { loops.splice(0).forEach(fadeOut); state.morph = false; dropToy("ring", [sheet.clientWidth / 2, sheet.clientHeight / 2]); retrace(loops[0], "sparse", 0); loops[0].temper = "still"; });
    const r = await page.evaluate(() => {
      const lp = loops[0], n = lp.events.length, before = JSON.stringify(lp.events.map((e) => [e.off, e.x, e.y]));
      const at = (age) => { lp.life = "bloom"; lp.age = age; return [bloomNow(lp).length, lp.events.filter((_, i) => lifePlays(lp, i)).length]; };
      const out = [0, 4, 8, 12, 16].map(at);
      return { n, out, extra: bloomNotes(lp).length, same: before === JSON.stringify(lp.events.map((e) => [e.off, e.x, e.y])) };
    });
    expect(r.extra).toBeGreaterThan(r.n);                                 // "over the initial density": more than drawn
    expect(r.out.map((x) => x[0])).toEqual([0, expect.any(Number), r.extra, expect.any(Number), 0]);
    expect(r.out[1][0]).toBeGreaterThan(0);
    expect(r.out.every((x) => x[1] === r.n)).toBe(true);                  // every drawn note, always
    expect(r.same).toBe(true);
    await context.close();
  });

  it("bloom's extra notes come in strongest first: the downbeat before the rest", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0).forEach(fadeOut); dropToy("ring", [sheet.clientWidth / 2, sheet.clientHeight / 2]); const lp = loops[0];
      const all = bloomNotes(lp), first = all.filter((e) => e.order < Math.max(1, Math.round(all.length / 4)));
      return Math.min(...first.map((e) => e.rank)) >= Math.max(...all.filter((e) => !first.includes(e)).map((e) => e.rank)) - 1e-3;
    });
    expect(r).toBe(true);
    await context.close();
  });

  it("swell: louder and back, again and again; brief: fills in to its drawn notes, then fades and goes", async () => {
    const { page, context } = await openTwirl(browser);
    await ring(page);
    const r = await page.evaluate(() => {
      const lp = loops[0], n = lp.events.length;
      lp.life = "swell"; const sw = [0, 8, 16].map((a) => ((lp.age = a), lifeState(lp).vital));
      lp.life = "brief"; const br = [0, 7, 8, 12].map((a) => ((lp.age = a), [lp.events.filter((_, i) => lifePlays(lp, i)).length, lifeState(lp).vital]));
      lp.age = 16; const done = lifeState(lp).done;
      return { n, sw, br, done };
    });
    expect(r.sw[0]).toBeLessThan(0.5); expect(r.sw[1]).toBe(1); expect(r.sw[2]).toBeCloseTo(r.sw[0]);
    expect(r.br[0][0]).toBeLessThan(r.n / 2); expect(r.br[2][0]).toBe(r.n);
    expect(r.br[3][1]).toBeLessThan(1);
    expect(r.done).toBe(true);
    await context.close();
  });

  it("Surprise gives a life only once the sheet is busy, brief most often; never to a first stroke on a quiet sheet", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      state.dice = true; loops.splice(0).forEach(fadeOut);
      const quiet = new Set(); for (let i = 0; i < 200; i++) quiet.add(pickLife());
      for (let i = 0; i < 5; i++) dropToy("ring", [80 + i * 40, 600]);
      const busy = {}; for (let i = 0; i < 1000; i++) { const v = pickLife(); busy[v] = (busy[v] || 0) + 1; }
      return { quiet: [...quiet], busy };
    });
    expect(r.quiet).toEqual(["steady"]);
    expect(r.busy.brief).toBeGreaterThan(r.busy.bloom + r.busy.swell);
    expect(r.busy.steady).toBeGreaterThan(520);                          // 62 %: most loops stay
    expect(r.busy.fade).toBeGreaterThan(80);                             // some fade (16 or 32 passes)
    await context.close();
  });

  it("fade: quieter each pass, gone after 16 into undo; ⌘Z brings it back, steady", async () => {
    const { page, context } = await openTwirl(browser);
    await ring(page);
    const r = await page.evaluate(() => {
      const lp = loops[0]; lp.life = "fade"; lp.age = 0;
      const vit = []; for (let k = 0; k < 16; k++) { vit.push(lifeState(lp).vital); ageLoop(lp); }
      buryDead();
      const gone = !loops.includes(lp), inUndo = undone.at(-1) === lp;
      redoLoop();
      return { vit, gone, inUndo, back: loops.includes(lp), life: lp.life, age: lp.age };
    });
    expect(r.vit[0]).toBe(1);
    expect(r.vit.every((v, i) => !i || v < r.vit[i - 1])).toBe(true);
    expect(r).toMatchObject({ gone: true, inUndo: true, back: true, life: "steady", age: 0 });
    await context.close();
  });

  it("Evolve off holds every life where it is; muted and held loops don't age", async () => {
    const { page, context } = await openTwirl(browser);
    await ring(page);
    const r = await page.evaluate(() => {
      const lp = loops[0]; lp.life = "brief"; lp.age = 3;
      state.evolve = false; ageLoop(lp); const off = lp.age;
      state.evolve = true; lp.muted = true; ageLoop(lp); const muted = lp.age;
      lp.muted = false; ageLoop(lp);
      return [off, muted, lp.age];
    });
    expect(r).toEqual([3, 3, 4]);
    await context.close();
  });

  it("a loop with a Life ages as it plays, pass by pass", async () => {
    const { page, context } = await openTwirl(browser);
    await ring(page);
    await page.evaluate(() => { ensureAudio(); state.bpm = 240; const lp = loops[0]; lp.life = "bloom"; lp.age = 0; });
    await page.waitForFunction(() => loops[0].age >= 2, null, { timeout: 20_000 });
    await context.close();
  });

  it("Life and age travel in codes; a child starts its own life at age 0; old codes are steady", async () => {
    const { page, context } = await openTwirl(browser);
    await ring(page);
    const r = await page.evaluate(async () => {
      const lp = loops[0]; lp.life = "brief"; lp.age = 5;
      const back = await decodeScene(await encodeScene(serialize()));
      const pk = packScene(serialize()); pk.l = pk.l.map((row) => row.slice(0, 29));
      const old = unpackScene(pk).loops[0];
      const child = mutateLoop(lp);
      return { life: back.loops[0].life, age: back.loops[0].age, old: [old.life, old.age], child: [child.life, child.age] };
    });
    expect(r).toEqual({ life: "brief", age: 5, old: ["steady", 0], child: ["brief", 0] });
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · Influence: loops that feed and drain the loops they touch", () => {
  const two = (page) => page.evaluate(() => {
    loops.splice(0).forEach(fadeOut); state.morph = false;
    dropToy("ring", [400, 400]); dropToy("rose", [800, 400]);
    loops.forEach((l) => { l.temper = "still"; retrace(l, "sparse", 0); });
  });

  it("feeds: the touched loop grows louder and denser; drains: quieter and sparser; once a beat per pair", async () => {
    const { page, context } = await openTwirl(browser);
    await two(page);
    const r = await page.evaluate(() => {
      const [X, Y] = loops, n = Y.events.length, g0 = gainOf(Y);
      X.gives = "feed";
      influence(X, Y, 10); influence(X, Y, 10.5);                         // the second is inside the beat: ignored
      const once = Y.strength;
      for (let b = 11; b < 15; b++) influence(X, Y, b);
      const fed = { s: Y.strength, louder: gainOf(Y) > g0, extra: bloomNow(Y).length, drawn: Y.events.filter((_, i) => lifePlays(Y, i)).length };
      Y.strength = 1; X.gives = "drain";
      for (let b = 20; b < 25; b++) influence(X, Y, b);
      const drained = { s: Y.strength, quieter: gainOf(Y) < g0, drawn: Y.events.filter((_, i) => lifePlays(Y, i)).length, extra: bloomNow(Y).length };
      return { n, once, fed, drained };
    });
    expect(r.once).toBeCloseTo(1.15);
    expect(r.fed).toMatchObject({ louder: true, drawn: r.n });
    expect(r.fed.s).toBeGreaterThan(1.5); expect(r.fed.extra).toBeGreaterThan(0);
    expect(r.drained).toMatchObject({ quieter: true, extra: 0 });
    expect(r.drained.s).toBeLessThan(0.5); expect(r.drained.drawn).toBeLessThan(r.n);
    await context.close();
  });

  it("strength settles back each pass; feeding keeps a fading loop young, draining ages it; Evolve off freezes it all", async () => {
    const { page, context } = await openTwirl(browser);
    await two(page);
    const r = await page.evaluate(() => {
      const [X, Y] = loops; X.gives = "feed"; Y.strength = 1.5;
      const back = []; for (let k = 0; k < 4; k++) { settle(Y); back.push(Y.strength); }
      for (let k = 0; k < 40; k++) settle(Y);
      const home = Y.strength;
      Y.life = "fade"; Y.age = 10; influence(X, Y, 100); const young = Y.age;
      X.gives = "drain"; influence(X, Y, 101); influence(X, Y, 102); const aged = Y.age;
      state.evolve = false; const s0 = Y.strength; influence(X, Y, 200); Y.strength = 1.4; settle(Y);
      return { back, home, young, aged, frozen: [s0 === s0, Y.strength] };
    });
    expect(r.back.every((v, i) => v < (i ? r.back[i - 1] : 1.5) && v > 1)).toBe(true);
    expect(r.home).toBe(1);
    expect(r.young).toBe(9);
    expect(r.aged).toBe(11);
    expect(r.frozen[1]).toBe(1.4);
    await context.close();
  });

  it("influence happens at real contacts: a feeding loop crossing another's line makes it stronger", async () => {
    const { page, context } = await openTwirl(browser);
    const [a, b] = await crossing(page, { gives: "feed" });
    await page.waitForFunction((b) => (loops.find((l) => l.uid === b).strength ?? 1) > 1, b, { timeout: 20_000 });
    await context.close();
  });

  it("influence and strength travel in codes; children start at full strength; Surprise gives influence only on a busy sheet", async () => {
    const { page, context } = await openTwirl(browser);
    await two(page);
    const r = await page.evaluate(async () => {
      const [X, Y] = loops; X.gives = "drain"; Y.strength = 0.7;
      const back = await decodeScene(await encodeScene(serialize()));
      const child = mutateLoop(Y);
      state.dice = true; loops.splice(0).forEach(fadeOut);
      const quiet = new Set(); for (let i = 0; i < 200; i++) quiet.add(pickInfluence());
      return { gives: back.loops[0].gives, strength: back.loops[1].strength, child: child.strength, quiet: [...quiet] };
    });
    expect(r).toEqual({ gives: "drain", strength: 0.7, child: 1, quiet: ["none"] });
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · Spinner (an ostinato that spins)", () => {
  it("a beat long, a drum then rising bells, evenly spaced, spinning; tall enough to span pitches", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      dropToy("spinner", [600, 400]); const lp = loops.at(-1), H = sheet.clientHeight;
      const ys = lp.events.map((e) => e.y), voices = lp.events.map((e) => voiceOf(lp, e));
      return { L: lp.L, temper: lp.temper, rhythm: lp.rhythm, n: lp.events.length, offs: offsOf(lp), voices, span: (Math.max(...ys) - Math.min(...ys)) * H / H, rising: ys.every((y, i) => !i || y < ys[i - 1]) };
    });
    expect(r).toMatchObject({ L: 1, temper: "spin", rhythm: "even", rising: true });
    expect(r.n).toBeGreaterThanOrEqual(3);
    expect(r.voices[0]).toBe("drum"); expect(r.voices.slice(1).every((v) => v === "bell")).toBe(true);
    expect(r.offs.every((o, i) => Math.abs(o - i / r.n) < 1e-9)).toBe(true);
    expect(r.span).toBeGreaterThan(0.35);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · timing freedom: snap, feel, clock (Everything)", () => {
  it("snap: the division (default), fine (1/64) or none (exactly as drawn)", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const lp = loops[1], b = 10.1234;
      const at = (m) => ((lp.snap = m), snapLoop(lp, b));
      return { def: snapOf(loops[0]), sheet: at("sheet"), fine: at("fine"), none: at("none"), div64: !!DIVS["64"] && !!$("div").querySelector('[value="64"]') };
    });
    expect(r.def).toBe("sheet");
    expect(r.sheet).toBeCloseTo(10, 6);                                      // 1/16 grid: 10.1234 → 10
    expect(r.fine).toBeCloseTo(10.125, 6);                                   // 1/64 of a bar = 1/16 of a beat
    expect(r.none).toBe(10.1234);
    expect(r.div64).toBe(true);
    await context.close();
  });

  it("feel: a loop pushed or laid back sounds that many ms off the beat", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => {
      ensureAudio(); state.morph = false; state.vary = false; state.meet = false;   // contacts sound on the beat: not this test
      loops.splice(0).forEach(fadeOut);
      dropToy("ring", [400, 400]); const a = loops[0]; a.temper = "still";
      const b = buildLoop(loopData(a), a.start, false); b.feel = 30; loops.push(b);
      window.__t = []; const orig = sound;
      window.sound = function (voice, xN, yN, vel, t, beat, ...rest) { __t.push([t, beat]); return orig.call(this, voice, xN, yN, vel, t, beat, ...rest); };
    });
    await page.waitForFunction(() => __t.length >= 6, null, { timeout: 20_000 });
    const d = await page.evaluate(() => {
      const byBeat = new Map(); for (const [t, b] of __t) { const k = b.toFixed(4); (byBeat.get(k) || byBeat.set(k, []).get(k)).push(t); }
      const pairs = [...byBeat.entries()].filter(([k, v]) => Number(k) >= 1 && v.length === 2).map(([, [x, y]]) => Math.abs(y - x));   // past the first beat (which may be clamped to now)
      return pairs;
    });
    expect(d.length).toBeGreaterThan(0);
    for (const x of d) expect(x).toBeCloseTo(0.03, 3);
    await context.close();
  });

  it("clock: drifting ahead or behind changes the pass by 1% and unsnaps it; in step brings the exact speed back", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio(); const lp = loops[1], ts0 = lp.ts, pass0 = loopBeats(lp);
      const set = (v) => { const base = baseTs(lp); lp.clock = v; retime(lp, base); return [loopBeats(lp) / pass0, baseTs(lp), snapOf(lp)]; };
      return { ahead: set("ahead"), behind: set("behind"), step: set("step"), ts0, ts: lp.ts };
    });
    expect(r.ahead[0]).toBeCloseTo(1 / 1.01, 6); expect(r.ahead[1]).toBeCloseTo(r.ts0, 9); expect(r.ahead[2]).toBe("none");
    expect(r.behind[0]).toBeCloseTo(1.01, 6);
    expect(r.step).toEqual([1, r.ts0, "sheet"]);
    expect(r.ts).toBe(r.ts0);
    await context.close();
  });

  it("snap, feel and clock travel in codes; old codes are in step, snapped, on the beat", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const lp = loops[1]; lp.snap = "fine"; lp.feel = -20; const base = baseTs(lp); lp.clock = "behind"; retime(lp, base);
      const back = (await decodeScene(await encodeScene(serialize()))).loops[1];
      const pk = packScene(serialize()); pk.l = pk.l.map((row) => row.slice(0, 33));
      const old = unpackScene(pk).loops[1];
      return { back: [back.snap, back.feel, back.clock], old: [old.snap, old.feel, old.clock] };
    });
    expect(r.back).toEqual(["fine", -20, "behind"]);
    expect(r.old).toEqual(["sheet", 0, "step"]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · session tools: life length, Walk, shared timing, replayed drawing", () => {
  it("a life's length is a choice (8, 16, 32, 64 passes); changing it keeps the loop at the same point of its life", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const lp = loops[1]; lp.life = "fade"; lp.span = 8; lp.age = 7;
      const short = [lifeState(lp).done, ((lp.age = 8), lifeState(lp).done)];
      lp.age = 4; openInspector(lp); setLevel(2);
      $("inspSpan").value = "32"; $("inspSpan").dispatchEvent(new Event("change"));
      const moved = [lp.span, lp.age, $("inspLife").textContent];
      const back = (await decodeScene(await encodeScene(serialize()))).loops[1].span;
      return { short, moved, back, def: spanOf(loops[0]) };
    });
    expect(r.short).toEqual([false, true]);
    expect(r.moved[0]).toBe(32); expect(r.moved[1]).toBe(16); expect(r.moved[2]).toMatch(/of 32/);
    expect(r.back).toBe(32); expect(r.def).toBe(16);
    await context.close();
  });

  it("Walk has ways (a progression, sway, fifths, climb, wander) and a pace; wander is repeatable", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      applySettings({ grid: "ionian" in GRID ? "ionian" : state.grid });
      const n = stepCount(), ways = {};
      for (const w of WALK_WAYS) { state.walkWay = w; ways[w] = [0, 1, 2, 3, 4, 5, 6, 7].map(walkShift); }
      state.walkWay = "wander"; const again = [0, 1, 2, 3, 4, 5, 6, 7].map(walkShift);
      state.walk = true; state.walkWay = "climb"; state.walkPace = 4;
      const shifts = [0, 8, 16, 24].map((b) => harmonyAt(b).shift);
      return { n, ways, again, shifts, saved: serialize().settings.walkWay };
    });
    expect(r.ways.steps.slice(0, 4)).toEqual(r.ways.steps.slice(4, 8));      // round and round
    expect(new Set(r.ways.sway)).toEqual(new Set([0, r.ways.sway[1]]));
    expect(new Set(r.ways.fifths).size).toBeGreaterThan(3);
    expect(r.ways.climb.slice(0, 3)).toEqual([0, 1, 2]);
    expect(r.again).toEqual(r.ways.wander);
    expect(r.shifts).toEqual([0, 0, 1, 1]);                                 // every 4 bars (16 beats)
    expect(r.saved).toBe("climb");
    await context.close();
  });

  it("timing is shared only on request: to the loop's family, or to all loops", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const lp = loops[1], child = mutateLoop(lp), other = loops[0];
      setLevel(3); openInspector(lp); lp.snap = "none"; lp.feel = 20; const base = baseTs(lp); lp.clock = "behind"; retime(lp, base);
      $("inspCopyWhat").value = "timing";
      $("inspCopyFamily").click();
      const fam = [child.snap, child.feel, child.clock, other.snap || "sheet"];
      $("inspCopyAll").click();
      const all = [other.snap, other.feel, other.clock, Math.abs(baseTs(other) - Math.round(baseTs(other) * 1000) / 1000) < 1e-3];
      const fresh = newStroke(nextStart());
      return { fam, all, fresh: [fresh.snap || "sheet", fresh.feel || 0, fresh.clock || "step"] };
    });
    expect(r.fam).toEqual(["none", 20, "behind", "sheet"]);
    expect(r.all).toEqual(["none", 20, "behind", true]);
    expect(r.fresh).toEqual(["sheet", 0, "step"]);                          // a new loop is always plain
    await context.close();
  });

  it("in a replay, a loop's first pass is its drawing: it appears as it was drawn", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio(); const lp = loops[1], b0 = lp.start;
      lp.replaying = true;
      const at = (b) => drawnUpTo(lp, b);
      const out = [at(b0 - 0.5), at(b0 + 0.25 * lp.ts), at(b0 + lp.L * lp.ts + 0.1)];
      delete lp.replaying;
      return { out, live: drawnUpTo(lp, b0 + 0.25) };
    });
    expect(r.out[0]).toBeLessThan(0);
    expect(r.out[1]).toBeCloseTo(0.25, 6);
    expect(r.out[2]).toBe(Infinity);
    expect(r.live).toBe(Infinity);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · performance: a busy sheet keeps up", () => {
  const busy = (page) => page.evaluate(() => {
    ensureAudio(); hint.hidden = true;
    const kinds = ["spiral", "rose", "lissajous", "ring", "star", "spinner", "chimes", "shaker", "beat", "drop", "spiral", "rose", "lissajous", "ring"];
    loops.splice(0).forEach(fadeOut);
    kinds.forEach((k, i) => dropToy(k, [300 + (i % 5) * 140, 250 + Math.floor(i / 5) * 160]));
    loops.forEach((l, i) => { if (!l.events.some((e) => e.fixed)) retrace(l, "dense", 0); l.meets = ["sound", "bump", "trade", "sound"][i % 4]; l.life = ["steady", "bloom", "brief", "swell"][i % 4]; l.gives = ["none", "feed", "none", "drain"][i % 4]; });
  });

  it("a budget: 14 dense loops with contacts, lives and influence; a frame's script and a scheduler tick stay well under a frame", async () => {
    const { page, context } = await openTwirl(browser);
    await busy(page);
    const r = await page.evaluate(() => {
      const W = sheet.clientWidth, H = sheet.clientHeight, f = [], t = [];
      for (let i = 0; i < 60; i++) { const a = performance.now(); frame(); f.push(performance.now() - a); }
      for (let i = 0; i < 60; i++) { const a = performance.now(); schedule(); t.push(performance.now() - a); }
      const p95 = (x) => x.sort((a, b) => a - b)[Math.floor(x.length * 0.95)];
      return { frame: p95(f), tick: p95(t), notes: loops.reduce((a, l) => a + l.events.length, 0) };
    });
    expect(r.notes).toBeGreaterThan(150);
    expect(r.frame).toBeLessThan(25);                                        // generous for CI; about 5 ms on a laptop
    expect(r.tick).toBeLessThan(12);
    await context.close();
  });

  it("late ticks: the scheduler looks further ahead (up to 0.4 s) and comes back slowly", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio(); lookahead = LOOKAHEAD;
      lastTickAt = performance.now() - 200; schedule(); const after = lookahead;      // a 200 ms gap
      lastTickAt = performance.now() - 2000; schedule(); const capped = lookahead;    // a 2 s one
      for (let i = 0; i < 50; i++) { lastTickAt = performance.now() - 25; schedule(); }
      return { after, capped, settling: lookahead };
    });
    expect(r.after).toBeGreaterThan(0.3);
    expect(r.capped).toBe(0.4);
    expect(r.settling).toBeLessThan(0.4); expect(r.settling).toBeGreaterThan(0.12);
    await context.close();
  });

  it("sharpness drops when frames are slow and comes back when calm; Q shows the readout", async () => {
    const { page, context } = await openTwirl(browser, { viewport: { width: 1180, height: 820 } });
    const r = await page.evaluate(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      frameTimes = []; for (let i = 0; i < 30; i++) adaptQuality(50); const slow = quality;
      for (let i = 0; i < 90; i++) adaptQuality(10); const calm = quality;
      return { dpr, slow, calm };
    });
    if (r.dpr > 1) { expect(r.slow).toBeLessThan(1); expect(r.calm).toBeGreaterThan(r.slow); }
    else expect([r.slow, r.calm]).toEqual([1, 1]);                          // at 1× there's nothing to drop
    await page.mouse.click(600, 600); await page.keyboard.press("q"); await page.waitForTimeout(700);
    expect(await page.evaluate(() => [$("perf").hidden, /fps/.test($("perf").textContent)])).toEqual([false, true]);
    await context.close();
  });

  it("the paper and its lines are a layer of their own, drawn only when they change", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const raf = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      await raf(); const k1 = gridCache.key; await raf(); const same = gridCache.key === k1;
      applySettings({ root: (state.root + 2) % 12 }); await raf();
      return { same, changed: gridCache.key !== k1, layer: $("gridLayer").width > 0 };
    });
    expect(r).toEqual({ same: true, changed: true, layer: true });
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · Edit: a note's own sound", () => {
  it("double-tap a note to change its sound (round the voices, back to by direction); a single tap still removes it", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => {
      state.morph = false; ensureAudio(); hint.hidden = true;
      loops.splice(0).forEach(fadeOut); dropToy("ring", [sheet.clientWidth / 2, sheet.clientHeight / 2]); loops[0].temper = "still";
      $("editBtn").click();
    });
    const at = () => page.evaluate(() => { const lp = loops[0], ev = lp.events[1]; return [...notePos(lp, ev, undefined, sheet.clientWidth, sheet.clientHeight), lp.events.length]; });
    const [x, y, n] = await at();
    const sounds = [];
    for (let k = 0; k < 6; k++) {
      await page.mouse.click(x, y); await page.waitForTimeout(60); await page.mouse.click(x, y); await page.waitForTimeout(350);
      sounds.push(await page.evaluate(() => [loops[0].events[1].fixed, voiceOf(loops[0], loops[0].events[1])]));
    }
    expect(sounds.map((v) => v[0])).toEqual(["pluck", "bell", "blip", "drum", "shake", null]);
    expect(sounds[1][1]).toBe("bell");
    expect(await page.evaluate(() => [loops[0].events.length, retrace(loops[0], "dense", 0)])).toEqual([n, true]);   // still a drawn loop
    const [x2, y2] = await at(), m = await page.evaluate(() => loops[0].events.length);
    await page.mouse.click(x2, y2); await page.waitForTimeout(450);
    expect(await page.evaluate(() => loops[0].events.length)).toBe(m - 1);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · lives in bars, copying to several loops, Walk roles, a file of everything", () => {
  it("a life can last bars, not passes: a 2-bar fade ends after 8 beats, whatever the loop's size", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const lp = loops[1]; lp.life = "fade"; lp.span = -2; setLifeProgress(lp, 0);
      const steps = []; while (!lifeState(lp).done && steps.length < 40) { ageLoop(lp); steps.push(+lp.ageB.toFixed(2)); }
      const back = (await decodeScene(await encodeScene(serialize()))).loops[1];
      return { beats: lp.ageB, pass: loopBeats(lp), back: [back.span, back.ageB] };
    });
    expect(r.beats).toBeGreaterThanOrEqual(8); expect(r.beats - r.pass).toBeLessThan(8);
    expect(r.back[0]).toBe(-2); expect(r.back[1]).toBeCloseTo(r.beats, 1);
    await context.close();
  });

  it("copy a life to loops you choose (tapping their chips): they all start together; each keeps its own length after", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => { state.dice = false; dropToy("ring", [300, 300]); dropToy("rose", [700, 300]); setLevel(2); });   // no Surprise lives in the way
    const r = await page.evaluate(() => {
      const [a, b, c, d, e] = loops; a.life = "fade"; a.span = 16; setLifeProgress(a, 0.5); c.life = "bloom"; c.age = 5;
      openInspector(a); $("inspCopyWhat").value = "life"; $("inspCopyChosen").click();
      const chips = [...$("loops").children];
      chips[2].click(); chips[3].click();                                        // c and d
      const note = $("inspCopyNote").textContent;
      $("inspCopyApply").click();
      const out = { note, lives: loops.map((l) => [l.life, l.age || 0]), chosen: !!choosing };
      d.span = -8; setLifeProgress(d, lifeProgress(d));
      out.d = [d.span, lifeProgress(d)];
      return out;
    });
    expect(r.note).toMatch(/2 chosen/);
    expect(r.lives[0]).toEqual(["fade", 0]);                                   // the one copied from restarts too
    expect(r.lives[2]).toEqual(["fade", 0]); expect(r.lives[3]).toEqual(["fade", 0]);
    expect(r.lives[1][0]).not.toBe("fade"); expect(r.lives[4][0]).not.toBe("fade");
    expect(r.chosen).toBe(false);
    expect(r.d).toEqual([-8, 0]);
    await context.close();
  });

  it("Walk roles: moves shifts by scale steps; stays ignores Walk; fits keeps its pitch and goes to the nearest tone of the walked chord", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      applySettings({ grid: "pentMaj", walk: true, walkWay: "climb", walkPace: 1, arc: "off" });
      const b = 4 * BAR + 0.1, h = harmonyAt(b).shift, n = stepCount(), d = 7;
      const fit = walkFor("fits", d, b), tones = [0, 2, 4].map((k) => mod(h + k, n));
      return { h, moves: walkFor("moves", d, b), stays: walkFor("stays", d, b), fit, isTone: tones.includes(mod(fit, n)), near: Math.abs(fit - d) <= 2, atHome: walkFor("fits", d, 0.1) };
    });
    expect(r.h).toBeGreaterThan(0);
    expect(r.moves).toBe(7 + r.h);
    expect(r.stays).toBe(7);
    expect(r.isTone).toBe(true); expect(r.near).toBe(true);
    expect(r.atHome).toBe(7);                                                   // at home, nothing to fit
    await context.close();
  });

  it("download everything as readable JSON, and open it back: scenes fill empty slots, toys and takes join", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      store.set(slotKey(1), { ...serialize(), v: 3, at: 1 });
      const c = collection(), text = JSON.stringify(c);
      for (let i = 1; i <= SLOTS; i++) localStorage.removeItem(slotKey(i));
      openCollection(JSON.parse(text));
      return { format: c.format, scenes: c.scenes.filter(Boolean).length, sheet: c.sheet.loops.length, filled: [...Array(SLOTS)].filter((_, i) => store.get(slotKey(i + 1))).length };
    });
    expect(r).toEqual({ format: "twirl-collection", scenes: 1, sheet: 3, filled: 2 });     // the sheet came in as a scene too
    await context.close();
  });

  it("?start=macro: a fresh sheet starts in 5-EDO, slendro or 7-EDO; otherwise pentatonic as always", async () => {
    const context = await browser.newContext(); const page = await context.newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(PAGE + "?start=macro");
    await page.waitForFunction(() => typeof loops !== "undefined" && loops.length > 0);
    expect(["edo5", "slendro", "edo7"]).toContain(await page.evaluate(() => state.grid));
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · notes: few by default, re-spaced per loop", () => {
  it("new strokes default to few notes", async () => {
    const { page, context } = await openTwirl(browser);
    expect(await page.evaluate(() => [state.density, $("density").selectedOptions[0].textContent])).toEqual(["sparse", "Notes: few"]);
    await context.close();
  });

  it("a loop's notes can be re-spaced: many gives more than few, along the same path, in order", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const lp = loops.find((l) => !l.events.some((e) => e.fixed));      // the spiral
      retrace(lp, "sparse", 0); const few = lp.events.length;
      retrace(lp, "dense", 0); const many = lp.events.length;
      return { few, many, ok: lp.events.every((e, i, a) => e.off >= 0 && e.off < lp.L && (!i || a[i - 1].off <= e.off)), d: lp.density };
    });
    expect(r.many).toBeGreaterThan(r.few);
    expect(r.ok).toBe(true);
    expect(r.d).toBe("dense");
    await context.close();
  });

  it("shakers and beats keep their fixed notes", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => { const sh = loops.find((l) => l.events.some((e) => e.fixed === "shake")); const n = sh.events.length; return [retrace(sh, "dense"), sh.events.length === n]; });
    expect(r).toEqual([false, true]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · Edit notes", () => {
  it("a tap anywhere on a path adds a note, even right by a bend handle", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => {
      state.morph = false; ensureAudio(); hint.hidden = true;
      loops.splice(0).forEach(fadeOut); dropToy("ring", [sheet.clientWidth / 2, sheet.clientHeight / 2]); loops[0].temper = "still";   // a plain, uncrossed path
      $("editBtn").click();
    });
    for (const j of [7, 23, 39, 41]) {                         // 39 = 3 × handleStep(13): on a handle
      const [x, y, n] = await page.evaluate((j) => { const lp = loops[0], q = lp.pts[j]; return [...place(lp, q.x, q.y, sheet.clientWidth, sheet.clientHeight), lp.events.length]; }, j);
      const onNote = await page.evaluate(([x, y]) => !!hitEvent(x, y), [x, y]);
      await page.mouse.click(x, y); await page.waitForTimeout(450);          // a tap on a note waits to see it isn't a double-tap
      expect(await page.evaluate(() => loops[0].events.length), `point ${j}`).toBe(onNote ? n - 1 : n + 1);
    }
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · a smoother, more colourful sheet", () => {
  // Alex, 2026-10-25: "auto-smooth new curves. Not show the beat lines by
  // default. And strokes can have their voice's colour."
  it("beat lines are hidden by default, shown on request, and always under Lock", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const verticals = () => {                       // count the full-height lines drawGrid draws
        const real = g2, W = 800, H = 600; let n = 0;
        g2 = new Proxy(real, { get: (t, k) => k === "lineTo" ? (x, y) => { if (y === H) n++; } : typeof t[k] === "function" ? t[k].bind(t) : t[k], set: (t, k, v) => ((t[k] = v), true) });
        try { drawGrid(W, H); } finally { g2 = real; }
        return n;
      };
      const off = verticals(); setBeats(true); const on = verticals(); const saved = store.get("twirl:beats");
      setBeats(false); state.lock = true; const lock = verticals(); state.lock = false;
      return { off, on, saved, lock, pressed: $("beatsBtn").getAttribute("aria-pressed") };
    });
    expect(r.off).toBe(0);
    expect(r.on).toBeGreaterThan(0);
    expect(r.lock).toBe(r.on);
    expect(r.saved).toBe(true);
    expect(r.pressed).toBe("false");
    await context.close();
  });

  it("a new stroke settles into a smoother curve, notes still on the line; Smooth off keeps it as drawn", async () => {
    const { page, context } = await openTwirl(browser);
    await page.evaluate(() => {
      window.__rough = [];
      const rough = (lp) => lp.pts.slice(1, -1).reduce((a, p, j) => a + Math.hypot(lp.pts[j].x - 2 * p.x + lp.pts[j + 2].x, lp.pts[j].y - 2 * p.y + lp.pts[j + 2].y), 0);
      const orig = settleStroke;
      window.settleStroke = function (lp, ...rest) { const before = rough(lp); orig.call(this, lp, ...rest); window.__rough.push([before, rough(lp)]); };
      loops.splice(0);                                              // an empty sheet: the stroke can't land on a loop
      Math.random = () => 0.8;                                      // Surprise's "jitter" way of moving: still smoothed (only scribbles aren't)
    });
    // A trembling hand: a slow line with a 3 px wobble across it.
    await page.mouse.move(260, 420); await page.mouse.down();
    for (let k = 1; k <= 80; k++) { await page.mouse.move(260 + k * 4, 420 - k * 1.5 + (k % 2 ? 3 : -3)); await page.waitForTimeout(12); }
    await page.mouse.up();
    const r = await page.evaluate(() => {
      const lp = loops.at(-1);
      return { rough: window.__rough.slice(), onLine: lp.events.every((e) => lp.pts.some((p) => p.x === e.x && p.y === e.y)) };
    });
    expect(r.rough.length).toBe(1);
    expect(r.rough[0][1]).toBeLessThan(r.rough[0][0] * 0.5);   // visibly smoother, not a token pass (2026-10-25: "curves aren't automatically smoothened")
    expect(r.onLine).toBe(true);
    await page.evaluate(() => { setSmooth(false); loops.splice(0); });
    await drawStroke(page);
    expect(await page.evaluate(() => [window.__rough.length, store.get("twirl:smooth")])).toEqual([1, false]);
    await context.close();
  });

  it("the ticks across loops come and go with Beats (off by default)", async () => {
    const { page, context } = await openTwirl(browser);
    const count = () => page.evaluate(async () => {
      let n = 0; const orig = drawBeatTicks; window.drawBeatTicks = (...a) => { n++; return orig(...a); };
      await new Promise((ok) => setTimeout(ok, 300)); window.drawBeatTicks = orig; return n;
    });
    expect(await count()).toBe(0);
    await page.evaluate(() => setBeats(true));
    expect(await count()).toBeGreaterThan(0);
    await context.close();
  });

  it("a path takes its voices' colours, stretch by stretch, and following a change of sound", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await drawStroke(page);
    const r = await page.evaluate(() => {
      const lp = loops.at(-1);
      lp.events.forEach((e) => (e.fixed = "bell"));
      const allBell = new Set(voiceColours(lp, lp.pts));
      lp.events.forEach((e, i) => (e.fixed = i < lp.events.length / 2 ? "drum" : "blip"));
      const mixed = voiceColours(lp, lp.pts);
      return { allBell: [...allBell], first: mixed[0], last: mixed.at(-1), bell: colors.bell, drum: colors.drum, blip: colors.blip };
    });
    expect(r.allBell).toEqual([r.bell]);
    expect(r.first).toBe(r.drum);
    expect(r.last).toBe(r.blip);
    await page.waitForTimeout(300);                                 // a few frames drawn in colour
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · spacing by register, warmth, tadpoles", () => {
  // Alex, 2026-10-25: "wider gaps between bass notes, tighter between top notes.
  // Following loosely an acoustic principle about dissonance."
  it("by register: fewer, wider rows low down, every row up high, octaves always kept and equally tall", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      Object.assign(state, { grid: "ionian", root: 0, range: 3, spread: "register" });
      const { degs, edge } = sheetRows(), n = stepCount();
      const inOct = (o) => degs.filter((d) => Math.floor(d / n) === o).length;
      const octEdges = degs.map((d, i) => (d % n === 0 ? edge[i] : null)).filter((v) => v !== null);
      const fromY = [0.99, 0.5, 0.01].map((y) => bandAt(y));
      state.spread = "even"; const even = sheetRows().degs.length, evenTop = bandAt(0.01);
      state.spread = "register";
      return { counts: [0, 1, 2].map(inOct), n, octEdges, fromY, even, evenTop, all: degs.every((d) => Number.isInteger(d)) };
    });
    expect(r.counts[0]).toBeLessThan(r.counts[1]);           // the bass octave is thinned most
    expect(r.counts[1]).toBeLessThanOrEqual(r.counts[2]);
    expect(r.counts[2]).toBe(r.n);                            // the top octave keeps every step
    expect(r.octEdges.map((e) => Math.round(e * 300) / 100)).toEqual([0, 1, 2]);   // each octave a third of the sheet
    expect(r.even).toBe(r.n * 3);
    expect(r.fromY[0]).toBe(0);
    expect(r.fromY[2]).toBe(r.evenTop);                       // the top row is the top step either way
    expect(r.all).toBe(true);
    await context.close();
  });

  it("older sheets open as they were (even); a fresh sheet is by register; chords low down open up", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const fresh = STATE_DEFAULTS.spread;
      const sc = serialize(); delete sc.settings.spread; recall(sc);
      const old = state.spread;
      Object.assign(state, { spread: "register", root: 0, range: 3, grid: "pentMaj" });   // the bottom note: C3, under G3 (a fresh sheet's key is random)
      const seen = []; const orig = midiForDegree;
      window.midiForDegree = (d) => { seen.push(d); return orig(d); };
      ensureAudio(); sound("pluck", 0.5, 0.99, 0.5, ctx.currentTime + 0.05, 0, 0, "triad");
      window.midiForDegree = orig;
      return { fresh, old, saved: serialize().settings.spread, seen };
    });
    expect(r.fresh).toBe("register");
    expect(r.old).toBe("even");
    expect(r.saved).toBe("register");
    expect(r.seen.some((d) => d >= 5)).toBe(true);            // a triad on the bottom note: its third an octave up
    await context.close();
  });

  it("warmth: hiss, crackle and wobble under the master, scaled and turned off by Warmth", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      ensureAudio(); await new Promise((ok) => setTimeout(ok, 300));
      const at = () => [room.hissG.gain.value, room.crG.gain.value, room.wowG.gain.value];
      const half = at(); setWarmth(0); await new Promise((ok) => setTimeout(ok, 800)); const none = at();
      setWarmth(1); await new Promise((ok) => setTimeout(ok, 800));
      return { half, none, full: at(), saved: serialize().settings.warmth };
    });
    expect(r.half.every((v) => v > 0)).toBe(true);
    expect(r.none.every((v) => v < 1e-4)).toBe(true);
    expect(r.full[0]).toBeGreaterThan(r.half[0]);
    expect(r.half[0]).toBeLessThan(0.01);                     // barely there
    expect(r.saved).toBe(1);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the drone takes each space; binaural sets its left and right apart", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      ensureAudio(); const out = {};
      for (const sp of Object.keys(DRONE_SPACES)) { state.droneSpace = sp; setDrone(true); out[sp] = drone.split; }
      await new Promise((ok) => setTimeout(ok, 1500));
      const [l, rr] = drone.voices[0].pair.map((o) => o.frequency.value);
      state.droneSpace = "binaural"; setDrone(true); await new Promise((ok) => setTimeout(ok, 2500));
      const [bl, br] = drone.voices[0].pair.map((o) => o.frequency.value);
      setDrone(false);
      return { out, still: Math.abs(l - rr), apart: br - bl };
    });
    expect(r.out.binaural).toBe(3);
    expect(r.still).toBeLessThan(0.01);
    expect(r.apart).toBeGreaterThan(2.5);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("tadpoles: five single-note, drifting, fading breeders; their children breed too, other children don't", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0); state.dice = false;
      const all = dropTadpoles(400, 300, sheet.clientWidth, sheet.clientHeight, 600);
      const made = all.slice(0, 3);                                    // a small school of three; the current is the template's, not the toy's
      const c = dropCurrent(400, 300, sheet.clientWidth, sheet.clientHeight), currentKind = `${c.meets}/${c.life}/${c.events.length > 2}`;
      const kinds = [...new Set(made.map((l) => `${l.meets}/${l.life}/${l.temper}`))];
      const kid = mutateLoop(made[0]);
      const plain = loops.find((l) => !made.includes(l) && l !== kid) || made[1];
      plain.life = "steady"; plain.meets = "breed"; const kid2 = mutateLoop(plain);
      return {
        n: made.length, notes: made.map((l) => l.events.length), waits: made.map((l) => l.wait),
        kinds,
        kid: kid && [kid.meets, kid.life], kid2: kid2 && kid2.meets, all: all.length, currentKind,
      };
    });
    expect(r.n).toBe(3);
    expect(r.all).toBe(3);
    expect(r.currentKind).toBe("sound/steady/true");          // a steady line across them, with a few notes
    expect(r.notes).toEqual([1, 1, 1]);
    expect(r.waits.every((w) => w >= 4)).toBe(true);
    expect(r.kinds).toEqual(["infect/fade/drift"]);
    expect(r.kid).toEqual(["infect", "fade"]);
    expect(r.kid2).toBe("sound");
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · merging, the drone's level, two modes", () => {
  it("merge: one loop swallows the other, its path then the other's, notes and all, where they were; the other goes to undo", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0); state.dice = false;
      dropToy("ring", [300, 300]); dropToy("wave", [600, 400]);
      const [X, Y] = loops, W = sheet.clientWidth, H = sheet.clientHeight;
      Y.rot = 0.7; Y.tx = 0.05;                                       // turned and moved: baked in as it is now
      const before = [...X.events, ...Y.events].length, yFirst = place(Y, Y.events[0].x, Y.events[0].y, W, H);
      const xL = X.pts.at(-1).b, ywas = Y.uid;
      X.meets = "merge";
      const said = mergeLoops(X, Y, nowBeat());
      const e = X.events.find((ev) => ev.off >= xL + BRIDGE - 1e-9), at = place(X, e.x, e.y, W, H);
      const again = mergeLoops(X, X, nowBeat());
      return { said: !!said, n: loops.length, notes: X.events.length, before, moved: Math.hypot(at[0] - yFirst[0], at[1] - yFirst[1]), undone: undone.at(-1).uid === ywas, L: X.L, rot: X.rot, again };
    });
    expect(r.said).toBe(true);
    expect(r.n).toBe(1);
    expect(r.notes).toBe(r.before);
    expect(r.moved).toBeLessThan(1);                                // Y's first note is where it was on screen
    expect(r.undone).toBe(true);
    expect(r.L).toBeLessThanOrEqual(16);
    expect(r.rot).toBe(0);
    expect(r.again).toBe(null);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("merge: not past 16 beats, not twice within 4 bars; a merger answers when lines touch", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0); state.dice = false;
      dropToy("ring", [300, 300]); dropToy("ring", [600, 300]); dropToy("ring", [450, 500]);
      const [A, B, C] = loops; A.meets = "merge";
      const one = mergeLoops(A, B, 100), soon = mergeLoops(A, C, 101);
      A.L = 15; A.pts.at(-1).b = 14.9; const long = mergeLoops(A, C, 200);
      return { one: !!one, soon, long, n: loops.length, order: MEET_ORDER.at(-1) };
    });
    expect(r).toEqual({ one: true, soon: null, long: null, n: 2, order: "merge" });
    await context.close();
  });

  it("the drone is about as loud as one loop at its default, and a fresh sheet draws its space", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const spaces = new Set(); for (let i = 0; i < 60; i++) spaces.add(freshKey().droneSpace);
      return { gain: droneLevel(STATE_DEFAULTS.droneVol), top: droneLevel(1), spaces: [...spaces].every((s) => s in DRONE_SPACES), many: spaces.size > 1 };
    });
    expect(r.gain).toBeLessThanOrEqual(0.012);                       // starts a little under one loop (was 0.05: four times a loop)
    expect(r.top).toBeGreaterThanOrEqual(0.1);                       // but the range is the old one ("wasn't really asking for a lower range")
    expect(r.spaces).toBe(true);
    expect(r.many).toBe(true);
    await context.close();
  });

  it("two modes: Simple shows a few controls, Everything adds labelled, folding sections; More is gone", async () => {
    const { page, context } = await openTwirl(browser);
    await page.click("#menuBtn");
    const simple = await page.evaluate(() => [...document.querySelectorAll("#strip button, #strip select, #strip input")].filter((e) => e.offsetParent).length);
    const levels = await page.$$eval('#strip [data-set-level]', (b) => b.map((x) => x.textContent));
    await page.click('#strip [data-set-level="3"]');
    const r = await page.evaluate(() => ({
      every: [...document.querySelectorAll("#strip button, #strip select, #strip input")].filter((e) => e.offsetParent).length,
      secs: [...document.querySelectorAll("#strip details.dsec .dtitle")].map((t) => t.textContent),
      two: (setLevel(2), level),
    }));
    expect(levels).toEqual(["Simple", "Everything"]);
    expect(simple).toBeLessThanOrEqual(12);
    expect(r.every).toBeGreaterThan(simple * 2);
    expect(r.secs).toEqual(["Drawing", "Time", "Pitch", "Loops together", "Harmony", "Sound and room", "Ground", "View"]);
    expect(r.two).toBe(3);                                           // an old "More" opens Everything
    await page.click('#strip details[data-sec="pitch"] > summary');
    await page.waitForFunction(() => store.get("twirl:sec:pitch") === false, null, { timeout: 2000 });   // "toggle" fires a moment after the click
    expect(await page.evaluate(() => [document.querySelector('details[data-sec="pitch"]').open, store.get("twirl:sec:pitch")])).toEqual([false, false]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · undoing what happened, the chord, templates", () => {
  it("a child born at a contact can be undone from the log; so can a merge (the swallowed loop comes back, the other as it was)", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0); state.dice = false; state.lock = false;
      dropToy("ring", [300, 300]); dropToy("rose", [600, 300]); dropToy("wave", [450, 500]);
      const [A, B, C] = loops;
      breedWith(A, B, 1000); toast("a child", false, takeUndo());
      const afterBirth = loops.length, entry = msgLog[0];
      openMsgLog(); const btn = document.querySelector("#msgList .undo"); btn.click();
      const afterUndo = loops.length, marked = entry.undone, label = btn.getAttribute("aria-label");
      const L0 = A.L, n0 = A.events.length;
      mergeLoops(A, C, 2000); toast("merged", false, takeUndo());
      const merged = [loops.length, A.events.length > n0];
      msgLog[0].undo();
      return { afterBirth, afterUndo, marked, label, merged, back: [loops.length, loops.includes(C), A.L === L0, A.events.length === n0], leftover: undoBuf.length };
    });
    expect(r.afterBirth).toBe(4);
    expect(r.afterUndo).toBe(3);
    expect(r.marked).toBe(true);
    expect(r.label).toBe("Undo: a child");
    expect(r.merged).toEqual([2, true]);
    expect(r.back).toEqual([3, true, true, true]);
    expect(r.leftover).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a trade and a life's end can be undone too", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      loops.splice(0); state.dice = false;
      dropToy("ring", [300, 300]); dropToy("drop", [600, 300]);
      const [A, B] = loops; A.chord = "single"; B.chord = "triad"; A.pen = B.pen = "auto"; A.rhythm = B.rhythm = "drawn"; A.dir = B.dir = "fwd";
      A.tradeNext = 0;                                                // next up: chords
      const got = borrow(A, B), u = takeUndo(), traded = A.chord; u();
      dying.push(B); buryDead();
      const gone = !loops.includes(B); msgLog[0].undo();
      return { got, traded, back: A.chord, gone, alive: loops.includes(B) };
    });
    expect(r).toEqual({ got: "its chords", traded: "triad", back: "single", gone: true, alive: true });
    await context.close();
  });

  it("with Walk on, the sheet shows the chord it's on, named", async () => {
    const { page, context } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      Object.assign(state, { grid: "ionian", root: 0, tuning: "equal", walk: false, arc: "off" });
      const home = chordLabel(0);
      state.grid = "pentMaj"; const pent = chordLabel(0);
      state.grid = "edo7"; const micro = chordLabel(0);
      return { home, pent, micro };
    });
    expect(r.home).toBe("chord: C · step 1 of 7");
    expect(r.pent).toBe("chord: Am/C · step 1 of 5");                 // C E A: A minor over C
    expect(r.micro).toMatch(/^chord on step 1 of 7$/);
    await context.close();
  });

  it("follows chords on the chord channel: named, moves go to the root, fits land on its notes, from the next beat", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      ensureAudio();
      Object.assign(state, { grid: "ionian", root: 0, tuning: "equal", walk: true, walkWay: "climb", walkPace: 1, arc: "off" });
      setChordOpts({ follow: true, ch: 16 }, false);
      followChord([50, 53, 57, 60], -Infinity);                       // D F A C, from the start
      const b = nowBeat(), h = harmonyAt(b);
      const dm7 = { label: chordLabel(b), shift: h.shift, tones: h.tones, moves: walkFor("moves", 0, b), stays: walkFor("stays", 0, b),
                    fits: [0, 1, 2, 3, 4, 5, 6].map((d) => walkFor("fits", d, b)) };
      // Through MIDI in, on channel 16: G B D F, struck together; on Twirl's grid, from a coming beat.
      let sounded = 0; const realIn = window.inNote; window.inNote = (...x) => { sounded++; return realIn(...x); };
      for (const n of [43, 47, 50, 53]) midiInMessage({ data: [0x9f, n, 90], timeStamp: performance.now() });
      await new Promise((res) => setTimeout(res, 80));
      const g7 = followed.at(-1), at = g7.at;
      const before = chordLabel(at - 0.01), after = chordLabel(at);
      for (const n of [43, 47, 50, 53]) midiInMessage({ data: [0x8f, n, 0], timeStamp: performance.now() });
      const quiet = sounded === 0; window.inNote = realIn;
      const onGrid = Number.isInteger(at) && at > b;
      setChordOpts({ follow: false }, false);
      return { dm7, before, after, quiet, onGrid, count: inCounts[15], back: chordLabel(nowBeat()).endsWith("followed") };
    });
    expect(r.dm7).toEqual({ label: "chord: Dm7 · followed", shift: 1, tones: [0, 1, 3, 5], moves: 1, stays: 0, fits: [0, 1, 1, 3, 3, 5, 5] });
    expect(r.before).toBe("chord: Dm7 · followed");
    expect(r.after).toBe("chord: G7 · followed");
    expect(r.onGrid).toBe(true);
    expect(r.quiet).toBe(true);                                      // a chord channel never sounds
    expect(r.count).toBe(4);
    expect(r.back).toBe(false);                                      // off: Walk leads again
    expect(errors).toEqual([]);
    await context.close();
  });

  it("passes chords to the suite's other pages with no MIDI: sends `chord` messages, follows them, and takes a `progression` as Walk's chords", async () => {
    const { page, context, errors } = await openTwirl(browser);
    // Another page of the suite, played by a second channel object in this page (the same origin, as two tabs are).
    await page.evaluate(() => { window.got = []; window.busOut = new BroadcastChannel("enkerli-workspace"); window.busOut.onmessage = (e) => window.got.push(e.data); });
    await page.evaluate(() => { Object.assign(state, { grid: "ionian", root: 0, tuning: "equal", walk: false, arc: "off" }); setChordOpts({ send: true }, false); busChord([50, 53, 57, 60]); busChord([50, 53, 57, 60]); });
    await page.waitForFunction(() => window.got.length > 0);
    await page.waitForTimeout(60);
    const sent = await page.evaluate(() => window.got);
    expect(sent).toHaveLength(1);                                    // once per change
    expect(sent[0]).toMatchObject({ protocol: "enkerli-suite", v: 1, from: "twirl", to: "*", type: "chord",
      body: { notes: [50, 53, 57, 60], pcs: (1 << 2) | (1 << 5) | (1 << 9) | (1 << 0), root: 2, symbol: "Dm7" } });
    // From the other page: a chord as Chord Dictionary sends it (pitch classes and a root), a named one, then a progression.
    await page.evaluate(() => {
      setChordOpts({ send: false, follow: true }, false); followed.length = 0;
      const msg = (type, body, from = "chord-dictionary") => ({ protocol: "enkerli-suite", v: 1, id: "test-" + Math.random().toString(36).slice(2, 10), from, to: "*", sentAt: new Date().toISOString(), type, body });
      window.busOut.postMessage(msg("chord", { pcs: (1 << 7) | (1 << 11) | (1 << 2) | (1 << 5), root: 7 }));
      setTimeout(() => window.busOut.postMessage(msg("chord", { symbol: "Fmaj7" })), 40);
      setTimeout(() => window.busOut.postMessage(msg("progression", { prog: "Dm7 | G7 | Cmaj7" }, "proggenie")), 80);
    });
    await page.waitForFunction(() => state.walkWay === "chords", null, { timeout: 5000 });
    const r = await page.evaluate(() => ({ chords: followed.map((f) => chordName(f.pcs, f.bass)), walk: state.walk, mine: state.walkChords, field: $("walkChords").value }));
    expect(r.chords).toEqual(["G7", "Fmaj7"]);
    expect(r).toMatchObject({ walk: true, mine: "Dm7 | G7 | Cmaj7", field: "Dm7 | G7 | Cmaj7" });
    // Not following: the bus is heard, and nothing changes.
    await page.evaluate(() => { setChordOpts({ follow: false }, false); window.busOut.postMessage({ protocol: "enkerli-suite", v: 1, id: "test-later1", from: "chord-dictionary", to: "*", sentAt: new Date().toISOString(), type: "chord", body: { symbol: "A7" } }); });
    await page.waitForTimeout(80);
    expect(await page.evaluate(() => followed.length)).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("walks through chords in the suite's bar notation: ready-made ways, numerals from the root, my chords, saved with the sheet", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      Object.assign(state, { grid: "ionian", root: 0, tuning: "equal", walk: true, walkWay: "twofive", walkPace: 1, arc: "off" });
      const labels = [0, 4, 8, 12, 16].map((b) => chordLabel(b));
      const h = harmonyAt(0), dm7 = { shift: h.shift, tones: h.tones, fits: [0, 1, 2, 3, 4, 5, 6].map((d) => walkFor("fits", d, 0)) };
      state.root = 7; const inG = chordLabel(0); state.root = 0;
      // My chords start from the ones picked before; typing makes them the sheet's own.
      const sel = $("walkWay"), field = $("walkChords");
      sel.value = "chords"; sel.dispatchEvent(new Event("change"));
      const prefilled = state.walkChords, shown = !field.hidden;
      field.value = "Dm7 G7 | C/E | xyz"; field.dispatchEvent(new Event("input"));
      const mine = [0, 2, 4].map((b) => chordLabel(b)), sent = chordOutNotes(harmonyAt(4)), invalid = field.getAttribute("aria-invalid");
      const saved = serialize().settings;
      applySettings({ walkWay: "four" }); const four = [0, 4, 8, 12].map((b) => chordLabel(b)), fieldShows = field.value;
      applySettings({ walkWay: "steps" });
      return { labels, dm7, inG, prefilled, shown, mine, sent, invalid, saved: [saved.walkWay, saved.walkChords], four, fieldShows,
               stepsHidden: field.hidden, stepsProg: !!harmonyAt(4).prog, keptMine: state.walkChords };
    });
    expect(r.labels).toEqual(["chord: Dm7 · bar 1 of 4", "chord: G7 · bar 2 of 4", "chord: Cmaj7 · bar 3 of 4", "chord: Cmaj7 · bar 4 of 4", "chord: Dm7 · bar 1 of 4"]);
    expect(r.dm7).toEqual({ shift: 1, tones: [0, 1, 3, 5], fits: [0, 1, 1, 3, 3, 5, 5] });   // as a followed Dm7
    expect(r.inG).toBe("chord: Am7 · bar 1 of 4");                   // numerals follow the sheet's root
    expect(r.prefilled).toBe("ii7 | V7 | Imaj7 | %");
    expect(r.shown).toBe(true);
    expect(r.mine).toEqual(["chord: Dm7 · bar 1 of 2", "chord: G7 · bar 1 of 2", "chord: C/E · bar 2 of 2"]);   // two chords share a bar
    expect(r.sent).toEqual([40, 48, 55]);                            // Send chords: C/E with E lowest
    expect(r.invalid).toBe("true");                                  // "xyz" isn't a chord
    expect(r.saved).toEqual(["chords", "Dm7 G7 | C/E | xyz"]);
    expect(r.four).toEqual(["chord: C · bar 1 of 4", "chord: G · bar 2 of 4", "chord: Am · bar 3 of 4", "chord: F · bar 4 of 4"]);
    expect(r.fieldShows).toBe("I | V | vi | IV");
    expect(r.stepsHidden).toBe(true);
    expect(r.stepsProg).toBe(false);
    expect(r.keptMine).toBe("Dm7 G7 | C/E | xyz");                   // the sheet keeps my chords for when I come back
    expect(errors).toEqual([]);
    await context.close();
  });

  it("?template=tadpoles opens a tadpole sea with a current, keeps your sheet aside, and only once", async () => {
    const ctx0 = await browser.newContext();
    const page = await ctx0.newPage();
    await page.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    await page.goto(PAGE); await page.waitForTimeout(400);
    await page.evaluate(() => autosave && autosave());
    await page.goto(PAGE + "?template=tadpoles"); await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ n: loops.length, steady: loops.filter((l) => l.life === "steady").length, drone: state.drone, level, before: !!store.get(BEFORE_KEY) }));
    await page.evaluate(() => { loops.splice(0, 3); autosave(); });
    await page.reload(); await page.waitForTimeout(500);
    const again = await page.evaluate(() => loops.length);
    expect(r).toEqual({ n: 7, steady: 1, drone: true, level: 3, before: true });
    expect(again).toBe(4);                                           // a reload keeps what you've done since
    await ctx0.close();
  });
});

describe.skipIf(!browser)("Twirl · steps below the sheet", () => {
  it("a step under the bottom row has a pitch (the scale's top step, an octave down), so fits never makes a NaN note", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      Object.assign(state, { grid: "pentMaj", root: 0, range: 3 });
      const m0 = midiForDegree(0), mm1 = midiForDegree(-1), mm5 = midiForDegree(-5);
      ensureAudio(); let thrown = null;
      try { state.walk = true; sound("pluck", 0.5, 0.999, 0.6, ctx.currentTime + 0.05, 0, -1); } catch (e) { thrown = e.message; }
      return { m0, mm1, mm5, thrown, skipped: diag.skipped || 0 };
    });
    expect(r.mm1).toBe(r.m0 - 3);                                    // C3 → A2 in C major pentatonic
    expect(r.mm5).toBe(r.m0 - 12);
    expect(r.thrown).toBe(null);
    expect(r.skipped).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · diagnostics for new hardware", () => {
  it("⇧Q's report says what the pointer reported and what MIDI sees", async () => {
    const { page, context } = await openTwirl(browser);
    await drawStroke(page);
    const r = await page.evaluate(() => { const d = diagReport(); return { pen: d.pen, midi: d.midi, keys: Object.keys(d) }; });
    expect(r.pen.type).toBe("mouse");
    expect(r.pen.events).toBeGreaterThan(5);
    expect(typeof r.midi === "string" || Array.isArray(r.midi.outputs)).toBe(true);
    expect(r.keys).toContain("skippedNotes");
    expect(r.keys).toEqual(expect.arrayContaining(["ticksLateMs", "audioDevice", "clock"]));
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · inside the plugin (twirl-dpf)", () => {
  // DPF's web view injects these before the page runs (DPF distrho/src/DistrhoUI.cpp).
  const dpf = () => {
    window.__host = [];
    window.setState = (key, value) => window.__host.push({ key, value, at: performance.timeOrigin + performance.now() });
    window.sendNote = () => {};
  };
  // No host reports its transport here: following it, the loops would wait for
  // one (as with a host that stops calling the plugin). Tests that aren't about
  // the host's clock run on Twirl's own.
  const openPlugin = async () => {
    const r = await openTwirl(browser, { initScript: dpf });
    await r.page.evaluate(() => setHostSync(false));
    return r;
  };

  it("as MIDI, sends its notes to the host in timed batches, and makes no sound itself", async () => {
    const { page, context, errors } = await openPlugin();
    await page.evaluate(() => { $("out").value = "host:midi"; $("out").dispatchEvent(new Event("change")); });   // the picker sits in Everything
    await page.evaluate(() => {
      window.__voiced = 0;
      const orig = voiceFn;
      window.voiceFn = (...a) => { const f = orig(...a); return (...b) => { window.__voiced++; return f(...b); }; };
    });
    await page.mouse.click(600, 600);
    await page.waitForTimeout(2000);
    const r = await page.evaluate(() => ({
      inHost: IN_HOST, out: state.out, picker: [...$("out").options].map((o) => o.value), voiced: window.__voiced,
      batches: window.__host.filter((m) => m.key === "notes"), sent: diag.midiSent, report: diagReport().midi,
    }));
    expect(r.inHost).toBe(true);
    expect(r.out).toBe("host:midi");
    expect(r.picker).toEqual(["host:engine+midi", "host:engine", "host:midi"]);
    expect(r.voiced).toBe(0);                                  // the host's instruments make the sound
    expect(r.report).toMatchObject({ out: "host:midi", host: true, followHost: false, holding: false });
    expect(r.batches.length).toBeGreaterThan(1);
    expect(r.batches.length).toBeLessThan(r.sent * 2);         // batched: not one message per event
    const events = r.batches.flatMap((b) => b.value.split(";").map((e) => {
      const [t, status, note, vel] = e.split(",").map(Number);
      return { t, status, note, vel, sentAt: b.at };
    }));
    expect(events.length).toBe(r.sent * 2);                    // an on and an off for each note
    for (const e of events) {
      expect(e.t).toBeGreaterThan(e.sentAt - 5);               // sent ahead of (or at) its time, never after
      expect([0x80, 0x90]).toContain(e.status & 0xf0);
      expect([0, 1, 2, 9]).toContain(e.status & 0x0f);         // pluck, bell, blip, drums
      expect(e.note).toBeGreaterThanOrEqual(0); expect(e.note).toBeLessThan(128);
      expect(e.vel).toBeGreaterThanOrEqual(0); expect(e.vel).toBeLessThan(128);
    }
    // Each off follows its on by Twirl's length for the voice (drums 80 ms, pluck and blip 220, bell 600),
    // up to 1.5× that on an accented note (Accents ring longer).
    const ons = events.filter((e) => (e.status & 0xf0) === 0x90);
    const offs = events.filter((e) => (e.status & 0xf0) === 0x80);
    expect(ons.length).toBe(offs.length);
    for (const on of ons) {
      const len = (on.status & 0x0f) === 9 ? 80 : (on.status & 0x0f) === 1 ? 600 : 220;
      expect(offs.some((off) => off.status === (0x80 | (on.status & 0x0f)) && off.note === on.note && off.t - on.t > len - 0.2 && off.t - on.t < len * 1.5 + 0.2)).toBe(true);
    }
    expect(errors).toEqual([]);
    await context.close();
  });

  it("starts at once, untouched (its window may never open): notes for the plugin's sound and MIDI, no audio of its own", async () => {
    const { page, context, errors } = await openPlugin();
    expect(await page.inputValue("#out")).toBe("host:engine+midi");
    expect(await page.evaluate(() => window.__host.some((m) => m.key === "ready"))).toBe(true);
    await page.waitForTimeout(1500);                           // no click: the plugin starts it
    const r = await page.evaluate(() => ({
      voices: window.__host.filter((m) => m.key === "voices").length, notes: window.__host.filter((m) => m.key === "notes").length,
      audio: window.__host.filter((m) => m.key === "audio").length, connected: !!ctx && ctx.state === "running",
    }));
    expect(r).toEqual({ voices: r.voices, notes: r.notes, audio: 0, connected: true });   // its clock runs; no audio is sent
    expect(r.voices).toBeGreaterThan(0);
    expect(r.notes).toBeGreaterThan(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("with the sound made in the plugin (route C), sends notes for its engine, and its own sound none", async () => {
    const { page, context, errors } = await openPlugin();
    const pick = (v) => page.evaluate((v) => { $("out").value = v; $("out").dispatchEvent(new Event("change")); window.__host.length = 0; }, v);
    const sent = () => page.evaluate(() => ({
      voices: window.__host.filter((m) => m.key === "voices").flatMap((m) => m.value.split(";").map((e) => e.split(",").map(Number))),
      notes: window.__host.filter((m) => m.key === "notes").length, audio: window.__host.filter((m) => m.key === "audio").length,
      engine: window.__host.filter((m) => m.key === "engine").map((m) => m.value),
    }));
    await pick("host:engine");
    // Wait for the notes rather than a fixed time: a slow CI runner sent 3 in 1.5 s (2026-10-30).
    await page.waitForFunction(() => window.__host.filter((m) => m.key === "voices").reduce((a, m) => a + m.value.split(";").length, 0) > 3, null, { timeout: 8000 }).catch(() => {});
    let r = await sent();
    expect(r.voices.length).toBeGreaterThan(3);
    for (const [t, voice, pack, midi, vel, pan, y] of r.voices) {
      expect(Number.isFinite(t) && t > 1e12).toBe(true);
      expect([0, 1, 2, 3, 4]).toContain(voice);
      expect(pack).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(midi)).toBe(true);
      expect(vel).toBeGreaterThan(0); expect(Math.abs(pan)).toBeLessThanOrEqual(1); expect(y).toBeGreaterThanOrEqual(0);
    }
    expect([r.notes, r.audio]).toEqual([0, 0]);                 // no MIDI, nothing streamed
    await pick("host:engine+midi");
    await page.evaluate(() => setVolume(0.5));
    // As above: wait for the notes (and their MIDI), not a fixed time (CI sent 3 in 1.5 s, 2026-11-01).
    await page.waitForFunction(() => window.__host.filter((m) => m.key === "voices").reduce((a, m) => a + m.value.split(";").length, 0) > 3
      && window.__host.some((m) => m.key === "notes"), null, { timeout: 8000 }).catch(() => {});
    r = await sent();
    expect(r.voices.length).toBeGreaterThan(3);
    expect(r.notes).toBeGreaterThan(0);
    // volume, tempo, Warmth, the sheet's pack (its index), and whether Out includes sound (synth mode)
    expect(r.engine.at(-1)).toBe(`0.5,${await page.evaluate(() => `${state.bpm},${state.warmth},${PACK_ORDER.indexOf(state.pack)}`)},1`);
    await page.evaluate(() => { $("pack").value = "chimes"; $("pack").dispatchEvent(new Event("change")); });
    expect((await sent()).engine.at(-1).split(",")[3]).toBe("6");
    // The Drone and Warmth go to the engine too: its notes in Hz, as Walk moves them.
    const drone = () => page.evaluate(() => window.__host.filter((m) => m.key === "drone").map((m) => m.value.split(",").map(Number)).at(-1));
    await page.evaluate(() => { window.__host.length = 0; state.drone = true; setDrone(true); setWarmth(0.7); });
    const d = await drone();
    expect(d[0]).toBe(1);                                        // on
    expect(d.slice(8).length).toBeGreaterThanOrEqual(2);         // two notes or more
    for (const hz of d.slice(8)) { expect(hz).toBeGreaterThan(20); expect(hz).toBeLessThan(1000); }
    expect((await sent()).engine.at(-1).split(",").map(Number)[2]).toBe(0.7);
    // Out without sound: MIDI coming into the plugin isn't played either.
    await page.evaluate(() => { window.__host.length = 0; $("out").value = "host:midi"; $("out").dispatchEvent(new Event("change")); });
    expect((await sent()).engine.at(-1).split(",")[4]).toBe("0");
    await page.evaluate(() => { $("out").value = "host:midi"; $("out").dispatchEvent(new Event("change")); });
    expect((await drone())[0]).toBe(0);                          // leaving: the engine's Drone stops
    expect(errors).toEqual([]);
    await context.close();
  });

  it("gives the plugin its state to save, and takes it back", async () => {
    const a = await openTwirl(browser, { initScript: dpf });
    await a.page.evaluate(() => { setTempo(123); $("out").value = "host:engine"; $("out").dispatchEvent(new Event("change")); setHostSync(false); autosave(); });
    const saved = await a.page.evaluate(() => window.__host.filter((m) => m.key === "page").at(-1).value);
    expect(saved).toMatch(/^[A-Za-z0-9+/=]+$/);                 // base64: safe to hand back inside a JS string
    await a.context.close();
    const b = await openTwirl(browser, { initScript: dpf });
    expect(await b.page.evaluate(() => [state.bpm !== 123, state.out, hostSync])).toEqual([true, "host:engine+midi", true]);   // a fresh sheet, following the host
    await b.page.evaluate((s) => twirlRestore(s), saved);
    expect(await b.page.evaluate(() => [state.bpm, state.out, hostSync, $("syncBtn").getAttribute("aria-pressed")])).toEqual([123, "host:engine", false, "false"]);
    // Saved before 2026-10-26, when the page streamed its own sound: onto the new choices.
    const old = await b.page.evaluate(() => toB64({ v: 1, out: "host:both" }));
    await b.page.evaluate((s) => twirlRestore(s), old);
    expect(await b.page.evaluate(() => state.out)).toBe("host:engine+midi");
    expect(b.errors).toEqual([]);
    await b.context.close();
  });

  it("follows the host when asked: its tempo, its transport, its beat", async () => {
    const { page, context, errors } = await openTwirl(browser, { initScript: dpf });
    await page.waitForTimeout(500);
    // The plugin's report, as now: the host at `beat` on the plugin's clock.
    const host = (tempo, playing, beat) => page.evaluate(([tempo, playing, beat]) =>
      twirlHost({ tempo, playing, beat, at: performance.timeOrigin + performance.now(), lag: 0 }), [tempo, playing, beat]);
    const offBeats = () => page.evaluate(() => {
      const h = hostInfo, wall = performance.timeOrigin + performance.now() + (soundOn() ? h.lag : 0);
      let e = h.beat + (wall - h.at) * h.tempo / 60000 - beatAt(ctx.currentTime); return e - 48 * Math.round(e / 48);
    });
    expect(await page.evaluate(() => [hostSync, $("bpm").disabled])).toEqual([true, true]);   // on from the start, as a plugin's clock is
    const own = await page.evaluate(() => { setHostSync(false); return state.bpm; });
    await host(120, true, 10);
    expect(await page.evaluate(() => [state.bpm, hostHold])).toEqual([own, false]);  // off: its own clock
    await page.evaluate(() => setHostSync(true));
    await host(120, false, 10);
    const [held, heldBeat] = await page.evaluate(() => [diag.midiSent, nowBeat()]);
    await page.waitForTimeout(600);
    // Stopped: the loops wait, and the clock (so the playheads) stands still.
    expect(await page.evaluate(() => [hostHold, diag.midiSent, nowBeat()])).toEqual([true, held, heldBeat]);
    // Playing: 20 reports a second, as the plugin sends them, the host's beat moving on.
    await page.evaluate(() => new Promise((done) => {
      const from = performance.timeOrigin + performance.now(); let n = 0;
      const id = setInterval(() => {
        const at = performance.timeOrigin + performance.now();
        twirlHost({ tempo: 132, playing: true, beat: 17.25 + (at - from) * 132 / 60000, at, lag: 0 });
        if (++n === 20) { clearInterval(id); done(); }
      }, 50);
    }));
    expect(await page.evaluate(() => [state.bpm, hostHold, $("bpm").disabled, $("hostChip").textContent])).toEqual([132, false, true, "Host: 132 BPM"]);
    // On the host's beat. Within 0.04 beats (18 ms) here: headless Chromium has no
    // sound device and its audio clock moves in coarse steps. In the plugin's web
    // view, against Carla's transport, it measured 0.3 to 2 ms.
    expect(Math.abs(await offBeats())).toBeLessThan(0.04);
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => diag.midiSent)).toBeGreaterThan(held);           // and playing
    // The host stops calling the plugin (no reports for a while): as good as stopped.
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => hostHold)).toBe(true);
    // Paused in Twirl: the host playing on doesn't wake it; the host's next Play does.
    await page.evaluate(() => pauseAudio());
    await host(132, true, 30);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => ctx.state)).toBe("suspended");
    await host(132, false, 30);
    await host(132, true, 30);
    await page.waitForFunction(() => ctx.state === "running");
    expect(await page.evaluate(() => [userPaused, diag.hostStarts])).toEqual([false, 1]);
    // Not following: the host's Play leaves a paused Twirl paused.
    await page.evaluate(() => { setHostSync(false); return pauseAudio(); });
    await host(132, false, 30);
    await host(132, true, 30);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => ctx.state)).toBe("suspended");
    expect(errors).toEqual([]);
    await context.close();
  });

  it("sends the Drone on channel 4: held notes, changed as its chord moves, ended with it", async () => {
    const { page, context, errors } = await openPlugin();
    await page.evaluate(() => { $("out").value = "host:midi"; $("out").dispatchEvent(new Event("change")); });
    const drone = () => page.evaluate(() => window.__host.filter((m) => m.key === "notes")
      .flatMap((m) => m.value.split(";").map((e) => e.split(",").map(Number)))
      .filter(([, st]) => (st & 0x0f) === 3).map(([, st, note, vel]) => [st & 0xf0, note, vel]));
    const held = (evs) => { const h = new Set(); for (const [st, n] of evs) st === 0x90 ? h.add(n) : h.delete(n); return [...h].sort((a, b) => a - b); };
    await page.evaluate(() => { state.root = 0; $("droneBtn").click(); });
    await page.waitForTimeout(100);
    const on = await drone();
    expect(on.every(([st]) => st === 0x90)).toBe(true);
    expect(held(on)).toEqual(await page.evaluate(() => drone.voices.map((v) => Math.round(midiForDegree(harmonyAt(nowBeat()).shift + v.deg + stepCount()) - 24)).sort((a, b) => a - b)));
    expect(on[0][2]).toBe(Math.round(127 * 0.3));                  // velocity from its level
    // The root moves up a tone: the old notes go, the new come (none sent twice).
    await page.evaluate(() => { $("root").value = "2"; $("root").dispatchEvent(new Event("change")); });
    await page.waitForTimeout(100);
    const moved = await drone();
    expect(held(moved)).toEqual(held(on).map((n) => n + 2));
    expect(moved.length).toBe(on.length * 3);                       // each note: on, off, and its new one on
    // Off: nothing held.
    await page.evaluate(() => $("droneBtn").click());
    await page.waitForTimeout(100);
    expect(held(await drone())).toEqual([]);
    // Out without MIDI: the Drone sends nothing.
    await page.evaluate(() => { $("out").value = "host:engine"; $("out").dispatchEvent(new Event("change")); $("droneBtn").click(); });
    const before = (await drone()).length;
    await page.waitForTimeout(100);
    expect((await drone()).length).toBe(before);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("sends Twirl's chord on channel 16: held, struck again on each bar line Walk moves on, ended when Twirl pauses", async () => {
    const { page, context, errors } = await openPlugin();
    await page.evaluate(() => { $("out").value = "host:midi"; $("out").dispatchEvent(new Event("change")); });
    const chord = () => page.evaluate(() => window.__host.filter((m) => m.key === "notes")
      .flatMap((m) => m.value.split(";").map((e) => e.split(",").map(Number)))
      .filter(([, st]) => (st & 0x0f) === 15).map(([t, st, note, vel]) => [t, st & 0xf0, note, vel]));
    const held = (evs) => { const h = new Set(); for (const [, st, n] of evs) st === 0x90 ? h.add(n) : h.delete(n); return [...h].sort((a, b) => a - b); };
    expect(await chord()).toEqual([]);                               // off by default
    await page.evaluate(() => { Object.assign(state, { grid: "ionian", root: 0, tuning: "equal", walk: false, arc: "off" }); setChordOpts({ send: true }); });
    await page.waitForTimeout(150);
    const home = await chord();
    expect(held(home)).toEqual([48, 52, 55]);                        // C E G, from C3
    expect(home.every(([, st, , v]) => st === 0x90 && v === 90)).toBe(true);
    // Walk climbs every bar, at 240 BPM (a bar a second): a new chord on each bar line.
    await page.evaluate(() => { setTempo(240); Object.assign(state, { walk: true, walkWay: "climb", walkPace: 1 }); });
    await page.waitForTimeout(2600);
    const moved = await chord();
    const ons = [...new Set(moved.filter(([, st]) => st === 0x90).map(([t]) => Math.round(t)))];
    const gaps = ons.slice(2).map((t, i) => t - ons[i + 1]);
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) expect(Math.abs(g - 1000)).toBeLessThan(40);
    expect(held(moved)).toEqual(await page.evaluate(() => chordOutNotes(harmonyAt(nowBeat()))));
    expect(await page.evaluate(() => fromB64(window.__host.filter((m) => m.key === "page").at(-1).value).chords)).toEqual({ send: true, follow: false, ch: 16 });
    await page.evaluate(() => pauseAudio());
    await page.waitForTimeout(150);
    expect(held(await chord())).toEqual([]);
    expect(await page.evaluate(() => $("chordInBtn").hidden)).toBe(true);   // the plugin doesn't pass MIDI in yet
    expect(errors).toEqual([]);
    await context.close();
  });

  it("with Incoming MIDI only, its sheet is silent (an instrument), saved, and a host parameter; ⇧Q shows what came in", async () => {
    const { page, context, errors } = await openPlugin();
    const voices = () => page.evaluate(() => window.__host.filter((m) => m.key === "voices").length);
    await page.waitForTimeout(800);
    const a = await voices();
    await page.waitForTimeout(800);
    expect(await voices()).toBeGreaterThan(a);                      // the starting sheet plays
    await page.evaluate(() => $("listenBtn").click());
    await page.waitForTimeout(300);
    const b = await voices();
    await page.waitForTimeout(1000);
    expect(await voices()).toBe(b);                                  // silent: nothing for the engine
    expect(await page.evaluate(() => [$("listenBtn").hidden, $("listenBtn").getAttribute("aria-pressed")])).toEqual([false, "true"]);
    // Saved with the page's state (a setting, not a host parameter since 2026-10-31).
    const saved = await page.evaluate(() => { autosave(); return window.__host.filter((m) => m.key === "page").at(-1).value; });
    expect(await page.evaluate((s) => fromB64(s).listen, saved)).toBe(true);
    expect(await page.evaluate(() => [HOST_PARAMS.some((p) => p.id === "listenBtn"), KNOB_TARGETS.some((c) => c.id === "listenBtn")])).toEqual([false, false]);
    await page.evaluate(() => twirlRestore(toB64({ v: 1, listen: false })));
    expect(await page.evaluate(() => midiInOnly)).toBe(false);
    // What the plugin says came in, by channel.
    await page.evaluate(() => twirlHost({ tempo: 120, playing: true, beat: 0, at: performance.timeOrigin + performance.now(), midiIn: [1, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0] }));
    expect(await page.evaluate(() => diagReport().midi.midiIn)).toEqual({ ch1: 1, ch10: 8 });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("keeps scenes, My toys and its look in the plugin's shared files, not the web view's storage", async () => {
    // A scene, as one instance saved it (scenes/Scene 1.json), and a setting.
    const a = await openPlugin();
    const scene = await a.page.evaluate(() => JSON.stringify(serialize()));
    await a.context.close();
    const b64 = (t) => Buffer.from(t).toString("base64");
    const files = { "scenes/Scene 1.json": b64(scene), "settings/level.json": b64("3") };
    const init = `(${dpf})(); window.__twirlFiles = ${JSON.stringify(files)}; window.__twirlFilesDir = "/home/someone/.local/share/twirl";`;
    const { page, context, errors } = await openTwirl(browser, { initScript: init });
    const saves = () => page.evaluate(() => window.__host.filter((m) => m.key === "file").map((m) => m.value.split("\n")[0]));
    expect(await page.evaluate(() => [store.get("twirl:scene:1").loops.length > 0, store.get("twirl:scene:2"), level])).toEqual([true, null, 3]);
    await page.evaluate(() => openShelf("scenes"));
    expect(await page.evaluate(() => [...$("slots").children].map((b) => b.classList.contains("empty")))).toEqual([false, true, true, true, true, true]);
    expect(await page.textContent("#slotsNote")).toContain("/home/someone/.local/share/twirl/scenes");
    // Saved here: a file for the plugin to write, and nothing in the web view's storage.
    await page.evaluate(() => saveTo(2));
    expect(await saves()).toContain("scenes/Scene 2.json");
    expect(await page.evaluate(() => localStorage.getItem("twirl:scene:2"))).toBe(null);
    // Another instance saved slot 3: it shows.
    await page.evaluate((s) => twirlFiles({ "scenes/Scene 3.json": btoa(s) }), scene);
    expect(await page.evaluate(() => [...$("slots").children].map((b) => b.classList.contains("empty")))).toEqual([false, false, false, true, true, true]);
    // The look is shared too; the sheet itself stays with the instance (its project).
    await page.evaluate(() => { setLevel(1); autosave(); });
    expect(await saves()).toContain("settings/level.json");
    expect((await saves()).some((f) => /last/.test(f))).toBe(false);
    // A scene file's text pastes like a code.
    await page.evaluate(() => [...loops].forEach(eraseLoop));
    expect(await page.evaluate((s) => openPasted(s).then((ok) => [ok, loops.length > 0]), scene)).toEqual([true, true]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("accents: the Accents depth is a host parameter (the 30th), and the engine hears each note's ring", async () => {
    const { page, context, errors } = await openPlugin();
    const r = await page.evaluate(() => {
      setMidiInOnly(true);                                         // the sheet silent: only these notes
      state.vary = false; state.accent = 0.6; window.__host.length = 0;
      const t = ctx.currentTime + 0.05;
      sound("pluck", 0.5, 0.5, 0.8, t, 0, undefined, "single", null, "moves", 1);   // the strongest place
      sound("pluck", 0.5, 0.5, 0.8, t, 0, undefined, "single", null, "moves", 0);   // the weakest
      sound("pluck", 0.5, 0.5, 0.8, t, 0);                                            // no accent (a live stroke)
      return { index: HOST_PARAMS.findIndex((p) => p.id === "accent") };
    });
    await page.waitForTimeout(50);
    const v = await page.evaluate(() => window.__host.filter((m) => m.key === "voices").flatMap((m) => m.value.split(";")).map((e) => e.split(",").map(Number)));
    expect(r.index).toBe(5);
    // t, voice, pack, midi, vel, pan, y, nuance, ring
    expect(v.map((e) => [e[4], e[7], e[8]])).toEqual([[0.8, 0.48, 1.3], [0.32, -0.48, 1], [0.8, 0, 1]]);
    await page.evaluate(() => twirlParams({ 5: 0.25 }));
    expect(await page.evaluate(() => [state.accent, $("accent").value])).toEqual([0.25, "0.25"]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("groups A to D: a level and a mute for their loops, kept by children, saved, and host parameters", async () => {
    const { page, context, errors } = await openPlugin();
    const r = await page.evaluate(() => {
      const lp = loops[0], other = loops[1];
      lp.group = "A";
      const g0 = gainOf(lp);
      setGroupLevel(0, 0.5);
      const half = gainOf(lp) / g0, untouched = gainOf(other) === gainOf(other);
      setGroupMute(0, true);
      const out = { half: Math.round(half * 100) / 100, quiet: quiet(lp), otherQuiet: quiet(other), pressed: $("grpMuteA").getAttribute("aria-pressed"), chip: (renderLoopList(), document.querySelector("#loops .chip")?.textContent) };
      const child = mutateLoop(lp, { quiet: true });
      out.child = child && child.group;
      const saved = serialize();
      out.saved = [saved.loops[0].group, saved.settings.groups[0]];
      out.params = HOST_PARAMS.length;
      setKnob(0, "grpMuteD"); setKnob(1, "grpLevelA");             // through the host's knobs now
      twirlParams({ 12: 1, 13: 0.25 / 1.5 });                     // D muted; A's level (0…1 across 0…1.5)
      out.fromHost = [state.groups[3].mute, state.groups[0].level];
      // A scene from before groups: neutral groups, loops in none.
      const old = JSON.parse(JSON.stringify(saved)); delete old.settings.groups; old.loops.forEach((l) => delete l.group);
      recall(old);
      out.old = [state.groups.every((g) => g.level === 1 && !g.mute), loops.every((l) => !l.group)];
      recall(saved);
      out.back = [loops[0].group, state.groups[0]];
      out.code = unpackScene(packScene(serialize())).loops[0].group;   // in share codes too
      return out;
    });
    expect(r).toMatchObject({ half: 0.5, quiet: true, otherQuiet: false, pressed: "true", child: "A",
      saved: ["A", { level: 0.5, mute: true }], params: 20, fromHost: [true, 0.25], old: [true, true], back: ["A", { level: 0.5, mute: true }], code: "A" });
    expect(r.chip).toContain("A ·");
    expect(errors).toEqual([]);
    await context.close();
  });

  it("takes the host's parameters as if its controls moved, and reports its own changes", async () => {
    const { page, context, errors } = await openPlugin();
    const params = () => page.evaluate(() => window.__host.filter((m) => m.key === "params").map((m) => m.value));
    // Before the plugin's first values, nothing goes to the host.
    await page.evaluate(() => { setVolume(0.5); });
    await page.waitForTimeout(150);
    expect(await params()).toEqual([]);
    // The core (twirl-dpf TwirlParams.hpp, same order), then eight knobs: all of them, as the plugin sends them once the page is ready.
    expect(await page.evaluate(() => HOST_PARAMS.map((p) => p.id))).toEqual(["vol", "bpm", "swing", "warmth", "air", "accent", "ground", "droneVol", "walkWay", "pack", "grid", "root",
      "knob1", "knob2", "knob3", "knob4", "knob5", "knob6", "knob7", "knob8"]);
    await page.evaluate(() => twirlParams({ 0: 0.37, 1: 120, 2: 0.25, 3: 0, 4: 0.4, 5: 0.5, 6: 0.3, 7: 0.6, 8: 3, 9: 4, 10: 5, 11: 7,
      12: 0, 13: 0, 14: 0, 15: 0, 16: 0, 17: 0, 18: 0, 19: 0 }));
    expect(await page.evaluate(() => ({
      volume: state.volume, bpm: state.bpm, swing: state.swing, warmth: state.warmth, air: state.air, accent: state.accent, ground: state.ground,
      drone: state.drone, droneVol: state.droneVol, walk: state.walk, way: state.walkWay, pack: state.pack, grid: state.grid, root: state.root,
      shown: [$("bpm").value, $("droneBtn").getAttribute("aria-pressed"), $("droneVol").value, $("walkBtn").getAttribute("aria-pressed"), $("grid").value, $("pack").value],
    }))).toEqual({
      volume: 0.37, bpm: 120, swing: 0.25, warmth: 0, air: 0.4, accent: 0.5, ground: 0.3, drone: true, droneVol: 0.6, walk: true, way: "fifths",
      pack: "kalimba", grid: "dorian", root: 7, shown: ["120", "true", "0.6", "true", "dorian", "kalimba"],
    });
    const engine = await page.evaluate(() => window.__host.filter((m) => m.key === "engine").at(-1).value);
    expect(engine).toBe("0.37,120,0,4,1");                    // the plugin's sound follows: volume, tempo, Warmth, pack
    await page.waitForTimeout(150);
    expect(await params()).toEqual([]);                       // no echo of what the host set
    // The Drone's 0 and Walk's "off" turn them off.
    await page.evaluate(() => twirlParams({ 7: 0, 8: 0 }));
    expect(await page.evaluate(() => [state.drone, state.droneVol, state.walk, state.walkWay])).toEqual([false, 0.6, false, "fifths"]);
    // Changed here, by a control, a key or anything else: reported, once (Lock isn't the host's now, unless a knob is on it).
    await page.evaluate(() => { $("pack").value = "chimes"; $("pack").dispatchEvent(new Event("change")); $("lockBtn").click(); setTempo(101); $("droneBtn").click(); });
    await page.waitForTimeout(150);
    expect(await params()).toEqual(["1,101;7,0.6;9,6"]);
    // A knob, pointed at a control: reports it (0…1 across its range), moves it, is saved with the page and comes back.
    const k = await page.evaluate(async () => {
      $("droneSpace").value = "drift"; $("droneSpace").dispatchEvent(new Event("change"));
      await new Promise((ok) => setTimeout(ok, 120));
      window.__host.length = 0;
      setKnob(0, "lockBtn"); setKnob(1, "droneSpace"); setKnob(2, "vol"); setKnob(3, "listenBtn");     // the core's and settings aren't for knobs
      await new Promise((ok) => setTimeout(ok, 120));
      const reported = window.__host.filter((m) => m.key === "params").map((m) => m.value);
      twirlParams({ 12: 0, 13: 1, 19: 1 });                                                       // knob 8: on nothing, nothing happens
      const moved = [state.lock, state.droneSpace];
      const menus = [...document.querySelectorAll("#knobRow select")].map((x) => [x.id, x.value, x.options.length]);
      const options = [...$("knob1").options].map((o) => o.value);
      autosave();
      const saved = fromB64(window.__host.filter((m) => m.key === "page").at(-1).value).knobs;
      twirlRestore(toB64({ v: 1, knobs: ["evolveBtn"] }));
      return { reported, moved, menus, options, saved, knobs: [...knobs], shown: $("knob1").value };
    });
    expect(k.reported).toEqual([`12,1;13,${1 / 3}`]);          // Lock was on; Drifting, the 2nd of 4 spaces
    expect(k.moved).toEqual([false, "rotate"]);
    expect(k.menus.map((m) => m.slice(0, 2))).toEqual([["knob1", "lockBtn"], ["knob2", "droneSpace"], ["knob3", ""], ["knob4", ""], ["knob5", ""], ["knob6", ""], ["knob7", ""], ["knob8", ""]]);
    expect(k.options).toEqual(["", "droneVoicing", "droneSpace", "lockBtn", "walkPace", "varyBtn", "evolveBtn", "morphBtn",
      "grpLevelA", "grpMuteA", "grpLevelB", "grpMuteB", "grpLevelC", "grpMuteC", "grpLevelD", "grpMuteD"]);
    expect(k.saved).toEqual(["lockBtn", "droneSpace", null, null, null, null, null, null]);
    expect([k.knobs, k.shown]).toEqual([["evolveBtn", null, null, null, null, null, null, null], "evolveBtn"]);
    // Following the host: its tempo isn't Twirl's to report, nor the host's to set.
    await page.evaluate(() => { window.__host.length = 0; setHostSync(true); setTempo(133); twirlParams({ 1: 90 }); });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => state.bpm)).toBe(133);
    expect((await params()).every((v) => !/(^|;)1,/.test(v))).toBe(true);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("Start over tells the host to end what's sounding", async () => {
    const { page, context } = await openPlugin();
    await page.mouse.click(600, 600);
    await page.evaluate(() => { $("initBtn").click(); $("initBtn").click(); });
    expect(await page.evaluate(() => window.__host.some((m) => m.key === "panic"))).toBe(true);
    await context.close();
  });

  it("in a browser, nothing changes: no host, the sound plays", async () => {
    const { page, context } = await openTwirl(browser);
    await page.mouse.click(600, 600);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [IN_HOST, state.out, soundOn(), engineOn()])).toEqual([false, "sound", true, false]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · the clock", () => {
  it("ticks from a Worker (not throttled in the background), and ?clock=main keeps the page's timer", async () => {
    const { page, context } = await openTwirl(browser);
    await page.mouse.click(600, 600);
    await page.waitForTimeout(600);
    const w = await page.evaluate(() => ({ kind: clockKind, ticked: performance.now() - lastWorkerTick < 200 }));
    expect(w).toEqual({ kind: "worker", ticked: true });
    await page.goto(PAGE + "?clock=main"); await page.mouse.click(600, 600); await page.waitForTimeout(400);
    expect(await page.evaluate(() => [clockKind, lastWorkerTick])).toEqual(["main", 0]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · in French (PLAN.md, phase 2)", () => {
  it("has French for every string it shows (or knows it isn't words), and the page carries i18n/fr.json", async () => {
    const { execFileSync } = await import("node:child_process");
    const { readFileSync } = await import("node:fs");
    const here = new URL("..", import.meta.url);
    const keys = execFileSync("node", [new URL("tools/twirl-strings.mjs", here).pathname, "--keys"], { encoding: "utf8" }).split("\n").filter(Boolean);
    const fr = JSON.parse(readFileSync(new URL("i18n/fr.json", here), "utf8"));
    const notWords = new Set(JSON.parse(readFileSync(new URL("i18n/not-words.json", here), "utf8")));
    expect(keys.filter((k) => !(k in fr) && !notWords.has(k))).toEqual([]);      // new English needs its French
    const page = readFileSync(new URL("index.html", here), "utf8");
    const inlined = JSON.parse(/<script type="application\/json" id="twirl-fr">([\s\S]*?)<\/script>/.exec(page)[1].replace(/<\\\//g, "</"));
    expect(inlined).toEqual(fr);                                                   // node apps/twirl/tools/twirl-strings.mjs --inline
  });

  it("leaves nothing in English, through the page's states", async () => {
    const { page, context, errors } = await openTwirl(browser, { query: "?lang=fr" });
    expect(await frenchLeft(page)).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("is English unless chosen, and switching back gives the English back as it was", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const text = () => page.evaluate(() => document.body.innerText + "|" + [...document.querySelectorAll("[title], [aria-label]")].map((e) => e.title + e.getAttribute("aria-label")).join("|"));
    const en = await text();
    expect(await page.evaluate(() => [lang, document.documentElement.lang, $("drawerClose").textContent.trim()])).toEqual(["en", "en", "Close"]);
    const choose = (l) => page.evaluate((l) => { $("langSel").value = l; $("langSel").dispatchEvent(new Event("change")); }, l);   // Everything → View
    await choose("fr");
    expect(await page.evaluate(() => [lang, document.documentElement.lang, $("drawerClose").textContent.trim(), $("root").options[2].textContent])).toEqual(["fr", "fr", "Fermer", "Ré"]);
    await choose("en");
    expect(await text()).toBe(en);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("fits at phone width (French runs longer): no sideways scroll, drawer and settings open", async () => {
    const { page, context } = await openTwirl(browser, { query: "?lang=fr", viewport: { width: 390, height: 844 }, hasTouch: true });
    for (const act of [() => {}, () => { setLevel(3); setDrawer(true); }, () => { setDrawer(false); openInspector(loops[0]); }]) {
      await page.evaluate(act);
      await page.waitForTimeout(100);
      expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const wide = await page.evaluate(() => [...document.querySelectorAll("#strip, #inspector")].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className));
      expect(wide).toEqual([]);
    }
    await context.close();
  });
});

describe("Twirl · the inlined UPI parser", () => {
  it("is @enkerli/upi's parseUPI as the package builds it now (run tools/twirl-upi.mjs after changing the package)", async () => {
    const { bundle, inlined } = await import("../tools/twirl-upi.mjs");
    expect(inlined()).toBe(bundle());
  });
});

describe.skipIf(!browser)("Twirl · accents: a note's place in its loop's cycle shapes it", () => {
  it("weighs each note by its loop's own cycle, the sheet's bar, a UPI pattern over its notes, or not at all", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const lp = loops[0];
      $("div").value = "4"; $("div").dispatchEvent(new Event("change"));    // quarter-beat steps
      const w = (src, b, base, Lb, n = 0, upi) => { lp.accent = src; lp.accentUpi = upi; return accentWeight(lp, b, base, Lb, n); };
      return {
        // A 3-beat loop on its own cycle: its own downbeat, wherever the bar is.
        cycle: [w("cycle", 7, 7, 3), w("cycle", 8, 7, 3) < 1, w("cycle", 5, 7, 3) < 1, w("cycle", 4, 7, 3)],
        // On the bar: beat 4 is a downbeat (bar of 4), beat 7 isn't.
        bar: [w("bar", 4, 7, 3), w("bar", 7, 7, 3) < 1],
        // E(3,8) over the notes: 1 0 0 1 0 0 1 0, then again; with 5 notes a pass, the second pass starts on note 5.
        pattern: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => w("pattern", 0, 0, 4, n, "E(3,8)")),
        layer: [0, 1, 2, 3].map((n) => w("pattern", 0, 0, 4, n, "{0110}")),
        none: w("none", 4, 4, 4),
        bad: w("pattern", 0, 0, 4, 0, "not ( upi"),
      };
    });
    expect(r).toEqual({ cycle: [1, true, true, 1], bar: [1, true], pattern: [1, 0, 0, 1, 0, 0, 1, 0, 1], layer: [0, 1, 1, 0], none: null, bad: null });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("louder, brighter and longer on the strong places: loudness, nuance, and MIDI length", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio(); state.vary = false; state.accent = 0.5;
      const seen = [], orig = varied, r3 = (x) => Math.round(x * 1000) / 1000;
      window.varied = (v, t, m) => { const out = orig(v, t, m); seen.push([r3(out[0]), r3(nuance), r3(ringOf())]); return out; };
      for (const wgt of [1, 0.5, 0]) sound("pluck", 0.5, 0.5, 0.8, ctx.currentTime + 0.1, 0, undefined, "single", null, "moves", wgt);
      state.accent = 0; sound("pluck", 0.5, 0.5, 0.8, ctx.currentTime + 0.1, 0, undefined, "single", null, "moves", 0);
      window.varied = orig;
      return seen;
    });
    // depth 0.5: the strongest as drawn, brighter (+0.4), 1.25× the ring; the weakest at half, darker; depth 0: as drawn
    expect(r).toEqual([[0.8, 0.4, 1.25], [0.6, 0, 1], [0.4, -0.4, 1], [0.8, 0, 1]]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a loop's settings choose where its accents fall; patterns from a list or typed in UPI; saved, in codes, and old scenes stay flat", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const out = { fresh: [state.accent, $("accent").value, loops[0].accent || "cycle"] };
      setLevel(3); openInspector(loops[0]);
      const seg = (v) => document.querySelector(`[data-insp="accent"] [data-v="${v}"]`);
      out.rowBefore = $("inspAccRow").hidden;
      seg("pattern").click();
      out.picked = [loops[0].accent, $("inspAccRow").hidden, $("inspAccPat").value, $("inspAccMsg").textContent];
      $("inspAccPat").value = "{10}"; $("inspAccPat").dispatchEvent(new Event("change"));
      out.preset = [loops[0].accentUpi, $("inspAccMsg").textContent];
      $("inspAccUpi").value = "{1000}E(4,16)"; $("inspAccUpi").dispatchEvent(new Event("input"));
      out.typed = [loops[0].accentUpi, $("inspAccPat").value, $("inspAccMsg").textContent];
      $("inspAccUpi").value = "zz("; $("inspAccUpi").dispatchEvent(new Event("input"));
      out.bad = $("inspAccMsg").textContent;
      $("inspAccUpi").value = "E(3,8)"; $("inspAccUpi").dispatchEvent(new Event("input"));
      const saved = serialize();
      out.saved = [saved.settings.accent, saved.loops[0].accent, saved.loops[0].accentUpi];
      const back = await decodeScene(await encodeScene(saved));
      out.code = [back.settings.accent, back.loops[0].accent, back.loops[0].accentUpi];
      const old = JSON.parse(JSON.stringify(saved)); delete old.settings.accent; old.loops.forEach((l) => { delete l.accent; delete l.accentUpi; });
      recall(old);
      out.old = [state.accent, loops[0].accent];
      return out;
    });
    expect(r).toEqual({
      fresh: [0.3, "0.3", "cycle"], rowBefore: true,
      picked: ["pattern", false, "E(3,8)", "●··●··●·"],
      preset: ["{10}", "●·"],
      typed: ["{1000}E(4,16)", "", "●···"],
      bad: "Not a pattern Twirl can read (UPI: {10010}, E(3,8)…)",
      saved: [0.3, "pattern", "E(3,8)"], code: [0.3, "pattern", "E(3,8)"],
      old: [0, "cycle"],
    });
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · the web version, as the plugin: MIDI in, a clock, MIDI learn, files", () => {
  // A browser with one MIDI input and no outputs (Web MIDI, as Chromium has it).
  const webMidi = () => {
    const input = { id: "in1", name: "Keys", onmidimessage: null };
    window.__in = (bytes, ts = performance.now()) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(bytes), timeStamp: ts });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["in1", input]]), outputs: new Map(), onstatechange: null });
  };
  const choose = (page, v) => page.evaluate((v) => { $("midiInSel").value = v; $("midiInSel").dispatchEvent(new Event("change")); }, v);

  it("an In picker; its buttons only once an input is chosen; notes play in the sheet's sounds, channel 4 as a Drone", async () => {
    const { page, context, errors } = await openTwirl(browser, { initScript: webMidi });
    await page.waitForFunction(() => !$("midiInSel").hidden);
    const shown = () => page.evaluate(() => ["syncBtn", "listenBtn", "learnBtn"].map((id) => !$(id).hidden));
    expect(await page.evaluate(() => [...$("midiInSel").options].map((o) => o.textContent))).toEqual(["In: none", "In: every input", "In: Keys"]);
    expect(await shown()).toEqual([false, false, false]);
    await choose(page, "in1");
    expect(await shown()).toEqual([true, true, true]);
    expect(await page.evaluate(() => [$("syncBtn").textContent, store.get("twirl:midiIn").in])).toEqual(["Follow MIDI clock", "in1"]);
    const r = await page.evaluate(async () => {
      ensureAudio(); await new Promise((ok) => setTimeout(ok, 100));
      const played = [], orig = voiceFn;
      const before = diag.notes.length;
      __in([0x90, 60, 100]); __in([0x91, 72, 90]); __in([0x99, 36, 120]); __in([0x80, 60, 0]);
      const notes = diag.notes.length - before;
      __in([0x93, 48, 64]); __in([0x93, 55, 64]);
      const held = inDrone && inDrone.voices.length;
      __in([0x83, 48, 0]);
      const one = inDrone && inDrone.voices.length;
      __in([0xb3, 123, 0]);
      return { notes, held, one, gone: inDrone, counts: inCounts.slice(0, 10) };
    });
    expect(r).toEqual({ notes: 3, held: 2, one: 1, gone: null, counts: [1, 1, 0, 2, 0, 0, 0, 0, 0, 1] });
    // Incoming MIDI only: the sheet silent, as in the plugin; kept.
    await page.evaluate(() => $("listenBtn").click());
    expect(await page.evaluate(() => [midiInOnly, store.get("twirl:midiIn").listen])).toEqual([true, true]);
    // None again: the buttons go, and so does what they did.
    await choose(page, "none");
    expect(await shown()).toEqual([false, false, false]);
    expect(await page.evaluate(() => midiInOnly)).toBe(false);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("follows the MIDI clock coming in: its tempo, Start and Stop", async () => {
    const { page, context, errors } = await openTwirl(browser, { initScript: webMidi });
    await page.waitForFunction(() => !$("midiInSel").hidden);
    await choose(page, "in1");
    const r = await page.evaluate(async () => {
      ensureAudio(); await new Promise((ok) => setTimeout(ok, 100));
      $("syncBtn").click();
      // 120 BPM: a tick every 20.83 ms, each stamped when it's due (as a MIDI
      // port stamps them) and sent once that moment has come: a busy runner's
      // late timers delay a tick, never change the tempo it says.
      const tick = 60000 / 120 / 24, t0 = performance.now();
      __in([0xfa], t0);
      for (let i = 0; i < 48; i++) {
        const due = t0 + i * tick;
        while (performance.now() < due) await new Promise((ok) => setTimeout(ok, 1));
        __in([0xf8], due);
      }
      const playing = [Math.round(state.bpm), hostHold, $("hostChip").hidden, $("hostChip").textContent, $("bpm").disabled];
      __in([0xfc]); __in([0xf8]);
      return { playing, stopped: hostHold, saved: store.get("twirl:midiIn").clock };
    });
    expect(r.playing[0]).toBeGreaterThan(110); expect(r.playing[0]).toBeLessThan(130);   // headless timers are coarse
    expect(r.playing.slice(1, 3)).toEqual([false, false]);
    expect(r.playing[3]).toMatch(/^MIDI clock: \d+(\.\d)? BPM$/);
    expect(r.playing[4]).toBe(true);
    expect([r.stopped, r.saved]).toEqual([true, true]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("MIDI learn: touch a control (it doesn't change), move a knob; the knob sets it; Delete forgets", async () => {
    const { page, context, errors } = await openTwirl(browser, { initScript: webMidi });
    await page.waitForFunction(() => !$("midiInSel").hidden);
    await choose(page, "in1");
    const r = await page.evaluate(() => {
      setLevel(3); setDrawer(true);
      $("learnBtn").click();
      const vary = state.vary;
      $("varyBtn").click();                                       // chosen, not toggled
      const untouched = state.vary === vary;
      __in([0xb0, 20, 127]);                                      // CC 20 → Vary
      $("swing").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); $("swing").click();
      __in([0xb1, 74, 0]);                                        // CC 74 on channel 2 → Swing
      $("learnBtn").click();                                      // done
      __in([0xb1, 74, 64]); const swing = state.swing;
      __in([0xb0, 20, 0]); const off = state.vary;
      __in([0xb0, 20, 100]); const on = state.vary;
      return { untouched, map: store.get("twirl:midiMap"), swing, off, on };
    });
    expect(r).toEqual({ untouched: true, map: { "0,20": "varyBtn", "1,74": "swing" }, swing: 0.25, off: false, on: true });
    const forgot = await page.evaluate(() => {
      $("learnBtn").click(); $("swing").click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
      $("learnBtn").click();
      return store.get("twirl:midiMap");
    });
    expect(forgot).toEqual({ "0,20": "varyBtn" });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("opens the plugin's own files, several at once: scene files, My toys.json, and collections", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const [scene, toys] = await page.evaluate(() => { for (let i = 1; i <= SLOTS; i++) store.set(slotKey(i), null); return [serialize(), [loopData(loops[0])]]; });
    await page.evaluate(() => { const t = $("scenes"); t.hidden = false; });
    await page.setInputFiles("#openFile", [
      { name: "Scene 1.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(scene)) },
      { name: "My toys.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(toys)) },
      { name: "notes.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') },
    ]);
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ slot: !!store.get(slotKey(1)), slot2: !!store.get(slotKey(2)), toys: loadToys().length, said: [...document.querySelectorAll(".toast")].map((t) => t.textContent).join(" | ") }));
    expect(r.slot).toBe(true); expect(r.slot2).toBe(false);
    expect(r.toys).toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("uses a folder (Chromium): reads the plugin's files, gives it what this browser kept, saves to both", async () => {
    // A folder in memory, shaped as the File System Access API's handles.
    const fakeFolder = () => {
      const dir = (name, kids = new Map()) => ({
        kind: "directory", name, kids,
        async *entries() { yield* kids.entries(); },
        async getDirectoryHandle(n, o) { if (!kids.has(n) && o && o.create) kids.set(n, dir(n)); return kids.get(n); },
        async getFileHandle(n, o) { if (!kids.has(n) && o && o.create) kids.set(n, file(n, "")); return kids.get(n); },
        async queryPermission() { return "granted"; },
      });
      const file = (name, text) => {
        const f = { kind: "file", name, text,
          async getFile() { return { text: async () => f.text }; },
          async createWritable() { let buf = ""; return { write: async (t) => { buf += t; }, close: async () => { f.text = buf; } }; } };
        return f;
      };
      const root = dir("twirl");
      const scenes = dir("scenes"); root.kids.set("scenes", scenes);
      window.__folder = root; window.__file = file;
      window.showDirectoryPicker = async () => root;
    };
    const { page, context, errors } = await openTwirl(browser, { initScript: fakeFolder });
    const r = await page.evaluate(async () => {
      for (let i = 1; i <= SLOTS; i++) store.set(slotKey(i), null);
      const mine = serialize(); store.set(slotKey(2), mine);          // kept in this browser before
      const theirs = { ...serialize(), at: 1 };
      __folder.kids.get("scenes").kids.set("Scene 1.json", __file("Scene 1.json", JSON.stringify(theirs)));   // the plugin's
      const shown = !$("folderBtn").hidden;
      $("folderBtn").click();
      await new Promise((ok) => setTimeout(ok, 300));
      const read = store.get(slotKey(1)) && store.get(slotKey(1)).at;
      const gave = __folder.kids.get("scenes").kids.has("Scene 2.json");
      store.set(slotKey(3), mine);
      await new Promise((ok) => setTimeout(ok, 100));
      const wrote = __folder.kids.get("scenes").kids.get("Scene 3.json")?.text.length > 10, kept = !!localStorage.getItem(slotKey(3));
      const label = $("folderBtn").textContent.trim();
      $("folderBtn").click();                                        // and back to this browser alone
      return { shown, read, gave, wrote, kept, label, after: $("folderBtn").textContent.trim(), alone: !!store.get(slotKey(3)) };
    });
    expect(r).toEqual({ shown: true, read: 1, gave: true, wrote: true, kept: true, label: "Stop using the folder", after: "Use a folder", alone: true });
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · named scenes: presets beyond the six slots", () => {
  const clearNamed = (page) => page.evaluate(() => { for (const x of namedScenes()) store.remove(x.key); });

  it("saves under a name, sorted, a taken name replaced; recalls; renames; deletes in two taps", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await clearNamed(page);
    const r = await page.evaluate(() => {
      const save = (name) => { $("namedName").value = name; $("namedSave").click(); };
      const names = () => namedScenes().map((x) => x.name);
      save("zébu"); save("Aube"); save("10 loops"); save("2 loops");
      const sorted = names();
      const loopsNow = loops.length;
      loops.splice(1).forEach(fadeOut);                             // a smaller sheet, saved over "aube"
      save("aube");
      const replaced = [names().length, namedScenes().find((x) => x.name === "aube").sc.loops.length];
      const files = namedScenes().map((x) => x.key).sort();
      renderNamed();
      const rows = [...document.querySelectorAll("#namedList .namedrow")];
      rows.find((li) => li.textContent.includes("zébu")).querySelector(".toy").click();   // recall
      const recalled = loops.length;
      return { sorted, loopsNow, replaced, files, recalled, empty: (() => { $("namedName").value = "  "; $("namedSave").click(); return names().length; })() };
    });
    expect(r.sorted).toEqual(["2 loops", "10 loops", "Aube", "zébu"]);     // numbers in order, accents and case aside
    expect(r.replaced).toEqual([4, 1]);
    expect(r.files).toEqual(["twirl:preset:10 loops", "twirl:preset:2 loops", "twirl:preset:Aube", "twirl:preset:zebu"]);   // file names the plugin allows
    expect(r.recalled).toBe(r.loopsNow);
    expect(r.empty).toBe(4);
    const r2 = await page.evaluate(async () => {
      const row = (n) => [...document.querySelectorAll("#namedList .namedrow")].find((li) => li.querySelector(".toy, input")?.textContent.includes(n) || li.querySelector("input")?.value === n);
      // Rename
      [...row("aube").querySelectorAll(".btn")].find((b) => b.textContent === "Rename").click();   // saved over as "aube": the new spelling
      const input = document.querySelector("#namedList input");
      input.value = "Aurore"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      const afterRename = namedScenes().map((x) => x.name);
      // Delete: the first tap asks, the second deletes; Undo brings it back
      const del = () => [...row("Aurore").querySelectorAll(".btn")].find((b) => /Delete/.test(b.textContent));
      del().click();
      const asked = [del().textContent, namedScenes().length];
      del().click();
      const gone = namedScenes().map((x) => x.name);
      return { afterRename, asked, gone };
    });
    expect(r2.afterRename).toEqual(["2 loops", "10 loops", "Aurore", "zébu"]);
    expect(r2.asked).toEqual(["Delete?", 4]);
    expect(r2.gone).toEqual(["2 loops", "10 loops", "zébu"]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a Find field past eight; Download everything carries them, Open a file brings them back as named scenes", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await clearNamed(page);
    const r = await page.evaluate(() => {
      for (let i = 1; i <= 9; i++) saveNamed(`Scene ${i} of mine`);
      renderNamed();
      const find = !$("namedFind").hidden;
      $("namedFind").value = "7"; $("namedFind").dispatchEvent(new Event("input"));
      const found = [...document.querySelectorAll("#namedList .namedrow")].map((li) => li.textContent.includes("7"));
      const c = JSON.parse(JSON.stringify(collection()));
      for (const x of namedScenes()) store.remove(x.key);
      openCollection(c);
      return { find, found, back: namedScenes().length, named: c.named.length };
    });
    expect(r).toEqual({ find: true, found: [true], back: 9, named: 9 });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("in the plugin: each is a file, presets/<name>.json, and deleting sends it empty", async () => {
    const dpf = () => { window.__host = []; window.setState = (key, value) => window.__host.push({ key, value }); window.sendNote = () => {}; window.__twirlFiles = {}; };
    const { page, context, errors } = await openTwirl(browser, { initScript: dpf });
    const r = await page.evaluate(() => {
      saveNamed("Île d'Orléans");
      const files = () => window.__host.filter((m) => m.key === "file").map((m) => m.value.split("\n"));
      const [path, body] = files().at(-1);
      const key = namedScenes()[0].key;
      store.remove(key);
      return { path, name: JSON.parse(body).name, deleted: files().at(-1), left: namedScenes().length };
    });
    expect(r).toEqual({ path: "presets/Ile d_Orleans.json", name: "Île d'Orléans", deleted: ["presets/Ile d_Orleans.json", ""], left: 0 });
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · new sounds: a music box, a Foley kit, more shakers", () => {
  it("the Music box toy plays a tune on its tines, mechanically: one loudness, no Vary, no accents, still", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      // Pinned: a fresh sheet draws its key (freshKey) and the toy draws its tune, so this read a different
      // sheet on every run and failed now and then ("expected 2 to be greater than 2", CI, 2026-12-03…08).
      // One known case here; every tune in every key a fresh sheet can start in is the next test's sweep.
      Object.assign(state, { grid: "pentMaj", root: 0, range: 3, spread: "register", tuning: "equal" });
      loops.splice(0).forEach(fadeOut);
      const rand = Math.random; Math.random = () => 0.6;              // Twinkle, twinkle (index 2 of 4)
      dropToy("musicbox", [600, 400]);
      Math.random = rand;
      const lp = loops.at(-1);
      // Its notes as the sheet plays them: heights → scale steps.
      const W = sheet.clientWidth, H = sheet.clientHeight;
      const steps = lp.events.map((e) => bandAt(notePos(lp, e, e.off, W, H)[1] / H));
      ensureAudio(); state.vary = true; state.accent = 1;
      const seen = [], orig = varied;
      window.varied = (v, t, m) => { const out = orig(v, t, m); seen.push([Math.round(out[0] * 1000), nuance, ringOf()]); return out; };
      lp.events.slice(0, 3).forEach((ev, i) => play(lp, ev, ctx.currentTime + 0.1, i, ev.off, 1, i ? 0 : 1));
      window.varied = orig;
      return { octave: stepCount(), pack: lp.pack, mechanical: lp.mechanical, accent: lp.accent, temper: lp.temper, life: lp.life, vels: [...new Set(lp.events.map((e) => e.vel))], seen, steps, n: lp.events.length,
        saved: (() => { const d = loopData(lp); const back = unpackScene(packScene({ settings: {}, loops: [d] })).loops[0]; return [d.mechanical, back.mechanical, back.pack]; })() };
    });
    expect(r).toMatchObject({ pack: "musicbox", mechanical: true, accent: "none", temper: "still", life: "steady", vels: [0.7], saved: [true, true, "musicbox"] });
    expect(r.n).toBeGreaterThanOrEqual(11);
    // as loud as each other, no colour, no ring: the accent weight passed (1, then 0) is ignored
    expect(new Set(r.seen.map((x) => x.join())).size).toBe(1);
    expect(r.seen[0].slice(1)).toEqual([0, 1]);
    // a tune: it moves (more than two steps), and stays within an octave and a half of the default sheet
    expect(new Set(r.steps).size).toBeGreaterThan(2);
    expect(Math.max(...r.steps) - Math.min(...r.steps)).toBeLessThan(r.octave * 1.5 + 1);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the Music box always writes a tune: at least three heights, whatever the tune, key, scale or spacing", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const worst = await page.evaluate(() => {
      const rand = Math.random, out = [];
      // Both pentatonics and every root are what freshKey can start a sheet in; ionian and aeolian are seven-note.
      for (const spread of ["register", "even"]) for (const grid of ["ionian", "pentMaj", "pentMin", "aeolian"]) for (const range of [1, 2, 3]) for (const root of FRESH_ROOTS) {
        Object.assign(state, { spread, grid, range, root });
        TUNES.forEach((tune, t) => {
          Math.random = () => (t + 0.5) / TUNES.length;   // this tune
          loops.splice(0).forEach(fadeOut);
          dropToy("musicbox", [600, 400]);
          Math.random = rand;
          const lp = loops.at(-1), H = sheet.clientHeight, W = sheet.clientWidth;
          const heights = new Set(lp.events.map((e) => Math.round(notePos(lp, e, e.off, W, H)[1])));
          out.push({ n: heights.size, case: `${tune.name} ${spread} ${grid} ${range} ${root}` });
        });
      }
      Math.random = rand;
      return out.sort((a, b) => a.n - b.n)[0];
    });
    expect(worst.n, worst.case).toBeGreaterThanOrEqual(3);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("Foley and Music box are packs like the others: in the pickers, codes, the host's list; Foley's drums by height", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const opts = (id) => [...$(id).options].map((o) => o.value);
      const kinds = [0.85, 0.45, 0.1].map((y) => drumKind(y));
      return { order: PACK_ORDER.slice(-2), pack: opts("pack").slice(-2), insp: opts("inspPack").slice(-2), host: HOST_PARAMS.find((p) => p.id === "pack").list.slice(-2),
        kinds, voices: Object.keys(FOLEY), box: Object.keys(MUSICBOX) };
    });
    expect(r).toEqual({ order: ["musicbox", "foley"], pack: ["musicbox", "foley"], insp: ["musicbox", "foley"], host: ["musicbox", "foley"],
      kinds: ["kick", "snare", "hat"], voices: ["pluck", "bell", "blip", "drum"], box: ["pluck", "bell", "blip"] });
    // Every Foley voice and drum, and the music box's, plays without a fault.
    const ok = await page.evaluate(async () => {
      ensureAudio(); await new Promise((res) => setTimeout(res, 50));
      const t = ctx.currentTime + 0.05;
      FOLEY.pluck(t, 60, 0.8, 0); FOLEY.bell(t, 60, 0.8, 0); FOLEY.blip(t, 60, 0.8, 0);
      for (const y of [0.85, 0.45, 0.1]) FOLEY.drum(t, 60, 0.8, 0, y);
      MUSICBOX.pluck(t, 60, 0.8, 0); MUSICBOX.bell(t, 60, 0.8, 0); MUSICBOX.blip(t, 60, 0.8, 0);
      return true;
    });
    expect(ok).toBe(true);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("shakers: a loop's own kind (settings, codes, MIDI note, the engine's 10th field); the Shaker toy picks one and a figure", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const lp = loops[0];
      setLevel(3); openInspector(lp);
      document.querySelector('[data-insp="shaker"] [data-v="tambourine"]').click();
      const picked = [lp.shaker, document.querySelector('[data-insp="shaker"] [data-v="tambourine"]').getAttribute("aria-pressed")];
      const back = unpackScene(packScene({ settings: {}, loops: [loopData(lp)] })).loops[0].shaker;
      // the MIDI note each kind sends
      const notes = SHAKER_KINDS.map((k) => SHAKERS[k].note);
      // Shaker toys: a kind each, and figures that fill their beats
      const toys = [];
      for (let i = 0; i < 30; i++) { dropToy("shaker", [300 + i * 5, 300]); const s = loops.at(-1); toys.push([s.shaker, s.events.length, s.events.at(-1).off]); loops.pop(); }
      return { picked, back, notes, kinds: [...new Set(toys.map((t) => t[0]))].length, rain: toys.filter((t) => t[0] === "rainstick").every((t) => t[1] === 1) };
    });
    expect(r.picked).toEqual(["tambourine", "true"]);
    expect(r.back).toBe("tambourine");
    expect(r.notes).toEqual([70, 70, 69, 54, 82]);
    expect(r.kinds).toBeGreaterThan(2);
    expect(r.rain).toBe(true);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("shakers: each is heard about as well as the egg (Alex: some were too quiet)", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const db = await page.evaluate(async () => {
      loops.splice(0); state.drone = false;
      // the loudest 50 ms of each, offline, dry: twice, as the grains and noise are random.
      // Math.random is seeded for the measurement. Unseeded, four local runs put
      // the rainstick from -0.33 to +0.66 dB against the egg and the tambourine up
      // to +3.72 (the ceiling is +4), and CI measured the rainstick at -1.08, under
      // the -1 floor, twice on 2026-12-14 with no change to any sound. Seeded, the
      // draws replay the same (rainstick +0.15, tambourine +3.03 here), so a change
      // to a voice still moves the number and still fails.
      const origRandom = Math.random;
      let seed = 0x2f6b1d;
      Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const loudest = async (kind) => {
        const off = new OfflineAudioContext(1, 24000, 48000);
        ctx = off; shakerNow = kind;
        master = off.createGain(); master.connect(off.destination); delaySend = off.createGain();
        noiseBuf = off.createBuffer(1, 48000, 48000);
        const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        VOICES.shake(0.01, 1, 0, 0.5);
        const s = (await off.startRendering()).getChannelData(0);
        let best = 0;
        for (let i = 0; i + 2400 < s.length; i += 480) { let e = 0; for (let j = i; j < i + 2400; j++) e += s[j] * s[j]; best = Math.max(best, e / 2400); }
        return 10 * Math.log10(best);
      };
      const out = {};
      try { for (const k of SHAKER_KINDS) out[k] = ((await loudest(k)) + (await loudest(k))) / 2; }
      finally { Math.random = origRandom; }
      return out;
    });
    expect(Object.keys(db)).toEqual(["egg", "maraca", "cabasa", "tambourine", "rainstick"]);
    for (const k in db) {
      expect(db[k] - db.egg, k).toBeGreaterThan(-1);
      expect(db[k] - db.egg, k).toBeLessThan(4);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · layers: the frame and the ground (LAYERS.md, PLAN.md phase L)", () => {
  // Every note a few ways, at points across the sheet: what each voice was given
  // (time, pitch, loudness), and the nuance and ring it read; MIDI too. Random
  // numbers replayed the same for each run, so Vary's draws can be compared.
  const hearAll = (page, setup) => page.evaluate((setup) => {
    ensureAudio(); Object.assign(state, setup);
    const origVoices = {}, seen = [], midi = [], origMidi = sendMidi, origRandom = Math.random, T = ctx.currentTime + 0.5;
    for (const v of ["pluck", "bell", "blip", "drum"]) {
      const Q = PACKS[state.pack] && PACKS[state.pack][v] ? PACKS[state.pack] : VOICES;
      origVoices[v] = [Q, Q[v]];
      Q[v] = (t, m, vel, pan, y) => { seen.push([v, +(t - T).toFixed(6), +m.toFixed(6), +vel.toFixed(6), +nuance.toFixed(6), +ringOf().toFixed(6), +toneHz.toFixed(1)]); };
    }
    window.sendMidi = (voice, m, vel, t) => midi.push([voice, m, +vel.toFixed(6), +(t - T).toFixed(6)]);
    let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    try {
      const t = T;
      for (const [x, y] of [[0.1, 0.1], [0.5, 0.5], [0.9, 0.2], [0.3, 0.8], [0.7, 0.9]])
        for (const [voice, weight] of [["pluck", null], ["bell", 1], ["blip", 0], ["drum", 0.5]])
          sound(voice, x, y, 0.7, t, 0, undefined, voice === "bell" ? "triad" : "single", null, "moves", weight);
    } finally {
      Math.random = origRandom; window.sendMidi = origMidi;
      for (const [v, [Q, f]] of Object.entries(origVoices)) Q[v] = f;
    }
    return { seen, midi, here: hereAt(0.5, 0.5) };
  }, setup);

  it("a fresh sheet has no ground, and every note sounds exactly as before; a ground at 0 changes nothing", async () => {
    const { page, context, errors } = await openTwirl(browser);
    expect(await page.evaluate(() => [state.ground, state.groundKind, hereAt(0.3, 0.7)])).toEqual([0, "none", null]);
    for (const vary of [true, false]) {
      const fresh = await hearAll(page, { vary, accent: 0.5 });
      const zero = await hearAll(page, { vary, accent: 0.5, groundKind: "dunes", groundSeed: 5, ground: 0 });
      expect(fresh.seen.length).toBeGreaterThan(20);
      expect(zero).toEqual(fresh);
      expect(zero.here).toBe(null);
      if (!vary) {                                 // as the page made them before the ground: nuance 0.8·lift, ring 1 + 0.5·max(0, lift)
        const bell = fresh.seen.find((s) => s[0] === "bell"), blip = fresh.seen.find((s) => s[0] === "blip"), pluck = fresh.seen.find((s) => s[0] === "pluck");
        expect(bell.slice(4)).toEqual([0.4, 1.25, 0]);   // weight 1, accent 0.5: lift 0.5; no tone
        expect(blip.slice(4)).toEqual([-0.4, 1, 0]);     // weight 0: lift −0.5
        expect(pluck.slice(4)).toEqual([0, 1, 0]);       // no weight: no lift
      }
    }
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the same seed gives the same ground; each kind spans dark to light, read smoothly between cells", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const sum = (f) => Array.from(f).reduce((a, v) => a + v, 0);
      const kinds = GROUND_KINDS.slice(1).map((k) => { const f = makeGround(k, 42); return [k, f.length, +Math.min(...f).toFixed(4), +Math.max(...f).toFixed(4)]; });
      const same = Array.from(makeGround("dunes", 42)).join() === Array.from(makeGround("dunes", 42)).join();
      const other = sum(makeGround("dunes", 42)) !== sum(makeGround("dunes", 43));
      Object.assign(state, { groundKind: "patches", groundSeed: 9 });
      const line = Array.from({ length: 101 }, (_, i) => groundAt(i / 100, 0.37));
      const jump = Math.max(...line.slice(1).map((v, i) => Math.abs(v - line[i])));
      return { kinds, same, other, none: makeGround("none", 1), inRange: line.every((v) => v >= -1 && v <= 1), jump };
    });
    expect(r.kinds).toEqual([["dunes", 640, -1, 1], ["patches", 640, -1, 1], ["gradient", 640, -1, 1]]);
    expect(r).toMatchObject({ same: true, other: true, none: null, inRange: true });
    expect(r.jump).toBeLessThan(0.35);                     // no edges: a field, read between its cells
    expect(errors).toEqual([]);
    await context.close();
  });

  it("with Ground up, a note follows the ground under it: light rings longer and brighter, dark plays softer and duller, in every pack and over MIDI; pitch and time never change", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const base = { vary: false, accent: 0.5, groundKind: "gradient", groundSeed: 3, pack: "paper" };
    const dir = await page.evaluate((b) => { Object.assign(state, b); return [groundAt(0.5, 0.05), groundAt(0.5, 0.95), groundAt(0.05, 0.5), groundAt(0.95, 0.5)]; }, base);
    expect(dir.some((v) => v > 0.5) && dir.some((v) => v < -0.5)).toBe(true);   // a gradient: dark one side, light the other
    const off = await hearAll(page, { ...base, ground: 0 });
    const on = await hearAll(page, { ...base, ground: 1 });
    // Pitch and time: untouched, in the voices and in MIDI.
    expect(on.seen.map((s) => [s[0], s[1], s[2]])).toEqual(off.seen.map((s) => [s[0], s[1], s[2]]));
    expect(on.midi.map((n) => [n[0], n[1], n[3]])).toEqual(off.midi.map((n) => [n[0], n[1], n[3]]));
    const pts = await page.evaluate(() => [[0.1, 0.1], [0.5, 0.5], [0.9, 0.2], [0.3, 0.8], [0.7, 0.9]].map(([x, y]) => groundAt(x, y)));
    expect(pts.some((g) => g > 0.2) && pts.some((g) => g < -0.2)).toBe(true);
    const perPoint = (r) => pts.map((_, i) => r.seen.filter((s) => s[0] === "pluck")[i]);
    const midiPluck = (r) => r.midi.filter((n) => n[0] === "pluck");
    perPoint(on).forEach((s, i) => {
      const was = perPoint(off)[i], g = pts[i];
      expect(s[4]).toBeCloseTo(Math.max(-1, Math.min(1, g + 0.3 * was[4])), 5);       // the ground outweighs Vary's colour
      expect(s[5]).toBeCloseTo(2 ** g, 5);                                              // ring: half on the darkest, twice on the lightest (the pluck has no accent)
      expect(s[3]).toBeCloseTo(was[3] * (1 - 0.35 * Math.max(0, -g)), 5);               // dark: softer
      expect(midiPluck(on)[i][2]).toBeCloseTo(midiPluck(off)[i][2] * (1 - 0.35 * Math.max(0, -g)), 5);   // and so is its MIDI
      // its tone: a lowpass by its own pitch, 0.9× on the darkest ground, 32× (open) on the lightest
      const f0 = 440 * 2 ** ((s[2] - 69) / 12), x = (1 - g) / 2, want = f0 * 32 * (0.9 / 32) ** x;
      expect(s[6]).toBeCloseTo(want < 16000 ? want : 0, 0);
    });
    const tones = perPoint(on).map((s, i) => [pts[i], s[6] / (440 * 2 ** ((s[2] - 69) / 12))]).sort((a, b) => a[0] - b[0]);
    expect(tones[0][1]).toBeLessThan(tones.at(-1)[1] || Infinity);   // darker ground, a lower tone
    // Half the Ground, half the shift.
    const half = await hearAll(page, { ...base, ground: 0.5 });
    expect(perPoint(half)[1][4] - 0.65 * perPoint(off)[1][4]).toBeCloseTo(0.5 * pts[1], 5);
    // The tone goes to the plugin's engine as the 11th field of each note.
    const batch = await page.evaluate(async (b) => {
      Object.assign(state, b, { ground: 1 }); let got = "";
      window.setState = (k, v) => { if (k === "voices") got = v; };
      toneHz = 0; toEngine("pluck", null, 60, 0.5, 0, 0.9, ctx.currentTime);
      toneHz = 700; toEngine("pluck", null, 60, 0.5, 0, 0.9, ctx.currentTime); toneHz = 0;
      await new Promise((ok) => queueMicrotask(ok)); await new Promise((ok) => setTimeout(ok, 0));
      return got.split(";").map((e) => e.split(","));
    }, base);
    expect(batch.map((e) => [e.length, e[10]])).toEqual([[11, "0"], [11, "700"]]);
    // Every pack hears it, not only the paper voices that read nuance: ring and loudness.
    for (const pack of ["felt", "kalimba", "chip"]) {
      const a = await hearAll(page, { ...base, pack, ground: 0 }), b = await hearAll(page, { ...base, pack, ground: 1 });
      const diff = a.seen.filter((s, i) => s[3] !== b.seen[i][3] || s[5] !== b.seen[i][5]).length;
      expect(diff, pack).toBeGreaterThan(a.seen.length / 3);
    }
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the ground is saved with the sheet (scenes, codes, takes, files); older sheets open with none; Ground is a host parameter", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      $("groundKind").value = "patches"; $("groundKind").dispatchEvent(new Event("change"));
      const picked = [state.groundKind, state.ground, $("ground").value, $("groundNew").disabled];
      const seed0 = state.groundSeed; $("groundNew").click();
      const reseeded = state.groundSeed !== seed0 && state.groundKind === "patches";
      $("ground").value = "0.35"; $("ground").dispatchEvent(new Event("input"));
      const sc = serialize(), code = await encodeScene(sc), back = await decodeScene(code);
      const want = [state.groundKind, state.groundSeed, state.ground];
      Object.assign(state, { ground: 0, groundKind: "none", groundSeed: 1 });
      recall(back);
      const restored = [state.groundKind, state.groundSeed, state.ground, $("groundKind").value, $("ground").value];
      const old = { settings: { ...sc.settings }, loops: sc.loops };
      delete old.settings.ground; delete old.settings.groundKind; delete old.settings.groundSeed;
      recall(old);
      return { picked, reseeded, want, restored, old: [state.groundKind, state.ground, hereAt(0.5, 0.5)],
        groundAt: HOST_PARAMS.findIndex((p) => p.id === "ground"), accentAt: HOST_PARAMS.findIndex((p) => p.id === "accent") };
    });
    expect(r.picked).toEqual(["patches", 0.6, "0.6", false]);       // a ground you choose is heard
    expect(r.reseeded).toBe(true);
    expect(r.restored).toEqual([...r.want, r.want[0], String(r.want[2])]);
    expect(r.old).toEqual(["none", 0, null]);
    expect(r).toMatchObject({ groundAt: 6, accentAt: 5 });   // the host's core: twirl-dpf TwirlParams.hpp, in the same order
    expect(errors).toEqual([]);
    await context.close();
  });

  it("View → Layers: readouts, lines and the ground shown or hidden, for this browser; hiding changes nothing heard; the ground draws on the grid layer", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      const W = sheet.clientWidth, H = sheet.clientHeight, cv = $("gridLayer"), c = cv.getContext("2d");
      const pixels = () => { drawGridCached(W, H); return c.getImageData(0, 0, cv.width, cv.height).data; };
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) n++; return n; };
      Object.assign(state, { groundKind: "none", ground: 0 });
      const bare = pixels(), key0 = gridCache.key;
      Object.assign(state, { groundKind: "dunes", groundSeed: 11, ground: 0.7 });
      const withGround = pixels(), key1 = gridCache.key, here = hereAt(0.2, 0.3);
      $("groundShowBtn").click();
      const hidden = pixels(), hereHidden = hereAt(0.2, 0.3);
      $("linesBtn").click(); $("glassBtn").click();
      const noLines = pixels();
      const saved = JSON.stringify(serialize().settings);
      return { drew: differ(bare, withGround) > 1000, key: key0 !== key1, hiddenSame: differ(bare, hidden), noLines: differ(bare, noLines) > 0,
        here, hereHidden, shown: { ...shown }, stored: [store.get("twirl:show:ground"), store.get("twirl:show:lines"), store.get("twirl:show:glass")],
        pressed: ["glassBtn", "linesBtn", "groundShowBtn"].map((id) => $(id).getAttribute("aria-pressed")), inSheet: /show/.test(saved) };
    });
    expect(r).toMatchObject({ drew: true, key: true, hiddenSame: 0, noLines: true, shown: { glass: false, lines: false, ground: false },
      stored: [false, false, false], pressed: ["false", "false", "false"], inSheet: false });
    expect(r.hereHidden).toEqual(r.here);
    expect(r.here.ground).not.toBe(0);
    await page.reload();
    await page.waitForFunction(() => typeof loops !== "undefined" && loops.length > 0);
    expect(await page.evaluate(() => ({ ...shown }))).toEqual({ glass: false, lines: false, ground: false });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("?template=ground: a ground, heard, and toys that move across it (chimes, a drifting loop, tadpoles), at Everything", async () => {
    const { page, context, errors } = await openTwirl(browser, { query: "?template=ground" });
    const r = await page.evaluate(() => ({ kind: state.groundKind, ground: state.ground, morph: state.morph, level,
      packs: loops.map((l) => l.pack), tempers: loops.map((l) => l.temper), tadpoles: loops.filter((l) => l.meets === "infect").length,
      section: !!$("groundKind").offsetParent }));
    expect(r).toMatchObject({ kind: "dunes", ground: 0.8, morph: true, level: 3, tadpoles: 3, section: true });
    expect(r.packs).toContain("chimes");
    expect(r.tempers.filter((t) => t === "drift").length).toBeGreaterThanOrEqual(5);   // the chimes, the wave, the tadpoles
    expect(errors).toEqual([]);
    await context.close();
  });

  it("a loop's range (\"Lives: high/middle/low\") is `range` in code and still `zone` in what's stored, so old codes open", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      const lp = loops[0]; setLevel(3); openInspector(lp);
      document.querySelector('[data-insp="range"] [data-v="low"]').click();
      const d = loopData(lp), back = (await decodeScene(await encodeScene({ settings: {}, loops: [d] }))).loops[0];
      const built = buildLoop({ ...d, zone: "high" }, 0);
      return { range: lp.range, stored: d.zone, hasRange: "range" in d, back: back.zone, built: built.range, zoneInCode: "zone" in lp };
    });
    expect(r).toEqual({ range: "low", stored: "low", hasRange: false, back: "low", built: "high", zoneInCode: false });
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe.skipIf(!browser)("Twirl · the ground's marks: traces and paint (PLAN.md L3)", () => {
  it("a loop's Traces darken or lighten the ground where its playhead passes, and fade; quiet loops leave none", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(() => {
      ensureAudio(); clearMarks();
      Object.assign(state, { groundKind: "none", ground: 0 });
      const lp = loops[0]; loops.slice(1).forEach((l) => (l.trace = "none"));
      setLevel(3); openInspector(lp);
      document.querySelector('[data-insp="trace"] [data-v="dark"]').click();
      const set = [lp.trace, state.ground];                                    // asking for traces makes the ground heard
      const W = sheet.clientWidth, H = sheet.clientHeight;
      const tick = (sec) => { traceAt = performance.now() - sec * 1000; traceTick(); };
      const where = () => { const p = headPoint(lp, nowBeat()); if (!p) return null; const [x, y] = place(lp, p.x, p.y, W, H); return [x / W, y / H]; };
      let at = null;
      for (let i = 0; i < 6; i++) { at = where() || at; tick(0.5); }
      const under = groundAt(...at), far = groundAt(at[0] > 0.5 ? 0.02 : 0.98, at[1] > 0.5 ? 0.02 : 0.98);
      const here = hereAt(...at);
      lp.trace = "none";
      for (let i = 0; i < 180; i++) tick(0.5);                                  // 90 s: about a third left
      const faded = groundAt(...at);
      lp.trace = "light"; lp.muted = true;
      for (let i = 0; i < 6; i++) tick(0.5);
      const quietLeft = groundAt(...at);
      return { set, under, far, here: here && here.ground, faded, quietLeft, saved: loopData(lp).trace,
        back: unpackScene(packScene({ settings: {}, loops: [loopData(lp)] })).loops[0].trace };
    });
    expect(r.set).toEqual(["dark", 0.6]);
    expect(r.under).toBeLessThan(-0.3);
    expect(r.far).toBe(0);
    expect(r.here).toBeCloseTo(r.under * 0.6, 5);
    expect(r.faded / r.under).toBeGreaterThan(0.25); expect(r.faded / r.under).toBeLessThan(0.5);
    expect(r.quietLeft).toBeCloseTo(r.faded * Math.exp(-3 / 90), 3);           // a muted loop leaves nothing: 3 s more of fading only
    expect([r.saved, r.back]).toEqual(["light", "light"]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("the brush: Paint dark or light makes touches paint the ground instead of drawing; Erase and Clear marks wipe it", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => { hint.hidden = true; clearMarks(); Object.assign(state, { groundKind: "none", ground: 0 }); setLevel(3); document.querySelector('[data-brush="dark"]').click(); setDrawer(false); });
    const n0 = await page.evaluate(() => loops.length);
    await drawStroke(page, { x: 300, y: 400, w: 200, h: 0, steps: 12, ms: 200 });
    const r = await page.evaluate(() => {
      const W = sheet.clientWidth, H = sheet.clientHeight, at = (x, y) => groundAt(x / W, y / H);
      const out = { loops: loops.length, painted: at(400, 400), elsewhere: at(1000, 150), ground: state.ground, cls: sheet.classList.contains("painting"),
        pressed: document.querySelector('[data-brush="dark"]').getAttribute("aria-pressed") };
      document.querySelector('[data-brush="light"]').click();
      out.switched = [brush, document.querySelector('[data-brush="dark"]').getAttribute("aria-pressed")];
      return out;
    });
    expect(r.loops).toBe(n0);                                                 // nothing drawn
    expect(r.painted).toBeLessThan(-0.2);
    expect(r).toMatchObject({ elsewhere: 0, ground: 0.6, cls: true, pressed: "true", switched: ["light", "false"] });
    await page.evaluate(() => document.querySelector('[data-brush="erase"]').click());
    await drawStroke(page, { x: 300, y: 400, w: 200, h: 0, steps: 12, ms: 200 });
    await drawStroke(page, { x: 300, y: 400, w: 200, h: 0, steps: 12, ms: 200 });
    const erased = await page.evaluate(() => groundAt(400 / sheet.clientWidth, 400 / sheet.clientHeight));
    expect(Math.abs(erased)).toBeLessThan(Math.abs(r.painted) / 2);
    const end = await page.evaluate(() => {
      document.querySelector('[data-brush="erase"]').click();             // off again: touches draw
      markAt(groundPaint, 0.5, 0.5, 2, -0.5); $("clearMarks").click();
      return { brush, cls: sheet.classList.contains("painting"), mid: groundAt(0.5, 0.5), marked: groundMarked };
    });
    expect(end).toEqual({ brush: null, cls: false, mid: 0, marked: false });
    const n1 = await page.evaluate(() => loops.length);
    await drawStroke(page, { x: 300, y: 500, w: 300, h: 120 });
    expect(await page.evaluate(() => loops.length)).toBe(Math.min(14, n1 + 1));
    expect(errors).toEqual([]);
    await context.close();
  });

  it("marks are saved with the sheet (scenes, codes); takes keep the paint, not the traces; a fresh sheet and older sheets have none", async () => {
    const { page, context, errors } = await openTwirl(browser);
    const r = await page.evaluate(async () => {
      clearMarks(); Object.assign(state, { groundKind: "dunes", groundSeed: 8, ground: 0.5 });
      markAt(groundPaint, 0.3, 0.4, 2, -0.6); markAt(groundTrace, 0.7, 0.6, 2, 0.5);
      const want = [groundAt(0.3, 0.4), groundAt(0.7, 0.6)];
      const sc = serialize(), code = await encodeScene(sc), back = await decodeScene(code);
      const take = flowSettings();
      clearMarks();
      const cleared = [groundAt(0.3, 0.4), groundAt(0.7, 0.6)];
      recall(back);
      const restored = [groundAt(0.3, 0.4), groundAt(0.7, 0.6)];
      const old = { settings: { ...sc.settings }, loops: sc.loops }; delete old.settings.groundPaint; delete old.settings.groundTrace;
      recall(old);
      const oldMarks = [groundPaint.some((v) => v), groundTrace.some((v) => v)];
      markAt(groundPaint, 0.5, 0.5, 2, -0.5); startingSheet();
      return { want, cleared, restored, take: ["groundPaint" in take, "groundTrace" in take], oldMarks, fresh: groundMarked,
        plain: Object.keys(serialize().settings).filter((k) => /groundPaint|groundTrace/.test(k)), codeLen: code.length };
    });
    r.restored.forEach((v, i) => expect(v).toBeCloseTo(r.want[i], 1));
    expect(r.cleared[0]).not.toBeCloseTo(r.want[0], 1);
    expect(r).toMatchObject({ take: [true, false], oldMarks: [false, false], fresh: false, plain: [] });
    expect(r.codeLen).toBeLessThan(6000);
    // An older code's loop (its row without the trace) opens with none.
    const older = await page.evaluate(() => { const pk = packScene({ settings: {}, loops: [{ ...loopData(loops[0]), trace: "dark" }] }); pk.l[0].pop(); return unpackScene(pk).loops[0].trace; });
    expect(older).toBe("none");
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe("Twirl · the inlined abc reader", () => {
  it("is @enkerli/abc as the package builds it now (run tools/twirl-abc.mjs after changing the package)", async () => {
    const { bundle, inlined } = await import("../tools/twirl-abc.mjs");
    expect(inlined()).toBe(bundle());
  });
});

describe("Twirl · its own tunes (tunes/twirl-tunes.abc)", () => {
  it("are in the page as the file has them (run tools/twirl-tunes.mjs after changing the tunes)", async () => {
    const { book, inlined } = await import("../tools/twirl-tunes.mjs");
    expect(inlined()).toBe(book());
  });

  it("each say where they're from and where the abc comes from, and each is in the rights record (tunes/TUNES.md)", async () => {
    const { readFileSync } = await import("node:fs");
    const abc = readFileSync(new URL("../tunes/twirl-tunes.abc", import.meta.url), "utf8");
    const record = readFileSync(new URL("../tunes/TUNES.md", import.meta.url), "utf8");
    const tunes = abc.split(/\n(?=X:)/).filter((t) => /^X:/.test(t));
    expect(tunes.length).toBeGreaterThanOrEqual(12);
    for (const t of tunes) {
      const field = (f) => (new RegExp(`^${f}:(.*)$`, "m").exec(t) || [])[1]?.trim();
      const title = field("T");
      expect({ title, origin: !!field("O"), source: !!field("S"), key: !!field("K") }).toEqual({ title, origin: true, source: true, key: true });
      expect(record, `${title} is not in TUNES.md`).toContain(`**${title}**`);
    }
  });
});

// Two tunes in a book, as a library folder or a musicker might hold them.
const ABC_BOOK = `% two tunes
X:1
T:The Kesh
R:jig
M:6/8
L:1/8
K:G
|:GAG GAB|ABA ABd|edd gdd|edB dBA|
GAG GAB|ABA ABd|edd gdB|AGF G3:|
|:BAB dBd|ege dBA|BAB dBG|ABA AGA|
BAB dBd|ege dBd|gfg aga|bgf g3:|

X:2
T:Drowsy Maggie
R:reel
M:4/4
L:1/8
K:Edor
|:E2BE dEBE|E2BE AFDF|E2BE dEBE|BABc dAFD:|
`;
const ABC_ITEM = JSON.stringify({ envelope: "enkerli-library-item", envelopeVersion: 1, id: "t1", kind: "phrase", format: "abc", title: "A waltz",
  payload: { text: "T:A waltz\nM:3/4\nL:1/4\nK:F\nFAc|f2 e|d c B|A3|]\n" } });
const NOT_ABC = JSON.stringify({ envelope: "enkerli-library-item", envelopeVersion: 1, id: "t2", kind: "clip", format: "learner-take", payload: { notes: [] } });

describe.skipIf(!browser)("Twirl · the Music box plays abc tunes (the Tunes tab)", () => {
  it("lists the tunes in abc files and library items, and a tune drops a music box that plays its notes and rhythm", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => { openShelf("tunes"); applySettings({ grid: "chromatic" }); loops.splice(0).forEach(fadeOut); });
    await page.setInputFiles("#tunesFile", [
      { name: "book.abc", mimeType: "text/plain", buffer: Buffer.from(ABC_BOOK) },
      { name: "waltz.json", mimeType: "application/json", buffer: Buffer.from(ABC_ITEM) },
      { name: "take.json", mimeType: "application/json", buffer: Buffer.from(NOT_ABC) },
    ]);
    await page.waitForFunction(() => abcBook.length === 3);
    expect(await page.$$eval("#tuneList .tune strong", (els) => els.map((e) => e.textContent))).toEqual(["The Kesh", "Drowsy Maggie", "A waltz"]);
    await page.click("#tuneList .tune >> nth=0");
    const r = await page.evaluate(() => {
      const lp = loops.at(-1), W = sheet.clientWidth, H = sheet.clientHeight;
      const midi = lp.events.map((e) => midiForDegree(bandAt(notePos(lp, e, e.off, W, H)[1] / H)));
      return { n: loops.length, pack: lp.pack, mechanical: lp.mechanical, accent: lp.accent, beats: loopBeats(lp), ts: lp.ts, offs: lp.events.slice(0, 7).map((e) => Math.round(e.off * lp.ts * 1000) / 1000), count: lp.events.length,
        steps: midi.slice(0, 12).map((m) => m - midi[0]), msg: msgLog[0].msg };
    });
    // The Kesh's first 16 bars of 32 (6/8: 3 quarter-note beats a bar, so 48 beats, drawn 3 times shorter and played 3 times slower), all 92 notes, the first G A G G A B A B A A B d (eighths).
    expect(r).toMatchObject({ n: 1, pack: "musicbox", mechanical: true, accent: "none", beats: 48, ts: 3, count: 92, offs: [0, 0.5, 1, 1.5, 2, 2.5, 3],
      steps: [0, 2, 0, 0, 2, 4, 2, 4, 2, 2, 4, 7], msg: "Music box: The Kesh (its first 16 of 32 bars)" });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("puts a modal tune on the sheet's own mode, opens a library folder, finds a tune, and says when one can't be read", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const lib = mkdtempSync(join(tmpdir(), "twirl-lib-"));
    mkdirSync(join(lib, "tunes")); mkdirSync(join(lib, "items"));
    writeFileSync(join(lib, "tunes", "book.abc"), ABC_BOOK);
    writeFileSync(join(lib, "items", "waltz.json"), ABC_ITEM);
    writeFileSync(join(lib, "items", "take.json"), NOT_ABC);
    writeFileSync(join(lib, "items", "broken.abc"), "X:9\nT:No body\n");
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => { openShelf("tunes"); applySettings({ grid: "ionian", spread: "even" }); loops.splice(0).forEach(fadeOut); });   // every step a row (by register, low rows thin out and a low note can move)
    expect(await page.isVisible("#tunesLibBtn")).toBe(true);
    await page.setInputFiles("#tunesLib", lib);
    await page.waitForFunction(() => abcBook.length === 3);
    const from = await page.evaluate(() => abcBook.map((t) => [t.title, t.from.split("/").slice(-2).join("/")]));
    expect(from).toEqual(expect.arrayContaining([["The Kesh", "tunes/book.abc"], ["Drowsy Maggie", "tunes/book.abc"], ["A waltz", "items/waltz.json"]]));   // not the file with no K: line
    // Drowsy Maggie, in E dorian, on a C major sheet: on D, its notes all the sheet's own (no note moved).
    const r = await page.evaluate(() => {
      const t = boxTuneOf(abcBook.find((x) => x.title === "Drowsy Maggie"));
      dropToy("musicbox", [600, 400], 1, t);
      const lp = loops.at(-1), W = sheet.clientWidth, H = sheet.clientHeight;
      const midi = lp.events.map((e) => midiForDegree(bandAt(notePos(lp, e, e.off, W, H)[1] / H)));
      return { steps: midi.map((m) => m - midi[0]), want: t.semi.map((s) => s - t.semi[0]), beats: loopBeats(lp), msg: msgLog[0].msg };
    });
    expect(r.steps).toEqual(r.want);
    expect(r).toMatchObject({ beats: 32, msg: "Music box: Drowsy Maggie" });
    // Finding: by rhythm.
    await page.evaluate(() => { abcBook.push(...abcBook, ...abcBook); renderTunes(); });   // 9 tunes: the search box shows from 8
    await page.fill("#tunesFind", "reel");
    expect(await page.$$eval("#tuneList .tune strong", (els) => [...new Set(els.map((e) => e.textContent))])).toEqual(["Drowsy Maggie"]);
    // A tune with no body: a message, and no loop.
    const bad = await page.evaluate(() => { const n = loops.length; const t = boxTuneOf({ title: "No body", text: "X:9\nT:No body\n" }); return { t, added: loops.length - n, msg: msgLog[0].msg }; });
    expect(bad).toEqual({ t: null, added: 0, msg: "Couldn't read No body: no K: line, so no tune body" });
    expect(errors).toEqual([]);
    await context.close();
  });

  it("lists Twirl's own tunes until a book is opened, plays each, and brings them back after a book", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => { openShelf("tunes"); loops.splice(0).forEach(fadeOut); });
    const own = await page.evaluate(() => ({
      n: OWN_TUNES.length, listed: $("tuneList").querySelectorAll(".tune").length, back: $("tunesOwnBtn").hidden, find: $("tunesFind").hidden,
      first: [...$("tuneList").querySelectorAll(".tune")].slice(0, 2).map((b) => [b.querySelector("strong").textContent, b.querySelector("small").textContent]),
      unplayable: OWN_TUNES.filter((e) => !boxTuneOf(e)).map((e) => e.title),
      places: new Set(OWN_TUNES.map((e) => e.origin.replace(/ \(.*/, ""))).size,
    }));
    expect(own).toMatchObject({ listed: own.n, back: true, find: false, unplayable: [],
      first: [["Echigo Jishi", "K: C · M: 2/4 · Japan"], ["Riukiu-Bushi", "K: C · M: 2/4 · Japan (Okinawa)"]] });
    expect(own.places).toBeGreaterThanOrEqual(8);
    await page.fill("#tunesFind", "korea");
    expect(await page.$$eval("#tuneList .tune strong", (els) => els.map((e) => e.textContent))).toEqual(["Arirang"]);
    await page.click("#tuneList .tune >> nth=0");
    expect(await page.evaluate(() => [loops.length, loops.at(-1).pack, msgLog[0].msg])).toEqual([1, "musicbox", "Music box: Arirang"]);
    // A book takes their place; the button brings them back.
    await page.setInputFiles("#tunesFile", [{ name: "book.abc", mimeType: "text/plain", buffer: Buffer.from(ABC_BOOK) }]);
    await page.waitForFunction(() => abcBook.length === 2);
    expect(await page.isVisible("#tunesOwnBtn")).toBe(true);
    await page.click("#tunesOwnBtn");
    expect(await page.evaluate(() => [abcBook === OWN_TUNES, $("tuneList").querySelectorAll(".tune").length === OWN_TUNES.length, $("tunesOwnBtn").hidden, $("tunesFind").value])).toEqual([true, true, true, ""]);
    expect(errors).toEqual([]);
    await context.close();
  });

  it("opens a 12 MB tune book (some 80,000 tunes) and finds a tune in it", async () => {
    const { page, context, errors } = await openTwirl(browser);
    await page.evaluate(() => openShelf("tunes"));
    let book = "", i = 0;
    while (book.length < 12e6) book += ABC_BOOK.replace(/^X:\d+/gm, () => `X:${++i}`).replace(/^T:(.*)/gm, (_, t) => `T:${t} ${i}`) + "\n";
    await page.setInputFiles("#tunesFile", [{ name: "big.abc", mimeType: "text/plain", buffer: Buffer.from(book) }]);
    await page.waitForFunction((n) => abcBook.length === n, i, { timeout: 20000 });
    expect(await page.evaluate(() => [$("tuneList").querySelectorAll(".tune").length, $("tunesFind").hidden, msgLog[0].msg])).toEqual([150, false, `${i} tunes: tap one for a music box`]);
    await page.fill("#tunesFind", `Maggie ${i}`);
    expect(await page.$$eval("#tuneList .tune strong", (els) => els.map((e) => e.textContent))).toContain(`Drowsy Maggie ${i}`);
    expect(errors).toEqual([]);
    await context.close();
  }, 40000);

  it("is in French with ?lang=fr, and passes axe with tunes listed", async () => {
    const { page, context, errors } = await openTwirl(browser, { query: "?lang=fr" });
    await page.evaluate(() => openShelf("tunes"));
    await page.setInputFiles("#tunesFile", [{ name: "book.abc", mimeType: "text/plain", buffer: Buffer.from(ABC_BOOK) }]);
    await page.waitForFunction(() => abcBook.length === 2);
    expect(await page.evaluate(() => [document.querySelector('[data-tab="tunes"]').textContent, $("tunesFileBtn").textContent])).toEqual(["Airs", "Ouvrir des fichiers abc"]);
    await page.addScriptTag({ path: (await import("./harness.js")).AXE });
    const v = await page.evaluate(async () => (await axe.run($("shelf"), { runOnly: ["wcag2a", "wcag2aa"] })).violations.map((x) => x.id));
    expect(v).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });
});
