/**
 * A small XML reader, enough for MusicXML: elements, attributes and text.
 * No DOM, so it runs on the command line and in a page alike. It skips the
 * prolog, the DOCTYPE, comments and processing instructions, reads CDATA as
 * text, and decodes the five named entities and numeric ones. It is not a
 * validating parser: a MusicXML file is well formed, and that is all it needs.
 */

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  /** The element's own text (its text nodes joined), trimmed. */
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

export function encodeEntities(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Parse a document; returns its root element. */
export function parseXml(src: string): XmlElement {
  const root: XmlElement = { name: "#document", attrs: {}, children: [], text: "" };
  const stack: XmlElement[] = [root];
  const texts: string[][] = [[]];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { texts[texts.length - 1]!.push(src.slice(i)); break; }
    if (lt > i) texts[texts.length - 1]!.push(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) { i = end(src, "-->", lt) ; continue; }
    if (src.startsWith("<![CDATA[", lt)) {
      const close = src.indexOf("]]>", lt);
      if (close < 0) throw new Error("xml: unclosed CDATA");
      texts[texts.length - 1]!.push(encodeEntities(src.slice(lt + 9, close)));
      i = close + 3;
      continue;
    }
    if (src.startsWith("<?", lt)) { i = end(src, "?>", lt); continue; }
    if (src.startsWith("<!", lt)) { i = skipDeclaration(src, lt); continue; }
    const gt = tagEnd(src, lt);
    const raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw[0] === "/") {
      const name = raw.slice(1).trim();
      const el = stack.pop();
      const t = texts.pop();
      if (!el || el.name !== name) throw new Error(`xml: </${name}> closes <${el?.name ?? "nothing"}>`);
      el.text = decodeEntities(t!.join("")).trim();
      continue;
    }
    const selfClosing = raw.endsWith("/");
    const body = selfClosing ? raw.slice(0, -1) : raw;
    const m = /^([^\s/>]+)/.exec(body);
    if (!m) throw new Error(`xml: bad tag <${raw.slice(0, 20)}`);
    const el: XmlElement = { name: m[1]!, attrs: parseAttrs(body.slice(m[1]!.length)), children: [], text: "" };
    stack[stack.length - 1]!.children.push(el);
    if (!selfClosing) { stack.push(el); texts.push([]); }
  }
  if (stack.length !== 1) throw new Error(`xml: <${stack[stack.length - 1]!.name}> is not closed`);
  const top = root.children[0];
  if (!top) throw new Error("xml: no element");
  return top;
}

function end(src: string, token: string, from: number): number {
  const k = src.indexOf(token, from);
  if (k < 0) throw new Error(`xml: no ${token}`);
  return k + token.length;
}

/** The '>' that ends a tag, past quoted attribute values (which may hold '>'). */
function tagEnd(src: string, from: number): number {
  let q = "";
  for (let k = from + 1; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === q) q = ""; }
    else if (c === '"' || c === "'") q = c;
    else if (c === ">") return k;
  }
  throw new Error("xml: unclosed tag");
}

/** A <!DOCTYPE ...>, which may hold an internal subset in [ ]. */
function skipDeclaration(src: string, from: number): number {
  let depth = 0;
  for (let k = from + 2; k < src.length; k++) {
    const c = src[k];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ">" && depth <= 0) return k + 1;
  }
  throw new Error("xml: unclosed declaration");
}

function parseAttrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out[m[1]!] = decodeEntities(m[3] ?? m[4] ?? "");
  return out;
}

// ─── Helpers for reading ─────────────────────────────────────────────────

export function child(el: XmlElement | undefined, name: string): XmlElement | undefined {
  return el?.children.find((c) => c.name === name);
}

export function children(el: XmlElement | undefined, name: string): XmlElement[] {
  return el ? el.children.filter((c) => c.name === name) : [];
}

/** The text of a child, or of a path of children ("pitch/step"). */
export function textOf(el: XmlElement | undefined, path: string): string | undefined {
  let cur = el;
  for (const p of path.split("/")) cur = child(cur, p);
  return cur?.text;
}

export function numberOf(el: XmlElement | undefined, path: string): number | undefined {
  const t = textOf(el, path);
  if (t === undefined || t === "") return undefined;
  const v = Number(t);
  return Number.isFinite(v) ? v : undefined;
}
