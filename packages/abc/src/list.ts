/**
 * ABC tune books: a file's tunes listed from their headers alone, so a book of
 * hundreds can be searched before any tune is read.
 *
 * A tune starts at its `X:` line and ends at the first empty line after it
 * (ABC 2.1). Fields before the first tune (the file header) apply to every
 * tune, so each tune's text carries them in front of its own.
 */

export interface AbcTuneEntry {
  /** The `X:` reference number, as written. */
  x: string;
  /** The first title, then any others (`T:` lines in the header). */
  title: string;
  titles: string[];
  composer?: string;
  origin?: string;
  /** `R:`: reel, jig, strathspey… */
  rhythm?: string;
  /** `M:` as written (`6/8`, `C|`). */
  meter?: string;
  /** `K:` as written (`D`, `Ador`, `Gm`). */
  key?: string;
  /** `B:`: the book it comes from. */
  book?: string;
  /** `S:` or `F:`: where it was found. */
  source?: string;
  /** The tune's text, the file header in front: what `readAbcTune` reads. */
  text: string;
  /** Its place in the file, counting tunes from 0. */
  index: number;
}

const FIELD = /^([A-Za-z]):\s?(.*)$/;

/** Lines, with Windows and old Mac line ends made plain. */
export const abcLines = (text: string): string[] => text.replace(/\r\n?/g, "\n").split("\n");

/** The text of a field without a trailing comment. */
export const fieldValue = (raw: string): string => raw.replace(/(^|[^\\])%.*$/, "$1").trim();

const ACCENT: Record<string, string> = { "`": "\u0300", "'": "\u0301", "^": "\u0302", "~": "\u0303", '"': "\u0308", c: "\u0327", o: "\u030a", u: "\u0306", v: "\u030c", "=": "\u0304", ".": "\u0307" };
const LIGATURE: Record<string, string> = { ss: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", "/o": "ø", "/O": "Ø" };

/**
 * Text as ABC 2.1 writes accents and ligatures (`\`e` è, `\'e` é, `\"u` ü, `\cc` ç,
 * `\ss` ß, `\aa` å, `&eacute;`, `\u00e9`), made plain.
 */
export function abcPlainText(raw: string): string {
  return raw
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|\/o|\/O)/g, (_, l: string) => LIGATURE[l] ?? l)
    .replace(/\\([`'^~"couv=.])([A-Za-z])/g, (_, a: string, l: string) => (l + ACCENT[a]!).normalize("NFC"))
    .replace(/&([A-Za-z])(acute|grave|circ|uml|tilde|cedil|ring);/g, (m, l: string, n: string) => {
      const mark = { acute: "\u0301", grave: "\u0300", circ: "\u0302", uml: "\u0308", tilde: "\u0303", cedil: "\u0327", ring: "\u030a" }[n];
      return mark ? (l + mark).normalize("NFC") : m;
    });
}

/**
 * Every tune in a file that has music (a `K:` line and something after it).
 * A title page or a tune with no notes is left out.
 */
export function listAbcTunes(text: string): AbcTuneEntry[] {
  const lines = abcLines(text);
  const first = lines.findIndex((l) => /^X:/.test(l));
  if (first < 0) return [];
  const fileHeader = lines.slice(0, first).filter((l) => FIELD.test(l) || l.startsWith("%%"));
  const out: AbcTuneEntry[] = [];
  let i = first;
  while (i < lines.length) {
    if (!/^X:/.test(lines[i] ?? "")) { i++; continue; }
    let end = i + 1;
    while (end < lines.length && (lines[end] ?? "").trim() !== "" && !/^X:/.test(lines[end] ?? "")) end++;
    const tune = lines.slice(i, end);
    const entry = headerOf(tune, fileHeader, [...fileHeader, ...tune].join("\n"), out.length);
    if (entry) out.push(entry);
    i = end;
  }
  return out;
}

function headerOf(tune: string[], fileHeader: string[], text: string, index: number): AbcTuneEntry | null {
  const f: Record<string, string[]> = {};
  // The file header's fields first, as defaults (its K:, if any, does not end a tune's header).
  for (const l of fileHeader) {
    const m = FIELD.exec(l);
    if (m && m[1] !== "K" && m[1] !== "X") (f[m[1]!] ??= []).push(abcPlainText(fieldValue(m[2] ?? "")));
  }
  let k = -1;
  for (let j = 0; j < tune.length; j++) {
    const m = FIELD.exec(tune[j] ?? "");
    if (!m) continue;
    const [, name = "", value = ""] = m;
    (f[name] ??= []).push(abcPlainText(fieldValue(value)));
    if (name === "K") { k = j; break; }
  }
  if (k < 0) return null;
  // Music after the header: a line that is not a field, a comment or a directive, with a note on it.
  const music = tune.slice(k + 1).some((l) => !FIELD.test(l) && !l.startsWith("%") && /[A-Ga-g]/.test(l.replace(/"[^"]*"|![^!]*!/g, "")));
  if (!music) return null;
  const titles = (f["T"] ?? []).filter(Boolean);
  // A tune's own field wins over the file header's.
  const one = (n: string) => (f[n]?.at(-1) || undefined);
  const entry: AbcTuneEntry = {
    x: one("X") ?? String(index + 1),
    title: titles[0] ?? `Tune ${one("X") ?? index + 1}`,
    titles,
    text,
    index,
  };
  const add = (key: Exclude<keyof AbcTuneEntry, "x" | "title" | "titles" | "text" | "index">, v: string | undefined) => { if (v) entry[key] = v; };
  add("composer", one("C"));
  add("origin", one("O"));
  add("rhythm", one("R"));
  add("meter", one("M"));
  add("key", one("K"));
  add("book", one("B"));
  add("source", one("S") ?? one("F"));
  return entry;
}

/** Whether a tune matches every word of a search, in its titles, key, rhythm, meter, composer, origin or book. */
export function abcTuneMatches(entry: AbcTuneEntry, query: string, extra = ""): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [entry.x, ...entry.titles, entry.key, entry.rhythm, entry.meter, entry.composer, entry.origin, entry.book, extra]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}
