// The lab page's "Your takes in the suite library": open the library folder, list its takes, search them,
// and play one in the player. The pure part (reading items, searching, matching folders) is in
// take-library.mjs, with its tests; this file is the browser work.
//
// Two folders are involved, because Vane keeps a take's files where it always has (Music/Vane/Takes) and
// only announces the take in the library:
//  - the library folder, opened with a folder input. Chromium's folder picker refuses anything under
//    ~/Library on macOS and %APPDATA% on Windows (it calls them system folders), which is where the
//    library lives, so the plain input is the one way in that works in every desktop browser;
//  - Vane's takes folder, asked for only when a Vane take is chosen. With the folder picker (Chromium) it
//    is remembered for next time, so it is asked for once; elsewhere, through the same plain input.
// GloriArp's takes carry their MIDI file inside the item, so they need nothing more. Takes in the suite's own
// format (mtilt-take, from Twirl, DrawnQurve, RND Companion and the pieces after them) work like Vane's:
// their files are in Music/MTILT/Takes/<Piece>/<take>, and the takes folder opened can be MTILT/Takes, a
// piece's folder in it, or one take's folder.
import { takesFrom, searchTakes, describeTake, takeFiles, smfBytes, pieceName, flowMarks, addonSounds } from "./take-library.mjs";

const $ = (id) => document.getElementById(id);
const playerRoot = $("player");
let takes = [], shown = [], current = null;
let takesDir = null;   // { names: Map<folder, string[]>, file(folder, name): Promise<File> }
const urls = [];

// ── The library folder ──
$("lib-open").addEventListener("click", () => $("lib-input").click());
$("lib-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  // The items are .json files in items/, or right in the folder picked (if that was items/ itself).
  const items = files.filter((f) => /\.json$/i.test(f.name) && !f.name.startsWith(".") && parentOf(f, 1) !== null)
    .filter((f) => { const p = segments(f); return p.length === 2 || p[p.length - 2] === "items"; });
  const read = await Promise.all(items.map(async (f) => ({ name: f.name, text: await f.text() })));
  takes = takesFrom(read);
  $("lib-search-wrap").hidden = $("lib-list").hidden = !takes.length;
  status(takes.length
    ? `${count(takes.length, "take")} in ${segments(files[0])[0] || "the folder"}.`
    : files.length ? "No takes in this folder yet. Is it the library folder (the one with items inside)?" : "");
  render();
});
$("lib-q").addEventListener("input", render);

