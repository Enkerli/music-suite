// Forte set-class names (Forte 1973, with Rahn's prime forms and the usual
// A/B marking for a class and its inversion), computed from a chord's pitch
// classes.
//
// Why computed and not a table keyed by decimal: the earlier table was keyed
// by the old most-significant-bit-first decimal (the major triad was 2192),
// while @enkerli/theory's `decimal` is leftmost = LSB (the major triad is 145),
// so most chords showed "—". Its A/B letters were also wrong for about 40
// sets (the minor triad was 3-11B). Working from pitch classes leaves no bit
// order to get wrong, and covers every quality the dictionary holds.
//
// The numbers below come from the standard list of set classes (checked on
// 2026-12-11: every entry's A/B letter agrees with the prime form computed
// here, and the numbers agree with all 141 entries of the old table once its
// keys are read in the old bit order). Seven-, eight- and nine-note sets take
// the number of their complement (7-35 is the complement of 5-35), as in
// Forte's table.

/** Rahn prime forms (as hex digits, T = 10) to Forte ordinals, by cardinality. */
const ORDINALS = {
  2: "01:1 02:2 03:3 04:4 05:5 06:6",
  3: "012:1 013:2 014:3 015:4 016:5 024:6 025:7 026:8 027:9 036:10 037:11 048:12",
  4: "0123:1 0124:2 0134:3 0125:4 0126:5 0127:6 0145:7 0156:8 0167:9 0235:10 0135:11 0236:12 0136:13 0237:14 0146:Z15 0157:16 0347:17 0147:18 0148:19 0158:20 0246:21 0247:22 0257:23 0248:24 0268:25 0358:26 0258:27 0369:28 0137:Z29",
  5: "01234:1 01235:2 01245:3 01236:4 01237:5 01256:6 01267:7 02346:8 01246:9 01346:10 02347:11 01356:Z12 01248:13 01257:14 01268:15 01347:16 01348:Z17 01457:Z18 01367:19 01568:20 01458:21 01478:22 02357:23 01357:24 02358:25 02458:26 01358:27 02368:28 01368:29 01468:30 01369:31 01469:32 02468:33 02469:34 02479:35 01247:Z36 03458:Z37 01258:Z38",
  6: "012345:1 012346:2 012356:Z3 012456:Z4 012367:5 012567:Z6 012678:7 023457:8 012357:9 013457:Z10 012457:Z11 012467:Z12 013467:Z13 013458:14 012458:15 014568:16 012478:Z17 012578:18 013478:Z19 014589:20 023468:21 012468:22 023568:Z23 013468:Z24 013568:Z25 013578:Z26 013469:27 013569:Z28 023679:Z29 013679:30 014579:31 024579:32 023579:33 013579:34 02468T:35 012347:Z36 012348:Z37 012378:Z38 023458:Z39 012358:Z40 012368:Z41 012369:Z42 012568:Z43 012569:Z44 023469:Z45 012469:Z46 012479:Z47 012579:Z48 013479:Z49 014679:Z50",
};

const DIGITS = "0123456789TE";
const LOOKUP = new Map();
for (const [card, list] of Object.entries(ORDINALS)) {
  for (const pair of list.split(" ")) {
    const [prime, ordinal] = pair.split(":");
    LOOKUP.set(prime, `${card}-${ordinal}`);
  }
}

const mod12 = (n) => ((n % 12) + 12) % 12;
const normalize = (pcs) => [...new Set(pcs.map(mod12))].sort((a, b) => a - b);

/** True when `a` is more packed than `b`, comparing from the last pitch class back (Rahn). */
function morePacked(a, b) {
  for (let i = a.length - 1; i >= 0; i--) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** The set's own transposition type: its most packed rotation, moved to start on 0. */
function tnType(pcs) {
  const s = normalize(pcs);
  let best = null;
  for (let r = 0; r < s.length; r++) {
    const rotation = s.slice(r).concat(s.slice(0, r));
    const t = rotation.map((pc) => mod12(pc - rotation[0]));
    if (!best || morePacked(t, best)) best = t;
  }
  return best ?? [];
}

/**
 * The prime form (Rahn) and the A/B letter of a set: "A" when the set's own
 * transposition type is the prime form, "B" when its inversion is, "" when the
 * set is its own inversion.
 */
export function setClass(pcs) {
  const own = tnType(pcs);
  const inverted = tnType(pcs.map((pc) => -pc));
  const prime = morePacked(inverted, own) ? inverted : own;
  const symmetric = own.join() === inverted.join();
  return { prime, letter: symmetric ? "" : own.join() === prime.join() ? "A" : "B" };
}

/**
 * The Forte name of a pitch-class set, such as "3-11B" for a major triad or
 * "4-27A" for a half-diminished seventh; null for sets of fewer than two or
 * more than ten pitch classes, which Forte's table does not name.
 */
export function forteName(pcs) {
  const set = normalize(pcs);
  const n = set.length;
  if (n < 2 || n > 10) return null;
  // Seven or more notes: the number is the complement's.
  const lookup = n > 6 ? Array.from({ length: 12 }, (_, pc) => pc).filter((pc) => !set.includes(pc)) : set;
  const name = LOOKUP.get(setClass(lookup).prime.map((pc) => DIGITS[pc]).join(""));
  if (!name) return null;
  const ordinal = name.split("-")[1];
  return `${n}-${ordinal}${setClass(set).letter}`;
}
