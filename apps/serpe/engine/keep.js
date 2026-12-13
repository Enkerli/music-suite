/* ── Keep: Serpe keeps what it just played, without a record button ─────────
   The retroactive takes plan (LIBRARY_SPEC §8): while Serpe plays, it
   remembers the last two minutes, and Keep turns any stretch of that memory
   into an `mtilt-take`, the same take every suite piece keeps, which the
   Take Player opens.

   What a Serpe take holds:
   - a notes lane per lane that played (mono Serpe: one lane, "Pattern"), as
     tracks of take.mid, on the notes and channels Serpe sent;
   - "Your taps": every tap given to Tap it in while it played (pointer, key
     or MIDI note), as a notes lane, so what you played against Serpe is kept
     beside what Serpe played;
   - "Patterns": each pattern on stage, as a marker in take.mid at the moment
     it went on stage ("Pattern: " and its full UPI (patterns typed, generated, tapped
     in, or reached through scenes and progressive notation);
     the prefix keeps a UPI such as E(3,8) from reading as a chord;
   - "Patterns as played" (state/patterns.json): each of those patterns with
     its UPI, tempo, grouping and swing, and what Serpe reads in it (family,
     recognised rhythms, feet, layers). Serpe's own pattern list keeps only
     the UPI; this keeps everything a take needs to be played and learnt from.

   Keep also writes one `pattern` item per distinct pattern into the shared
   library, each pointing back at the take it was played in, so the library
   can learn from patterns as well as from takes.

   Pure: no React, no clock, no DOM. main.jsx feeds the memory and calls
   keepTake(); engine/keep.test.js runs all of it in Node. Times are in ms on
   the performance.now() timeline. The MIDI and zip writers are the same as
   Twirl's Keep (apps/twirl, "keep-core"), until the suite has one shared copy. */

export const KEEP_SECS = 120;
export const KEEP_REACHES = ['since-change', 'bars4', 'bars8', 'bars16', 'since-play', 'everything'];
export const KEEP_REACH_NAMES = {
  'since-change': 'since the last pattern change', bars4: 'the last 4 bars', bars8: 'the last 8 bars',
  bars16: 'the last 16 bars', 'since-play': 'since Play', everything: 'everything it remembers',
};
const PPQ = 480;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** An empty memory. */
export function keepMemory() {
  return { hits: [], taps: [], changes: [], playFrom: null, oldest: null };
}

/** Forget what is older than `secs` before `now`, but keep the pattern that was on stage then. */
export function forget(mem, now, secs = KEEP_SECS) {
  const cut = now - secs * 1000;
  mem.oldest = mem.oldest == null ? now : Math.max(mem.oldest, cut);
  mem.hits = mem.hits.filter((x) => x.t >= cut);
  mem.taps = mem.taps.filter((x) => x.t >= cut);
  const before = mem.changes.filter((c) => c.t < cut);
  mem.changes = [...before.slice(-1), ...mem.changes.filter((c) => c.t >= cut)];
  return mem;
}

/** A note Serpe played: { t, lane, name, note, ch (1–16), vel, accent, ms }. */
export function rememberHit(mem, hit, secs = KEEP_SECS) {
  if (mem.oldest == null) mem.oldest = hit.t;
  mem.hits.push(hit);
  return forget(mem, hit.t, secs);
}
/** A tap given to Tap it in: { t, note? } (note when it came from a MIDI note). */
export function rememberTap(mem, tap, secs = KEEP_SECS) {
  if (mem.oldest == null) mem.oldest = tap.t;
  mem.taps.push(tap);
  return forget(mem, tap.t, secs);
}
/** What is on stage: { t, upi, label, tempo, group, swing }. Only a real change is kept, and a change
 *  that comes within 50 ms of the last one finishes it (the page settles over a render or two). */
export function rememberPattern(mem, c) {
  const same = (a) => a && a.upi === c.upi && a.label === c.label && a.tempo === c.tempo && a.group === c.group && a.swing === c.swing;
  const last = mem.changes.at(-1);
  if (last && c.t - last.t < 50 && mem.changes.length > 1) {
    mem.changes.pop();
    if (!same(mem.changes.at(-1))) mem.changes.push({ ...c, t: last.t });
    return mem;
  }
  if (!same(last)) mem.changes.push({ ...c });
  return mem;
}
/** Play pressed (Serpe's own transport). */
export function rememberPlay(mem, t) {
  mem.playFrom = t;
  if (mem.oldest == null) mem.oldest = t;
  return mem;
}

