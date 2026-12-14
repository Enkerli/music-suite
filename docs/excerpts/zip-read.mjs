/**
 * Reading a .zip in the browser (and in Node, for the tests): a shared take (LIBRARY_SPEC §8.3), a zip
 * made by a piece's Keep (Twirl's and Serpe's web pages), or a folder compressed by the Finder.
 *
 * Entries are found by the central directory at the end of the file, so sizes written after the data (as
 * the Finder and most zip tools do) are read correctly. Stored entries (method 0, as the suite writes them)
 * are taken as they are; deflated ones (method 8, as the Finder writes them) go through
 * DecompressionStream("deflate-raw"), which every current browser and Node 20 have. Each entry's CRC is
 * checked. Folders, the Finder's __MACOSX/ copies of file attributes and .DS_Store files are left out.
 * Zip64 (a zip over 4 GB, or with over 65535 entries) is not read.
 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
/** The CRC-32 a zip keeps for each entry. */
export function crc32(u8) {
  let c = ~0;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** Deflated bytes, inflated (raw deflate, no header), by the platform's own decompressor. */
async function inflateRaw(bytes) {
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Whether a name in a zip is something other than the files it was made from. */
export const isClutter = (name) => /(^|\/)__MACOSX\//.test(name) || /(^|\/)\.DS_Store$/.test(name) || /(^|\/)\._[^/]*$/.test(name);

/**
 * The files in a zip: [{ name, data: Uint8Array }], names as written in the zip ("Takes/Twirl/…/take.json"),
 * in the zip's order. `bytes` is a Uint8Array, an ArrayBuffer or a Blob (a File the musicker picked).
 * Throws an Error with a plain message when it isn't a zip it can read.
 */
export async function readZip(bytes) {
  if (bytes && typeof bytes.arrayBuffer === "function" && !(bytes instanceof Uint8Array)) bytes = new Uint8Array(await bytes.arrayBuffer());
  else if (bytes && typeof Blob !== "undefined" && bytes instanceof Blob) bytes = new Uint8Array(await new Response(bytes).arrayBuffer());
  else if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  if (!(bytes instanceof Uint8Array)) throw new Error("it isn't a file");
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record is the last 22 bytes, unless the zip has a comment (up to 64 KB) after it.
  let e = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) if (d.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("it isn't a zip file");
  const count = d.getUint16(e + 10, true), dirAt = d.getUint32(e + 16, true);
  if (count === 0xffff || dirAt === 0xffffffff) throw new Error("it is a zip too large to open here (Zip64)");
  const utf8 = new TextDecoder("utf-8"), out = [];
  let o = dirAt;
  for (let k = 0; k < count; k++) {
    if (o + 46 > bytes.length || d.getUint32(o, true) !== 0x02014b50) throw new Error("its list of files is damaged");
    const flags = d.getUint16(o + 8, true), method = d.getUint16(o + 10, true), crc = d.getUint32(o + 16, true);
    const packed = d.getUint32(o + 20, true), size = d.getUint32(o + 24, true);
    const nl = d.getUint16(o + 28, true), xl = d.getUint16(o + 30, true), cl = d.getUint16(o + 32, true), at = d.getUint32(o + 42, true);
    // Names are UTF-8 when flag 11 says so, and in practice also when it doesn't (the Finder writes UTF-8 without the flag).
    const name = utf8.decode(bytes.subarray(o + 46, o + 46 + nl));
    o += 46 + nl + xl + cl;
    if (name.endsWith("/") || isClutter(name)) continue;
    if (flags & 1) throw new Error(`"${name}" is encrypted`);
    if (at + 30 > bytes.length || d.getUint32(at, true) !== 0x04034b50) throw new Error(`"${name}" is damaged`);
    const start = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true);
    const raw = bytes.subarray(start, start + packed);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`"${name}" is compressed in a way this page can't open (method ${method})`);
    if (data.length !== size || crc32(data) !== crc) throw new Error(`"${name}" is damaged (its check doesn't match)`);
    out.push({ name, data });
  }
  return out;
}
