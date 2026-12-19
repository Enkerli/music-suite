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
//
// A take can also come as one .zip (LIBRARY_SPEC §8.3): one shared from here, one a piece's Keep made in a web
// page (Twirl, Serpe), or a take folder the Finder compressed. Its takes join the list, its files are read from
// the zip, and its views.json, when there is one, sets the views. A take whose folder is here can be shared
// the same way: its files, the sounds other pieces added, its state, its rating and tags, and the views in use.
import { readZip } from "./zip-read.mjs";
import { shareEntries, shareName, takesInZip, patternIdsOf } from "./take-zip.mjs";
import {
  takesFrom, searchTakes, describeTake, takeFiles, smfBytes, pieceName, flowMarks, addonSounds, patternMarks,
  takeKey, splitTags, curation, newerCuration, readCuration, curationText, filterTakes, tagCounts, stars,
} from "./take-library.mjs";

const $ = (id) => document.getElementById(id);
const playerRoot = $("player");
let takes = [], shown = [], current = null, api = null;
// Where takes' files are: the takes folder opened, and the zips opened. takesDir joins them (the folder first):
// { names: Map<folder, string[]>, file(folder, name): Promise<File|Blob>, write?(folder, name, text): Promise<boolean>, writable(folder) }
let takesDir = null, folderDir = null;
const zipDirs = [];   // per zip: { names, files: Map<folder, Map<name, Uint8Array>> }
const zipViews = new Map();   // take folder name → the views its zip was shared with
const urls = [];

// The library items, by where they came from: the library folder, and each zip opened. The texts are kept, to share a take.
let libItems = [];
const zipItems = [];
function listTakes() {
  const seen = new Set(), all = [];
  for (const f of [...libItems, ...zipItems]) {
    let id = "";
    try { id = JSON.parse(f.text).id || ""; } catch { continue; }
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    all.push(f);
  }
  takes = takesFrom(all);
}
const itemText = (t) => [...libItems, ...zipItems].find((f) => f.name === t.file)?.text || null;
const itemTextById = (id) => [...libItems, ...zipItems].find((f) => { try { return JSON.parse(f.text).id === id; } catch { return false; } })?.text || null;

function joinDirs() {
  const names = new Map(), owner = new Map();
  for (const z of zipDirs) for (const [k, v] of z.names) { names.set(k, v); owner.set(k, z); }
  if (folderDir) for (const [k, v] of folderDir.names) { names.set(k, v); owner.set(k, folderDir); }
  if (!names.size) { takesDir = null; return; }
  takesDir = {
    names,
    file: async (d, n) => { const o = owner.get(d); return o === folderDir ? folderDir.file(d, n) : new Blob([o.files.get(d).get(n)], { type: typeOf(n) }); },
    write: folderDir?.write ? async (d, n, text) => owner.get(d) === folderDir && folderDir.write(d, n, text) : undefined,
    writable: (d) => !!folderDir?.write && owner.get(d) === folderDir,
  };
}
const typeOf = (n) => (/\.wav$/i.test(n) ? "audio/wav" : /\.mid$/i.test(n) ? "audio/midi" : /\.mp4$/i.test(n) ? "video/mp4" : /\.json$/i.test(n) ? "application/json" : "");

// ── The library folder ──
$("lib-open").addEventListener("click", () => $("lib-input").click());
$("lib-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  // The items are .json files in items/, or right in the folder picked (if that was items/ itself).
  const items = files.filter((f) => /\.json$/i.test(f.name) && !f.name.startsWith(".") && parentOf(f, 1) !== null)
    .filter((f) => { const p = segments(f); return p.length === 2 || p[p.length - 2] === "items"; });
  libItems = await Promise.all(items.map(async (f) => ({ name: f.name, text: await f.text() })));
  listTakes();
  $("lib-search-wrap").hidden = $("lib-list").hidden = !takes.length;
  status(takes.length
    ? `${count(takes.length, "take")} in ${segments(files[0])[0] || "the folder"}.`
    : files.length ? "No takes in this folder yet. Is it the library folder (the one with items inside)?" : "");
  render();
});
$("lib-q").addEventListener("input", render);

