/**
 * Sharing a take as a .zip and opening one (LIBRARY_SPEC §8.3): take-zip.mjs and zip-read.mjs, with the
 * player's own zip() (player.js) as the writer, as the lab page uses it. Each sample take (samples/) goes
 * out as a zip and comes back with its lanes, added sounds, pattern marks, rating, tags and views the
 * same. Zips made by Twirl's Keep, by Serpe's (web) Keep and by the Finder open too.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { readZip, crc32 } from "./zip-read.mjs";
import { shareEntries, shareName, takesInZip, homePathsIn, patternIdsOf, readViews, viewsOf, takeDirIn } from "./take-zip.mjs";
import { takesFrom, takeFiles, addonSounds, patternMarks, readCuration, curation } from "./take-library.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const samples = join(here, "samples");
const dec = new TextDecoder(), enc = new TextEncoder();

// The player's zip(), as the page calls it (VanePlayer.zip): the block from player.js, run as it is.
const player = readFileSync(join(here, "player.js"), "utf8");
const zipBlock = player.slice(player.indexOf("  const CRC = "), player.indexOf("  function save("));
const playerZip = new Function(`${zipBlock}; return zip;`)();
const zipOf = async (entries) => new Uint8Array(await (await playerZip(entries.map((e) => ({ name: e.name, blob: new Blob([e.data]) })))).arrayBuffer());

// Twirl's Keep writer (index.html, "keep-core"), as apps/twirl/test/keep.test.js runs it.
const twirl = readFileSync(join(here, "../../apps/twirl/index.html"), "utf8");
const keepCore = /\/\* keep-core: start[^*]*\*\/([\s\S]*?)\/\* keep-core: end \*\//.exec(twirl)[1];
const { keepZip } = new Function(`${keepCore}; return { keepZip };`)();

/** Every file under a folder, by its path from that folder. */
function walk(dir, base = "") {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n), rel = base ? `${base}/${n}` : n;
    return statSync(p).isDirectory() ? walk(p, rel) : [{ name: rel, data: new Uint8Array(readFileSync(p)) }];
  });
}
const itemFiles = () => readdirSync(join(samples, "Library/items")).map((n) => ({ name: n, text: readFileSync(join(samples, "Library/items", n), "utf8") }));
const libraryTakes = () => takesFrom(itemFiles()).filter((t) => t.source === "mtilt");
const takeFolder = (t) => join(samples, "Takes", t.piece === "serpe" ? "Serpe" : "Twirl", t.folderName);
const namesOf = (folders) => new Map([...folders].map(([k, v]) => [k, [...v.keys()]]));
const textIn = (folders, folder, name) => dec.decode(folders.get(folder).get(name));

/** What the player shows of a take, from its item and its folder's files (read through `text`). */
function shown(take, names, text) {
  const where = takeFiles(take, names);
  const sounds = where.addons.flatMap((f) => addonSounds(text(f), names.get(take.folderName)));
  const marks = where.seeds.map((f) => patternMarks(JSON.parse(text(f)))).filter(Boolean);
  const lanes = take.lanes, cur = names.get(take.folderName).includes("curation.json") ? readCuration(text("curation.json")) : null;
  return { where, sounds, marks, lanes, drums: take.drums, cur };
}

const VIEWS = { views: ["tubs", "spectrogram", "grid"], gridPlace: "side", grid: "wicki", tubsStep: "8", brightness: true, hear: "wet" };
const RATED = curation({ rating: 4, tags: ["warm", "bridge idea"], updatedAt: "2026-12-13T21:40:00.000Z" });

/** A sample take, shared: the zip's entries, as the lab page makes them. */
function share(t, { cur = RATED, views = { ...VIEWS, title: t.title, midi: "blob:x", offset: 0.2 } } = {}) {
  const items = itemFiles(), itemOf = (id) => items.find((f) => JSON.parse(f.text).id === id);
  const item = itemOf(t.id);
  const patternItems = patternIdsOf(item.text).map((id) => ({ id, text: itemOf(id).text }));
  return shareEntries({ take: t, itemText: item.text, patternItems, files: walk(takeFolder(t)), curation: cur, views });
}