function render() {
  shown = searchTakes(takes, $("lib-q").value);
  const list = $("lib-list");
  list.replaceChildren(...shown.map((t, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.i = i;
    if (t === current) b.setAttribute("aria-current", "true");
    const date = t.savedAt ? new Date(t.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
    b.append(el("b", t.title), el("span", [describeTake(t), date].filter(Boolean).join(" · ")));
    b.addEventListener("click", () => choose(t));
    const li = document.createElement("li"); li.append(b); return li;
  }));
  if (takes.length && $("lib-q").value) status(shown.length ? `${count(shown.length, "take")} found.` : "No take matches.");
}

// Arrow keys move through the list; Home and End go to its ends.
$("lib-list").addEventListener("keydown", (e) => {
  const bs = [...$("lib-list").querySelectorAll("button")], i = bs.indexOf(document.activeElement);
  if (i < 0) return;
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: bs.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  bs[Math.max(0, Math.min(bs.length - 1, to))].focus();
});

// ── Playing a take ──
async function choose(t) {
  current = t;
  render();
  $("takes-need").hidden = true;
  if (t.source === "gloriarp") {
    let bytes;
    try { bytes = smfBytes(t.smf); } catch (err) { status(`Couldn't play "${t.title}": ${err.message}.`); return; }
    mount(t, new Blob([bytes], { type: "audio/midi" }), null);
    return;
  }
  const where = takesDir && takeFiles(t, takesDir.names);
  if (!where) { askForTakes(t); return; }
  if (!where.midi) { status(`"${t.title}" holds no MIDI, and the player needs it for now. Its sound will play here in a later version.`); return; }
  const get = (name) => (name ? takesDir.file(t.folderName, name) : null);
  mount(t, await get(where.midi), await get(where.audio), await get(where.screen), await gestures(t, await get(where.gesture)), await addons(t, where.addons));
}

// The sounds other pieces added to the take (Cushion's wet sound and the dry sound it heard), with their
// files. An unreadable lanes file is left out, and the rest still plays.
async function addons(t, files) {
  const names = takesDir.names.get(t.folderName) || [], out = [];
  for (const f of files || []) {
    try {
      for (const x of addonSounds(await (await takesDir.file(t.folderName, f)).text(), names)) out.push({ ...x, blob: await takesDir.file(t.folderName, x.file) });
    } catch { /* skip that piece's lanes */ }
  }
  return out;
}

// A take's gesture lane (Twirl's flow.json, what changed on the sheet) as marks for the player, named
// as the take names the lane. Unreadable: no lane, and the rest still plays.
async function gestures(t, file) {
  if (!file) return null;
  try {
    const m = flowMarks(JSON.parse(await file.text()));
    if (!m) return null;
    const lane = t.lanes.find((l) => l.kind === "gesture");
    return { name: (m.rows.length > 1 && lane && lane.name) || m.rows[0].name, ...m };
  } catch { return null; }
}

function mount(t, midi, audio, screen = null, marks = null, sounds = []) {
  urls.splice(0).forEach(URL.revokeObjectURL);
  const u = (f) => { if (!f) return null; const x = URL.createObjectURL(f); urls.push(x); return x; };
  VanePlayer.mount(playerRoot, {
    title: t.title, sound: t.sound || undefined, seconds: t.seconds || undefined,
    midi: u(midi), audio: u(audio), audioType: audio?.type || (audio ? "audio/wav" : undefined), screen: u(screen) || undefined, marks: marks || undefined,
    sounds: sounds.length ? sounds.map((x) => ({ name: x.name, audio: u(x.blob), audioType: x.blob.type || "audio/wav", start: x.start || undefined, role: x.role || undefined })) : undefined,
    appName: t.source === "vane" ? "Vane" : t.source === "mtilt" ? pieceName(t.piece) || undefined : undefined,
    headingLevel: 2, indexHref: "./", suiteHref: "../",
  });
  const also = sounds.length ? `, with ${sounds.map((x) => x.name).join(" and ")} (pick what you hear beside each sound)` : "";
  status(`Playing "${t.title}"${audio ? "" : t.source === "vane" ? " (its folder has no take.wav, so the sketch synth plays it)" : " through the sketch synth"}${also}.`);
  playerRoot.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Vane's takes folder ──
function askForTakes(t) {
  const piece = pieceName(t.piece);
  $("takes-why").textContent = takesDir
    ? `"${t.title}" isn't in the takes folder you opened (it was kept in a folder named "${t.folderName}"). Open the folder that holds it.`
    : t.source === "mtilt"
      ? `${piece || "The piece"} keeps the files of "${t.title}" in a takes folder (on a computer, Music/MTILT/Takes${piece ? "/" + piece : ""}). Open MTILT/Takes once to play takes from every piece.`
      : `Vane keeps the sound of "${t.title}" in its takes folder (on a computer, Music/Vane/Takes). Open that folder once to play Vane takes.`;
  $("takes-need").hidden = false;
  $("takes-open").focus();
}

const canPick = typeof window.showDirectoryPicker === "function";
$("takes-open").addEventListener("click", async () => {
  if (!canPick) { $("takes-input").click(); return; }
  try {
    const h = await window.showDirectoryPicker({ id: "vane-takes", startIn: "music", mode: "read" });
    await useHandle(h);
    remember(h);
  } catch (err) { if (err.name !== "AbortError") status(`Couldn't open that folder: ${err.message}`); }
});
$("takes-input").addEventListener("change", (e) => {
  const byFolder = new Map();
  for (const f of e.target.files) {
    const inLanes = parentOf(f, 1) === "lanes" && parentOf(f, 2) !== null;   // a take's lanes/ folder: its files are the take's
    const folder = parentOf(f, inLanes ? 2 : 1), name = inLanes ? `lanes/${f.name}` : f.name;
    if (folder === null) continue;
    if (!byFolder.has(folder)) byFolder.set(folder, new Map());
    byFolder.get(folder).set(name, f);
  }
  takesDir = { names: new Map([...byFolder].map(([k, v]) => [k, [...v.keys()]])), file: async (d, n) => byFolder.get(d).get(n) };
  if (current) choose(current);
});
$("takes-reopen").addEventListener("click", async () => {
  const h = await recall();
  if (!h) return;
  try {
    if ((await h.requestPermission({ mode: "read" })) !== "granted") return;
    await useHandle(h);
  } catch (err) { status(`Couldn't open the takes folder from last time: ${err.message}`); }
});

// A folder handle: one take's own folder, a takes folder (its subfolders are takes), or a folder of those
// (MTILT/Takes holds a folder per piece, and MTILT holds Takes). A take's folder is one with take.mid or
// take.json in it; the search goes three folders down at most. Its lanes/ folder, where other pieces add
// their sound, is read too: its files are named "lanes/<name>".
async function useHandle(h) {
  const dirs = new Map(), names = new Map();
  const visit = async (d, depth) => {
    const files = [], subs = [];
    for await (const entry of d.values()) (entry.kind === "directory" ? subs : files).push(entry.name);
    if (files.includes("take.mid") || files.includes("take.json")) {
      if (subs.includes("lanes")) for await (const entry of (await d.getDirectoryHandle("lanes")).values()) if (entry.kind === "file") files.push(`lanes/${entry.name}`);
      dirs.set(d.name, d); names.set(d.name, files); return;
    }
    if (depth < 3) for (const name of subs) await visit(await d.getDirectoryHandle(name), depth + 1);
  };
  await visit(h, 0);
  const fileIn = async (d, n) => { const [sub, leaf] = n.includes("/") ? n.split("/") : [null, n]; return (await (sub ? await d.getDirectoryHandle(sub) : d).getFileHandle(leaf)).getFile(); };
  takesDir = { names, file: async (d, n) => fileIn(dirs.get(d), n) };
  if (current) choose(current);
}

// The takes folder is remembered between visits (Chromium keeps folder handles in IndexedDB); the
// browser still asks once per visit whether the page may read it.
const DB = "enkerli-take-player", STORE = "folders";
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function remember(h) {
  try { const d = await db(); d.transaction(STORE, "readwrite").objectStore(STORE).put(h, "takes"); } catch { /* private window: not remembered */ }
}
async function recall() {
  try {
    const d = await db();
    return await new Promise((ok) => { const r = d.transaction(STORE).objectStore(STORE).get("takes"); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); });
  } catch { return null; }
}
if (canPick) recall().then((h) => { if (h) { $("takes-reopen").hidden = false; $("takes-reopen").textContent = `Use the takes folder from last time (${h.name})`; } });

// ── Small helpers ──
function segments(f) { return (f.webkitRelativePath || f.name).split("/").filter(Boolean); }
function parentOf(f, up) { const p = segments(f); return p.length > up ? p[p.length - 1 - up] : null; }
function el(tag, text) { const e = document.createElement(tag); e.textContent = text; return e; }
function count(n, what) { return `${n} ${what}${n === 1 ? "" : "s"}`; }
function status(text) { $("lib-status").textContent = text; }