/** The last change of pattern, as the musicker hears it: a new UPI or label (not tempo or swing). */
export function lastPatternChange(mem) {
  for (let i = mem.changes.length - 1; i > 0; i--) {
    const a = mem.changes[i], b = mem.changes[i - 1];
    if (a.upi !== b.upi || a.label !== b.label) return a.t;
  }
  return null;
}

/** The stretch a Keep takes, in ms { from, to }, or null when there's nothing worth keeping.
 *  barMs: one bar (four beats) at the tempo playing now. */
export function keepWindow(reach, mem, now, barMs) {
  if (mem.oldest == null) return null;
  const bars = /^bars(\d+)$/.exec(reach);
  let from;
  if (bars) from = now - Number(bars[1]) * barMs;
  else if (reach === 'since-play') from = mem.playFrom ?? mem.oldest;
  else if (reach === 'everything') from = mem.oldest;
  else from = lastPatternChange(mem) ?? mem.playFrom ?? mem.oldest;
  from = Math.max(from, mem.oldest);
  if (!(now - from >= 250)) return null;
  const any = (xs) => xs.some((x) => x.t >= from && x.t <= now);
  if (!any(mem.hits) && !any(mem.taps)) return null;
  return { from, to: now };
}

/** Beats from `from`, following the tempo changes kept in memory. */
function beatClock(changes, from, fallbackBpm = 120) {
  const at0 = [...changes].reverse().find((c) => c.t <= from);
  const segs = [{ t: from, bpm: at0?.tempo || changes.find((c) => c.t > from)?.tempo || fallbackBpm }];
  for (const c of changes) if (c.t > from && c.tempo && c.tempo !== segs.at(-1).bpm) segs.push({ t: c.t, bpm: c.tempo });
  let b = 0;
  for (let i = 0; i < segs.length; i++) {
    segs[i].b = b;
    if (i + 1 < segs.length) b += (segs[i + 1].t - segs[i].t) / 60000 * segs[i].bpm;
  }
  const beat = (t) => {
    let s = segs[0];
    for (const x of segs) if (x.t <= t) s = x;
    return s.b + (t - s.t) / 60000 * s.bpm;
  };
  return { beat, bpm: segs[0].bpm, tempos: segs.slice(1).map((s) => ({ b: r3(s.b), bpm: s.bpm })) };
}

/** A type-1 Standard MIDI File: a conductor track (name, tempo and its changes, 4/4, markers),
 *  then a track per lane. tracks: [{ name, ch (0–15), notes: [{ b, len, note, vel }] }]; markers: [{ b, text }]. */
export function takeMidi({ name = '', bpm = 120, tempos = [], meter = [4, 4], markers = [], tracks = [] }) {
  const vlq = (n) => { const o = [n & 0x7f]; while ((n >>>= 7)) o.unshift((n & 0x7f) | 0x80); return o; };
  const text = (type, s) => { const b = [...new TextEncoder().encode(s)]; return [0xff, type, ...vlq(b.length), ...b]; };
  const tempo = (b) => { const us = Math.round(60e6 / b); return [0xff, 0x51, 3, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff]; };
  const tick = (b) => Math.max(0, Math.round(b * PPQ));
  const chunk = (events) => {
    events.sort((a, b) => a.t - b.t || a.k - b.k);
    const body = []; let last = 0;
    for (const e of events) { body.push(...vlq(e.t - last), ...e.bytes); last = e.t; }
    body.push(0, 0xff, 0x2f, 0);
    const n = body.length;
    return [0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, ...body];
  };
  const conductor = [{ t: 0, k: 0, bytes: text(3, name) }, { t: 0, k: 1, bytes: tempo(bpm) },
    { t: 0, k: 1, bytes: [0xff, 0x58, 4, meter[0], Math.round(Math.log2(meter[1])), 24, 8] },
    ...tempos.map((x) => ({ t: tick(x.b), k: 1, bytes: tempo(x.bpm) })),
    ...markers.map((m) => ({ t: tick(m.b), k: 2, bytes: text(6, m.text) }))];
  const out = [chunk(conductor)];
  for (const tr of tracks) {
    const ev = [{ t: 0, k: 0, bytes: text(3, tr.name) }], ch = tr.ch & 15;
    const notes = [...tr.notes].sort((a, b) => a.b - b.b);
    notes.forEach((n, i) => {
      let len = n.len;   // a note held into its own next one ends where that one starts
      for (let j = i + 1; j < notes.length && notes[j].b < n.b + len; j++) if (notes[j].note === n.note) { len = notes[j].b - n.b; break; }
      const on = tick(n.b), off = Math.max(on + 1, tick(n.b + len));
      ev.push({ t: on, k: 2, bytes: [0x90 | ch, n.note & 127, Math.max(1, Math.min(127, n.vel))] }, { t: off, k: 1, bytes: [0x80 | ch, n.note & 127, 0] });
    });
    out.push(chunk(ev));
  }
  const n = out.length;
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (n >> 8) & 0xff, n & 0xff, (PPQ >> 8) & 0xff, PPQ & 0xff, ...out.flat()]);
}

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** A .zip (stored, not compressed) of [{ name, data: Uint8Array }]. */
export function takeZip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], central = [];
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const head = (sig, extra) => {
      const hd = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0;
      const u32 = (x) => { hd.setUint32(o, x, true); o += 4; }, u16 = (x) => { hd.setUint16(o, x, true); o += 2; };
      u32(sig); if (extra) u16(20); u16(20); u16(0x0800); u16(0); u16(time); u16(date); u32(crc); u32(size); u32(size); u16(name.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(offset); }
      return new Uint8Array(hd.buffer);
    };
    const local = head(0x04034b50, false);
    parts.push(local, name, f.data);
    central.push(head(0x02014b50, true), name);
    offset += local.length + name.length + size;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