describe("Sharing a take · each sample take comes back the same", () => {
  for (const t of libraryTakes()) {
    it(`${t.title}: lanes, added sounds, pattern marks, rating, tags and views`, async () => {
      const before = shown(t, new Map([[t.folderName, walk(takeFolder(t)).map((f) => f.name)]]), (f) => readFileSync(join(takeFolder(t), f), "utf8"));
      const bytes = await zipOf(share(t));
      const back = takesInZip(await readZip(bytes));
      const t2 = takesFrom(back.items).find((x) => x.id === t.id);
      expect(t2).toBeTruthy();
      const names = namesOf(back.folders);
      const after = shown(t2, names, (f) => textIn(back.folders, t2.folderName, f));
      expect(after.where).toEqual(before.where);
      expect(after.lanes).toEqual(before.lanes);
      expect(after.sounds).toEqual(before.sounds);
      expect(after.marks).toEqual(before.marks);
      expect(after.drums).toBe(before.drums);
      expect(after.cur).toEqual(RATED);
      expect(back.views).toEqual(VIEWS);
      // Every file of the take's folder, byte for byte.
      for (const f of walk(takeFolder(t))) expect(back.folders.get(t.folderName).get(f.name)).toEqual(f.data);
    });
  }

  it("the Twirl take has its Cushion sounds; the Serpe take its patterns, as drums", async () => {
    const [serpe, twirlTake] = ["serpe", "twirl"].map((p) => libraryTakes().find((t) => t.piece === p));
    const tw = takesInZip(await readZip(await zipOf(share(twirlTake))));
    const tn = namesOf(tw.folders);
    expect(addonSounds(textIn(tw.folders, twirlTake.folderName, "lanes/cushion.json"), tn.get(twirlTake.folderName)).map((s) => s.role)).toEqual(["wet", "input"]);
    const se = takesInZip(await readZip(await zipOf(share(serpe))));
    const s2 = takesFrom(se.items).find((x) => x.id === serpe.id);
    expect(s2.drums).toBe(true);
    expect(patternMarks(JSON.parse(textIn(se.folders, serpe.folderName, "state/patterns.json"))).rows[0].marks.length).toBeGreaterThan(0);
  });

  it("the layout: Takes/<Piece>/<folder>/…, Library/items/<id>.json (Serpe's pattern items too), views.json", () => {
    const serpe = libraryTakes().find((t) => t.piece === "serpe");
    const names = share(serpe).map((e) => e.name).sort();
    const dir = `Takes/Serpe/${serpe.folderName}`;
    expect(names).toEqual([
      `${dir}/curation.json`, `${dir}/state/patterns.json`, `${dir}/take.json`, `${dir}/take.mid`,
      "Library/items/serpe-sample-01.json", "Library/items/serpe-sample-02.json", "Library/items/serpe-sample-03.json", "views.json",
    ].sort());
  });

  it("the item's folder is the path inside the zip; localOnly stays; no home path anywhere", async () => {
    for (const t of libraryTakes()) {
      const entries = await readZip(await zipOf(share(t)));
      expect(homePathsIn(entries)).toEqual([]);
      for (const e of entries.filter((x) => x.name.startsWith("Library/items/"))) {
        const o = JSON.parse(dec.decode(e.data));
        if (o.kind === "clip") expect(o.payload.folder).toBe(takeDirIn(t.piece, t.folderName));   // (Serpe's pattern items have no folder)
        expect(o.facets.localOnly).toBe(true);
      }
    }
    // The samples' items do carry one (~/Music/…), so the check would catch it.
    expect(homePathsIn(itemFiles().map((f) => ({ name: f.name, data: enc.encode(f.text) }))).length).toBeGreaterThan(0);
  });

  it("no rating or tags: the folder's own curation.json goes as it is, or none; no views: no views.json", () => {
    const tw = libraryTakes().find((t) => t.piece === "twirl");
    const names = share(tw, { cur: null, views: null }).map((e) => e.name);
    expect(names.some((n) => n.endsWith("curation.json"))).toBe(false);
    expect(names).not.toContain("views.json");
  });

  it("names a shared zip after the take, without what file systems refuse", () => {
    expect(shareName("Twirl, Two rings")).toBe("Twirl, Two rings.mtilt-take.zip");
    expect(shareName('a/b:c*?"<>|d')).toBe("a b c d.mtilt-take.zip");
    expect(shareName("   ")).toBe("Take.mtilt-take.zip");
    expect(shareName("..hidden")).toBe("hidden.mtilt-take.zip");
  });

  it("leaves out files that aren't the take's (a path climbing out, hidden files)", () => {
    const tw = libraryTakes().find((t) => t.piece === "twirl");
    const item = itemFiles().find((f) => JSON.parse(f.text).id === tw.id);
    const out = shareEntries({ take: tw, itemText: item.text, files: [{ name: "../secret", data: "x" }, { name: ".DS_Store", data: "x" }, { name: "lanes/../x", data: "x" }, { name: "take.json", data: "{}" }] });
    expect(out.map((e) => e.name.split("/").slice(3).join("/")).filter(Boolean)).toEqual(["take.json"]);
  });
});

