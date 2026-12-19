// The Take Player page's side of its shell (LIBRARY_SPEC §7 and §8.4): asking, and matching each answer to
// its question. The shell answers by calling window.__ENKERLI__.receive(id, payload); several questions of the
// same kind can be out at once (one file read per lane), so an answer is matched by what it names (a file,
// a folder and a file), not by order.
//
// Kept free of the DOM so it can be tested in Node with a pretend shell (shell.test.mjs).

/** The library item formats that are takes, as take-library.mjs's takesFrom reads them. */
export const TAKE_FORMATS = ["mtilt-take", "vane-take", "learner-take"];

export function b64ToBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

const TYPES = { wav: "audio/wav", mid: "audio/midi", mp4: "video/mp4", json: "application/json" };
const typeOf = (n) => TYPES[(n.match(/\.(\w+)$/) || [])[1]?.toLowerCase()] || "";

/**
 * bridge: window.__ENKERLI__ ({ post(string) }); receive is set here. Returns the questions the page asks.
 * `timeoutMs`: how long to wait for an answer before giving up (a shell that doesn't know the message).
 */
export function createShell(bridge, { timeoutMs = 20000 } = {}) {
  const waiting = [];   // { id, match(payload), ok, no, timer }
  const listeners = new Map();
  bridge.receive = (id, payload) => {
    const i = waiting.findIndex((w) => w.id === id && w.match(payload || {}));
    if (i >= 0) { const [w] = waiting.splice(i, 1); clearTimeout(w.timer); w.ok(payload || {}); }
    for (const fn of listeners.get(id) || []) fn(payload || {});
  };
  const send = (id, payload = null) => bridge.post?.("enkerli " + JSON.stringify({ id, payload }));
  const ask = (id, payload, answer, match = () => true) => new Promise((ok, no) => {
    const w = { id: answer, match, ok, no };
    w.timer = setTimeout(() => { const i = waiting.indexOf(w); if (i >= 0) waiting.splice(i, 1); no(new Error(`no answer to ${id}`)); }, timeoutMs);
    waiting.push(w);
    send(id, payload);
  });
  const on = (id, fn) => { if (!listeners.has(id)) listeners.set(id, []); listeners.get(id).push(fn); };

  return {
    send, on,
    /**
     * The library's takes as [{ name, text }], the shape the library panel reads, and `now`: what change
     * records say of each (LIBRARY_SPEC §11), by id: { rating, tags, changedAt }, for takes that have any
     * (tags: the ones the musicker added, not those the piece saved the item with).
     * Takes in the trash aren't listed (the shell leaves them out).
     */
    async libraryTakes() {
      const list = await ask("enkerliLibraryList", { formats: TAKE_FORMATS }, "enkerliLibrary");
      const out = [], now = new Map();
      for (const it of list.items || []) {
        const got = await ask("enkerliLibraryLoad", { file: it.file }, "enkerliLibraryItem", (p) => p.file === it.file);
        if (typeof got.text === "string") out.push({ name: it.file, text: got.text });
        // The tags the piece gave when it saved ("take", its name) are the item's own, not the musicker's words:
        // the rating panel shows only what the musicker added.
        let own = [];
        try { own = (JSON.parse(got.text || "{}").tags || []).map((t) => String(t).toLowerCase()); } catch { /* unreadable: no own tags */ }
        if (it.id && it.changedAt) now.set(it.id, { rating: it.rating || 0, tags: (it.tags || []).filter((t) => !own.includes(String(t).toLowerCase())), changedAt: it.changedAt });
      }
      return { dir: list.dir || "", items: out, now };
    },
    /** Every item in the library as it is now (summaries, no payloads), or every item in its trash. */
    async libraryItems({ trash = false } = {}) {
      const list = await ask("enkerliLibraryList", trash ? { trash: true } : {}, "enkerliLibrary");
      return { dir: list.dir || "", items: list.items || [] };
    },
    /** One change record for the items named (enkerliLibraryChange); resolves with the shell's answer, { ok, error? }. */
    change: (payload) => ask("enkerliLibraryChange", payload, "enkerliLibraryChanged",
      (p) => JSON.stringify(p.items || []) === JSON.stringify(payload.items || [])),
    /** Empties the trash: all of it, or the items named. Ask the musicker first. */
    emptyTrash: (items = []) => ask("enkerliLibraryEmptyTrash", { items, app: "take-player" }, "enkerliLibraryEmptied"),
    takeFolders: () => ask("enkerliTakesList", {}, "enkerliTakes"),
    async read(path, file) {
      const got = await ask("enkerliTakeRead", { path, file }, "enkerliTakeFile", (p) => p.path === path && p.file === file);
      if (typeof got.b64 !== "string") throw new Error(got.error || "unreadable");
      return b64ToBytes(got.b64);
    },
    async write(path, file, text) {
      const got = await ask("enkerliTakeWrite", { path, file, text }, "enkerliTakeWritten", (p) => p.path === path && p.file === file);
      return !!got.ok;
    },
    /** Adds a sound to a take's folder (§8.4); resolves with the file name used. */
    async addSound(path, name, bytes, laneName = "") {
      const got = await ask("enkerliTakeAddSound", { path, name, b64: bytesToB64(bytes), laneName }, "enkerliTakeSoundAdded", (p) => p.path === path);
      if (!got.ok) throw new Error(got.error || "not added");
      return got.file;
    },
    saveFile: (name, bytes) => send("enkerliSaveFile", { name, b64: bytesToB64(bytes) }),
    /** The open dialog; resolves with { name, bytes }, or never, when the musicker cancels (no answer comes). */
    openFile: (patterns) => new Promise((ok) => {
      const once = (p) => { const l = listeners.get("fileOpened"); l.splice(l.indexOf(once), 1); ok({ name: p.name || "take.zip", bytes: b64ToBytes(p.b64 || "") }); };
      on("fileOpened", once);
      send("enkerliOpenFile", { patterns });
    }),
  };
}

/**
 * The take folders as the library panel's takes folder: { names: Map<folder name, files>, file(folder, name),
 * write(folder, name, text) }. Folders are keyed by their own name, as the panel matches them to items; two
 * folders of one name (the same take under two roots) keep the first found. Files are read once and kept.
 */
export function folderDir(shell, listing) {
  const paths = new Map(), names = new Map(), cache = new Map();
  for (const f of listing.folders || []) {
    if (paths.has(f.name)) continue;
    paths.set(f.name, f.path);
    names.set(f.name, [...f.files]);
  }
  return {
    names,
    pathOf: (folder) => paths.get(folder),
    async file(folder, name) {
      const key = folder + "\n" + name;
      if (!cache.has(key)) cache.set(key, shell.read(paths.get(folder), name).catch((e) => { cache.delete(key); throw e; }));
      return new Blob([await cache.get(key)], { type: typeOf(name) });
    },
    async write(folder, name, text) {
      const ok = await shell.write(paths.get(folder), name, text);
      if (ok) {
        cache.delete(folder + "\n" + name);
        names.set(folder, [...new Set([...names.get(folder), name])]);
      }
      return ok;
    },
  };
}
