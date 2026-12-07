/**
 * Raw DEFLATE (RFC 1951) in plain JavaScript, for `unzipMxl` where there is
 * no zlib: a web page, or a WebView older than DecompressionStream's
 * "deflate-raw" (Safari and iOS 16.4). Small and synchronous; a lead sheet's
 * score is a few hundred kilobytes at most.
 */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073,
  4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A canonical Huffman code: how many codes of each length, and the symbols in code order. */
interface Huffman { counts: Uint16Array; symbols: Uint16Array }

function huffman(lengths: ArrayLike<number>): Huffman {
  const counts = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) counts[lengths[i]!]!++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1]! + counts[i - 1]!;
  const symbols = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]!]!++] = i;
  return { counts, symbols };
}

let FIXED: { lit: Huffman; dist: Huffman } | undefined;
function fixed() {
  if (!FIXED) {
    const l = new Uint8Array(288);
    l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
    FIXED = { lit: huffman(l), dist: huffman(new Uint8Array(30).fill(5)) };
  }
  return FIXED;
}

/** The decompressed bytes of a raw DEFLATE stream (no zlib or gzip header). */
export function inflateRaw(data: Uint8Array): Uint8Array {
  let pos = 0, bitBuf = 0, bitCount = 0;
  let out = new Uint8Array(Math.max(1024, data.length * 4));
  let len = 0;
  const need = (n: number) => {
    if (len + n <= out.length) return;
    let size = out.length * 2;
    while (size < len + n) size *= 2;
    const grown = new Uint8Array(size);
    grown.set(out.subarray(0, len));
    out = grown;
  };
  const bits = (n: number): number => {
    while (bitCount < n) {
      if (pos >= data.length) throw new Error("inflate: the data ends too soon");
      bitBuf |= data[pos++]! << bitCount;
      bitCount += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return v;
  };
  const decode = (h: Huffman): number => {
    let code = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      const count = h.counts[l]!;
      if (code - first < count) return h.symbols[index + code - first]!;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error("inflate: a bad code");
  };

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCount = 0; // to the byte boundary
      if (pos + 4 > data.length) throw new Error("inflate: the data ends too soon");
      const n = data[pos]! | (data[pos + 1]! << 8);
      pos += 4;
      if (pos + n > data.length) throw new Error("inflate: the data ends too soon");
      need(n);
      out.set(data.subarray(pos, pos + n), len);
      len += n; pos += n;
      continue;
    }
    let lit: Huffman, dist: Huffman;
    if (type === 1) ({ lit, dist } = fixed());
    else if (type === 2) {
      const hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) cl[CLEN_ORDER[i]!] = bits(3);
      const clh = huffman(cl);
      const lengths = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist;) {
        const sym = decode(clh);
        if (sym < 16) { lengths[i++] = sym; continue; }
        let rep: number, val = 0;
        if (sym === 16) {
          if (!i) throw new Error("inflate: a repeat with nothing before it");
          val = lengths[i - 1]!; rep = 3 + bits(2);
        } else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > lengths.length) throw new Error("inflate: too many code lengths");
        lengths.fill(val, i, i + rep);
        i += rep;
      }
      lit = huffman(lengths.subarray(0, hlit));
      dist = huffman(lengths.subarray(hlit));
    } else throw new Error("inflate: a bad block type");

    for (;;) {
      const sym = decode(lit);
      if (sym < 256) { need(1); out[len++] = sym; continue; }
      if (sym === 256) break;
      const li = sym - 257;
      if (li >= 29) throw new Error("inflate: a bad length");
      const n = LEN_BASE[li]! + bits(LEN_EXTRA[li]!);
      const di = decode(dist);
      if (di >= 30) throw new Error("inflate: a bad distance");
      const d = DIST_BASE[di]! + bits(DIST_EXTRA[di]!);
      if (d > len) throw new Error("inflate: a distance before the start");
      need(n);
      for (let k = 0; k < n; k++, len++) out[len] = out[len - d]!;
    }
  }
  return out.slice(0, len);
}
