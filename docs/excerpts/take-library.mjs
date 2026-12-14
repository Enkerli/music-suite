/**
 * The Take Player's side of the suite library (docs/LIBRARY_SPEC.md, docs/SUITE_MAP.md §6).
 *
 * Vane's Keep (and Frankensax, a Vane Sound) writes one small item per take into the library folder:
 * kind "clip", format "vane-take", with take.json inline and the full path of the take's folder. The
 * take's files (take.mid, take.wav) stay in that folder, under Music/Vane/Takes. GloriArp's takes are
 * items too (format "learner-take"), and carry their MIDI file inside the item. Takes in the suite's
 * own format, "mtilt-take" (LIBRARY_SPEC §8), work like Vane's: the item carries take.json, which lists
 * the take's lanes, and the files stay in the take's folder (Music/MTILT/Takes/<Piece>/…).
 *
 * This module is the pure part: reading items into rows, searching them, and finding a Vane take's
 * folder among the folders the musicker opened. The page (lab.html) does the browser work: opening
 * folders, remembering them, and handing the files to the player. Nothing here or there writes to the
 * library: the folder stays the plugins' own.
 */

/** One take the player can show, from one library item. */
// { file, id, source: "vane" | "gloriarp" | "mtilt", title, savedAt, sound, seconds, bpm, notes, chords, bars,
//   folderName (vane, mtilt), smf (gloriarp, base64), piece, lanes, midiFile (mtilt),
//   drums (mtilt: every notes lane is drums, as in Serpe's takes), patterns, families, readings, taps (Serpe) }

const str = (v) => (typeof v === "string" ? v : "");
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The last part of a path, whichever separator the computer that wrote it uses. */
export function folderNameOf(path) {
  const parts = str(path).split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

/** The pieces by their library app id, as their names are written. */
const PIECES = {
  twirl: "Twirl", drawnqurve: "DrawnQurve", "rnd-companion": "RND Companion", vane: "Vane", gloriarp: "GloriArp",
  consort: "Consort", cushion: "Cushion", serpe: "Serpe", proggenie: "ProgGenie", midicurator: "MIDIcurator", pitchfold: "PitchFold",
};
export const pieceName = (id) => PIECES[id] || str(id);

/** The lane kinds of an mtilt-take (LIBRARY_SPEC §8). */
const KINDS = new Set(["notes", "breath", "expression", "pressure", "slide", "curve", "gesture", "chords", "markers", "audio", "video", "seed"]);

/** A take's lanes as listed in its take.json, leaving out what isn't a lane. */
function lanesOf(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((l) => l && typeof l === "object" && str(l.id) && KINDS.has(l.kind)).map((l) => ({
    id: l.id, kind: l.kind, name: str(l.name), file: str(l.file), role: str(l.role),
    ...(Number.isInteger(l.track) ? { track: l.track } : {}), ...(Number.isInteger(l.cc) ? { cc: l.cc } : {}),
  }));
}

/** A take from an item file's text, or null when the item isn't a take the player can show. */
export function takeEntry(file, text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== "object" || o.envelope !== "enkerli-library-item" || o.kind !== "clip") return null;
  const f = o.facets && typeof o.facets === "object" ? o.facets : {};
  const p = o.payload && typeof o.payload === "object" ? o.payload : null;
  // private: the item's localOnly facet, which since 2026-12-14 means private (synced between the musicker's own
  // devices, never sent further unless the musicker decides to: LIBRARY_SPEC §4, §9).
  const base = { file, id: str(o.id), title: str(o.title), savedAt: str(o.savedAt), chords: str(f.chords), private: f.localOnly === true };
  if (o.format === "vane-take") {
    const take = p && p.take && typeof p.take === "object" ? p.take : {};
    const folderName = folderNameOf(p && p.folder);
    if (!folderName) return null;
    return {
      // product: which instrument kept it. Frankensax keeps its takes through Vane's Keep (app "vane"), and
      // since Vane #35 says so in its facets and take.json.
      ...base, source: "vane", folderName, product: str(f.product) || str(take.product) || "Vane",
      title: base.title || [str(take.sound), str(take.when).slice(0, 10)].filter(Boolean).join(", ") || folderName,
      sound: str(f.sound) || str(take.sound), seconds: num(f.seconds) || num(take.seconds),
      bpm: num(f.bpm) || num(take.bpm), notes: num(f.notes) || num(take.notes),
      meter: str(f.meter) || str(take.timeSignature),
    };
  }
  if (o.format === "mtilt-take") {
    const take = p && p.take && typeof p.take === "object" ? p.take : {};
    const folderName = folderNameOf(p && p.folder), lanes = lanesOf(take.lanes);
    if (!folderName || !lanes.length) return null;   // no folder, or nothing kept: nothing to play
    const piece = str(f.piece) || str(take.piece) || str(o.app);
    const clock = take.clock && typeof take.clock === "object" ? take.clock : {};
    const files = take.files && typeof take.files === "object" ? take.files : {};
    const notesLanes = lanes.filter((l) => l.kind === "notes");
    return {
      ...base, source: "mtilt", piece, folderName, lanes, midiFile: str(files.midi) || "take.mid",
      drums: notesLanes.length > 0 && notesLanes.every((l) => l.role === "drums"),
      patterns: num(f.patterns), families: str(f.families), readings: str(f.readings), taps: num(f.taps),
      title: base.title || [pieceName(piece), str(take.title) || str(take.when).slice(0, 10)].filter(Boolean).join(", ") || folderName,
      sound: "", seconds: num(f.seconds) || num(take.seconds), bpm: num(f.bpm) || num(clock.bpm),
      notes: num(f.notes), meter: str(f.meter) || str(clock.meter),
    };
  }
  if (o.format === "learner-take") {
    if (!p || !str(p.smf)) return null;
    return {
      ...base, source: "gloriarp", title: base.title || "GloriArp take", smf: p.smf,
      chords: base.chords || str(p.chords), bars: num(f.bars) || num(p.bars),
      sound: "", seconds: 0, bpm: num(f.bpm), notes: num(f.notes),
    };
  }
  return null;
}