describe("Opening a zip", () => {
  it("one made by Twirl's Keep (keepZip, stored) lists its take with its files", async () => {
    const t = libraryTakes().find((x) => x.piece === "twirl");
    const item = itemFiles().find((f) => JSON.parse(f.text).id === t.id);
    const dir = `Takes/Twirl/${t.folderName}/`;
    const files = [...walk(takeFolder(t)).map((f) => ({ name: dir + f.name, data: f.data })), { name: `Library/items/${t.id}.json`, data: enc.encode(item.text) }];
    const back = takesInZip(await readZip(keepZip(files, new Date(2026, 11, 13, 18, 30))));
    const t2 = takesFrom(back.items)[0];
    expect(t2.id).toBe(t.id);
    expect(takeFiles(t2, namesOf(back.folders))).toMatchObject({ midi: "take.mid", addons: ["lanes/cushion.json"] });
    expect(back.views).toBe(null);
  });

  it("one made by Serpe's (web) Keep: the take, its patterns marked, and its pattern items", async () => {
    const back = takesInZip(await readZip(new Uint8Array(readFileSync(join(samples, "zips/serpe-keep.zip")))));
    const takes = takesFrom(back.items);
    expect(takes).toHaveLength(1);
    const [t] = takes;
    expect(t).toMatchObject({ source: "mtilt", piece: "serpe", drums: true, folderName: "2026-12-13 23-30-00 Take 1" });
    const where = takeFiles(t, namesOf(back.folders));
    expect(where.seeds).toEqual(["state/patterns.json"]);
    const marks = patternMarks(JSON.parse(textIn(back.folders, t.folderName, "state/patterns.json")));
    expect(marks.rows[0].marks.map((m) => m.text)).toEqual(["E(3,8)", "kick and hat: kick=E(3,8) / hat=E(5,8)"]);
    expect(back.items.map((i) => JSON.parse(i.text).kind).sort()).toEqual(["clip", "pattern", "pattern"]);
  });

  it("a take folder the Finder compressed (deflated, __MACOSX, no library item)", async () => {
    const entries = await readZip(new Uint8Array(readFileSync(join(samples, "zips/finder-twirl-take.zip"))));
    expect(entries.some((e) => e.name.includes("__MACOSX"))).toBe(false);
    const back = takesInZip(entries);
    const [t] = takesFrom(back.items);
    expect(t).toMatchObject({ source: "mtilt", piece: "twirl", folderName: "2026-12-13 18-30-00 Two rings", title: "Twirl, Two rings" });
    const names = namesOf(back.folders);
    expect(takeFiles(t, names)).toMatchObject({ midi: "take.mid", addons: ["lanes/cushion.json"] });
    expect(addonSounds(textIn(back.folders, t.folderName, "lanes/cushion.json"), names.get(t.folderName)).map((s) => s.file)).toEqual(["cushion-wet.wav", "cushion-dry.wav"]);
    expect(back.folders.get(t.folderName).get("take.mid")).toEqual(new Uint8Array(readFileSync(join(samples, "Takes/Twirl", t.folderName, "take.mid"))));
  });

  it("reads deflated entries, data descriptors and UTF-8 names; checks each CRC", async () => {
    const raw = enc.encode("Ré ".repeat(200)), packed = deflateRawSync(raw), name = enc.encode("Takes/Twirl/é/take.json");
    const local = new DataView(new ArrayBuffer(30)), cd = new DataView(new ArrayBuffer(46)), end = new DataView(new ArrayBuffer(22));
    local.setUint32(0, 0x04034b50, true); local.setUint16(6, 8, true); local.setUint16(8, 8, true); local.setUint16(26, name.length, true);   // sizes after the data
    const desc = new DataView(new ArrayBuffer(16));
    desc.setUint32(0, 0x08074b50, true); desc.setUint32(4, crc32(raw), true); desc.setUint32(8, packed.length, true); desc.setUint32(12, raw.length, true);
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(8, 8, true); cd.setUint16(10, 8, true); cd.setUint32(16, crc32(raw), true);
    cd.setUint32(20, packed.length, true); cd.setUint32(24, raw.length, true); cd.setUint16(28, name.length, true);
    const bodyLen = 30 + name.length + packed.length + 16;
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true); end.setUint32(12, 46 + name.length, true); end.setUint32(16, bodyLen, true);
    const parts = [local, name, packed, desc, cd, name, end].map((p) => (p instanceof DataView ? new Uint8Array(p.buffer) : new Uint8Array(p)));
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
    const [e] = await readZip(bytes);
    expect(e.name).toBe("Takes/Twirl/é/take.json");
    expect(dec.decode(e.data)).toBe("Ré ".repeat(200));
    // A blob works as well as bytes.
    expect((await readZip(new Blob([bytes])))[0].name).toBe(e.name);
    // One byte changed in the data: refused.
    bytes[30 + name.length + 2] ^= 0xff;
    await expect(readZip(bytes)).rejects.toThrow();
  });

  it("refuses what isn't a zip, with a plain message", async () => {
    await expect(readZip(enc.encode("not a zip at all, just words"))).rejects.toThrow("isn't a zip");
  });

  it("views.json: read back as the player's keys, and nothing else", () => {
    expect(readViews(JSON.stringify({ format: "mtilt-take-views", formatVersion: 1, ...VIEWS, title: "x", evil: "<script>" }))).toEqual(VIEWS);
    expect(readViews("{}")).toBe(null);
    expect(readViews("not json")).toBe(null);
    expect(viewsOf({ views: [] })).toEqual({ views: [] });
  });
});

