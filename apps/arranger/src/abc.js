/**
 * ABC tune books in Consort: open one file or several, search the tunes by
 * title, key, rhythm, metre or book, or pick one at random; the tune becomes a
 * lead sheet as a MusicXML file would (packages/abc). Pure functions, so the
 * page and the tests share them.
 */
import { abcTuneMatches, listAbcTunes, readAbcTune } from "@enkerli/abc";
import { sheetOf } from "./musicxml.js";

/** What the file pickers offer. */
export const ABC_ACCEPT = ".abc,.txt,text/vnd.abc";
export const ABC_PATTERNS = "*.abc;*.txt";
export const isAbcName = (name) => /\.abc$/i.test(name ?? "");

/** A file's text: UTF-8 when it is, else Latin-1 (older tune books). */
export function abcText(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("latin1").decode(bytes); }
}

/**
 * The tunes of a file, each with the file's name, added to a book already open.
 * A file opened again replaces its own tunes. Returns { book, added }.
 */
export function addAbcFile(book, name, bytes) {
  const tunes = listAbcTunes(abcText(bytes)).map((t) => ({ ...t, file: name, id: `${name}#${t.index}` }));
  const kept = book.filter((t) => t.file !== name);
  return { book: [...kept, ...tunes], added: tunes.length };
}

/** The tunes matching a search (every word, in any field or the file's name). */
export const searchAbc = (book, query) => book.filter((t) => abcTuneMatches(t, query, t.file));

/** One line about a tune for the list: its key, metre and rhythm, and where it is from. */
export function abcTuneLine(t) {
  return [t.key && `K: ${t.key}`, t.meter, t.rhythm, t.book ?? t.file].filter(Boolean).join(" · ");
}

/** A tune as a sheet, as `readSheet` gives for MusicXML, its mode's name kept. */
export function readAbcSheet(tune, { ticksPerBeat = 480 } = {}) {
  const ls = readAbcTune(tune.text, { ticksPerBeat });
  const sheet = sheetOf(ls);
  if (ls.modeName) sheet.modeName = ls.modeName;
  if (ls.rhythm) sheet.rhythm = ls.rhythm;
  sheet.source = "abc";
  return sheet;
}

/** A tune picked at random from a list; `avoid` (an id) is skipped when there is another. */
export function randomTune(list, avoid, rand = Math.random) {
  if (!list.length) return null;
  const pool = list.length > 1 && avoid ? list.filter((t) => t.id !== avoid) : list;
  return pool[Math.floor(rand() * pool.length)] ?? null;
}
