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
import {
  takesFrom, searchTakes, describeTake, takeFiles, smfBytes, pieceName, flowMarks, addonSounds, patternMarks,
  takeKey, splitTags, curation, newerCuration, readCuration, curationText, filterTakes, tagCounts, stars,
} from "./take-library.mjs";

const $ = (id) => document.getElementById(id);
const playerRoot = $("player");
let takes = [], shown = [], current = null;
let takesDir = null;   // { names: Map<folder, string[]>, file(folder, name): Promise<File>, write?(folder, name, text): Promise<boolean> }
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

// ── Rating and tagging (LIBRARY_SPEC §8.2) ──
// Kept in this browser, by the take's library item; and with the take, in its folder as curation.json, when
// the takes folder was opened with the folder picker and the browser lets the page write there. The newer
// copy wins, so a rating given on another computer comes back with the takes folder.
const STORE_KEY = "take-player.curation.v1";
const store = (() => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; } })();
const saveStore = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* private window: this visit only */ } };
const fromFolders = new Map();   // take folder name → its curation.json, read when the takes folder opens
const curOf = (t) => newerCuration(store[takeKey(t)] || null, t.folderName ? fromFolders.get(t.folderName) || null : null) || curation(null);
const filters = { minRating: 0, tags: [], sort: "newest" };
$("lib-min").addEventListener("change", (e) => { filters.minRating = +e.target.value; render(); });
$("lib-sort").addEventListener("change", (e) => { filters.sort = e.target.value; render(); });

async function setCuration(t, change) {
  const c = { ...curOf(t), ...change, updatedAt: new Date().toISOString() };
  store[takeKey(t)] = curation(c); saveStore();
  render(); showCuration();
  if (!t.folderName || !takesDir?.write || !takesDir.names.has(t.folderName)) return;
  try {
    if (await takesDir.write(t.folderName, "curation.json", curationText(c))) fromFolders.set(t.folderName, curation(c));
    else $("cur-where").textContent = "Kept in this browser: the browser didn't let the page write in the take's folder.";
  } catch (err) { $("cur-where").textContent = `Kept in this browser; couldn't write it in the take's folder: ${err.message}`; }
}

// The rating as five stars (a radio group, so arrow keys move through them), and the tags with a way to remove each.
for (let r = 1; r <= 5; r++) {
  const id = `cur-star-${r}`, input = document.createElement("input"), label = document.createElement("label");
  Object.assign(input, { type: "radio", name: "cur-rating", value: String(r), id });
  input.addEventListener("change", () => current && setCuration(current, { rating: r }));
  label.htmlFor = id; label.textContent = "★"; label.setAttribute("aria-label", r === 1 ? "1 star" : `${r} stars`);
  $("cur-stars").append(input, label);
}
$("cur-clear").addEventListener("click", () => current && setCuration(current, { rating: 0 }));
$("cur-tag").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !current) return;
  e.preventDefault();
  const add = splitTags(e.target.value);
  if (!add.length) return;
  e.target.value = "";
  setCuration(current, { tags: [...curOf(current).tags, ...add] });
});

function showCuration() {
  const t = current, box = $("cur");
  box.hidden = !t;
  if (!t) return;
  const c = curOf(t);
  $("cur-h").textContent = `Rate and tag "${t.title}"`;
  for (const input of $("cur-stars").querySelectorAll("input")) {
    input.checked = +input.value === c.rating;
    input.nextElementSibling.classList.toggle("lit", +input.value <= c.rating);
  }
  $("cur-clear").disabled = !c.rating;
  $("cur-tags").replaceChildren(...c.tags.map((tag) => {
    const li = document.createElement("li"), x = document.createElement("button");
    x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", `Remove the tag ${tag}`);
    x.addEventListener("click", () => setCuration(t, { tags: curOf(t).tags.filter((y) => y !== tag) }));
    li.append(tag, x); return li;
  }));
  const folder = t.folderName && takesDir?.names.has(t.folderName);
  $("cur-where").textContent = !t.folderName ? "Kept in this browser (this take has no folder of its own)."
    : folder && takesDir.write ? "Kept in this browser, and with the take, in its folder (curation.json)."
    : "Kept in this browser. Open the takes folder with the button the page offers (in Chromium) to keep them with the take too.";
}

// The tags to show only some takes by: every tag on the takes, most used first.
function renderTagFilter() {
  const all = tagCounts(takes, curOf), box = $("lib-tags");
  filters.tags = filters.tags.filter((x) => all.some((a) => a.tag.toLowerCase() === x.toLowerCase()));
  box.hidden = !all.length;
  box.replaceChildren(...all.map(({ tag, count: n }) => {
    const b = document.createElement("button"), on = filters.tags.some((x) => x.toLowerCase() === tag.toLowerCase());
    b.type = "button"; b.className = "lab-chip"; b.textContent = `${tag} (${n})`; b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", () => { filters.tags = on ? filters.tags.filter((x) => x.toLowerCase() !== tag.toLowerCase()) : [...filters.tags, tag]; render(); });
    return b;
  }));
}