/** The takes among a folder's items, newest first. `files` is [{ name, text }]. */
export function takesFrom(files) {
  return files.map((f) => takeEntry(f.name, f.text)).filter(Boolean)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

const fold = (s) => str(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/♭/g, "b").replace(/♯/g, "#");

/** The takes whose title, Sound, chords, date or tags hold every word of the query. `tagsOf(t)` gives a take's tags. */
export function searchTakes(takes, query, tagsOf = () => []) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return takes;
  return takes.filter((t) => {
    const from = t.source === "mtilt" ? [pieceName(t.piece), ...t.lanes.flatMap((l) => [l.kind, l.name]), t.families, t.readings] : (t.source === "gloriarp" ? ["gloriarp"] : ["vane", t.product]);
    const hay = fold([t.title, t.sound, t.chords, t.savedAt.slice(0, 10), ...from, ...tagsOf(t)].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

const secs = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);

/** A few words on a take for its row: where it came from and what it holds. */
export function describeTake(t) {
  const bits = [t.source === "vane" ? (t.sound ? `${t.product || "Vane"}, ${t.sound}` : t.product || "Vane") : t.source === "mtilt" ? pieceName(t.piece) || "Take" : "GloriArp"];
  if (t.seconds) bits.push(secs(t.seconds));
  if (t.bars) bits.push(`${t.bars} bar${t.bars === 1 ? "" : "s"}`);
  if (t.bpm) bits.push(`${Math.round(t.bpm)} BPM`);
  if (t.notes) bits.push(`${t.notes} note${t.notes === 1 ? "" : "s"}`);
  if (t.patterns) bits.push(`${t.patterns} pattern${t.patterns === 1 ? "" : "s"}${t.families ? ` (${t.families})` : ""}`);
  if (t.taps) bits.push(`${t.taps} tap${t.taps === 1 ? "" : "s"}`);
  if (t.chords) bits.push(`over ${t.chords}`);
  if (t.lanes) bits.push(`lanes: ${laneSummary(t.lanes)}`);
  return bits.join(", ");
}

/** The kinds of lanes a take holds, in the order first listed, with a count where there are several. */
function laneSummary(lanes) {
  const n = new Map();
  for (const l of lanes) n.set(l.kind, (n.get(l.kind) || 0) + 1);
  return [...n].map(([kind, k]) => (k > 1 ? `${kind} ×${k}` : kind)).join(" + ");
}

/**
 * Where a take's files are (Vane's or an mtilt-take's), among the takes folders the musicker opened: the
 * folder whose name is the take's. `folders` maps a folder name to the names of the files in it. Returns
 * the file names to load (an mtilt-take's gesture lane too, its flow.json, and its seed lanes, such as Serpe's
 * state/patterns.json), or null when the folder isn't there (or, for Vane, holds no MIDI). An
 * mtilt-take may have no MIDI (a take of sound alone): then `midi` is null and the folder was found.
 */
export function takeFiles(take, folders) {
  const names = folders.get(take.folderName);
  if (!names) return null;
  const has = (n) => !!n && names.includes(n);
  const addons = names.filter((n) => /^lanes\/[^/]+\.json$/.test(n)).sort();   // other pieces' lanes (LIBRARY_SPEC §8.1)
  if (take.source === "mtilt") {
    const audio = take.lanes.filter((l) => l.kind === "audio" && has(l.file));
    const main = audio.find((l) => l.role === "main") || audio.find((l) => l.role !== "input");
    const video = take.lanes.find((l) => l.kind === "video" && has(l.file));
    const gesture = take.lanes.find((l) => l.kind === "gesture" && has(l.file));
    const seeds = take.lanes.filter((l) => l.kind === "seed" && has(l.file)).map((l) => l.file);
    return { midi: has(take.midiFile) ? take.midiFile : null, audio: main ? main.file : null, screen: video ? video.file : null, gesture: gesture ? gesture.file : null, seeds, addons };
  }
  if (!has("take.mid")) return null;
  return { midi: "take.mid", audio: has("take.wav") ? "take.wav" : null, addons };
}

/**
 * The sounds another piece added to a take (LIBRARY_SPEC §8.1): Cushion's wet sound and the dry sound it
 * heard, from its lanes/cushion.json. `text` is that file's text, `names` the take folder's file names (a
 * sound whose file isn't there is left out). Returns [{ name, file, role, start, piece }], wet sounds first,
 * or [] when the file isn't one of these. `start` is where the sound begins in the take, in seconds.
 */
export function addonSounds(text, names) {
  let o;
  try { o = JSON.parse(text); } catch { return []; }
  if (!o || typeof o !== "object" || o.format !== "mtilt-take-lanes" || !Array.isArray(o.lanes)) return [];
  const piece = str(o.piece), rank = (r) => (r === "wet" ? 0 : r === "input" ? 2 : 1);
  return o.lanes
    .filter((l) => l && typeof l === "object" && l.kind === "audio" && str(l.file) && !/[\\/]|^\.\.?$/.test(l.file) && names.includes(l.file))
    .map((l) => ({ name: str(l.name) || `${pieceName(piece) || "Another piece"} (${str(l.role) || "sound"})`, file: l.file, role: str(l.role), start: Math.max(0, num(l.start)), piece }))
    .sort((a, b) => rank(a.role) - rank(b.role));
}

/** A GloriArp take's MIDI file, as bytes, from its base64 text. */
export function smfBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (String.fromCharCode(...out.slice(0, 4)) !== "MThd") throw new Error("its MIDI file is unreadable");
  return out;
}

/**
 * A take's gesture lane, read for the player: what changed on the sheet and when (a Twirl playflow,
 * flow.json: { v: 1, st, beats, fr: [{ b, st?, add?, del?, pose?, you? }] }). Frames Twirl marked `you`
 * are what the musicker did; the others are the loops changing on their own (bumping, trading, swelling,
 * fading). A flow with no such marks (an older take) is one row, "what changed". The sheet as it stood
 * when the take began (the frames at beat 0 that aren't yours) is no change at all.
 * Returns { rows: [{ name, short, marks: [{ t, text }] }], summary } with t in seconds, or null.
 */
export function flowMarks(flow) {
  if (!flow || typeof flow !== "object" || !Array.isArray(flow.fr)) return null;
  const frames = flow.fr.filter((f) => f && typeof f === "object" && Number.isFinite(f.b)).sort((a, b) => a.b - b.b);
  // Beats to seconds, through the tempo changes the flow holds.
  let bpm = num(flow.st && flow.st.bpm) || 120, atB = 0, atT = 0;
  const secsAt = (b) => atT + (b - atB) * 60 / bpm;
  const attributed = frames.some((f) => f.you);
  const known = new Set(), poses = new Map(), you = [], own = [];
  for (const f of frames) {
    const t = secsAt(f.b);
    const start = f.b === 0 && !f.you;
    const said = new Map(), say = (verb, n = 1) => said.set(verb, (said.get(verb) || 0) + n);
    for (const a of Array.isArray(f.add) ? f.add : []) {
      if (!Array.isArray(a)) continue;
      if (!start) say(known.has(a[0]) ? "reshaped" : "drew");
      known.add(a[0]);
    }
    for (const [uid, p] of Array.isArray(f.pose) ? f.pose.filter(Array.isArray) : []) {
      const was = poses.get(uid);
      poses.set(uid, p);
      if (start || !was || !Array.isArray(p)) continue;
      const moved = (i) => Math.abs(num(p[i]) - num(was[i])) > 1e-4;
      if (moved(0) || moved(1)) say("moved");
      if (moved(2)) say("turned");
      if (moved(3)) say("resized");
      if (moved(4)) say(num(p[4]) ? "muted" : "unmuted");
      if (moved(5)) say("changed the level of");
      if (moved(6) || moved(7)) say("retimed");
    }
    for (const uid of Array.isArray(f.del) ? f.del : []) { say("erased"); known.delete(uid); poses.delete(uid); }
    const st = f.st && typeof f.st === "object" ? f.st : null;
    const settings = st ? Object.keys(st).map((k) => (k === "bpm" ? `tempo ${Math.round(num(st.bpm))}` : SETTING_NAMES[k] || k)) : [];
    if (st && num(st.bpm)) { atT = t; atB = f.b; bpm = num(st.bpm); }
    const text = [...[...said].map(([verb, n]) => `${verb} ${n === 1 ? "a loop" : `${n} loops`}`), ...(settings.length ? [`changed ${settings.join(", ")}`] : [])].join(", ");
    if (!text) continue;
    (f.you || !attributed ? you : own).push({ t: Math.round(t * 1000) / 1000, text });
  }
  if (!you.length && !own.length) return null;
  const rows = attributed
    ? [{ name: "What you did", short: "you", marks: you }, { name: "The loops on their own", short: "loops", marks: own }]
    : [{ name: "What changed", short: "changes", marks: you }];
  const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const summary = attributed
    ? `${you.length ? count(you.length, "change") + " by you" : "nothing by you"}; ${own.length ? count(own.length, "change") + " by the loops on their own" : "the loops kept still"}`
    : count(you.length, "change");
  return { rows: rows.filter((r) => r.marks.length || r.short === "you"), summary };
}

/**
 * A Serpe take's patterns, read for the player's marks lane: each pattern as it went on stage, at the time
 * it did (state/patterns.json, format "serpe-take-patterns": { patterns: [{ at, upi, label, family }] }).
 * A pattern is named by its label when Serpe gave it one, else by its UPI. Returns { name, rows, summary }
 * with t in seconds from the take's start, or null when the file isn't one of these or holds no pattern.
 */
export function patternMarks(o) {
  if (!o || typeof o !== "object" || o.format !== "serpe-take-patterns" || !Array.isArray(o.patterns)) return null;
  const marks = o.patterns.filter((p) => p && typeof p === "object" && str(p.upi) && Number.isFinite(p.at))
    .map((p) => {
      const upi = str(p.upi).trim(), label = str(p.label).trim();
      return { t: Math.max(0, Math.round(p.at * 1000) / 1000), text: label && label !== upi ? `${label}: ${upi}` : upi };
    })
    .sort((a, b) => a.t - b.t);
  if (!marks.length) return null;
  const n = new Set(marks.map((m) => m.text)).size;
  return { name: "Patterns", rows: [{ name: "Patterns", short: "UPI", marks }], summary: `${n} pattern${n === 1 ? "" : "s"}${marks.length > n ? `, ${marks.length} changes` : ""}` };
}

/** Twirl's settings by their names in its controls, where the key isn't plain enough. */
const SETTING_NAMES = {
  volume: "the volume", root: "the key", tuning: "the tuning", range: "the range", spread: "the spread", div: "the grid",
  grid: "the grid", pen: "the pen", lock: "Lock", loop: "Loop", morph: "Morph", revoice: "Revoice", walk: "Walk",
  drone: "the drone", droneVol: "the drone's level", droneVoicing: "the drone's voicing", droneSpace: "the drone's space",
  pack: "the sounds", density: "the density", swing: "the swing", warmth: "the warmth", air: "Air", accent: "the accents",
  arc: "the arc", meet: "Meet", dice: "Surprise", vary: "Vary", evolve: "Evolve", walkWay: "the walk", walkPace: "the walk's pace",
  walkChords: "the walk's chords", groups: "the groups", ground: "the ground", groundKind: "the ground", groundSeed: "the ground",
  groundPaint: "the ground's paint",
};

// ── Rating and tagging takes (LIBRARY_SPEC §8.2) ──
// What the musicker says of a take: a rating (0 for none, else 1 to 5) and tags in their own words. It is
// kept in the browser, and with the take, as curation.json in its folder, when the page may write there.

/** A take's key for its rating and tags: its library item's id, else its item file's name. */
export const takeKey = (t) => (t && (t.id || t.file)) || "";

/** Tags as the musicker typed them, tidied: trimmed, spaces folded, no "#", none twice (whatever the case), 40 characters at most. */
export function tidyTags(list) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const t = str(raw).replace(/\s+/g, " ").trim().replace(/^#+\s*/, "").slice(0, 40).trim();
    const k = fold(t);
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}

/** Several tags from one line of typing, split at commas. */
export const splitTags = (line) => tidyTags(str(line).split(","));

/** A rating and tags, tidied; `updatedAt` (ISO time) says which of two copies is newer. */
export function curation(o) {
  const x = o && typeof o === "object" ? o : {};
  const r = Math.round(num(x.rating));
  return { rating: r >= 1 && r <= 5 ? r : 0, tags: tidyTags(x.tags), updatedAt: str(x.updatedAt) };
}

/** The newer of two copies of a take's rating and tags (the browser's and the take folder's). */
export function newerCuration(a, b) {
  if (!a) return b ? curation(b) : null;
  if (!b) return curation(a);
  return curation(str(b.updatedAt) > str(a.updatedAt) ? b : a);
}

/** A take folder's curation.json, read; null when it isn't one. */
export function readCuration(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  return o && typeof o === "object" && o.format === "mtilt-take-curation" ? curation(o) : null;
}

/** The text of a take folder's curation.json. */
export function curationText(c) {
  const x = curation(c);
  return JSON.stringify({ format: "mtilt-take-curation", formatVersion: 1, rating: x.rating, tags: x.tags, updatedAt: x.updatedAt }, null, 2) + "\n";
}

/** Whether a rating and tags say anything (no rating and no tags: nothing to keep). */
export const isCurated = (c) => !!c && (c.rating > 0 || c.tags.length > 0);

/**
 * The takes rated at least `minRating` and tagged with every tag in `tags` (whatever the case), and the
 * best rated first when `sort` is "rating" (newest first among equals, as they came). `of(t)` gives a
 * take's rating and tags.
 */
export function filterTakes(takes, { minRating = 0, tags = [], sort = "newest" } = {}, of = () => null) {
  const want = tags.map(fold);
  const out = takes.filter((t) => {
    const c = of(t) || { rating: 0, tags: [] };
    if (c.rating < minRating) return false;
    const has = new Set(c.tags.map(fold));
    return want.every((w) => has.has(w));
  });
  if (sort === "rating") return out.map((t, i) => ({ t, i, r: (of(t) || {}).rating || 0 })).sort((a, b) => b.r - a.r || a.i - b.i).map((x) => x.t);
  return out;
}

/** Every tag on these takes with how many takes have it, most used first, then by name. */
export function tagCounts(takes, of = () => null) {
  const n = new Map();
  for (const t of takes) for (const tag of (of(t) || { tags: [] }).tags) {
    const k = fold(tag), e = n.get(k);
    if (e) e.count++; else n.set(k, { tag, count: 1 });
  }
  return [...n.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** A rating as stars, for a take's row: "★★★☆☆", or "" for none. */
export const stars = (r) => (r > 0 ? "★".repeat(r) + "☆".repeat(5 - r) : "");