// ── A take as one .zip (LIBRARY_SPEC §8.3) ──
$("zip-open").addEventListener("click", () => (shell?.openZip ? shell.openZip() : $("zip-input").click()));
$("zip-input").addEventListener("change", (e) => { const picked = [...e.target.files]; e.target.value = ""; openZips(picked); });
/** Opens shared takes: each a File, or a Blob with a name (from a plugin's open dialog). */
export async function openZips(picked) {
  let added = 0, opened = 0;
  for (const f of picked) {
    let got;
    try { got = takesInZip(await readZip(f)); } catch (err) { status(`Couldn't open ${f.name}: ${err.message}.`); continue; }
    if (!got.folders.size && !got.items.length) { status(`${f.name} holds no take.`); continue; }
    opened++;
    zipDirs.push({ names: new Map([...got.folders].map(([k, v]) => [k, [...v.keys()]])), files: got.folders });
    for (const k of got.folders.keys()) if (got.views) zipViews.set(k, got.views); else zipViews.delete(k);
    const before = takes.length;
    zipItems.push(...got.items.map((it) => ({ ...it, name: `${f.name}/${it.name}` })));
    listTakes();
    added += takes.length - before;
  }
  if (!opened) return;   // the message says why
  joinDirs();
  await readFolderCurations();
  $("lib-search-wrap").hidden = $("lib-list").hidden = !takes.length;
  render();
  if (picked.length) status(added ? `${count(added, "take")} added from ${picked.length === 1 ? picked[0].name : count(picked.length, "zip")}. Choose one to play it.` : "Those takes were already in the list.");
  if (added === 1 && !current) choose(takes.find((t) => zipItems.some((z) => z.name === t.file)) || takes[0]);
}

// The take chosen, shared: its files (the sounds other pieces added, its state), its rating and tags as they are
// here, and the views in use, as <take name>.mtilt-take.zip. Its library item goes with it, its folder
// rewritten to the path inside the zip; Serpe's pattern items go too.
const canShareTake = (t) => !!(t && t.source === "mtilt" && takesDir?.names.has(t.folderName) && itemText(t));
async function shareTake(t, views) {
  const names = takesDir.names.get(t.folderName);
  const files = await Promise.all(names.map(async (n) => ({ name: n, data: new Uint8Array(await (await takesDir.file(t.folderName, n)).arrayBuffer()) })));
  const it = itemText(t);
  const patternItems = patternIdsOf(it).map((id) => ({ id, text: itemTextById(id) })).filter((x) => x.text);
  const c = curOf(t);
  const entries = shareEntries({ take: t, itemText: it, patternItems, files, curation: c.rating || c.tags.length || c.updatedAt ? c : null, views });
  return VanePlayer.zip(entries.map((x) => ({ name: x.name, blob: new Blob([x.data]) })));
}
let privateOk = null;   // the private take the musicker already said may be shared
$("share-zip").addEventListener("click", async () => {
  const t = current, b = $("share-zip");
  if (!canShareTake(t)) return;
  if (t.private && privateOk !== t) {
    privateOk = t;
    $("share-out").textContent = "This take is marked private: kept on your own devices until you decide otherwise. A shared .zip can go anywhere. Press Share again to go ahead.";
    return;
  }
  b.disabled = true; $("share-out").textContent = "Packing…";
  try {
    const blob = await shareTake(t, api && api.exportData()), name = shareName(t.title);
    saveBlob(blob, name);
    $("share-out").textContent = `${name}, ${(blob.size / 1048576).toFixed(1)} MB. Whoever opens it here (Open a shared take) hears and sees it as you do.`;
  } catch (err) { $("share-out").textContent = `Couldn't pack it: ${err.message}`; }
  b.disabled = false;
});
function showShare() {
  const ok = canShareTake(current);
  $("share-row").hidden = !current || current.source !== "mtilt";
  $("share-zip").disabled = !ok;
  $("share-out").textContent = ok ? "" : current && current.source === "mtilt" ? "Open the takes folder (or a zip) that holds this take to share it." : "";
}