/** "2026-12-13 17-40-05", the start of a take folder's name. */
export function takeStamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

// Side stick, on channel 15: 16 is the suite's chord channel, which the Take Player reads chords from.
const TAP_NOTE = 37, TAP_CH = 15;

/**
 * Everything a Keep hands over: the take's files and the library items, in one zip's worth.
 * mem: the memory; w: keepWindow's { from, to }; when: a Date (the moment Keep was pressed);
 * describe(upi): what Serpe reads in a pattern { family, readings, feet, layers } (library-facets.js);
 * id(): a fresh library id. Returns { take, files, item, patternItems, folderName } or null.
 */
export function keepTake({ mem, w, when, reach, describe = () => ({}), id, title = 'Take', count = 1 }) {
  const { from, to } = w;
  const clock = beatClock(mem.changes, from);
  const at = (t) => r3(clock.beat(t)), secs = r3((to - from) / 1000);
  const inside = (x) => x.t >= from && x.t < to;

  // A track per lane, in the order the lanes first played.
  const byLane = new Map();
  for (const x of mem.hits.filter(inside)) {
    const key = `${x.lane}|${x.name}`;
    if (!byLane.has(key)) byLane.set(key, { name: x.name || `Lane ${x.lane + 1}`, ch: (x.ch || 1) - 1, notes: [] });
    const lenMs = Math.min(x.ms || 100, to - x.t);
    byLane.get(key).notes.push({ b: at(x.t), len: Math.max(0.01, r3(clock.beat(x.t + lenMs) - clock.beat(x.t))), note: x.note, vel: x.vel, accent: !!x.accent });
  }
  const tracks = [...byLane.values()], lanes = [];
  // Serpe's notes pick drums (its note list is General MIDI drums), whatever channel they go out on: the
  // role tells the Take Player to show them in boxes and sound them as drums.
  tracks.forEach((tr, i) => lanes.push({ id: `lane-${i + 1}`, kind: 'notes', role: 'drums', name: tr.name, track: i + 1 }));
  const taps = mem.taps.filter(inside);
  if (taps.length) {
    tracks.push({ name: 'Your taps', ch: TAP_CH - 1, notes: taps.map((x) => ({ b: at(x.t), len: 0.1, note: x.note ?? TAP_NOTE, vel: x.vel ?? 100 })) });
    lanes.push({ id: 'taps', kind: 'notes', role: 'drums', name: 'Your taps', track: tracks.length });
  }
  if (!tracks.length) return null;

  // The patterns on stage: the one playing at `from`, then each change, while they play.
  const onStage = [...mem.changes].reverse().find((c) => c.t <= from);
  const changes = [...(onStage ? [{ ...onStage, t: from }] : []), ...mem.changes.filter((c) => c.t > from && c.t < to)];
  const patterns = changes.map((c, i) => {
    const until = changes[i + 1]?.t ?? to;
    const d = describe(c.upi) || {};
    return { at: r3((c.t - from) / 1000), seconds: r3((until - c.t) / 1000), upi: c.upi, label: c.label || c.upi,
      tempo: c.tempo, group: c.group, swing: c.swing, family: d.family, readings: d.readings || [], feet: d.feet || [], layers: d.layers || [] };
  });
  const markers = [];
  // The "Pattern: " prefix keeps a UPI such as "E(3,8)" from reading as an E chord.
  patterns.forEach((p, i) => { if (i === 0 || p.upi !== patterns[i - 1].upi) markers.push({ b: at(from + p.at * 1000), text: `Pattern: ${p.upi}` }); });
  if (markers.length) lanes.push({ id: 'patterns', kind: 'markers', name: 'Patterns' });
  if (patterns.length) lanes.push({ id: 'patterns-played', kind: 'seed', name: 'Patterns as played', file: 'state/patterns.json' });

  const name = `${title} ${count}`, folderName = `${takeStamp(when)} ${name}`;
  const bars = /^bars(\d+)$/.exec(reach);
  const take = {
    format: 'mtilt-take', formatVersion: 1, piece: 'serpe', title: name, when: when.toISOString(), seconds: secs,
    clock: { bpm: clock.bpm, meter: '4/4', followed: false },
    keep: bars ? { reach: 'bars', bars: Number(bars[1]) } : { reach },
    files: { midi: 'take.mid' },
    lanes,
  };
  const enc = new TextEncoder(), dir = `Takes/Serpe/${folderName}/`, folder = `~/Music/MTILT/Takes/Serpe/${folderName}`;
  const json = (o) => enc.encode(JSON.stringify(o, null, 2) + '\n');
  const takeId = id(), notes = tracks.reduce((s, tr) => s + tr.notes.length, 0);

  // One pattern item per distinct UPI, each pointing back at the take.
  const distinct = new Map();
  for (const p of patterns) {
    const x = distinct.get(p.upi);
    if (x) x.seconds = r3(x.seconds + p.seconds); else distinct.set(p.upi, { ...p });
  }
  const join = (a) => [...new Set(a)].join(', ');
  const patternItems = [...distinct.values()].map((p) => ({
    envelope: 'enkerli-library-item', envelopeVersion: 1, id: id(), kind: 'pattern', format: 'upi', formatVersion: 1,
    title: p.label === p.upi ? p.upi : `${p.label} (${p.upi})`, creator: 'user', app: 'serpe', savedAt: take.when,
    provenance: { license: 'CC0-1.0', generator: { app: 'serpe' }, derivedFrom: [{ id: takeId, role: 'played-in-take' }] },
    facets: { family: p.family, readings: join(p.readings), feet: join(p.feet), layers: join(p.layers),
      tempo: p.tempo, seconds: p.seconds, fromTake: takeId, localOnly: true },
    tags: ['pattern', 'from-take'],
    payload: { upi: p.upi, label: p.label, tempo: p.tempo, group: p.group, swing: p.swing },
  }));
  const item = {
    envelope: 'enkerli-library-item', envelopeVersion: 1, id: takeId, kind: 'clip', format: 'mtilt-take', formatVersion: 1,
    title: `Serpe, ${name}`, creator: 'user', app: 'serpe', savedAt: take.when,
    provenance: { license: 'CC0-1.0', generator: { app: 'serpe' } },
    facets: { piece: 'serpe', seconds: secs, bpm: clock.bpm, meter: '4/4', notes,
      lanes: [...new Set(lanes.map((l) => l.kind))].join(','), keep: take.keep.reach,
      patterns: distinct.size, families: join(patterns.map((p) => p.family).filter(Boolean)),
      readings: join(patterns.flatMap((p) => p.readings)), taps: taps.length, localOnly: true },
    tags: ['take'],
    payload: { folder, take, patterns: patternItems.map((p) => p.id) },
  };
  const files = [
    { name: dir + 'take.json', data: json(take) },
    { name: dir + 'take.mid', data: takeMidi({ name: `Serpe take: ${name}`, bpm: clock.bpm, tempos: clock.tempos, markers, tracks }) },
    { name: dir + 'state/patterns.json', data: json({ format: 'serpe-take-patterns', formatVersion: 1, patterns }) },
    { name: `Library/items/${takeId}.json`, data: json(item) },
    ...patternItems.map((p) => ({ name: `Library/items/${p.id}.json`, data: json(p) })),
  ];
  return { take, files, item, patternItems, folderName, notes, taps: taps.length };
}