describe("Unpacking a shared take on a computer (tools/player-kit/unpack-take.mjs)", async () => {
  const { unpackPlan, defaultLibrary } = await import("../../tools/player-kit/unpack-take.mjs");
  const music = "/Users/someone/Music/MTILT", library = "/Users/someone/Library/Application Support/Enkerli/Library";

  it("puts the take in Takes/<Piece>/ and its items in items/, each folder the real path again", async () => {
    const serpe = libraryTakes().find((t) => t.piece === "serpe");
    const plan = unpackPlan(await readZip(await zipOf(share(serpe))), { music, library });
    const dir = `${music}/Takes/Serpe/${serpe.folderName}`;
    expect(plan.write.map((w) => w.path).sort()).toEqual([
      `${dir}/curation.json`, `${dir}/state/patterns.json`, `${dir}/take.json`, `${dir}/take.mid`,
      `${library}/items/serpe-sample-01.json`, `${library}/items/serpe-sample-02.json`, `${library}/items/serpe-sample-03.json`,
    ].sort());
    const item = JSON.parse(dec.decode(plan.write.find((w) => w.path.endsWith("serpe-sample-01.json")).data));
    expect(item.payload.folder).toBe(dir);
    expect(item.facets.localOnly).toBe(true);
    expect(plan.skip).toEqual([]);
  });

  it("a Finder zip of a take folder: the take goes under its piece, with an item made for it", async () => {
    const plan = unpackPlan(await readZip(new Uint8Array(readFileSync(join(samples, "zips/finder-twirl-take.zip")))), { music, library });
    const dir = `${music}/Takes/Twirl/2026-12-13 18-30-00 Two rings`;
    expect(plan.write.map((w) => w.path)).toEqual(expect.arrayContaining([`${dir}/take.json`, `${dir}/lanes/cushion.json`, `${dir}/cushion-wet.wav`, `${library}/items/zip-2026-12-13 18-30-00 Two rings.json`]));
  });

  it("never writes over a take or an item already there", async () => {
    const tw = libraryTakes().find((t) => t.piece === "twirl");
    const dir = `${music}/Takes/Twirl/${tw.folderName}`;
    const plan = unpackPlan(await readZip(await zipOf(share(tw))), { music, library, exists: (p) => p === dir || p.endsWith(`${tw.id}.json`) });
    expect(plan.write).toEqual([]);
    expect(plan.skip.map((s) => s.why)).toEqual(["a take is already there", "the library already has this item"]);
  });

  it("refuses names that climb out of the folders", async () => {
    const bad = [{ name: "Takes/Twirl/../take.json", data: enc.encode(JSON.stringify({ format: "mtilt-take", piece: "../../x", lanes: [] })) }];
    const plan = unpackPlan(bad, { music, library });
    expect(plan.write.every((w) => w.path.startsWith(`${music}/Takes/`) || w.path.startsWith(`${library}/items/`))).toBe(true);
    expect(plan.write.some((w) => w.path.includes(".."))).toBe(false);
  });

  it("knows where the library folder is on each system", () => {
    expect(defaultLibrary("/Users/a", "darwin")).toBe("/Users/a/Library/Application Support/Enkerli/Library");
    expect(defaultLibrary("/home/a", "linux", {})).toBe("/home/a/.local/share/enkerli/library");
  });
});
