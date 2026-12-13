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
//   folderName (vane, mtilt), smf (gloriarp, base64), piece, lanes, midiFile (mtilt) }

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
  consort: "Consort", serpe: "Serpe", proggenie: "ProgGenie", midicurator: "MIDIcurator", pitchfold: "PitchFold",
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
  const base = { file, id: str(o.id), title: str(o.title), savedAt: str(o.savedAt), chords: str(f.chords) };
  if (o.format === "vane-take") {
    const take = p && p.take && typeof p.take === "object" ? p.take : {};
    const folderName = folderNameOf(p && p.folder);
    if (!folderName) return null;
    return {
      ...base, source: "vane", folderName,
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
    return {
      ...base, source: "mtilt", piece, folderName, lanes, midiFile: str(files.midi) || "take.mid",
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

/** The takes whose title, Sound, chords or date hold every word of the query. */
export function searchTakes(takes, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return takes;
  return takes.filter((t) => {
    const from = t.source === "mtilt" ? [pieceName(t.piece), ...t.lanes.flatMap((l) => [l.kind, l.name])] : [t.source === "gloriarp" ? "gloriarp" : "vane"];
    const hay = fold([t.title, t.sound, t.chords, t.savedAt.slice(0, 10), ...from].join(" "));
    return words.every((w) => hay.includes(w));
  });
}

const secs = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);

/** A few words on a take for its row: where it came from and what it holds. */
export function describeTake(t) {
  const bits = [t.source === "vane" ? (t.sound ? `Vane, ${t.sound}` : "Vane") : t.source === "mtilt" ? pieceName(t.piece) || "Take" : "GloriArp"];
  if (t.seconds) bits.push(secs(t.seconds));
  if (t.bars) bits.push(`${t.bars} bar${t.bars === 1 ? "" : "s"}`);
  if (t.bpm) bits.push(`${Math.round(t.bpm)} BPM`);
  if (t.notes) bits.push(`${t.notes} note${t.notes === 1 ? "" : "s"}`);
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
 * the file names to load, or null when the folder isn't there (or, for Vane, holds no MIDI). An
 * mtilt-take may have no MIDI (a take of sound alone): then `midi` is null and the folder was found.
 */
export function takeFiles(take, folders) {
  const names = folders.get(take.folderName);
  if (!names) return null;
  const has = (n) => !!n && names.includes(n);
  if (take.source === "mtilt") {
    const audio = take.lanes.filter((l) => l.kind === "audio" && has(l.file));
    const main = audio.find((l) => l.role === "main") || audio.find((l) => l.role !== "input");
    const video = take.lanes.find((l) => l.kind === "video" && has(l.file));
    return { midi: has(take.midiFile) ? take.midiFile : null, audio: main ? main.file : null, screen: video ? video.file : null };
  }
  if (!has("take.mid")) return null;
  return { midi: "take.mid", audio: has("take.wav") ? "take.wav" : null };
}

/** A GloriArp take's MIDI file, as bytes, from its base64 text. */
export function smfBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (String.fromCharCode(...out.slice(0, 4)) !== "MThd") throw new Error("its MIDI file is unreadable");
  return out;
}
