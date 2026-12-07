/**
 * Compressed MusicXML (.mxl) is a zip: META-INF/container.xml names the score
 * (its first <rootfile>); else the first .xml or .musicxml outside META-INF.
 * The zip is read from its central directory; stored and deflated entries are
 * supported, the deflate itself given by the caller (Node: zlib.inflateRawSync),
 * so this package needs nothing outside itself.
 */

import { child, children, parseXml } from "./xml.js";

export type InflateRaw = (data: Uint8Array) => Uint8Array;

interface Entry { name: string; method: number; compressedSize: number; localOffset: number }

function entries(zip: Uint8Array): Entry[] {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // The end-of-central-directory record: the last 0x06054b50 within the final 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("mxl: not a zip file");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("mxl: bad central directory");
    const method = dv.getUint16(p + 10, true);
    const compressedSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    out.push({ name: dec.decode(zip.subarray(p + 46, p + 46 + nameLen)), method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function read(zip: Uint8Array, e: Entry, inflateRaw: InflateRaw): Uint8Array {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const h = e.localOffset;
  if (dv.getUint32(h, true) !== 0x04034b50) throw new Error(`mxl: bad entry ${e.name}`);
  const start = h + 30 + dv.getUint16(h + 26, true) + dv.getUint16(h + 28, true);
  const data = zip.subarray(start, start + e.compressedSize);
  if (e.method === 0) return data;
  if (e.method === 8) return inflateRaw(data);
  throw new Error(`mxl: ${e.name} uses compression method ${e.method}`);
}

/** The score's MusicXML text from a .mxl file. */
export function unzipMxl(zip: Uint8Array, inflateRaw: InflateRaw): string {
  const list = entries(zip);
  const dec = new TextDecoder();
  let name: string | undefined;
  const container = list.find((e) => e.name === "META-INF/container.xml");
  if (container) {
    try {
    const doc = parseXml(dec.decode(read(zip, container, inflateRaw)));
    name = children(child(doc, "rootfiles"), "rootfile")[0]?.attrs["full-path"];
    } catch { /* unreadable container: use the fallback */ }
  }
  // (some files' container.xml is malformed, e.g. a name with an apostrophe inside single quotes; fall back)
  const e = list.find((x) => x.name === name)
    ?? list.find((x) => !x.name.startsWith("META-INF/") && /\.(musicxml|xml)$/i.test(x.name));
  if (!e) throw new Error("mxl: no score in the archive");
  return dec.decode(read(zip, e, inflateRaw));
}

/** A .mxl starts with a zip's local header ("PK\x03\x04"). */
export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}