function render() {
  renderTagFilter();
  $("lib-filters").hidden = !takes.length;
  shown = filterTakes(searchTakes(takes, $("lib-q").value, (t) => curOf(t).tags), filters, curOf);
  const list = $("lib-list");
  list.replaceChildren(...shown.map((t, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.i = i;
    if (t === current) b.setAttribute("aria-current", "true");
    const date = t.savedAt ? new Date(t.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
    const c = curOf(t);
    b.append(el("b", t.title), el("span", [describeTake(t), date].filter(Boolean).join(" · ")));
    if (c.rating || c.tags.length) {
      const line = el("span", ""); line.className = "lab-tagline";
      if (c.rating) { const st = el("span", stars(c.rating)); st.className = "lab-stars"; st.setAttribute("aria-label", c.rating === 1 ? "1 star" : `${c.rating} stars`); line.append(st); }
      if (c.tags.length) line.append((c.rating ? " " : "") + c.tags.map((x) => "#" + x).join(" "));
      b.append(line);
    }
    b.addEventListener("click", () => choose(t));
    const li = document.createElement("li"); li.append(b); return li;
  }));
  const narrowed = $("lib-q").value || filters.minRating || filters.tags.length;
  if (takes.length && narrowed) status(shown.length ? `${count(shown.length, "take")} found.` : "No take matches.");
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
  showCuration();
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
  const marks = (await gestures(t, await get(where.gesture))) || (await patterns(where.seeds, get));
  mount(t, await get(where.midi), await get(where.audio), await get(where.screen), marks, await addons(t, where.addons));
}

// A take's patterns (Serpe's state/patterns.json, a seed lane) as marks for the player: each pattern at the
// time it went on stage. Unreadable: no lane, and the rest still plays.
async function patterns(files, get) {
  for (const f of files || []) {
    try { const m = patternMarks(JSON.parse(await (await get(f)).text())); if (m) return m; } catch { /* next one */ }
  }
  return null;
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
    drums: t.drums || undefined,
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
    const sub = parentOf(f, 1), inLanes = SUBS.includes(sub) && parentOf(f, 2) !== null;   // a take's lanes/ or state/ folder: its files are the take's
    const folder = parentOf(f, inLanes ? 2 : 1), name = inLanes ? `${sub}/${f.name}` : f.name;
    if (folder === null) continue;
    if (!byFolder.has(folder)) byFolder.set(folder, new Map());
    byFolder.get(folder).set(name, f);
  }
  takesDir = { names: new Map([...byFolder].map(([k, v]) => [k, [...v.keys()]])), file: async (d, n) => byFolder.get(d).get(n) };
  readFolderCurations().then(() => { if (current) choose(current); else render(); });
});
$("takes-reopen").addEventListener("click", async () => {
  const h = await recall();
  if (!h) return;
  try {
    if ((await h.requestPermission({ mode: "read" })) !== "granted") return;
    await useHandle(h);
  } catch (err) { status(`Couldn't open the takes folder from last time: ${err.message}`); }
});

// A take's own subfolders that the player reads: lanes/ (other pieces' sound, LIBRARY_SPEC §8.1) and state/
// (a piece's state, as Serpe's patterns.json).
const SUBS = ["lanes", "state"];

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
      for (const sub of SUBS.filter((x) => subs.includes(x))) for await (const entry of (await d.getDirectoryHandle(sub)).values()) if (entry.kind === "file") files.push(`${sub}/${entry.name}`);
      dirs.set(d.name, d); names.set(d.name, files); return;
    }
    if (depth < 3) for (const name of subs) await visit(await d.getDirectoryHandle(name), depth + 1);
  };
  await visit(h, 0);
  const fileIn = async (d, n) => { const [sub, leaf] = n.includes("/") ? n.split("/") : [null, n]; return (await (sub ? await d.getDirectoryHandle(sub) : d).getFileHandle(leaf)).getFile(); };
  // Writing a take's curation.json: the browser asks once whether the page may change files in the folder.
  const write = async (folder, name, text) => {
    const d = dirs.get(folder);
    if (!d) return false;
    if ((await d.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await d.requestPermission?.({ mode: "readwrite" })) !== "granted") return false;
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();
    names.set(folder, [...new Set([...names.get(folder), name])]);
    return true;
  };
  takesDir = { names, file: async (d, n) => fileIn(dirs.get(d), n), write };
  await readFolderCurations();
  if (current) choose(current); else render();
}

// Each take folder's curation.json (its rating and tags), read when the takes folder opens.
async function readFolderCurations() {
  for (const [folder, files] of takesDir.names) {
    if (!files.includes("curation.json")) continue;
    try { const c = readCuration(await (await takesDir.file(folder, "curation.json")).text()); if (c) fromFolders.set(folder, c); } catch { /* unreadable: the browser's copy stands */ }
  }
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