// ── Rating and tagging (LIBRARY_SPEC §8.2) ──
// Kept in this browser, by the take's library item; and with the take, in its folder as curation.json, when
// the takes folder was opened with the folder picker and the browser lets the page write there. The newer
// copy wins, so a rating given on another computer comes back with the takes folder.
const STORE_KEY = "take-player.curation.v1";
const store = (() => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; } })();
const saveStore = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* private window: this visit only */ } };
const fromFolders = new Map();   // take folder name → its curation.json, read when the takes folder opens
// Inside the Take Player, a third copy: what the library's change records say of the take (LIBRARY_SPEC §11),
// by its item id, as { rating, tags, updatedAt }. The newest of the three wins, so a rating given in the
// library manager, or on another device, shows here; a rating given here goes to the library too (onCuration).
let fromLibrary = new Map();
const curOf = (t) => newerCuration(newerCuration(store[takeKey(t)] || null, t.folderName ? fromFolders.get(t.folderName) || null : null),
  (t.id && fromLibrary.get(t.id)) || null) || curation(null);
const filters = { minRating: 0, tags: [], sort: "newest" };
$("lib-min").addEventListener("change", (e) => { filters.minRating = +e.target.value; render(); });
$("lib-sort").addEventListener("change", (e) => { filters.sort = e.target.value; render(); });

