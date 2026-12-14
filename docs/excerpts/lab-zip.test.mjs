// @vitest-environment happy-dom
// The lab page with takes as .zip files (LIBRARY_SPEC §8.3): open one a piece's Keep made and play it; share a
// take from its folder, with its rating, tags and views; open that zip on a fresh visit and get it all back.
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readZip } from "./zip-read.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const body = readFileSync(here("./lab.html"), "utf8").match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, "");
const player = readFileSync(here("./player.js"), "utf8");
const playerZip = new Function(`${player.slice(player.indexOf("  const CRC = "), player.indexOf("  function save("))}; return zip;`)();

const file = (path, data, type = "") => {
  const f = new File([data], path.split("/").pop(), { type });
  Object.defineProperty(f, "webkitRelativePath", { value: path });
  return f;
};
const pick = (input, files) => {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
};
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
function walk(dir, base) {
  return readdirSync(dir).flatMap((n) => statSync(join(dir, n)).isDirectory() ? walk(join(dir, n), `${base}/${n}`) : [file(`${base}/${n}`, readFileSync(join(dir, n)))]);
}

describe("the lab page with takes as .zip files", () => {
  const mount = vi.fn(() => ({ exportData: () => ({ views: ["tubs", "spectrogram"], tubsStep: "8", hear: "main", title: "x" }) }));
  const made = [];
  beforeAll(async () => {
    document.body.innerHTML = body;
    globalThis.VanePlayer = { mount, zip: playerZip };
    // jsdom's Blob has no text() or arrayBuffer(); browsers do.
    const read = (b, how) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r[how](b); });
    if (!Blob.prototype.text) Blob.prototype.text = function () { return read(this, "readAsText"); };
    if (!Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer = function () { return read(this, "readAsArrayBuffer"); };
    URL.createObjectURL = vi.fn((b) => { made.push(b); return `blob:${made.length}`; });
    URL.revokeObjectURL = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
    delete window.showDirectoryPicker;
    await import("./lab-library.mjs");
  });
  const $ = (id) => document.getElementById(id);
  const rows = () => [...$("lib-list").querySelectorAll("button")];
  const last = () => mount.mock.calls.at(-1)[1];

  it("opens a zip Serpe's Keep made, lists its take and plays it as drums, patterns marked", async () => {
    pick($("zip-input"), [new File([readFileSync(here("./samples/zips/serpe-keep.zip"))], "Serpe Take 1.zip", { type: "application/zip" })]);
    await settle();
    expect(rows().map((b) => b.querySelector("b").textContent)).toEqual(["Serpe, Take 1"]);
    expect(mount).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ title: "Serpe, Take 1", drums: true, appName: "Serpe" });
    expect(last().marks.rows[0].marks.map((m) => m.text)).toEqual(["E(3,8)", "kick and hat: kick=E(3,8) / hat=E(5,8)"]);
    expect($("share-row").hidden).toBe(false);
    expect($("share-zip").disabled).toBe(false);   // a take from a zip can be shared on
  });

  it("opens a take folder the Finder compressed, with Cushion's sounds", async () => {
    pick($("zip-input"), [new File([readFileSync(here("./samples/zips/finder-twirl-take.zip"))], "Two rings.zip")]);
    await settle();
    rows().find((b) => b.textContent.includes("Two rings")).click();
    await settle();
    expect(last().title).toBe("Twirl, Two rings");
    expect(last().sounds.map((s) => s.role)).toEqual(["wet", "input"]);
  });

  it("shares a take from the takes folder, with its rating, tags and views, and gets it all back from the zip", async () => {
    pick($("lib-input"), [file("Library/items/twirl-two-rings.json", readFileSync(here("./samples/Library/items/twirl-two-rings.json")))]);
    await settle();
    pick($("takes-input"), walk(here("./samples/Takes/Twirl"), "Twirl"));
    await settle();
    rows().find((b) => b.textContent.includes("Two rings")).click();
    await settle();
    document.querySelector("#cur-stars input[value='5']").click();
    $("cur-tag").value = "shimmer, keep";
    $("cur-tag").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(last().share).toBeTruthy();   // the player offers it under Details too
    made.length = 0;
    $("share-zip").click();   // the sample take is private (localOnly): the first press asks
    await settle();
    expect($("share-out").textContent).toMatch(/marked private/);
    expect(made.some((b) => b && b.type === "application/zip")).toBe(false);
    $("share-zip").click();
    await settle(150);
    expect($("share-out").textContent).toMatch(/^Twirl, Two rings\.mtilt-take\.zip, /);
    const zipBlob = made.find((b) => b && b.type === "application/zip");
    const entries = await readZip(zipBlob);
    const names = entries.map((e) => e.name);
    const dir = "Takes/Twirl/2026-12-13 18-30-00 Two rings";
    expect(names).toEqual(expect.arrayContaining([`${dir}/take.json`, `${dir}/take.mid`, `${dir}/lanes/cushion.json`, `${dir}/cushion-wet.wav`, `${dir}/cushion-dry.wav`, `${dir}/curation.json`, "views.json"]));
    const text = (n) => new TextDecoder().decode(entries.find((e) => e.name === n).data);
    const itemName = names.find((n) => n.startsWith("Library/items/"));
    expect(itemName).toBe(`Library/items/${JSON.parse(readFileSync(here("./samples/Library/items/twirl-two-rings.json"), "utf8")).id}.json`);
    expect(JSON.parse(text(itemName)).payload.folder).toBe(dir);
    expect(JSON.parse(text(`${dir}/curation.json`))).toMatchObject({ rating: 5, tags: ["shimmer", "keep"] });
    expect(JSON.parse(text("views.json"))).toEqual({ format: "mtilt-take-views", formatVersion: 1, views: ["tubs", "spectrogram"], tubsStep: "8", hear: "main" });
    for (const e of entries.filter((x) => x.name.endsWith(".json"))) expect(new TextDecoder().decode(e.data)).not.toMatch(/\/Users\/|\$HOME|~\//);

    // A fresh visit (another browser): only the zip. The take, its rating, its tags and its views come back.
    vi.resetModules();
    localStorage.clear();
    document.body.innerHTML = body;
    mount.mockClear();
    await import("./lab-library.mjs");
    pick($("zip-input"), [new File([zipBlob], "Twirl, Two rings.mtilt-take.zip")]);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toMatch(/★★★★★/);
    expect(rows()[0].textContent).toMatch(/#shimmer #keep/);
    expect(last()).toMatchObject({ title: "Twirl, Two rings", views: ["tubs", "spectrogram"], tubsStep: "8", hear: "main" });
    expect(last().sounds.map((s) => s.role)).toEqual(["wet", "input"]);
  });

  it("says so when a file isn't a zip", async () => {
    pick($("zip-input"), [new File(["hello"], "notes.zip")]);
    await settle();
    expect($("lib-status").textContent).toMatch(/^Couldn't open notes\.zip: it isn't a zip file\./);
  });
});
