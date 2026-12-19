// page/shell.mjs against a pretend shell: answers matched to their questions when several are out at once,
// files decoded whole and read once, a write that refreshes the file list, a shell that never answers.
import { describe, it, expect } from "vitest";
import { createShell, folderDir, b64ToBytes, bytesToB64, TAKE_FORMATS } from "./shell.mjs";

function pretend(answers) {
  const bridge = { posted: [] };
  bridge.post = (s) => {
    const { id, payload } = JSON.parse(s.slice("enkerli ".length));
    bridge.posted.push({ id, payload });
    const a = answers(id, payload);
    if (a) for (const [aid, p, later = 0] of Array.isArray(a[0]) ? a : [a]) setTimeout(() => bridge.receive(aid, p), later);
  };
  return bridge;
}

describe("the Take Player page's shell", () => {
  it("round-trips base64, large and empty", () => {
    const u8 = new Uint8Array(100000).map((_, i) => (i * 7) & 255);
    expect([...b64ToBytes(bytesToB64(u8))]).toEqual([...u8]);
    expect(b64ToBytes(bytesToB64(new Uint8Array(0))).length).toBe(0);
  });

  it("asks for take items only, and loads each one", async () => {
    const bridge = pretend((id, p) => id === "enkerliLibraryList" ? ["enkerliLibrary", { dir: "/lib", items: [{ file: "a.json" }, { file: "b.json" }] }]
      : id === "enkerliLibraryLoad" ? ["enkerliLibraryItem", p.file === "a.json" ? { file: "a.json", text: "{\"id\":\"a\"}" } : { file: "b.json", error: "gone" }] : null);
    const got = await createShell(bridge).libraryTakes();
    expect(bridge.posted[0].payload.formats).toEqual(TAKE_FORMATS);
    expect(got.dir).toBe("/lib");
    expect(got.items).toEqual([{ name: "a.json", text: "{\"id\":\"a\"}" }]);
    expect(got.now.size).toBe(0);   // no change records named either
  });

  it("matches answers that come back out of order", async () => {
    const enc = (s) => Buffer.from(s).toString("base64");
    // The first question is answered last.
    const bridge = pretend((id, p) => id === "enkerliTakeRead" ? ["enkerliTakeFile", { path: p.path, file: p.file, b64: enc(p.file) }, p.file === "take.json" ? 30 : 0] : null);
    const sh = createShell(bridge);
    const [a, b] = await Promise.all([sh.read("/t", "take.json"), sh.read("/t", "take.mid")]);
    expect(new TextDecoder().decode(a)).toBe("take.json");
    expect(new TextDecoder().decode(b)).toBe("take.mid");
  });

  it("turns a refused read into an error, and gives up on a shell that never answers", async () => {
    const sh = createShell(pretend((id, p) => id === "enkerliTakeRead" ? ["enkerliTakeFile", { path: p.path, file: p.file, error: "outside the takes folders" }] : null), { timeoutMs: 50 });
    await expect(sh.read("/etc", "passwd")).rejects.toThrow("outside the takes folders");
    await expect(sh.takeFolders()).rejects.toThrow("no answer to enkerliTakesList");
  });

  it("gives the library panel a takes folder: names by folder, files read once, a write that adds curation.json", async () => {
    let reads = 0;
    const bridge = pretend((id, p) => id === "enkerliTakeRead" ? (reads++, ["enkerliTakeFile", { path: p.path, file: p.file, b64: "AAEC" }])
      : id === "enkerliTakeWrite" ? ["enkerliTakeWritten", { path: p.path, file: p.file, ok: p.path === "/T/Twirl/x" }] : null);
    const sh = createShell(bridge);
    const dir = folderDir(sh, { folders: [
      { path: "/T/Twirl/x", name: "x", files: ["take.json", "out.wav"] },
      { path: "/Other/x", name: "x", files: ["take.json"] },   // the same name again: the first stands
      { path: "/T/Serpe/y", name: "y", files: ["take.mid"] },
    ] });
    expect([...dir.names.keys()]).toEqual(["x", "y"]);
    expect(dir.pathOf("x")).toBe("/T/Twirl/x");
    const f = await dir.file("x", "out.wav");
    expect(f.type).toBe("audio/wav");
    expect([...new Uint8Array(await f.arrayBuffer())]).toEqual([0, 1, 2]);
    await dir.file("x", "out.wav");
    expect(reads).toBe(1);
    expect(await dir.write("x", "curation.json", "{}")).toBe(true);
    expect(dir.names.get("x")).toContain("curation.json");
    expect(await dir.write("y", "curation.json", "{}")).toBe(false);
    expect(dir.names.get("y")).not.toContain("curation.json");
  });

  it("hands over a file the musicker opened", async () => {
    const bridge = pretend((id) => id === "enkerliOpenFile" ? ["fileOpened", { name: "Two rings.mtilt-take.zip", b64: "UEsFBg==" }] : null);
    const got = await createShell(bridge).openFile("*.zip");
    expect(bridge.posted[0].payload.patterns).toBe("*.zip");
    expect(got.name).toBe("Two rings.mtilt-take.zip");
    expect([...got.bytes]).toEqual([0x50, 0x4b, 5, 6]);
  });

  it("carries what change records say of each take, without the tags the piece saved it with", async () => {
    const bridge = pretend((id, p) => id === "enkerliLibraryList"
      ? ["enkerliLibrary", { dir: "/lib", items: [{ file: "a.json", id: "a", rating: 4, tags: ["take", "warm"], changedAt: "2026-12-19T13:00:00.000Z" }] }]
      : id === "enkerliLibraryLoad" ? ["enkerliLibraryItem", { file: p.file, text: "{\"id\":\"a\",\"tags\":[\"take\"]}" }] : null);
    const got = await createShell(bridge).libraryTakes();
    expect(got.now.get("a")).toEqual({ rating: 4, tags: ["warm"], changedAt: "2026-12-19T13:00:00.000Z" });
  });

  it("lists the library or its trash, writes a change, and empties the trash", async () => {
    const bridge = pretend((id, p) => id === "enkerliLibraryList" ? ["enkerliLibrary", { dir: "/lib", items: p && p.trash ? [{ id: "t" }] : [{ id: "a" }, { id: "b" }] }]
      : id === "enkerliLibraryChange" ? [["enkerliLibraryChanged", { ok: true, items: ["other"] }], ["enkerliLibraryChanged", { ok: true, items: p.items }, 5]]
      : id === "enkerliLibraryEmptyTrash" ? ["enkerliLibraryEmptied", { ok: true, items: 1 }] : null);
    const shell = createShell(bridge);
    expect((await shell.libraryItems()).items.map((i) => i.id)).toEqual(["a", "b"]);
    expect((await shell.libraryItems({ trash: true })).items.map((i) => i.id)).toEqual(["t"]);
    expect(await shell.change({ items: ["a", "b"], trash: true })).toEqual({ ok: true, items: ["a", "b"] });   // its own answer, not another change's
    expect(bridge.posted.find((m) => m.id === "enkerliLibraryChange").payload).toEqual({ items: ["a", "b"], trash: true });
    expect((await shell.emptyTrash(["t"])).items).toBe(1);
    expect(bridge.posted.at(-1).payload).toEqual({ items: ["t"], app: "take-player" });
  });
});