async function setCuration(t, change) {
  const before = curOf(t);
  const c = { ...before, ...change, updatedAt: new Date().toISOString() };
  store[takeKey(t)] = curation(c); saveStore();
  if (t.id && fromLibrary.has(t.id)) fromLibrary.set(t.id, curation(c));
  render(); showCuration();
  if (shell?.onCuration && t.id) shell.onCuration(t, before, curation(c));
  if (!t.folderName || !takesDir?.writable(t.folderName)) return;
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
  $("cur-where").textContent = shell
    ? (shell.onCuration && t.id ? "Kept in the library, where every device it syncs with finds them"
        + (folder && takesDir.writable(t.folderName) ? ", and with the take, in its folder (curation.json)." : ".")
      : folder && takesDir.writable(t.folderName) ? "Kept with the take, in its folder (curation.json), where any computer that has the take finds them."
      : "Kept in this player only: this take has no folder of its own here.")
    : !t.folderName ? "Kept in this browser (this take has no folder of its own)."
    : folder && takesDir.writable(t.folderName) ? "Kept in this browser, and with the take, in its folder (curation.json)."
    : folder && !folderDir?.names.has(t.folderName) ? "Kept in this browser, and in the zip when you share the take again."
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
  shell?.onChoose?.(t);
  if (t.source === "loose") { render(); showCuration(); showShare(); mount(t, t.midiBlob, t.audioBlob); return; }
  render();
  showCuration();
  showShare();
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
  sounds = [...sounds, ...(addedHere.get(takeKey(t)) || [])];
  urls.splice(0).forEach(URL.revokeObjectURL);
  const u = (f) => { if (!f) return null; const x = URL.createObjectURL(f); urls.push(x); return x; };
  const views = t.folderName ? zipViews.get(t.folderName) : null;   // the views a shared take came with
  api = VanePlayer.mount(playerRoot, {
    ...(views || {}),
    share: canShareTake(t) ? { make: (data) => shareTake(t, data), name: () => shareName(t.title) } : undefined,
    title: t.title, private: t.private || undefined, sound: t.sound || undefined, seconds: t.seconds || undefined,
    midi: u(midi), audio: u(audio), audioType: audio?.type || (audio ? "audio/wav" : undefined), screen: u(screen) || undefined, marks: marks || undefined,
    sounds: sounds.length ? sounds.map((x) => ({ name: x.name, audio: u(x.blob), audioType: x.blob.type || "audio/wav", start: x.start || undefined, role: x.role || undefined })) : undefined,
    appName: t.source === "vane" ? t.product || "Vane" : t.source === "mtilt" ? pieceName(t.piece) || undefined : undefined,
    drums: t.drums || undefined,
    headingLevel: 2, indexHref: shell ? undefined : "./", suiteHref: shell ? undefined : "../",
  });
  const also = sounds.length ? `, with ${sounds.map((x) => x.name).join(" and ")} (pick what you hear beside each sound)` : "";
  status(`Playing "${t.title}"${audio ? "" : t.source === "vane" ? " (its folder has no take.wav, so the sketch synth plays it)" : " through the sketch synth"}${also}.`);
  playerRoot.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Vane's takes folder ──
function askForTakes(t) {
  const piece = pieceName(t.piece);
  if (shell) {   // no folder to open: the shell already looked everywhere it knows
    status(`The files of "${t.title}" aren't in the takes folders the player looks in${shell.roots?.length ? ` (${shell.roots.join(", ")})` : ""}. They may have been moved, or kept on another computer.`);
    return;
  }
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
  folderDir = { names: new Map([...byFolder].map(([k, v]) => [k, [...v.keys()]])), file: async (d, n) => byFolder.get(d).get(n) };
  joinDirs();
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
  folderDir = { names, file: async (d, n) => fileIn(dirs.get(d), n), write };
  joinDirs();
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

// ── Inside a plugin or an app (the Take Player, plugins/takeplayer-dpf) ──
// There is no folder to pick: the shell lists the library and the takes folders and reads their files
// (LIBRARY_SPEC §8.4), and the page hands both over here. `shell` also opens a zip through the shell's dialog
// (openZip) and hears which take is chosen (onChoose). The buttons for picking folders are hidden by that page.
let shell = null;
/**
 * items: [{ name, text }], the library items; dir: { names, file(folder, name), write?(folder, name, text) },
 * as the takes folder's; roots: where the shell looked, to say so; hooks: { openZip?, onChoose?,
 * onCuration?(take, before, after) }; now: what the library's change records say of each take, by id
 * ({ rating, tags, changedAt }), the third copy of its rating and tags.
 */
export async function openFromShell({ items, dir, roots = [], hooks = {}, now = null }) {
  shell = { roots, ...hooks };
  fromLibrary = new Map([...(now || new Map())].map(([id, x]) => [id, curation({ rating: x.rating, tags: x.tags, updatedAt: x.changedAt })]));
  libItems = items;
  listTakes();
  folderDir = dir && { ...dir, write: dir.write };
  joinDirs();
  if (takesDir) await readFolderCurations();
  $("lib-search-wrap").hidden = $("lib-list").hidden = !takes.length;
  status(takes.length ? `${count(takes.length, "take")} in the library.` : "No takes in the library yet. Keep one in any piece of the suite, then press Look again.");
  render();
  if (current) { const again = takes.find((t) => takeKey(t) === takeKey(current)); current = null; if (again) await choose(again); }
  return takes.length;
}
/** Chooses the take whose library item id (or file name) is this, when it is listed. */
export function chooseByKey(key) {
  const t = key && takes.find((x) => takeKey(x) === key);
  if (t) choose(t);
  return !!t;
}
export { takeKey };
// A download, through the shell's save dialog when there is one (VanePlayer.save is the player's own, which a
// plugin page hooks with VanePlayer.saveFile).
function saveBlob(blob, name) {
  if (window.VanePlayer?.save) return window.VanePlayer.save(blob, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ── Files the musicker brings ──
// A sound added to a take for this visit only (a take from a zip, a GloriArp take, or loose files): kept here by
// the take's key, and given to the player with the take's own add-ons. A take whose folder the page can write
// to keeps the sound in the folder instead (the Take Player's shell, LIBRARY_SPEC §8.4), and this isn't used.
const addedHere = new Map();
/** Adds a sound ({ name, blob }) to the take that is open, for this visit, and plays the take again with it. */
export function addSoundHere({ name, blob }) {
  if (!current) return false;
  const k = takeKey(current), list = addedHere.get(k) || [];
  list.push({ name: name.replace(/\.[a-z0-9]+$/i, ""), blob, role: "render", start: 0 });
  addedHere.set(k, list);
  choose(current);
  return true;
}
/** Plays a MIDI file that belongs to no take (with a sound, if one is given): the lab page's "Or load files". */
export function playLooseFiles({ midi, audio = null }) {
  const title = midi.name.replace(/\.[a-z0-9]+$/i, "");
  const t = { source: "loose", id: `loose:${midi.name}:${midi.size}`, file: "", title, savedAt: "", lanes: [], midiBlob: midi, audioBlob: audio };
  return choose(t);
}
/** The take that is open, or null. */
export const currentTake = () => current;
/** The player mounted now (player.js's api), or null. */
export const currentPlayer = () => api;
export const canKeepWithTake = (t) => !!(t && t.folderName && takesDir?.writable(t.folderName));

// ── Small helpers ──
function segments(f) { return (f.webkitRelativePath || f.name).split("/").filter(Boolean); }
function parentOf(f, up) { const p = segments(f); return p.length > up ? p[p.length - 1 - up] : null; }
function el(tag, text) { const e = document.createElement(tag); e.textContent = text; return e; }
function count(n, what) { return `${n} ${what}${n === 1 ? "" : "s"}`; }
function status(text) { $("lib-status").textContent = text; }
