/* Excerpt player: MIDI piano roll + CC2 breath, the rendered sound, and an optional voice input,
 * all on one time axis. Every [data-vane-player] element holding a <script type="application/json">
 * becomes a player. Media are URLs (sibling files on Pages, or data: URLs in a standalone page).
 * No dependencies. Public Domain (CC0-1.0), like the rest of the MTILT Suite. */
(() => {
  "use strict";

  // ── MIDI (SMF 0/1, PPQ, tempo map, running status) → notes with their expression ──
  // Global controllers: CC2 breath, CC11 expression. Per channel (so per note in MPE): pitch bend
  // (range from RPN 0, else 48 semitones on MPE member channels, 2 elsewhere), channel pressure or
  // polyphonic aftertouch, CC74 slide.
  function parseMIDI(buffer) {
    const d = new DataView(buffer), p = { i: 0 };
    const need = (n) => { if (p.i + n > d.byteLength) throw Error("Truncated MIDI file"); };
    const u16 = () => { need(2); const v = d.getUint16(p.i); p.i += 2; return v; };
    const u32 = () => { need(4); const v = d.getUint32(p.i); p.i += 4; return v; };
    const tag = () => { need(4); let s = ""; for (let k = 0; k < 4; k++) s += String.fromCharCode(d.getUint8(p.i++)); return s; };
    const vlq = (end) => { let v = 0, b, n = 0; do { if (p.i >= end || ++n > 4) throw Error("Bad MIDI length"); b = d.getUint8(p.i++); v = (v << 7) | (b & 127); } while (b & 128); return v; };
    if (tag() !== "MThd") throw Error("Not a Standard MIDI File");
    const hlen = u32(), format = u16(), tracks = u16(), ppq = u16();
    p.i = 8 + hlen;
    if (format > 1) throw Error("Only MIDI format 0 and 1 are supported");
    if (ppq & 0x8000 || !ppq) throw Error("SMPTE MIDI timing is not supported");
    const events = [], tempos = [{ tick: 0, tempo: 500000 }], raw = [], markerTicks = [];
    let maxTick = 0, meter = null;
    for (let tr = 0; tr < tracks && p.i < d.byteLength; tr++) {
      if (tag() !== "MTrk") throw Error("Expected MTrk");
      const len = u32(), end = Math.min(d.byteLength, p.i + len);   // (read the length first: p.i moves)
      const track = { name: "", events: [] }; raw.push(track);
      let tick = 0, running = 0;
      while (p.i < end) {
        tick += vlq(end);
        let st = d.getUint8(p.i);
        if (st < 128) { if (!running) throw Error("Bad running status"); st = running; } else { p.i++; running = st < 0xf0 ? st : 0; }
        if (st === 0xff) {
          const typ = d.getUint8(p.i++), l = vlq(end);
          need(l);
          const bytes = new Uint8Array(buffer, p.i, l);
          if (typ === 0x51 && l === 3) tempos.push({ tick, tempo: (bytes[0] << 16) | (bytes[1] << 8) | bytes[2] });
          else if (typ === 0x03 && !track.name) track.name = new TextDecoder().decode(bytes).trim();
          else if (typ === 0x58 && l >= 2 && !meter) meter = [bytes[0], 2 ** bytes[1]];
          else if (typ === 0x06) markerTicks.push({ tick, text: new TextDecoder().decode(bytes).trim() });
          if (typ !== 0x51 && typ !== 0x2f) track.events.push({ tick, bytes: [0xff, typ, ...bytes] });
          p.i += l;
          if (typ === 0x2f) { p.i = end; break; }
        } else if (st === 0xf0 || st === 0xf7) {
          p.i += vlq(end);
        } else {
          const type = st >> 4, ch = st & 15, a = d.getUint8(p.i++), b = type === 0xc || type === 0xd ? 0 : d.getUint8(p.i++);
          track.events.push({ tick, bytes: type === 0xc || type === 0xd ? [st, a] : [st, a, b] });
          if (type !== 0xc) events.push({ tick, type, ch, a, b, tr, order: events.length });
        }
      }
      maxTick = Math.max(maxTick, tick);
      track.end = tick;
      p.i = end;
    }
    tempos.sort((x, y) => x.tick - y.tick);
    const map = [];
    for (const t of tempos) { if (map.length && map.at(-1).tick === t.tick) map[map.length - 1] = t; else map.push(t); }
    let sec = 0;
    map.forEach((t, i) => { if (i) sec += (t.tick - map[i - 1].tick) * map[i - 1].tempo / 1e6 / ppq; t.sec = sec; });
    const toSec = (tick) => { let k = map.length - 1; while (k > 0 && map[k].tick > tick) k--; return map[k].sec + (tick - map[k].tick) * map[k].tempo / 1e6 / ppq; };
    events.sort((x, y) => x.tick - y.tick || x.order - y.order);
    // Parts: in a type-1 file with notes on more than one track, each such track is a part (a voice of a
    // quartet, say). A controller on a track without notes belongs to every part (part -1).
    const noteTracks = [...new Set(events.filter((e) => e.type === 9 && e.b > 0).map((e) => e.tr))].sort((a, b) => a - b);
    const partOf = new Map(noteTracks.length > 1 ? noteTracks.map((tr, i) => [tr, i]) : []);
    const parts = noteTracks.length > 1 ? noteTracks.map((tr, i) => ({ name: raw[tr].name || `Part ${i + 1}` })) : [];
    const active = new Map(), notes = [], cc = [], expr = [];
    const bend = {}, press = {}, poly = {}, slide = {}, range = {}, rpn = {};
    const push = (o, k, t, v) => (o[k] ||= []).push({ t, v });
    const chk = (e, part) => (parts.length ? part + "/" : "") + e.ch;   // a channel stream, per part
    for (const e of events) {
      const t = toSec(e.tick), part = partOf.get(e.tr) ?? (parts.length ? -1 : 0), key = (parts.length ? part + "/" : "") + e.ch + ":" + e.a;
      if (e.type === 11) {
        if (e.a === 2) cc.push({ t, v: e.b, part });
        else if (e.a === 11) expr.push({ t, v: e.b, part });
        else if (e.a === 74) push(slide, chk(e, part), t, e.b / 127);
        else if (e.a === 101 || e.a === 100) (rpn[chk(e, part)] ||= {})[e.a] = e.b;
        else if (e.a === 6 && rpn[chk(e, part)]?.[101] === 0 && rpn[chk(e, part)]?.[100] === 0) range[chk(e, part)] = e.b;
        continue;
      }
      if (e.type === 14) { push(bend, chk(e, part), t, (((e.b << 7) | e.a) - 8192) / 8192); continue; }
      if (e.type === 13) { push(press, chk(e, part), t, e.a / 127); continue; }
      if (e.type === 10) { push(poly, key, t, e.b / 127); continue; }
      if (e.type === 9 && e.b > 0) { (active.get(key) || active.set(key, []).get(key)).push({ t, n: e.a, vel: e.b, ch: e.ch, part: Math.max(0, part), k: chk(e, part) }); continue; }
      const q = active.get(key);
      if (q && q.length) { const n = q.shift(); n.end = Math.max(t, n.t + 0.005); notes.push(n); }
    }
    const duration = toSec(maxTick);
    for (const q of active.values()) for (const n of q) { n.end = Math.max(duration, n.t + 0.005); notes.push(n); }
    notes.sort((x, y) => x.t - y.t);
    const noteChans = new Set(notes.map((n) => n.k));
    const mpe = noteChans.size > 1 && [...noteChans].some((k) => bend[k] || press[k] || slide[k]);
    // A note's share of a channel stream: the value in force at its start, then every change until it ends.
    const span = (stream, n, scale = 1) => {
      if (!stream) return null;
      let k = 0; while (k < stream.length && stream[k].t <= n.t) k++;
      const out = [{ t: n.t, v: (k ? stream[k - 1].v : 0) * scale }];
      for (; k < stream.length && stream[k].t < n.end; k++) out.push({ t: stream[k].t, v: stream[k].v * scale });
      return out;
    };
    for (const n of notes) {
      const r = range[n.k] ?? (mpe && n.ch !== 0 && n.ch !== 15 ? 48 : 2);
      n.bend = span(bend[n.k], n, r);
      if (n.bend && !n.bend.some((b) => Math.abs(b.v) > 0.005)) n.bend = null;
      n.press = span(poly[n.k + ":" + n.n] || press[n.k], n);
      n.slide = span(slide[n.k], n);
    }
    const has = { breath: cc.length > 0, expr: expr.length > 0, pressure: notes.some((n) => n.press), slide: notes.some((n) => n.slide), bend: notes.some((n) => n.bend) };
    // Markers (meta 0x06), in seconds: chord names from GloriArp, ProgGenie and the like, or Vane's "Vane take: …".
    const markers = markerTicks.map((m) => ({ t: toSec(m.tick), text: m.text })).sort((a, b) => a.t - b.t);
    return { notes, cc, expr, markers, duration, last: notes.reduce((x, n) => Math.max(x, n.end), 0), mpe, has, parts, bpm: 60e6 / map[0].tempo, tempoChanges: map.length - 1,
      meter: meter || [4, 4], tempoMap: map.map((t) => ({ sec: t.sec, beat: t.tick / ppq, bpm: 60e6 / t.tempo })), raw: { ppq, toSec, tracks: raw } };
  }

  // The same MIDI played `k` times as slow (k = file tempo / new tempo) and `offset` seconds later; parts
  // from other files merged in. The drawing and the clock only ever see the result.
  function retime(m, k = 1, offset = 0) {
    if (k === 1 && !offset) return m;
    const T = (t) => t * k + offset, L = (list) => list && list.map((p) => ({ ...p, t: T(p.t) }));
    const notes = m.notes.map((n) => ({ ...n, t: T(n.t), end: T(n.end), bend: L(n.bend), press: L(n.press), slide: L(n.slide) }));
    return { ...m, notes, cc: L(m.cc), expr: L(m.expr), markers: L(m.markers || []), duration: T(m.duration), last: T(m.last), voiceOf: null, _pl: null,
      tempoMap: m.tempoMap && m.tempoMap.map((x) => ({ ...x, sec: T(x.sec), bpm: x.bpm / k })) };
  }
  function merge(list) { // [{ midi, name }] → one midi, a part each
    if (list.length === 1) return list[0].midi;
    const parts = [], notes = [], cc = [], expr = [], markers = [];
    for (const { midi, name } of list) {
      markers.push(...(midi.markers || []));
      const base = parts.length, inner = midi.parts.length ? midi.parts : [{ name }];
      inner.forEach((pt, i) => parts.push({ name: midi.parts.length ? `${name}: ${pt.name}` : name || `Part ${base + i + 1}` }));
      const P = (p) => (p < 0 ? -1 : base + p);
      for (const n of midi.notes) notes.push({ ...n, part: base + n.part, k: base + "/" + n.k });
      for (const p of midi.cc) cc.push({ ...p, part: midi.parts.length ? P(p.part) : base });
      for (const p of midi.expr) expr.push({ ...p, part: midi.parts.length ? P(p.part) : base });
    }
    const by = (a, b) => a.t - b.t, has = {};
    for (const key of ["breath", "expr", "pressure", "slide", "bend"]) has[key] = list.some((x) => x.midi.has[key]);
    return { notes: notes.sort(by), cc: cc.sort(by), expr: expr.sort(by), markers: markers.sort(by), duration: Math.max(...list.map((x) => x.midi.duration)), last: Math.max(...list.map((x) => x.midi.last)), mpe: list.some((x) => x.midi.mpe), has, parts, bpm: list[0].midi.bpm, tempoChanges: 0, meter: list[0].midi.meter, tempoMap: list[0].midi.tempoMap };
  }
  // A MIDI file's own name for the take: Vane's marker ("Vane take: …"), else the first track name.
  function nameOf(m) {
    const dec = (e) => new TextDecoder().decode(new Uint8Array(e.bytes.slice(2))).trim();
    for (const t of m.raw?.tracks || []) for (const e of t.events) if (e.bytes[0] === 0xff && [1, 3, 6].includes(e.bytes[1]) && /^Vane take:/i.test(dec(e))) return dec(e).replace(/^Vane take:\s*/i, "").replace(/\s*\(settings:[^)]*\)\s*$/i, "");
    return (m.raw?.tracks || []).find((t) => t.name)?.name || "";
  }
  // A controller list for one part (its own events and the ones meant for every part).
  const partList = (m, list, part) => (m.parts.length > 1 ? (m._pl ||= new Map()).get(list + part) || m._pl.set(list + part, m[list].filter((p) => p.part === part || p.part === -1)).get(list + part) : m[list]);

  // The last value at or before t in a {t, v} list (null before the first).
  const at = (list, t) => { if (!list || !list.length || t < list[0].t) return null; let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].t <= t) lo = m; else hi = m - 1; } return list[lo].v; };
  const chordAtTime = (spans, t) => spans.find((x) => t >= x.t && t < x.end) || null;
  // What is sounding at t: name, and how far the bend has taken it (named after the nearest pitch).
  function sounding(midi, t, offset = 0) {
    return midi.notes.filter((n) => t >= n.t + offset && t < n.end + offset).sort((a, b) => a.part - b.part || b.n - a.n).map((n) => {
      const semis = at(n.bend, t - offset) || 0, sung = n.n + semis, near = Math.round(sung), cents = Math.round((sung - near) * 100);
      const text = (midi.parts.length > 1 ? `${midi.parts[n.part]?.name}: ` : "") + pitch(near) + (cents ? ` ${cents > 0 ? "+" : "−"}${Math.abs(cents)}¢` : "") + (near !== n.n ? ` (${pitch(n.n)} bent)` : "");
      return { n, text, pressure: at(n.press, t - offset) };
    });
  }

  // ── Small helpers ──
  const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const pitch = (n) => NAMES[n % 12] + (Math.floor(n / 12) - 1);
  const fmt = (t) => { t = Math.max(0, t || 0); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}.${String(Math.floor((t % 1) * 10))}`; };
  const words = (t) => { t = Math.round(t || 0); const m = Math.floor(t / 60), s = t % 60; return (m ? `${m} min ` : "") + `${s} s`; };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v === true ? "" : v); }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };
  const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
  const link = (href, text) => el("a", { href, text, target: inFrame ? "_blank" : null, rel: inFrame ? "noopener" : null });

  async function peaksOf(buf, bins = 2400) {
    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const chans = [...Array(audio.numberOfChannels)].map((_, c) => audio.getChannelData(c));
    const len = chans[0].length, step = Math.max(1, Math.ceil(len / bins)), peaks = new Float32Array(Math.ceil(len / step) * 2);
    let top = 1e-6;
    for (let i = 0, k = 0; i < len; i += step, k += 2) {
      let lo = 0, hi = 0;
      for (let j = i; j < Math.min(len, i + step); j++) for (const ch of chans) { const v = ch[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
      peaks[k] = lo; peaks[k + 1] = hi; top = Math.max(top, hi, -lo);
    }
    // and the loudness (RMS) 100 times a second, for lining the MIDI up with the sound
    const hop = Math.round(audio.sampleRate / 100), env = new Float32Array(Math.ceil(len / hop));
    for (let f = 0; f < env.length; f++) { let e = 0, n = 0; for (let j = f * hop; j < Math.min(len, (f + 1) * hop); j++) for (const ch of chans) { e += ch[j] * ch[j]; n++; } env[f] = Math.sqrt(e / (n || 1)); }
    return { peaks, duration: audio.duration, top, env };
  }

  // Colours come from CSS custom properties, so the canvases follow light/dark like the page.
  const TOKENS = ["--vp-note", "--vp-note2", "--vp-cc", "--vp-breath", "--vp-expr", "--vp-pressure", "--vp-slide", "--vp-cell", "--vp-cell-now", "--vp-v0", "--vp-v1", "--vp-v2", "--vp-v3", "--vp-v4", "--vp-v5", "--vp-v6", "--vp-v7", "--vp-wave", "--vp-wave-in", "--vp-grid", "--vp-plot", "--vp-cc-bg", "--accent", "--muted", "--ink", "--ink2", "--bg", "--sunken"];
  const readTheme = (node) => { const cs = getComputedStyle(node); return Object.fromEntries(TOKENS.map((t) => [t.slice(2), cs.getPropertyValue(t).trim()])); };
  // The video always uses the light palette (it is a file, not a page that follows the reader's settings).
  const LIGHT = { "vp-note": "#2f6c70", "vp-note2": "#5b5f9e", "vp-cc": "#a8661a", "vp-breath": "#4b86c7", "vp-expr": "#2d9d8a", "vp-pressure": "#d28330", "vp-slide": "#a35bbf", "vp-cell": "#e6e0d4", "vp-cell-now": "#9fbfe0", "vp-v0": "#4b86c7", "vp-v1": "#d28330", "vp-v2": "#2d9d8a", "vp-v3": "#a35bbf", "vp-v4": "#c39529", "vp-v5": "#7a4cff", "vp-v6": "#1f4b78", "vp-v7": "#7a3f0e", "vp-wave": "#6b665b", "vp-wave-in": "#5b5f9e", "vp-grid": "#ddd4c4", "vp-plot": "#fbf8f1", "vp-cc-bg": "#f1ebdf", accent: "#9c4423", muted: "#6b665b", ink: "#2a2620", ink2: "#4a443a", bg: "#f4efe6", sunken: "#ece5d8" };

  // Shared horizontal layout: every lane maps time to x the same way, so the playheads line up.
  const LEFT = 44, RIGHT = 12;
  const xOf = (t, w, total) => LEFT + (t / total) * (w - LEFT - RIGHT);
  const tOf = (x, w, total) => clamp(((x - LEFT) / (w - LEFT - RIGHT)) * total, 0, total);

  // The expression sources, in the colours Vane uses for them.
  const SOURCES = [
    { id: "breath", label: "Breath (CC2)", token: "vp-breath" },
    { id: "expr", label: "Expression (CC11)", token: "vp-expr" },
    { id: "pressure", label: "Pressure", token: "vp-pressure" },
    { id: "slide", label: "Slide (CC74)", token: "vp-slide" },
  ];

  function drawRoll(c, w, h, s, t, th, big = 1) {
    const { midi, total, offset, labels } = s;
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    // The expression lane is there only when the take has breath, expression, pressure or slide: an empty
    // lane is not drawn, and the notes take its room.
    const hasExpr = !!midi && SOURCES.some((src) => midi.has[src.id]);
    const fs = 11 * big, top = 16 * big, ccH = hasExpr ? Math.max(56 * big, h * 0.26) : 0, gap = hasExpr ? 14 * big : 0;
    const rollBottom = hasExpr ? h - ccH - gap : h - 2, ccTop = rollBottom + gap, ccBottom = h - 2;
    const x = (time) => xOf(time, w, total), right = w - RIGHT;
    c.font = `${fs}px system-ui, sans-serif`;
    if (!midi) { c.fillStyle = th.muted; c.fillText("Loading…", LEFT, top + 20); return; }
    const ns = midi.notes;
    // Fit the bulk of the notes (2nd–98th percentile, bends included); strays sit on the edge rows, outlined.
    const reach = ns.flatMap((n) => n.bend ? [n.n + Math.min(0, ...n.bend.map((b) => b.v)), n.n + Math.max(0, ...n.bend.map((b) => b.v))] : [n.n]);
    const sorted = reach.sort((p, q) => p - q), pct = (f) => sorted[Math.round(f * (sorted.length - 1))];
    let lo = ns.length ? Math.floor(pct(0.02)) : 60, hi = ns.length ? Math.ceil(pct(0.98)) : 72;
    if (hi - lo < 12) { const mid = (hi + lo) / 2; lo = Math.round(mid - 6); hi = Math.round(mid + 6); }
    lo = clamp(lo - 2, 0, 127); hi = clamp(hi + 2, lo + 1, 127);
    const step = (rollBottom - top) / (hi - lo + 1), y = (n) => rollBottom - (n - lo + 1) * step, yc = (n) => y(n) + step / 2;
    // grid: C lines with labels, seconds
    c.lineWidth = 1;
    for (let n = lo; n <= hi; n++) {
      if (n % 12) continue;
      c.strokeStyle = th["vp-grid"]; c.beginPath(); c.moveTo(LEFT, y(n) + step); c.lineTo(right, y(n) + step); c.stroke();
      c.fillStyle = th.muted; c.fillText(pitch(n), 4, y(n) + step * 0.5 + fs * 0.35);
    }
    const tick = total > 120 ? 20 : total > 50 ? 10 : total > 20 ? 5 : total > 8 ? 2 : 1;
    for (let v = 0; v <= total; v += tick) {
      const px = x(v); c.strokeStyle = th["vp-grid"]; c.beginPath(); c.moveTo(px, top); c.lineTo(px, ccBottom); c.stroke();
      c.fillStyle = th.muted; c.fillText(v + "s", px + 3, top - 4);
    }
    // notes: a bar at the played pitch; a bent note also gets its pitch trace, as thick as its pressure
    const thick = (n, time) => { const pr = at(n.press, time); return pr == null ? Math.max(2, step * 0.45) : 1.5 * big + pr * Math.max(2, step * 0.9 - 1.5 * big); };
    for (const n of ns) {
      const x0 = x(n.t + offset), x1 = Math.max(x0 + 2, x(n.end + offset)), row = clamp(n.n, lo, hi);
      const playing = t >= n.t + offset && t < n.end + offset, colour = coloured(midi) ? voiceColour(midi, n, th) : n.ch % 2 ? th["vp-note2"] : th["vp-note"];
      if (row !== n.n) { c.strokeStyle = colour; c.lineWidth = 1; c.strokeRect(x0 + 0.5, y(row) + 1.5, Math.max(3, x1 - x0 - 1), Math.max(2, step - 3)); continue; }
      c.fillStyle = colour;
      c.globalAlpha = n.bend ? (playing ? 0.35 : 0.22) : playing ? 1 : 0.78;
      c.fillRect(x0, y(n.n) + 1, x1 - x0, Math.max(2, step - 2));
      c.globalAlpha = 1;
      if (n.bend || n.press) {
        // segments between changes, each at the pitch and pressure in force
        const pts = [...new Set([n.t, ...(n.bend || []).map((b) => b.t), ...(n.press || []).map((b) => b.t), n.end])].sort((p, q) => p - q);
        c.strokeStyle = colour; c.lineCap = "round"; c.globalAlpha = playing ? 1 : 0.85;
        for (let k = 0; k < pts.length - 1; k++) {
          const ta = pts[k], tb = pts[k + 1], pa = n.n + (at(n.bend, ta) || 0), pb = n.n + (at(n.bend, tb) || 0);
          c.lineWidth = thick(n, ta); c.beginPath(); c.moveTo(x(ta + offset), yc(clamp(pa, lo, hi))); c.lineTo(x(tb + offset), yc(clamp(k === pts.length - 2 ? pa : pb, lo, hi))); c.stroke();
        }
        c.globalAlpha = 1; c.lineCap = "butt";
      }
      if (playing) { c.strokeStyle = th.accent; c.lineWidth = 1.5 * big; c.strokeRect(x0 - 1, y(n.n), x1 - x0 + 2, Math.max(3, step)); }
      if (labels && x1 - x0 > 26 * big && step > 11 * big && !n.bend) { c.fillStyle = th["vp-plot"]; c.fillText(pitch(n.n), x0 + 3, y(n.n) + step / 2 + fs * 0.35); }
      else if (labels && n.bend && x1 - x0 > 26 * big && step > 8 * big) { c.fillStyle = th.ink2; c.fillText(pitch(n.n), x0 + 2, y(n.n) - 2); }
    }
    // expression lane: whichever sources the take has (and the reader has left on)
    if (hasExpr) drawExpr();
    playhead(c, x(t), 0, h, th, big);

    function drawExpr() {
      c.fillStyle = th["vp-cc-bg"]; c.fillRect(LEFT, ccTop, right - LEFT, ccBottom - ccTop);
      const shown = SOURCES.filter((src) => midi.has[src.id] && s.show[src.id] !== false);
      c.fillStyle = th.muted;
      if (shown.length === 1 && shown[0].id === "breath") { c.fillText("CC2", 4, ccTop + fs); c.fillText("breath", 4, ccTop + fs * 2.2); }
      else c.fillText("expr.", 4, ccTop + fs);
      const cy = (v) => ccBottom - v * (ccBottom - ccTop);
      const stair = (list, xEnd, endless) => {
        c.beginPath(); let last = null;
        for (const p of list) { const px = x(p.t + offset), py = cy(p.v); if (last == null) c.moveTo(px, py); else { c.lineTo(px, last); c.lineTo(px, py); } last = py; }
        if (last != null) c.lineTo(endless ? right : xEnd, last); c.stroke();
      };
      for (const src of shown) {
        c.strokeStyle = th[src.token]; c.lineWidth = 1.6 * big;
        if (src.id === "breath" || src.id === "expr") {
          // one curve; with parts, one per part in its colour (expression dashed)
          const list = src.id === "breath" ? "cc" : "expr";
          if (midi.parts.length > 1 && src.id === "expr") c.setLineDash([5 * big, 3 * big]);
          if (midi.parts.length > 1) midi.parts.forEach((pt, i) => { if (pt.hidden) return; c.strokeStyle = th[VOICES[i % VOICES.length]]; stair(partList(midi, list, i).map((p) => ({ t: p.t, v: p.v / 127 })), 0, true); });
          else stair(midi[list].map((p) => ({ t: p.t, v: p.v / 127 })), 0, true);
          c.setLineDash([]);
        } else {
          // per note: in MPE or with parts each in its voice's colour (as on the roll and the span), slide dashed
          const key = src.id === "pressure" ? "press" : "slide";
          if (coloured(midi) && src.id === "slide") c.setLineDash([5 * big, 3 * big]);
          for (const n of ns) if (n[key]) { if (coloured(midi)) c.strokeStyle = voiceColour(midi, n, th); stair(n[key], x(n.end + offset)); }
          c.setLineDash([]);
        }
      }
    }
  }

  // ── The span, as in Vane's Play view: one cell per note over the range, the cells of the notes
  // sounding lit; each sounding note a mark at its note plus its bend, as wide as its pressure or the
  // breath (CC2/CC11), whichever is stronger, with a dot as high as its slide. MPE voices take Vane's voice colours.
  const VOICES = ["vp-v0", "vp-v1", "vp-v2", "vp-v3", "vp-v4", "vp-v5", "vp-v6", "vp-v7"];
  function spanRange(midi) {
    const ns = midi.notes, lo = ns.length ? Math.min(...ns.map((n) => n.n + Math.min(0, ...(n.bend || []).map((b) => b.v)))) : 60;
    const hi = ns.length ? Math.max(...ns.map((n) => n.n + Math.max(0, ...(n.bend || []).map((b) => b.v)))) : 72;
    return { lo: Math.min(36, Math.floor(lo) - 2), hi: Math.max(96, Math.ceil(hi) + 2) };
  }
  // Colours: one per part when there are parts, else one per MPE voice (channel), else none.
  const coloured = (midi) => midi.parts.length > 1 || midi.mpe;
  function voiceColour(midi, n, th) {
    if (midi.parts.length > 1) return th[VOICES[n.part % VOICES.length]];
    if (!midi.mpe) return th.ink;
    midi.voiceOf ||= new Map([...new Set(midi.notes.map((x) => x.k))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).map((k, i) => [k, i]));
    return th[VOICES[midi.voiceOf.get(n.k) % VOICES.length]];
  }
  function drawSpan(c, w, h, s, t, th, big = 1) {
    const { midi, offset } = s;
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    if (!midi) return;
    const R = spanRange(midi), cells = R.hi - R.lo + 1, labelH = 13 * big, cellsH = h - labelH;
    const x0 = LEFT, cw = (w - LEFT - RIGHT) / cells, cx = (m) => x0 + (m - R.lo + 0.5) * cw;
    const now = sounding(midi, t, offset), lit = new Set(now.map((p) => Math.round(p.n.n + (at(p.n.bend, t - offset) || 0))));
    for (let m = R.lo; m <= R.hi; m++) {
      c.fillStyle = lit.has(m) ? th["vp-cell-now"] : th["vp-cell"];
      c.fillRect(x0 + (m - R.lo) * cw + 0.5, 3 * big, Math.max(1, cw - 1), cellsH - 6 * big);
    }
    c.fillStyle = th.muted; c.font = `${11 * big}px ui-monospace, monospace`; c.textAlign = "center";
    for (let m = Math.ceil(R.lo / 12) * 12; m <= R.hi; m += 12) c.fillText(pitch(m), cx(m), h - 2 * big);
    c.textAlign = "start";
    for (const p of now) {
      const n = p.n, tt = t - offset, sung = n.n + (at(n.bend, tt) || 0);
      const press = Math.max(p.pressure ?? 0, (at(partList(midi, "cc", n.part), tt) ?? 0) / 127, (at(partList(midi, "expr", n.part), tt) ?? 0) / 127);
      const slide = at(n.slide, tt) ?? 0.5, col = voiceColour(midi, n, th), mx = cx(clamp(sung, R.lo, R.hi)), mw = (3 + clamp(press, 0, 1) * 9) * big;
      c.globalAlpha = 0.9; c.fillStyle = col; c.fillRect(mx - mw / 2, 0, mw, cellsH);
      c.globalAlpha = 1; const dy = 3 * big + (1 - clamp(slide, 0, 1)) * (cellsH - 6 * big), r = 7 * big;
      c.beginPath(); c.arc(mx, dy, r, 0, 2 * Math.PI); c.fillStyle = col; c.fill(); c.lineWidth = 2 * big; c.strokeStyle = th["vp-plot"]; c.stroke();
    }
  }

  // ── The chord lane: each chord a block over the time it sounds, named, the one at the playhead lit.
  // Its spans come from chords.js (the suite's theory core); without that script there is no lane.
  function drawChords(c, w, h, s, t, th, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    c.fillStyle = th["vp-cc-bg"]; c.fillRect(LEFT, 0, w - LEFT - RIGHT, h);
    const fs = 12 * big;
    c.font = `${11 * big}px system-ui, sans-serif`; c.fillStyle = th.muted; c.fillText("chords", 4, h / 2 + 4 * big);
    const spans = s.lane?.spans || [], x = (time) => xOf(time, w, s.total);
    for (const sp of spans) {
      const x0 = x(sp.t), x1 = Math.max(x0 + 3, x(sp.end)), now = t >= sp.t && t < sp.end;
      c.fillStyle = now ? th["vp-cell-now"] : th["vp-cell"];
      c.fillRect(x0 + 0.5, 2 * big, x1 - x0 - 1, h - 4 * big);
      if (now) { c.strokeStyle = th.accent; c.lineWidth = 1.5 * big; c.strokeRect(x0 + 0.5, 2 * big, x1 - x0 - 1, h - 4 * big); }
      // the name, cut to the block (a full name is in "Now" and in the lane's description)
      c.save(); c.beginPath(); c.rect(x0 + 3 * big, 0, Math.max(0, x1 - x0 - 6 * big), h); c.clip();
      c.font = `${now ? 600 : 500} ${fs}px system-ui, sans-serif`; c.fillStyle = th.ink;
      c.fillText(sp.name, x0 + 5 * big, h / 2 + fs * 0.36);
      c.restore();
    }
    playhead(c, x(t), 0, h, th, big);
  }

  // ── The marks lane: a take's gesture lane (what changed on the sheet, and when), a row per who did it,
  // each change a tick named as far as there's room, the latest one at the playhead lit.
  // rows: [{ name, short, marks: [{ t, text }] }], t already on the MIDI's time line.
  function drawMarks(c, w, h, rows, total, t, th, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    c.fillStyle = th["vp-cc-bg"]; c.fillRect(LEFT, 0, w - LEFT - RIGHT, h);
    const rh = h / Math.max(1, rows.length), fs = 11 * big, x = (time) => xOf(time, w, total);
    rows.forEach((row, r) => {
      const y0 = r * rh, mid = y0 + rh / 2, yours = row.short === "you" || rows.length === 1, col = yours ? th.accent : th.muted;
      c.font = `${fs}px system-ui, sans-serif`; c.fillStyle = th.muted; c.fillText(row.short || "", 4, mid + fs * 0.36);
      if (r) { c.fillStyle = th["vp-grid"]; c.fillRect(LEFT, y0, w - LEFT - RIGHT, 1); }
      const now = lastMark(row.marks, t);
      row.marks.forEach((m, i) => {
        const x0 = x(m.t), lit = m === now, next = row.marks[i + 1];
        c.fillStyle = col; c.globalAlpha = lit || yours ? 1 : 0.6;
        c.fillRect(x0 - (lit ? 1.5 : 0.75) * big, y0 + 3 * big, (lit ? 3 : 1.5) * big, rh - 6 * big);
        c.globalAlpha = 1;
        if (!yours && !lit) return;   // the loops' own changes are many: named only at the playhead
        // the name, cut where the next change begins
        const room = (next ? x(next.t) : w - RIGHT) - x0 - 8 * big;
        if (room < 18 * big) return;
        c.save(); c.beginPath(); c.rect(x0 + 4 * big, y0, room, rh); c.clip();
        c.font = `${lit ? 600 : 400} ${fs}px system-ui, sans-serif`; c.fillStyle = th.ink;
        c.fillText(m.text, x0 + 5 * big, mid + fs * 0.36);
        c.restore();
      });
    });
    playhead(c, x(t), 0, h, th, big);
  }
  // ── The grid view: the notes as they sound, lit on an isomorphic grid (each step across or up is
  // always the same interval, so a chord or a run keeps its shape wherever it sits). Hex grids in rows,
  // each odd row shifted half a cell right; a square grid in plain rows. right/upRight/up are semitones.
  // Lying down (as a lane) a grid is wide; standing upright (beside the lanes) it takes the shape in `tall`,
  // as a controller does on a desk. Exquis upright is the device itself: 11 rows of 6 and 5 (`short`: the
  // odd rows one cell shorter), semitones across and thirds up, as its user guide says it starts.
  const GRIDS = {
    exquis: { name: "Hex, Exquis (thirds)", hex: true, right: 1, upRight: 4, cols: 12, short: true, tall: { cols: 6, rows: 11 }, about: "right a semitone, up-right a major third, up-left a minor third, as Exquis starts" },
    harmonic: { name: "Hex, harmonic table", hex: true, right: 4, upRight: 7, cols: 9, tall: { cols: 5, rows: 9 }, about: "right a major third, up-right a fifth, up-left a minor third" },
    wicki: { name: "Hex, Wicki-Hayden", hex: true, right: 2, upRight: 7, cols: 8, tall: { cols: 5, rows: 9 }, about: "right a whole tone, up-right a fifth, up-left a fourth" },
    fourths: { name: "Square, in fourths", hex: false, right: 1, up: 5, cols: 12, tall: { cols: 6, rows: 9 }, about: "right a semitone, up a fourth" },
  };
  const gridPitch = (L, base, c, r) => L.hex ? base + L.right * c + (2 * L.upRight - L.right) * Math.floor(r / 2) + (r % 2 ? L.upRight : 0) : base + L.right * c + L.up * r;
  /** The grid for a set of notes: the fewest rows (3 to 12 lying down; from its own height to 16 upright) that
   *  hold every note, its lowest cell as close below the lowest note as it can be.
   *  → { id, ...layout, cols, rows, upright, base, cells: [{ c, r, n }], outside: [notes] } */
  function gridLayout(id, notes, { upright = false } = {}) {
    const L = GRIDS[id] || GRIDS.exquis, want = [...new Set(notes)].sort((a, b) => a - b);
    const lo = want.length ? want[0] : 60, up = upright && !!L.tall, cols = up ? L.tall.cols : L.cols, short = up && L.short;
    const cellsOf = (base, rows) => { const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols - (short && r % 2 ? 1 : 0); c++) out.push({ c, r, n: gridPitch(L, base, c, r) }); return out; };
    let best = null;
    for (let rows = up ? L.tall.rows : 3; rows <= (up ? 16 : 12) && !(best && !best.outside.length); rows++) {
      for (let base = lo; base >= lo - 24; base--) {
        const cells = cellsOf(base, rows), has = new Set(cells.map((x) => x.n)), outside = want.filter((n) => !has.has(n));
        if (!best || outside.length < best.outside.length) best = { ...L, id, cols, rows, upright: up, base, cells, outside };
        if (!outside.length) break;
      }
    }
    return best;
  }
  // How tall a grid is for its width (its cells' own proportions).
  const gridRatio = (g) => g.hex ? (1.5 * g.rows + 0.5) / (Math.sqrt(3) * (g.cols + 0.5)) : g.rows / g.cols;
  // Where each cell sits, and its size, in a w × h box (centred).
  function gridGeometry(g, w, h) {
    if (g.hex) {
      const R = Math.min(w / (Math.sqrt(3) * (g.cols + 0.5)), h / (1.5 * g.rows + 0.5)), cw = Math.sqrt(3) * R;
      const x0 = (w - cw * (g.cols + 0.5)) / 2 + cw / 2, y0 = (h + R * (1.5 * g.rows - 1.5)) / 2;   // the bottom row's centres
      return { R, at: (c, r) => [x0 + c * cw + (r % 2 ? cw / 2 : 0), y0 - r * 1.5 * R] };
    }
    const side = Math.min(w / g.cols, h / g.rows), x0 = (w - side * g.cols) / 2 + side / 2, y0 = (h + side * g.rows) / 2 - side / 2;
    return { R: side / 2, at: (c, r) => [x0 + c * side, y0 - r * side] };
  }
  function drawGrid(c, w, h, g, s, t, th, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    if (!g) return;
    const { R, at: pos } = gridGeometry(g, w, h), midi = s.midi;
    const now = midi ? sounding(midi, t, s.offset) : [], lit = new Map();
    for (const p of now) { const m = Math.round(p.n.n + (at(p.n.bend, t - s.offset) || 0)); if (!lit.has(m)) lit.set(m, p); }
    const shape = (x, y, k) => {
      c.beginPath();
      if (g.hex) for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; c[i ? "lineTo" : "moveTo"](x + k * Math.cos(a), y + k * Math.sin(a)); }
      else c.rect(x - k * 0.92, y - k * 0.92, k * 1.84, k * 1.84);
      c.closePath();
    };
    const fs = Math.max(8, Math.min(13 * big, R * 0.55));
    c.textAlign = "center"; c.textBaseline = "middle";
    for (const cell of g.cells) {
      const [x, y] = pos(cell.c, cell.r), p = lit.get(cell.n);
      shape(x, y, R * 0.94);
      c.fillStyle = p ? th["vp-cell-now"] : th["vp-cell"]; c.globalAlpha = p || cell.n % 12 === 0 ? 1 : 0.7; c.fill(); c.globalAlpha = 1;
      if (p && coloured(midi)) { c.beginPath(); c.arc(x, y, R * 0.42, 0, 2 * Math.PI); c.fillStyle = voiceColour(midi, p.n, th); c.fill(); }
      if (s.labels && R > 9) {
        c.font = `${p ? 700 : 400} ${fs}px system-ui, sans-serif`; c.fillStyle = p ? th.ink : th.muted;
        c.fillText(cell.n % 12 === 0 ? pitch(cell.n) : NAMES[((cell.n % 12) + 12) % 12], x, y + (p && coloured(midi) ? R * 0.62 : 0));
      }
    }
    c.textAlign = "start"; c.textBaseline = "alphabetic";
  }
  // ── TUBS (time unit box system): a row per voice or drum, a box per step, filled where a note starts.
  // Steps are counted from the start of the file, in its tempo map and its first time signature (4/4 when
  // it names none). A drum part (MIDI channel 10, or every note of a take that says it is drums, as Serpe's
  // do) gets a row per drum; pitched parts get a row per pitch while that keeps to 16 rows in all, else a row each.
  const TUBS_STEPS = {
    "8": { name: "1/8", per: 2 }, "16": { name: "1/16", per: 4 }, "16t": { name: "1/16 triplets", per: 6 }, "32": { name: "1/32", per: 8 },
  };
  const DRUMS = ["Kick 2", "Kick", "Side stick", "Snare", "Clap", "Snare 2", "Low floor tom", "Closed hat", "High floor tom", "Pedal hat", "Low tom", "Open hat", "Low-mid tom", "High-mid tom", "Crash", "High tom", "Ride", "China", "Ride bell", "Tambourine", "Splash", "Cowbell", "Crash 2", "Vibraslap", "Ride 2", "High bongo", "Low bongo", "Muted conga", "Open conga", "Low conga", "High timbale", "Low timbale", "High agogo", "Low agogo", "Cabasa", "Maracas", "Short whistle", "Long whistle", "Short guiro", "Long guiro", "Claves", "High wood block", "Low wood block", "Muted cuica", "Open cuica", "Muted triangle", "Open triangle"];
  const drumName = (n) => DRUMS[n - 35] || pitch(n);
  /** Seconds → beats (quarter notes), through a tempo map [{ sec, beat, bpm }]. */
  function beatOf(map, t) {
    let k = map.length - 1; while (k > 0 && map[k].sec > t) k--;
    return map[k].beat + ((t - map[k].sec) * map[k].bpm) / 60;
  }
  /** The boxes for a take. → { step, per, perBar, meter, rows: [{ label, part, drum, n }], hits: [{ row, step, vel, part, n }],
   *  steps, bars, loose (notes more than a quarter of a step off their box), beat(t) } */
  function tubsLayout(midi, step = "16", { drums: allDrums = false } = {}) {
    if (!TUBS_STEPS[step]) step = "16";
    const isDrum = (n) => allDrums || n.ch === 9;
    const per = TUBS_STEPS[step].per, meter = midi.meter || [4, 4], perBar = Math.max(1, Math.round((meter[0] * per * 4) / meter[1]));
    const map = midi.tempoMap?.length ? midi.tempoMap : [{ sec: 0, beat: 0, bpm: midi.bpm || 120 }];
    const parts = midi.parts.length > 1 ? midi.parts.map((p, i) => ({ name: p.name, i })) : [{ name: "", i: 0 }];
    const of = (i) => midi.notes.filter((n) => n.part === i || (parts.length === 1 && i === 0));
    const pitched = parts.map((p) => [...new Set(of(p.i).filter((n) => !isDrum(n)).map((n) => n.n))].sort((a, b) => b - a));
    const drums = parts.map((p) => [...new Set(of(p.i).filter(isDrum).map((n) => n.n))].sort((a, b) => b - a));
    const byPitch = pitched.reduce((x, l) => x + l.length, 0) + drums.reduce((x, l) => x + l.length, 0) <= 16;
    const rows = [], rowOf = new Map();
    const add = (key, row) => { rowOf.set(key, rows.length); rows.push(row); };
    parts.forEach((p, k) => {
      const lead = parts.length > 1 ? `${p.name}: ` : "";
      if (pitched[k].length) {
        if (byPitch) for (const n of pitched[k]) add(`${p.i}/p${n}`, { label: lead + pitch(n), part: p.i, drum: false, n });
        else add(`${p.i}/p`, { label: p.name || "Notes", part: p.i, drum: false, n: null });
      }
      for (const n of drums[k]) add(`${p.i}/d${n}`, { label: lead + drumName(n), part: p.i, drum: true, n });
    });
    const hits = new Map();
    let loose = 0, last = 0;
    for (const n of midi.notes) {
      const part = parts.length > 1 ? n.part : 0, row = rowOf.get(isDrum(n) ? `${part}/d${n.n}` : byPitch ? `${part}/p${n.n}` : `${part}/p`);
      if (row == null) continue;
      const x = beatOf(map, n.t) * per, at = Math.round(x);
      if (Math.abs(x - at) > 0.25) loose++;
      last = Math.max(last, at);
      const key = row + ":" + at, had = hits.get(key);
      if (!had || n.vel > had.vel) hits.set(key, { row, step: at, vel: n.vel, part, n: n.n });
    }
    const end = Math.max(last + 1, Math.ceil(beatOf(map, midi.duration || 0) * per));
    const bars = Math.max(1, Math.ceil(end / perBar));
    return { step, per, perBar, meter, rows, hits: [...hits.values()].sort((a, b) => a.step - b.step || a.row - b.row), steps: bars * perBar, bars, loose, beat: (t) => beatOf(map, t) };
  }
  // A page of two bars (one when a bar has more than 32 boxes) around the playhead.
  function drawTubs(c, w, h, L, s, t, th, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    if (!L || !L.rows.length) return;
    const midi = s.midi, map = midi?.tempoMap?.length ? midi.tempoMap : null;
    const nowStep = Math.floor((map ? beatOf(map, t) : L.beat(t)) * L.per + 1e-6);
    const page = L.perBar > 32 ? L.perBar : 2 * L.perBar, first = clamp(Math.floor(Math.max(0, nowStep) / page) * page, 0, Math.max(0, L.steps - 1));
    const fs = Math.max(9, Math.min(12 * big, (h - 18 * big) / L.rows.length * 0.6));
    c.font = `400 ${fs}px system-ui, sans-serif`;
    const labelW = Math.min(w * 0.3, Math.max(40 * big, ...L.rows.map((r) => c.measureText(r.label).width + 14 * big)));
    const head = 16 * big, x0 = labelW, bw = (w - x0 - RIGHT) / page, rh = (h - head - 2) / L.rows.length;
    const colour = (part) => (midi && midi.parts.length > 1 ? th[VOICES[part % VOICES.length]] : th["vp-note"]);
    c.textBaseline = "middle";
    // The header: the bar's number on its first box, the beat's number on the others that start a beat.
    for (let k = 0; k < page && first + k < L.steps; k++) {
      const st = first + k, x = x0 + k * bw;
      if (st === nowStep) { c.fillStyle = th["vp-cell-now"]; c.fillRect(x, head, bw, h - head); }
      if (st % L.per === 0) {
        const inBar = st % L.perBar, beatNo = Math.floor(inBar / L.per) + 1;
        c.fillStyle = inBar === 0 ? th.ink : th.muted; c.font = `${inBar === 0 ? 700 : 400} ${Math.min(fs, 11 * big)}px system-ui, sans-serif`;
        c.fillText(inBar === 0 ? `Bar ${Math.floor(st / L.perBar) + 1}` : String(beatNo), x + 2, head / 2);
      }
    }
    c.font = `400 ${fs}px system-ui, sans-serif`;
    const hit = new Map(L.hits.filter((x) => x.step >= first && x.step < first + page).map((x) => [x.row + ":" + x.step, x]));
    L.rows.forEach((row, r) => {
      const y = head + r * rh, hidden = s.hidden?.has(row.part) && midi?.parts.length > 1;
      c.globalAlpha = hidden ? 0.35 : 1;
      if (midi && midi.parts.length > 1) { c.fillStyle = colour(row.part); c.fillRect(0, y + 2, 3 * big, rh - 4); }
      c.fillStyle = th.ink; c.fillText(row.label, 7 * big, y + rh / 2);
      for (let k = 0; k < page && first + k < L.steps; k++) {
        const st = first + k, x = x0 + k * bw, p = hit.get(r + ":" + st), pad = Math.max(1, Math.min(bw, rh) * 0.1);
        c.fillStyle = th["vp-cell"]; c.globalAlpha = (hidden ? 0.35 : 1) * (st % L.per === 0 ? 1 : 0.6);
        c.fillRect(x + pad / 2, y + pad / 2, bw - pad, rh - pad);
        if (p) {
          c.globalAlpha = (hidden ? 0.35 : 1) * (0.4 + (0.6 * p.vel) / 127); c.fillStyle = colour(row.part);
          c.fillRect(x + pad, y + pad, bw - 2 * pad, rh - 2 * pad);
          if (st === nowStep && !hidden) { c.globalAlpha = 1; c.strokeStyle = th.accent; c.lineWidth = 2 * big; c.strokeRect(x + pad, y + pad, bw - 2 * pad, rh - 2 * pad); }
        }
      }
      c.globalAlpha = 1;
    });
    // Bar lines.
    c.fillStyle = th.ink;
    for (let k = 0; k <= page; k++) if ((first + k) % L.perBar === 0) c.fillRect(x0 + k * bw - 1, head, 1.5 * big, h - head);
    c.textBaseline = "alphabetic";
  }
  // ── The spectrogram: the take's own sound as frequencies over time, worked out in the page (no server).
  // A short-time Fourier transform (Hann window), shown on a log-frequency axis from 40 Hz up, with the
  // brightness line over it: the spectral centroid, the one timbre descriptor with a clear acoustic correlate.
  function fft(re, im) {   // in place, radix 2; length a power of two
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const p = i + k, q = p + half, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
          re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  /** Mono samples → { fps, hop, size, frames, rows, fLo, fHi, data: Uint8Array(frames × rows, row 0 lowest, 0..255 over 80 dB),
   *  centroid: Float32Array (Hz, NaN where it's 40 dB below the loudest frame), at(t) → frame } */
  async function spectrumOf(x, rate, { rows = 160, fLo = 40, maxFrames = 15000, slice = 400 } = {}) {
    const size = rate > 50000 ? 2048 : 1024, hop = Math.max(Math.round(rate / 50), Math.ceil(x.length / maxFrames));
    const frames = Math.max(1, Math.floor((x.length - size) / hop) + 1), half = size / 2, binHz = rate / size;
    const fHi = Math.min(16000, rate / 2), lf0 = Math.log(fLo), lf1 = Math.log(fHi);
    // Each display row covers a band of bins (at least the nearest one, where bins are wider than rows).
    const lo = new Int32Array(rows), hi = new Int32Array(rows);
    for (let r = 0; r < rows; r++) {
      const a = Math.exp(lf0 + ((lf1 - lf0) * r) / rows) / binHz, b = Math.exp(lf0 + ((lf1 - lf0) * (r + 1)) / rows) / binHz;
      lo[r] = Math.min(half - 1, Math.round(a)); hi[r] = Math.min(half - 1, Math.max(lo[r], Math.round(b) - 1));
    }
    const win = new Float32Array(size).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
    const re = new Float32Array(size), im = new Float32Array(size), db = new Float32Array(frames * rows), centroid = new Float32Array(frames), loud = new Float32Array(frames);
    let top = -Infinity;
    for (let f = 0; f < frames; f++) {
      if (slice && f && f % slice === 0) await new Promise((ok) => setTimeout(ok, 0));   // stay responsive on long takes
      const o = f * hop;
      let e = 0;
      for (let i = 0; i < size; i++) { const v = x[o + i] || 0; e += v * v; re[i] = v * win[i]; im[i] = 0; }
      loud[f] = Math.sqrt(e / size);
      fft(re, im);
      let num = 0, den = 0;
      for (let k = 1; k < half; k++) { const m = Math.hypot(re[k], im[k]); num += k * binHz * m; den += m; re[k] = m * m; }
      centroid[f] = den > 0 ? num / den : NaN;
      for (let r = 0; r < rows; r++) {
        let p = 0; for (let k = lo[r]; k <= hi[r]; k++) p = Math.max(p, re[k]);
        const v = 10 * Math.log10(p + 1e-12); db[f * rows + r] = v; if (v > top) top = v;
      }
    }
    const data = new Uint8Array(frames * rows);
    for (let i = 0; i < data.length; i++) data[i] = Math.round(255 * clamp((db[i] - top + 80) / 80, 0, 1));
    const loudest = loud.reduce((m, v) => Math.max(m, v), 0);
    for (let f = 0; f < frames; f++) if (!(loud[f] > loudest * 0.01)) centroid[f] = NaN;
    // smooth the line over five frames (a tenth of a second), leaving the gaps as gaps
    const smoothC = centroid.map((v, f) => { if (Number.isNaN(v)) return NaN; let a = 0, n = 0; for (let j = f - 2; j <= f + 2; j++) if (j >= 0 && j < frames && !Number.isNaN(centroid[j])) { a += centroid[j]; n++; } return a / n; });
    const fps = rate / hop, mid = size / 2 / rate;
    return { fps, hop, size, frames, rows, fLo, fHi, data, centroid: smoothC, at: (t) => clamp(Math.round((t - mid) * fps), 0, frames - 1), timeOf: (f) => f / fps + mid };
  }
  const hz = (f) => { f = Number(f.toPrecision(2)); return f >= 1000 ? `${+(f / 1000).toFixed(1)} kHz` : `${f} Hz`; };   // two figures: what an ear can tell
  // A colour as [r, g, b] from a theme value (#rgb, #rrggbb or rgb()).
  function rgbOf(c, fallback = [0, 0, 0]) {
    c = String(c || "").trim();
    let m = /^#([0-9a-f]{3})$/i.exec(c); if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
    m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = /^rgba?\(([^)]+)\)$/i.exec(c); if (m) return m[1].split(/[ ,/]+/).slice(0, 3).map(Number);
    return fallback;
  }
  // The picture is made once per size and theme, then the line and the playhead go over it each frame.
  function drawSpectrogram(c, w, h, sp, s, t, th, bright, cache, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    if (!sp) return;
    const st = sp.start || 0;   // where the sound begins in the take
    const x0 = xOf(st, w, s.total), x1 = xOf(st + sp.timeOf(sp.frames - 1), w, s.total), pw = Math.max(1, Math.round(x1 - x0)), ph = Math.max(1, Math.round(h));
    const lf0 = Math.log(sp.fLo), lf1 = Math.log(sp.fHi), yOf = (f) => h - ((Math.log(f) - lf0) / (lf1 - lf0)) * h;
    const key = [pw, ph, th["vp-plot"], th.ink, s.total].join("/");
    if (cache.key !== key) {
      cache.key = key; cache.img = null;
      const off = typeof document !== "undefined" ? document.createElement("canvas") : null, oc = off?.getContext("2d"), img = oc?.createImageData?.(pw, ph);
      if (img) {
        off.width = pw; off.height = ph;
        const bg = rgbOf(th["vp-plot"], [255, 255, 255]), fg = rgbOf(th.ink);
        for (let col = 0; col < pw; col++) {
          const f0 = sp.at(tOf(x0 + col, w, s.total) - st), f1 = Math.max(f0, sp.at(tOf(x0 + col + 1, w, s.total) - st) - 1);
          for (let y = 0; y < ph; y++) {
            const r = clamp(Math.floor(((ph - 1 - y) / ph) * sp.rows), 0, sp.rows - 1);
            let v = 0; for (let f = f0; f <= f1; f++) v = Math.max(v, sp.data[f * sp.rows + r]);
            const a = (v / 255) ** 1.4, i = 4 * (y * pw + col);
            img.data[i] = bg[0] + (fg[0] - bg[0]) * a; img.data[i + 1] = bg[1] + (fg[1] - bg[1]) * a; img.data[i + 2] = bg[2] + (fg[2] - bg[2]) * a; img.data[i + 3] = 255;
          }
        }
        oc.putImageData(img, 0, 0); cache.img = off;
      }
    }
    if (cache.img) c.drawImage(cache.img, x0, 0, x1 - x0, h);
    // The frequency axis, in the left margin.
    c.font = `400 ${10 * big}px system-ui, sans-serif`; c.fillStyle = th.muted; c.textBaseline = "middle";
    for (const f of [100, 1000, 10000]) if (f > sp.fLo && f < sp.fHi) { const y = yOf(f); c.fillText(hz(f), 2, y); c.fillRect(LEFT - 4, y, 4, 1); }
    if (bright) {
      c.strokeStyle = th.accent; c.lineWidth = 2 * big; c.beginPath();
      let on = false;
      const cols = Math.round(x1 - x0);
      for (let col = 0; col <= cols; col++) {
        const v = sp.centroid[sp.at(tOf(x0 + col, w, s.total) - st)];
        if (Number.isNaN(v)) { on = false; continue; }
        const y = clamp(yOf(clamp(v, sp.fLo, sp.fHi)), 0, h);
        if (on) c.lineTo(x0 + col, y); else { c.moveTo(x0 + col, y); on = true; }
      }
      c.stroke();
      const v = sp.centroid[sp.at(t)];
      c.textAlign = "right"; c.fillStyle = th.ink; c.font = `600 ${11 * big}px system-ui, sans-serif`; c.textBaseline = "top";
      c.fillText(Number.isNaN(v) ? "Brightness: (quiet)" : `Brightness ${hz(v)}`, w - RIGHT - 4, 4);
      c.textAlign = "start";
    }
    c.textBaseline = "alphabetic";
    playhead(c, xOf(t, w, s.total), 0, h, th, big);
  }
  /** The last mark at or before time t (the change that holds now), or null. */
  function lastMark(marks, t) {
    let found = null;
    for (const m of marks) { if (m.t <= t + 1e-6) found = m; else break; }
    return found;
  }

  function drawWave(c, w, h, wave, total, t, th, colour, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    c.fillStyle = th["vp-cc-bg"]; c.fillRect(LEFT, 0, w - LEFT - RIGHT, h);
    if (wave) {
      const { peaks, duration, top } = wave, bins = peaks.length / 2, mid = h / 2, amp = (h / 2 - 1) / Math.max(top, 0.05);
      c.fillStyle = colour;
      const at = wave.start || 0, x0 = xOf(at, w, total), x1 = xOf(at + duration, w, total), px = (x1 - x0) / bins;   // a sound may begin later in the take
      // one column per pixel: take the extreme of the bins that fall in it
      const cols = Math.max(1, Math.round(x1 - x0));
      for (let col = 0; col < cols; col++) {
        const b0 = Math.floor((col / cols) * bins), b1 = Math.max(b0 + 1, Math.floor(((col + 1) / cols) * bins));
        let lo = 0, hi = 0;
        for (let b = b0; b < b1; b++) { lo = Math.min(lo, peaks[2 * b]); hi = Math.max(hi, peaks[2 * b + 1]); }
        c.fillRect(x0 + col, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
      }
      void px;
    }
    playhead(c, xOf(t, w, total), 0, h, th, big);
  }

  function playhead(c, x, y0, y1, th, big) {
    c.strokeStyle = th.accent; c.lineWidth = 2 * big; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
  }

  // A crisp canvas at its CSS size × devicePixelRatio; returns a 2D context in CSS pixels.
  function fit(canvas) {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const c = canvas.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c, w, h };
  }

  // MIDI alone: render a plain breath-driven sketch (sawtooth through a low-pass, CC2 → level and
  // brightness; velocity when there is no CC2) and play that. A stand-in, not any suite instrument.
  // A drum hit for the sketch synth, by its General MIDI number: a thump for kicks and toms, a noise burst
  // for snares, claps and hats, a click for a side stick or a block, a long hiss for cymbals. Plain, as
  // the rest of the sketch is: enough to hear the rhythm and which drum is which.
  function drumVoice(ctx, noise, out, n, t, vel) {
    const v = 0.25 + 0.75 * vel / 127, g = ctx.createGain(); g.connect(out);
    const env = (peak, decay) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * v, t + 0.002); g.gain.exponentialRampToValueAtTime(0.001, t + decay); return t + decay + 0.02; };
    const tone = (type, f0, f1, decay, peak) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.7);
      o.connect(g); o.start(t); o.stop(env(peak, decay));
    };
    const hiss = (kind, f, q, decay, peak) => {
      const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(); src.buffer = noise; flt.type = kind; flt.frequency.value = f; flt.Q.value = q;
      src.connect(flt).connect(g); src.start(t); src.stop(env(peak, decay));
    };
    if (n === 35 || n === 36) return tone("sine", 150, 45, 0.32, 1.6);                                  // kicks
    if ([41, 43, 45, 47, 48, 50].includes(n)) return tone("sine", 70 + (n - 41) * 22, 50 + (n - 41) * 14, 0.28, 1.2);   // toms
    if (n === 38 || n === 40 || n === 39) { hiss("bandpass", n === 39 ? 1200 : 1800, 0.8, n === 39 ? 0.16 : 0.2, 1.2); return; }   // snares, clap
    if (n === 42 || n === 44) return hiss("highpass", 7000, 0.7, 0.05, 0.9);                              // closed and pedal hats
    if (n === 46) return hiss("highpass", 7000, 0.7, 0.3, 0.7);                                          // open hat
    if ([49, 51, 52, 53, 55, 57, 59].includes(n)) return hiss("highpass", 5000, 0.5, 0.9, 0.5);          // cymbals
    if (n === 37 || n === 75 || n === 76 || n === 77) return tone("triangle", n === 77 ? 900 : 1500, n === 77 ? 800 : 1300, 0.04, 1);   // side stick, claves, blocks
    return hiss("bandpass", 300 * 2 ** ((n - 48) / 24), 4, 0.12, 1.4);                                   // other percussion: pitched by number
  }

  async function sketchOf(midi, { drums = false } = {}) {
    const sr = 44100, dur = midi.duration + 0.5, ctx = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    const out = ctx.createGain(); out.gain.value = 0.22; out.connect(ctx.destination);
    const breath = ctx.createGain(); breath.gain.value = midi.cc.length ? 0 : 1; breath.connect(out);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.7; lp.frequency.value = 2400; lp.connect(breath);
    for (const p of midi.cc) { breath.gain.setTargetAtTime((p.v / 127) ** 1.5, p.t, 0.01); lp.frequency.setTargetAtTime(400 + 4000 * p.v / 127, p.t, 0.01); }
    let noise = null;
    for (const n of midi.notes) {
      if (drums || n.ch === 9) {   // drums aren't breathed: they go straight out
        if (!noise) { noise = ctx.createBuffer(1, sr, sr); const x = noise.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
        drumVoice(ctx, noise, out, n.n, n.t, n.vel);
        continue;
      }
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sawtooth"; o.frequency.value = 440 * 2 ** ((n.n - 69) / 12);
      const v = midi.cc.length ? 0.6 : 0.3 + 0.5 * n.vel / 127;
      g.gain.setValueAtTime(0, n.t); g.gain.linearRampToValueAtTime(v, n.t + 0.012); g.gain.setValueAtTime(v, Math.max(n.t + 0.012, n.end)); g.gain.linearRampToValueAtTime(0, n.end + 0.06);
      o.connect(g).connect(lp); o.start(n.t); o.stop(n.end + 0.08);
    }
    const buf = await ctx.startRendering(), ch = buf.getChannelData(0), wav = new DataView(new ArrayBuffer(44 + ch.length * 2));
    const str = (o, t) => [...t].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); wav.setUint32(4, 36 + ch.length * 2, true); str(8, "WAVEfmt "); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
    wav.setUint32(24, sr, true); wav.setUint32(28, sr * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); str(36, "data"); wav.setUint32(40, ch.length * 2, true);
    for (let i = 0; i < ch.length; i++) wav.setInt16(44 + i * 2, clamp(ch[i], -1, 1) * 32767, true);
    return wav.buffer;
  }

  async function fetchBuf(url) { const r = await fetch(url); if (!r.ok) throw Error(`${url}: HTTP ${r.status}`); return r.arrayBuffer(); }
  const typeOf = (url) => /\.m4a$|^data:audio\/mp4/.test(url) ? "audio/mp4" : /\.mp3$/.test(url) ? "audio/mpeg" : /\.ogg$|\.opus$/.test(url) ? "audio/ogg" : "audio/wav";

  // ── Lining the MIDI up with the sound: how late the MIDI should start (offset, s) and how many times
  // slower it should run (k, so the tempo becomes bpm / k). It matches the MIDI's loudness (breath, or
  // velocity, with pressure) and its note starts against the sound's loudness and its jumps in loudness.
  function midiCurves(m, R) {
    const n = Math.ceil((m.duration + 1) * R), level = new Float32Array(n), onset = new Float32Array(n);
    for (const note of m.notes) {
      const i0 = Math.max(0, Math.floor(note.t * R)), i1 = Math.min(n, Math.ceil(note.end * R));
      const breath = m.has.breath ? partList(m, "cc", note.part) : null;
      for (let i = i0; i < i1; i++) {
        const t = i / R; let v = breath ? (at(breath, t) ?? 0) / 127 : note.vel / 127;
        if (note.press) v *= 0.3 + 0.7 * (at(note.press, t) ?? 1);
        level[i] += v;
      }
      if (i0 < n) onset[i0] += note.vel / 127;
    }
    return { level, onset: smooth(onset, 3) };
  }
  function audioCurves(env) {
    const onset = new Float32Array(env.length);
    for (let i = 1; i < env.length; i++) onset[i] = Math.max(0, Math.log(env[i] + 1e-3) - Math.log(env[i - 1] + 1e-3));
    return { level: env, onset: smooth(onset, 3) };
  }
  function smooth(x, r) { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { let s = 0; for (let j = -r; j <= r; j++) { const v = x[i + j]; if (v) s += v * (r + 1 - Math.abs(j)); } y[i] = s; } return y; }
  function down(x, f, fn) { const y = new Float32Array(Math.ceil(x.length / f)); for (let i = 0; i < y.length; i++) { let v = fn === "max" ? 0 : 0; for (let j = i * f; j < Math.min(x.length, (i + 1) * f); j++) v = fn === "max" ? Math.max(v, x[j]) : v + x[j] / f; y[i] = v; } return y; }
  // Pearson correlation of the sound's curve with the MIDI's, read at (t − offset) / k.
  function corr(a, b, R, k, off) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0; const N = a.length;
    for (let i = 0; i < N; i++) { const j = Math.floor((i / R - off) / k * R), y = j >= 0 && j < b.length ? b[j] : 0, x = a[i]; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
    const va = saa - sa * sa / N, vb = sbb - sb * sb / N;
    return va > 0 && vb > 0 ? (sab - sa * sb / N) / Math.sqrt(va * vb) : 0;
  }
  function guessAlign(m, env, envRate = 100) {
    const A = audioCurves(env), M = midiCurves(m, envRate), dur = env.length / envRate;
    const f = dur > 40 ? 10 : 4, R = envRate / f;
    const a = { level: down(A.level, f), onset: down(A.onset, f, "max") }, b = { level: down(M.level, f), onset: down(M.onset, f, "max") };
    const both = (a, b, R, k, off) => 0.5 * corr(a.level, b.level, R, k, off) + 0.5 * corr(a.onset, b.onset, R, k, off);
    const span = Math.min(8, Math.max(3, 0.1 * dur));
    const search = (ks, offs, a, b, R) => { let best = { score: -2 }; for (const k of ks) for (const off of offs) { const sc = both(a, b, R, k, off); if (sc > best.score) best = { k, offset: off, score: sc }; } return best; };
    const range = (lo, hi, step) => { const out = []; for (let v = lo; v <= hi + 1e-9; v += step) out.push(v); return out; };
    const offs = range(-span, span, 1 / R), ks = range(-0.29, 0.29, 0.0025).map(Math.exp);
    const refine = (g, kSpread) => search(kSpread ? range(-0.006, 0.006, 0.0005).map((e) => g.k * Math.exp(e)) : [g.k], range(g.offset - 0.08, g.offset + 0.08, 0.01), A, M, envRate);
    let best = refine(search(ks, offs, a, b, R), true);
    const same = refine(search([1], offs, a, b, R), false);
    // Another tempo only when it is clearly better, and there are notes enough to tell (a few long notes fit any tempo).
    if (m.notes.length < 12 || best.score - same.score < 0.08) best = same;
    else { const bpm = m.bpm / best.k, whole = Math.round(bpm); if (Math.abs(bpm - whole) < 0.004 * bpm) best = refine({ ...best, k: m.bpm / whole }, false); }
    return { offset: +best.offset.toFixed(3), k: best.k, bpm: m.bpm / best.k, score: best.score, scoreAtFileTempo: same.score, offsetAtFileTempo: +same.offset.toFixed(3) };
  }
  // Fit to the sound's length: stretch the notes (first start to last end) over the sound (first sound to
  // where it falls away), on the idea that the file's beat grid is wrong, not the playing. The ratio is
  // reported; a whole-number tempo within 1.5% is tried too, and the offset found by matching as in the guess.
  function fitAlign(m, env, envRate = 100) {
    if (!m.notes.length) throw Error("no notes");
    let peak = 0; for (const v of env) peak = Math.max(peak, v);
    let a = 0; while (a < env.length && env[a] < peak * 0.03) a++;
    let b = env.length - 1; while (b > a && env[b] < peak * 0.1) b--;
    const m0 = Math.min(...m.notes.map((n) => n.t)), m1 = Math.max(...m.notes.map((n) => n.end));
    const soundSpan = (b + 1 - a) / envRate, midiSpan = m1 - m0, ratio = soundSpan / midiSpan, raw = m.bpm / ratio;
    const A = audioCurves(env), M = midiCurves(m, envRate), score = (k, off) => 0.5 * corr(A.level, M.level, envRate, k, off) + 0.5 * corr(A.onset, M.onset, envRate, k, off);
    const tries = [raw]; for (let w = Math.ceil(raw * 0.985); w <= raw * 1.015; w++) tries.push(w);
    const at = (bpm) => { const k = m.bpm / bpm, start = a / envRate - m0 * k; let b = null; for (let off = start - 0.5; off <= start + 0.5; off += 0.01) { const sc = score(k, off); if (!b || sc > b.score) b = { k, bpm, offset: off, score: sc }; } return b; };
    const found = tries.map(at), whole = found.slice(1).sort((x, y) => y.score - x.score)[0];
    let best = found.reduce((x, y) => (y.score > x.score ? y : x));
    if (whole && whole.score >= best.score - 0.01) best = whole;   // a whole-number tempo, unless clearly worse
    return { ratio, midiSpan, soundSpan, k: best.k, bpm: best.bpm, offset: +best.offset.toFixed(3), score: best.score };
  }

  // ── Taking an excerpt away: one HTML file with everything in it, or a folder (.zip) for any web host ──
  const SCRIPT = typeof document !== "undefined" ? document.currentScript : null;
  const EXT = { "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/vnd.wave": "wav", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "m4a", "audio/ogg": "ogg", "audio/flac": "flac", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
  async function playerSources() {
    if (SCRIPT?.src) {
      const get = async (u) => { const r = await fetch(u); if (!r.ok) throw Error(`${u}: HTTP ${r.status}`); return r.text(); };
      // The chord lane's script sits beside the player; an excerpt made before it existed has none.
      const chords = await get(new URL("chords.js", SCRIPT.src)).catch(() => "");
      return { js: await get(SCRIPT.src), css: await get(new URL("player.css", SCRIPT.src)), chords };
    }
    // One HTML file: the player's script already holds the chord lane's, if the page had it.
    return { chords: "", js: SCRIPT?.textContent || "", css: [...document.querySelectorAll("style")].map((x) => x.textContent).find((t) => t.includes(".vp-views")) || "" };
  }
  // The excerpt's media as files: [{ key, name, blob }] and a copy of the data naming them.
  async function gather(data) {
    const out = { ...data, video: null, pageHref: null, parts: data.parts && data.parts.map((p) => ({ ...p })), sounds: data.sounds && data.sounds.map((x) => ({ ...x })) }, files = [];
    const abs = (h) => (h && !/^[a-z]+:/i.test(h) ? new URL(h, location.href).href : h);
    for (const k of ["appHref", "suiteHref", "indexHref"]) out[k] = abs(out[k]);
    const take = async (obj, key, stem, fallback) => {
      if (!obj[key]) return;
      const r = await fetch(obj[key]); if (!r.ok) throw Error(`${stem}: HTTP ${r.status}`);
      const blob = await r.blob(), type = blob.type || fallback, ext = stem.endsWith(".mid") ? "" : "." + (EXT[type.split(";")[0]] || (obj[key].match(/\.(\w{2,4})(?:$|\?)/) || [0, "bin"])[1]);
      const name = stem + ext; files.push({ name, blob: type === blob.type ? blob : new Blob([blob], { type }) }); obj[key] = name;
    };
    await take(out, "midi", "take.mid", "audio/midi");
    const hadAudio = !!out.audio; await take(out, "audio", "audio", out.audioType || "audio/wav"); if (hadAudio) out.audioType = files.at(-1).blob.type || out.audioType;
    await take(out, "input", "voice", "audio/wav");
    await take(out, "screen", "screen", "video/mp4");
    for (const [i, p] of (out.parts || []).entries()) { await take(p, "midi", `part-${i + 1}.mid`, "audio/midi"); await take(p, "audio", `part-${i + 1}`, "audio/wav"); }
    for (const [i, x] of (out.sounds || []).entries()) { const had = !!x.audio; await take(x, "audio", `sound-${i + 1}`, x.audioType || "audio/wav"); if (had) x.audioType = files.at(-1).blob.type || x.audioType; }
    return { data: out, files };
  }
  const dataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  function pageOf(data, { css, js, chords = "", chordsFile = false } = {}) {
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const json = JSON.stringify(data, null, 1).replace(/</g, "\\u003c");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title || "Excerpt")}</title>
${css != null ? `<style>${css}</style>` : `<link rel="stylesheet" href="player.css">`}
</head>
<body>
<main class="vp" data-vane-player>
<script type="application/json">${json}</script>
</main>
${js != null ? `<script>${((chords ? chords + "\n" : "") + js).replace(/<\/script/gi, "<\\/script")}</script>` : `${chordsFile ? `<script src="chords.js"></script>\n` : ""}<script src="player.js"></script>`}
</body>
</html>
`;
  }
  const embedHeight = (data) => 600 + (data.input ? 80 : 0) + (data.screen ? 380 : 0) + 70 * ((data.parts || []).filter((p) => p.audio).length + (data.sounds || []).length);
  async function exportHtml(data) {
    const { data: d, files } = await gather(data), src = await playerSources();
    const byName = new Map(files.map((f) => [f.name, f.blob]));
    const inline = async (obj, key) => { if (obj[key] && byName.has(obj[key])) obj[key] = await dataUrl(byName.get(obj[key])); };
    for (const k of ["midi", "audio", "input", "screen"]) await inline(d, k);
    for (const p of d.parts || []) { await inline(p, "midi"); await inline(p, "audio"); }
    for (const x of d.sounds || []) await inline(x, "audio");
    return new Blob([pageOf(d, src)], { type: "text/html" });
  }
  async function exportZip(data, folder) {
    const { data: d, files } = await gather(data), src = await playerSources();
    const readme = `${d.title || "Excerpt"}

An excerpt player page: the MIDI, the expression and the sound on one time line.

Put this folder on any web host (GitHub Pages, Netlify, your own server, a WordPress
site's uploads folder) and open index.html there. Opened straight from the disk
(file://), most browsers will not let it load its media: for that, download the
excerpt as one HTML file instead.

To embed it in another page (a WordPress Custom HTML block, Ghost, any blog):

<iframe src="https://YOUR-HOST/PATH/${folder}/" title="${(d.title || "Excerpt").replace(/"/g, "&quot;")}" width="100%" height="${embedHeight(d)}" style="border:0;max-width:980px" loading="lazy"></iframe>

Substack takes no iframes: link to the page, or upload a video of it.
Made with the MTILT Suite player: https://enkerli.github.io/mtilt-suite/excerpts/
`;
    const all = [{ name: "index.html", blob: new Blob([pageOf(d, { chordsFile: !!src.chords })]) }, ...(src.chords ? [{ name: "chords.js", blob: new Blob([src.chords]) }] : []), { name: "player.js", blob: new Blob([src.js]) }, { name: "player.css", blob: new Blob([src.css]) }, { name: "README.txt", blob: new Blob([readme]) }, ...files];
    return zip(all.map((f) => ({ ...f, name: `${folder}/${f.name}` })));
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = ~0; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  async function zip(files) { // stored, not deflated: the media are compressed already
    const enc = new TextEncoder(), body = [], dir = []; let off = 0;
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [12, 0x21, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2]].forEach(([o, v, n]) => (n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
      const c = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [14, 0x21, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [42, off, 4]].forEach(([o, v, n]) => (n === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true)));
      body.push(h, name, data); dir.push(c, name); off += 30 + name.length + data.length;
    }
    const size = dir.reduce((n, x) => n + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...body, ...dir, e], { type: "application/zip" });
  }
  // A download. Inside a plugin or an app (the Take Player), a link can't download anything, so the page
  // sets VanePlayer.saveFile(blob, name) and its shell shows a save dialog instead.
  function save(blob, name) {
    if (typeof window.VanePlayer?.saveFile === "function") return window.VanePlayer.saveFile(blob, name);
    const a = el("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // ── One player ──
  let mounted = 0;   // players on the page, so each one's radio buttons are a group of their own
  function mount(root, data) {
    root.replaceChildren();
    // s.base: the MIDI as parsed (parts merged); s.midi: what is drawn and heard against, after the
    // offset, the tempo and the parts hidden. Drawing never offsets again (s.offset stays 0).
    const s = { base: null, midi: null, total: Math.max(1, data.seconds || 1), offset: 0, off: +data.offset || 0, bpm: +data.bpm || 0, hidden: new Set(), labels: true, out: null, inp: null, show: {}, views: [] };
    const baked = { offset: +data.baked?.offset || 0, bpm: +data.baked?.bpm || 0 };   // what the excerpt tool already did to this MIDI file
    // The take's name: data.title, else (once the MIDI is read) its sequence name, else a plain default.
    // The reader can rename it (Details → Name); the heading, the page title and the downloads follow.
    let title = data.title || "Untitled take", named = !!data.title;
    const metaBits = [];
    if (data.sound) metaBits.push(el("span", {}, "Sound ", el("b", { text: data.sound })));
    if (data.preset && data.preset !== data.sound) metaBits.push(el("span", {}, "Preset ", el("b", { text: data.preset })));
    if (data.seconds) metaBits.push(el("span", { text: words(data.seconds) }));
    const meta = el("p", { class: "vp-meta" });
    metaBits.forEach((b, i) => { if (i) meta.append(" · "); meta.append(b); });

    const partsIn = data.parts?.length ? data.parts : [{ midi: data.midi, name: "" }];
    const clockPart = !data.audio ? partsIn.findIndex((p) => p.audio) : -1;   // no mix: the first part with audio is the clock
    const clockUrl0 = data.audio || (clockPart >= 0 ? partsIn[clockPart].audio : null), hasSound = !!clockUrl0;
    const roll = el("canvas", { class: "vp-roll", role: "img", "aria-label": "Piano roll" });
    const outWave = el("canvas", { role: "img", "aria-label": "Waveform of the rendered sound" });
    const inWave = el("canvas", { role: "img", "aria-label": "Waveform of the voice input" });
    const hear = el("input", { type: "checkbox" });
    const outName = data.audio ? `Rendered sound${data.appName ? ` (${data.appName})` : ""}` : clockPart >= 0 ? partsIn[clockPart].name || "Part 1" : "MIDI sketch (a plain built-in synth)";
    const outLane = el("div", { class: "vp-lane" }, el("div", { class: "vp-lane-head" }, el("span", { class: "vp-out-label", text: outName })), outWave);
    const inLane = el("div", { class: "vp-lane", hidden: true },
      el("div", { class: "vp-lane-head" }, el("span", { class: "vp-in-label", text: "Voice input (muted unless you turn it on)" }), el("label", { class: "vp-hear" }, hear, "Hear input")), inWave);
    // Each part with its own audio (other than the clock): an audio element that follows, and a lane.
    const partAudio = partsIn.map((p, i) => (p.audio && i !== clockPart ? { i, el: el("audio", { preload: "auto" }), cv: el("canvas", { role: "img", "aria-label": `Waveform of ${p.name || "part " + (i + 1)}` }), wave: null, offset: +p.audioOffset || 0 } : null)).filter(Boolean);
    const partLanes = partAudio.map((pa) => el("div", { class: "vp-lane vp-lane-part" }, el("div", { class: "vp-lane-head" }, el("span", { text: partsIn[pa.i].name || `Part ${pa.i + 1}` })), pa.cv));
    // Other sounds of the same take: what another piece added to it (LIBRARY_SPEC §8.1), as Cushion adds its
    // wet sound and the dry sound it heard. Each has a lane; one sound is heard at a time, and the clock plays
    // it, so a reverb's tail rings past the end of the take. A sound's `start` is where it begins in the take.
    const extra = (Array.isArray(data.sounds) ? data.sounds : []).filter((x) => x && x.audio)
      .map((x, k) => ({ k, x, name: x.name || `Sound ${k + 2}`, offset: Math.max(0, +x.start || 0), buf: null, url: null, wave: null }));
    const hearGroup = `vp-hear-${++mounted}`;
    const hearBox = (key, name) => {
      const r = el("input", { type: "radio", name: hearGroup, value: String(key), "aria-label": `Hear ${name}` });
      r.onchange = () => { if (r.checked) hearSound(key); };
      return el("label", { class: "vp-hear" }, r, "Hear");
    };
    for (const e of extra) e.cv = el("canvas", { role: "img", "aria-label": `Waveform of ${e.name}` });
    const extraLanes = extra.map((e) => el("div", { class: "vp-lane vp-lane-sound" }, el("div", { class: "vp-lane-head" }, el("span", { text: e.name }), hearBox(e.k, e.name)), e.cv));
    if (extra.length) outLane.firstChild.append(hearBox("main", outName));
    let outside = false;   // playing through somebody else (hostFeed, below)
    let heard = "main", shift = 0, holdAt = null, mainUrl = null;   // which sound the clock plays, and where that sound begins in the take
    const screen = data.screen ? el("video", { class: "vp-screen", src: data.screen, muted: true, playsinline: true, preload: "auto", "aria-label": "Screen capture, in sync with the sound" }) : null;
    if (screen) screen.muted = true;
    // What is sounding at the playhead, which parts show, and which expression sources the lane shows.
    const nowNotes = el("span", { class: "vp-now-notes" }), legend = el("span", { class: "vp-legend" }), partKey = el("span", { class: "vp-legend vp-parts" });
    const nowRow = el("div", { class: "vp-now" }, el("span", { class: "vp-now-line" }, "Now: ", nowNotes), legend);
    const spanCv = el("canvas", { class: "vp-span", role: "img", "aria-label": "The span: what sounds now, across the range" });
    const spanKey = el("div", { class: "vp-span-key", text: "line: note and bend · width: pressure or breath, whichever is stronger · dot: slide" });
    // The chord lane (when chords.js is on the page): what chords the take holds, from where, on the time line.
    const chordsCv = el("canvas", { class: "vp-chords", role: "img", "aria-label": "Chords" });
    const chordsHead = el("span", { class: "vp-chords-from" });
    const chordLaneEl = el("div", { class: "vp-lane vp-lane-chords", hidden: true }, el("div", { class: "vp-lane-head" }, chordsHead), chordsCv);
    // The marks lane (a take's gesture lane: data.marks), when the take has one.
    const marksIn = data.marks && Array.isArray(data.marks.rows) && data.marks.rows.length ? data.marks : null;
    const marksCv = marksIn ? el("canvas", { class: "vp-marks", role: "img", style: `height: ${24 * marksIn.rows.length}px` }) : null;
    const marksLaneEl = marksIn ? el("div", { class: "vp-lane vp-lane-marks" },
      el("div", { class: "vp-lane-head" }, el("span", { class: "vp-marks-head", text: `${marksIn.name || "What changed"}${marksIn.summary ? `: ${marksIn.summary}` : ""}` })), marksCv) : null;
    const nowDid = el("span", { class: "vp-now-did" });
    const nowChord = el("b", { class: "vp-now-chord" });
    nowRow.firstChild.insertBefore(nowChord, nowNotes);
    if (marksIn) nowRow.firstChild.append(nowDid);
    // The views: the lanes always, and other views added beside them in the order chosen (remembered, and kept
    // with a download). The grid can also stand upright on the right of the lanes, since it shows the moment,
    // not time. A view the take has nothing for is not offered.
    const remembered = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    const VIEWS = { grid: "Grid", tubs: "TUBS", spectrogram: "Spectrogram" };
    const addSel = el("select", { class: "vp-add-view", "aria-label": "Add a view" });
    const gridSel = el("select", { class: "vp-grid-sel", "aria-label": "Grid layout" }, ...Object.entries(GRIDS).map(([id, L]) => el("option", { value: id, text: L.name })));
    const gridPlace = el("select", { class: "vp-grid-place", "aria-label": "Where the grid stands" }, el("option", { value: "side", text: "Upright, beside the lanes" }), el("option", { value: "lane", text: "Lying, as a lane" }));
    const gridAbout = el("span", { class: "vp-hint vp-grid-about" });
    const gridOpts = el("span", { class: "vp-grid-opts" }, el("label", { class: "vp-check" }, "Layout ", gridSel), gridPlace, gridAbout);
    const tubsSel = el("select", { class: "vp-tubs-step", "aria-label": "Box length" }, ...Object.entries(TUBS_STEPS).map(([id, x]) => el("option", { value: id, text: x.name })));
    const tubsAbout = el("span", { class: "vp-hint vp-tubs-about" });
    const tubsOpts = el("span", { class: "vp-tubs-opts" }, el("label", { class: "vp-check" }, "Box ", tubsSel), tubsAbout);
    const gridCv = el("canvas", { class: "vp-grid", role: "img" });
    const tubsCv = el("canvas", { class: "vp-tubs", role: "img" });
    // The spectrogram: offered when the take has recorded sound (not the built-in sketch), worked out when first shown.
    const specLine = el("input", { type: "checkbox", class: "vp-spec-bright" });
    const specAbout = el("span", { class: "vp-hint vp-spec-about" });
    const specOpts = el("span", { class: "vp-spec-opts" }, el("label", { class: "vp-check" }, specLine, "Brightness line"), specAbout);
    const specCv = el("canvas", { class: "vp-spec", role: "img" });
    let grid = null, tubs = null, spec = null, specBusy = false, gridSide = true;
    const specCache = {};
    // Each added view in a panel of its own: its name, its options, and buttons to move it or take it away.
    const panels = {};
    for (const [id, opts, cv] of [["grid", gridOpts, gridCv], ["tubs", tubsOpts, tubsCv], ["spectrogram", specOpts, specCv]]) {
      const b = (text, label, cls) => el("button", { type: "button", class: `vp-small ${cls}`, text, "aria-label": label });
      const up = b("\u2191", `Move ${VIEWS[id]} up`, "vp-view-up"), down = b("\u2193", `Move ${VIEWS[id]} down`, "vp-view-down"), off = b("Remove", `Remove ${VIEWS[id]}`, "vp-view-off");
      panels[id] = { up, down, off, el: el("section", { class: `vp-addon vp-addon-${id}`, hidden: true, "aria-label": VIEWS[id] },
        el("div", { class: "vp-addon-head" }, el("b", { class: "vp-addon-name", text: VIEWS[id] }), opts, el("span", { class: "vp-addon-acts" }, up, down, off)), cv) };
    }
    const addons = el("div", { class: "vp-addons" }), side = el("div", { class: "vp-side", hidden: true });
    const viewBar = el("div", { class: "vp-viewbar", hidden: true }, addSel);
    // The notes get a lane of their own (a head with a name), so they can be moved like the others.
    const notesLane = el("div", { class: "vp-lane vp-lane-notes" }, el("div", { class: "vp-lane-head" }, el("span", { text: "Notes" })), roll);
    const lanesCol = el("div", { class: "vp-lanes" }, screen, nowRow, partKey, spanCv, spanKey, chordLaneEl, marksLaneEl, notesLane, addons, outLane, ...extraLanes, ...partLanes, inLane);
    // ── Lanes in the musicker's order ──
    // Each lane has a grip at the start of its head: drag it up or down (mouse, pen or finger), or focus it and
    // use the up and down arrow keys. The added views (grid, TUBS, spectrogram) move as one block among the
    // lanes, and keep their own up/down buttons among themselves. The order is remembered, and goes with a
    // download (data.laneOrder), as keys that mean the same lane in another take: "notes", "out", "chords",
    // "marks", "views", "input", "sound:<name>", "part:<name>".
    const laneKeyed = [[chordLaneEl, "chords", "chords"], [marksLaneEl, "marks", "what changed"], [notesLane, "notes", "notes"], [addons, "views", null],
      [outLane, "out", "rendered sound"], ...extraLanes.map((l, i) => [l, `sound:${extra[i].name}`, extra[i].name]),
      ...partLanes.map((l, i) => [l, `part:${partsIn[partAudio[i].i].name || partAudio[i].i + 1}`, partsIn[partAudio[i].i].name || `part ${partAudio[i].i + 1}`]), [inLane, "input", "voice input"]]
      .filter(([l]) => l);
    for (const [l, key] of laneKeyed) l.dataset.lane = key;
    const movable = () => [...lanesCol.children].filter((c) => c.dataset.lane);
    const laneOrder = () => movable().map((c) => c.dataset.lane);
    const keepOrder = () => { s.laneOrder = laneOrder(); remember("vp-lane-order", s.laneOrder.join("\n")); };
    const setLaneOrder = (keys) => {   // lanes not named keep their place after the named ones, in the order they had
      const at = (c) => { const i = keys.indexOf(c.dataset.lane); return i < 0 ? keys.length : i; };
      const now = movable(), sorted = now.map((c, i) => [c, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([c]) => c);
      if (now.length) now[now.length - 1].after(...sorted);
    };
    const laneSay = el("span", { class: "vp-sr", "aria-live": "polite" });
    for (const [l, key, name] of laneKeyed) {
      if (!name) continue;
      const grip = el("button", { type: "button", class: "vp-grip", text: "\u2807", title: "Drag to move this lane",
        "aria-label": `Move the ${name} lane: drag, or use the up and down arrow keys` });
      l.firstChild.prepend(grip);
      const move = (dir) => {
        const ms = movable().filter((c) => !c.hidden), i = ms.indexOf(l), j = i + dir;
        if (i < 0 || j < 0 || j >= ms.length) return false;
        if (dir < 0) ms[j].before(l); else ms[j].after(l);
        return true;
      };
      grip.addEventListener("keydown", (e) => {
        const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (!dir) return;
        e.preventDefault();
        if (move(dir)) { keepOrder(); grip.focus(); laneSay.textContent = `${name[0].toUpperCase() + name.slice(1)} moved ${dir < 0 ? "up" : "down"}.`; }
      });
      // Dragging with pointer events rather than HTML drag and drop, which a finger on an iPad doesn't start.
      grip.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        // Listened for on the window, not with pointer capture on the grip: moving the lane takes the grip out of
        // the page for a moment, and that lets go of a capture, so the drag stopped after one step.
        const id = e.pointerId;
        l.classList.add("vp-lane-moving");
        const onMove = (ev) => {
          if (ev.pointerId !== id) return;
          if (ev.clientY > innerHeight - 40) scrollBy(0, 24); else if (ev.clientY < 40) scrollBy(0, -24);   // a lane dragged to the window's edge
          const ms = movable().filter((c) => !c.hidden && c !== l);
          const below = ms.find((c) => { const r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
          if (below) { if (l.nextElementSibling !== below) below.before(l); }
          else if (ms.length && ms[ms.length - 1].nextElementSibling !== l) ms[ms.length - 1].after(l);
        };
        const onUp = (ev) => {
          if (ev.pointerId !== id) return;
          removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
          l.classList.remove("vp-lane-moving");
          keepOrder();
        };
        addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);
      });
    }
    lanesCol.append(laneSay);
    { const kept = data.laneOrder || remembered("vp-lane-order")?.split("\n").filter(Boolean); if (kept?.length) { setLaneOrder(kept); s.laneOrder = laneOrder(); } }
    const views = el("div", { class: "vp-views" }, viewBar, el("div", { class: "vp-views-row" }, lanesCol, side));

    const play = el("button", { class: "vp-play", type: "button", disabled: true, text: "▶ Play" });
    const stop = el("button", { type: "button", disabled: true, text: "■ Stop" });
    const seek = el("input", { class: "vp-seek", type: "range", min: 0, max: s.total, step: 0.01, value: 0, disabled: true, "aria-label": "Position" });
    const clock = el("span", { class: "vp-clock", "aria-hidden": "true", text: `${fmt(0)} / ${fmt(s.total)}` });
    const loop = el("input", { type: "checkbox" });
    const transport = el("div", { class: "vp-transport" }, play, stop, seek, clock, el("label", { class: "vp-check" }, loop, "Loop"));

    // Lining up, by ear or by eye: the MIDI's offset and tempo, a guess from the sound, and how to keep them.
    const offMs = el("input", { type: "number", step: 1, class: "vp-ms", "aria-label": "MIDI offset in milliseconds (positive: later)" });
    const nudges = [-10, -1, 1, 10].map((d) => { const b = el("button", { type: "button", class: "vp-nudge", text: (d > 0 ? "+" : "−") + Math.abs(d), "aria-label": `MIDI ${Math.abs(d)} ms ${d > 0 ? "later" : "earlier"}` }); b.onclick = () => setTiming(s.off + d / 1000, s.bpm); return b; });
    const bpmIn = el("input", { type: "number", step: 0.01, min: 20, max: 400, class: "vp-bpm", "aria-label": "MIDI tempo in BPM" });
    const fileBpm = el("span", { class: "vp-hint" });
    const guessBtn = el("button", { type: "button", disabled: true, text: "Guess from the sound" });
    const fitBtn = el("button", { type: "button", disabled: true, text: "Fit to the sound's length" });
    const undoBtn = el("button", { type: "button", hidden: true, text: "Undo" });
    const resetBtn = el("button", { type: "button", text: "Reset" });
    const guessOut = el("span", { class: "vp-hint", role: "status" });
    const saveCode = el("code", { class: "vp-save" }), copyBtn = el("button", { type: "button", class: "vp-small", text: "Copy" });
    const align = el("details", { class: "vp-more vp-align" }, el("summary", { text: "Line up the MIDI with the sound" }),
      el("div", { class: "vp-more-body" }, el("label", { class: "vp-check" }, "Offset ", offMs, " ms"), ...nudges, el("label", { class: "vp-check" }, "Tempo ", bpmIn, " BPM"), fileBpm),
      el("div", { class: "vp-more-body" }, guessBtn, fitBtn, undoBtn, resetBtn, guessOut),
      el("div", { class: "vp-more-body" }, el("span", { text: "To keep it, give the excerpt tool:" }), saveCode, copyBtn),
      el("p", { class: "vp-hint", text: "Keys: [ and ] move the MIDI 10 ms (with Shift, 1 ms). Positive: the MIDI comes later. A download below keeps these settings." }));

    const labels = el("input", { type: "checkbox", checked: true });
    const stats = el("span");
    const dlHtml = el("button", { type: "button", class: "vp-small", text: "One HTML file" }), dlZip = el("button", { type: "button", class: "vp-small", text: "Folder (.zip)" }), dlOut = el("span", { class: "vp-hint", role: "status" });
    const nameIn = el("input", { type: "text", class: "vp-name", value: named ? title : "", placeholder: title, maxlength: 120, spellcheck: "false", "aria-label": "Name of this take (used in the downloads)" });
    const dlVideo = el("button", { type: "button", class: "vp-small", text: "Video", hidden: !videoSupport() });
    // A page that holds the take's own files (the lab page) can hand it over whole, to share (LIBRARY_SPEC §8.3):
    // data.share = { make(exportData) → Promise<Blob>, name(title) → file name }. The views chosen go with it.
    const canShare = !!(data.share && typeof data.share.make === "function");
    const dlShare = el("button", { type: "button", class: "vp-small", text: "The take, to share (.zip)", hidden: !canShare });
    const chordCh = el("select", { class: "vp-chord-ch", "aria-label": "Chord channel" }, ...[["16", "16"], ["1", "1"], ["0", "none"]].map(([v, t]) => el("option", { value: v, text: t })));
    chordCh.value = String([0, 1, 16].includes(+data.chordChannel) ? +data.chordChannel : 16);
    const chordChLabel = el("label", { class: "vp-check", hidden: true }, "Chord channel ", chordCh);
    const moreBody = el("div", { class: "vp-more-body" }, stats,
      el("label", { class: "vp-check" }, labels, "Pitch names"), chordChLabel,
      data.midi && !/^(data|blob):/.test(data.midi) ? link(data.midi, "MIDI file") : null,
      data.video ? link(data.video, "Video (MP4)") : null);
    const nameBody = el("div", { class: "vp-more-body" }, el("label", { class: "vp-check vp-name-label" }, "Name ", nameIn));
    const dlBody = el("div", { class: "vp-more-body" }, el("span", { text: "Download this excerpt:" }), dlHtml, dlZip, dlVideo, dlShare, dlOut);
    const more = el("details", { class: "vp-more" }, el("summary", { text: "Details" }), moreBody, nameBody, dlBody);
    if (data.video) more.append(el("video", { class: "vp-video", src: data.video, controls: true, playsinline: true, preload: "none" }));

    const foot = el("p", { class: "vp-foot" });
    if (data.appHref) foot.append("Made with ", link(data.appHref, data.appName || "the suite"), " · ");
    foot.append(link(data.suiteHref || "https://enkerli.github.io/mtilt-suite/", "MTILT Suite"));
    if (data.indexHref) foot.append(" · ", link(data.indexHref, "More excerpts"));
    if (inFrame && data.pageHref) foot.append(" · ", link(data.pageHref, "Open full page"));

    const status = el("p", { class: "vp-status", role: "status" });
    const audio = el("audio", { preload: "auto" }), voice = el("audio", { preload: "auto" });
    voice.muted = true;
    const heading = el(data.headingLevel === 2 ? "h2" : "h1", { class: "vp-title", text: title });
    root.append(el("header", { class: "vp-head" }, heading, meta), views, transport, align, more, status, foot, audio, voice, ...partAudio.map((p) => p.el));
    const ownsPage = root.hasAttribute("data-vane-player") && document.querySelectorAll("[data-vane-player]").length === 1;
    function setTitle(name, byReader) {
      if (byReader) named = !!name.trim();
      title = name.trim() || title;
      heading.textContent = title;
      if (!named) nameIn.placeholder = title;
      if (ownsPage) document.title = title;
    }
    nameIn.oninput = () => setTitle(nameIn.value || nameIn.placeholder, true);

    let th = readTheme(root), raf = 0, lastText = 0;
    // The take's time: the heard sound's, plus where it begins. `shownAt` is somebody else's clock (a host
    // playing the take, api.showAt), which the cursor follows while it is set.
    let shownAt = null;
    const now = () => shownAt ?? holdAt ?? (audio.currentTime || 0) + shift;
    const setAt = (t) => { audio.currentTime = Math.max(0, t - shift); };
    function paint() {
      s.labels = labels.checked;
      if (shown("grid")) { gridHeight(); const g = fit(gridCv); drawGrid(g.c, g.w, g.h, grid, s, now(), th); }
      if (shown("tubs")) { const b = fit(tubsCv); drawTubs(b.c, b.w, b.h, tubs, s, now(), th); }
      if (shown("spectrogram")) { const g = fit(specCv); drawSpectrogram(g.c, g.w, g.h, spec, s, now(), th, specLine.checked, specCache); }
      { const sp = fit(spanCv); drawSpan(sp.c, sp.w, sp.h, s, now(), th); }
      if (s.lane?.spans.length) { const ch = fit(chordsCv); drawChords(ch.c, ch.w, ch.h, s, now(), th); }
      if (marksCv) { const mk = fit(marksCv); drawMarks(mk.c, mk.w, mk.h, markRows(), s.total, now(), th); }
      { const r = fit(roll); drawRoll(r.c, r.w, r.h, s, now(), th); }
      const o = fit(outWave); drawWave(o.c, o.w, o.h, s.out, s.total, now(), th, heard !== "main" ? th["vp-grid"] : clockPart >= 0 && s.base?.parts.length > 1 ? th[VOICES[clockPart % VOICES.length]] : th["vp-wave"]);
      for (const e of extra) { const c = fit(e.cv); drawWave(c.c, c.w, c.h, e.wave, s.total, now(), th, heard === e.k ? th["vp-wave"] : th["vp-grid"]); }
      for (const pa of partAudio) { const c = fit(pa.cv); drawWave(c.c, c.w, c.h, pa.wave, s.total, now(), th, th[VOICES[pa.i % VOICES.length]]); }
      if (!inLane.hidden) { const i = fit(inWave); drawWave(i.c, i.w, i.h, s.inp, s.total, now(), th, th["vp-wave-in"]); }
      // The words under the views change ten times a second at most while playing: every frame is a blur.
      const stamp = performance.now();
      if (audio.paused || stamp - lastText > 100) {
        lastText = stamp;
        const playing = s.midi ? sounding(s.midi, now()) : [], text = playing.length ? playing.map((p) => p.text).join(" · ") : "—";
        const chord = s.lane ? chordAtTime(s.lane.spans, now()) : null, chordText = chord ? chord.name + " " : "";
        if (nowNotes.textContent !== text || nowChord.textContent !== chordText) { nowChord.textContent = chordText; nowNotes.textContent = text; nowNotes.parentNode.title = chordText + text; }
        if (marksIn) { const did = nowDidText(); if (nowDid.textContent !== did) nowDid.textContent = did; }
        seek.setAttribute("aria-valuetext", `${words(now())} of ${words(s.total)}${chord ? ", chord " + chord.name : ""}${playing.length ? ", " + playing.map((p) => p.text).join(", ") : ""}`);
      }
      seek.value = now();
      clock.textContent = `${fmt(now())} / ${fmt(s.total)}`;
      if (!audio.paused) follow();
    }
    function frame() { paint(); raf = audio.paused ? 0 : requestAnimationFrame(frame); }
    const redraw = () => { if (!raf) paint(); };
    // The voice, the screen capture and the parts' own audio follow the rendered sound, which is the clock.
    function follow() {
      const list = [[s.inp && voice.src ? voice : null, 0], [screen, +data.screenOffset || 0], ...partAudio.map((p) => [p.el.src ? p.el : null, -p.offset])];
      for (const [m, shift] of list) {
        if (!m) continue;
        const t = Math.min(now() + shift, m.duration || Infinity);
        if (Math.abs(m.currentTime - t) > (m.paused ? 0.02 : 0.08)) try { m.currentTime = Math.max(0, t); } catch {}
      }
    }
    const followers = () => [s.inp ? voice : null, screen, ...partAudio.map((p) => (p.el.src ? p.el : null))].filter(Boolean);
    const setTotal = () => { s.total = Math.max(1, Number.isFinite(audio.duration) && holdAt === null ? audio.duration + shift : 0, s.out?.duration || 0, ...extra.map((e) => (e.wave ? e.offset + e.wave.duration : 0)), s.midi ? (s.out && clockUrl0 ? s.midi.last : s.midi.duration) : 0); seek.max = s.total; redraw(); };

    // The grid: laid out for every note of the take (all parts, so hiding one doesn't move the others).
    function setGrid(id) {
      if (!GRIDS[id]) id = "exquis";
      gridSel.value = id;
      grid = s.base ? gridLayout(id, s.base.notes.map((n) => n.n), { upright: gridSide }) : null;
      gridAbout.textContent = GRIDS[id].about;
      const out = grid?.outside.length ? ` ${grid.outside.length} of the take's notes fall outside it: ${grid.outside.map(pitch).join(", ")}.` : "";
      const shape = grid ? `${grid.rows} rows of ${grid.cols}${grid.upright ? ", upright beside the lanes" : ""}` : "empty";
      gridCv.setAttribute("aria-label", `Grid of the notes as they sound: ${GRIDS[id].name}, ${GRIDS[id].about}; ${shape}.${out}`);
      gridCv.classList.toggle("vp-grid-up", gridSide);
      redraw();
    }
    // The grid's height follows its width and its cells' proportions: all of it upright, within limits lying down.
    function gridHeight() {
      const w = gridCv.clientWidth;
      if (!w || !grid) return;
      const tall = w * gridRatio(grid), px = `${Math.round(gridSide ? tall : clamp(tall, 120, 300))}px`;
      if (gridCv.style.height !== px) gridCv.style.height = px;
    }
    // TUBS: laid out for every note of the take too; a hidden part's rows are only dimmed.
    function setTubs(id) {
      if (!TUBS_STEPS[id]) id = "16";
      tubsSel.value = id;
      tubs = s.base ? tubsLayout(s.base, id, { drums: !!data.drums }) : null;
      if (!tubs) return redraw();
      const notes = tubs.hits.length, n = tubs.rows.length;
      tubsAbout.textContent = `${tubs.meter[0]}/${tubs.meter[1]}, ${tubs.perBar} boxes a bar` + (tubs.loose ? `; ${tubs.loose} ${tubs.loose > 1 ? "notes fall" : "note falls"} between boxes` : "");
      tubsCv.style.height = `${Math.max(120, 22 + 22 * n)}px`;
      const names = tubs.rows.slice(0, 8).map((r) => r.label).join(", ") + (n > 8 ? ` and ${n - 8} more` : "");
      tubsCv.setAttribute("aria-label", `Boxes (TUBS), a row per voice or drum, a box per ${TUBS_STEPS[id].name} step, ${tubs.perBar} to a bar in ${tubs.meter[0]}/${tubs.meter[1]}: ${n} row${n > 1 ? "s" : ""} (${names}); ${notes} filled over ${tubs.bars} bar${tubs.bars > 1 ? "s" : ""}.` + (tubs.loose ? ` ${tubs.loose} ${tubs.loose > 1 ? "notes fall" : "note falls"} between boxes.` : ""));
      redraw();
    }
    async function loadSound(e) {
      e.buf = await fetchBuf(e.x.audio);
      e.url = URL.createObjectURL(new Blob([e.buf], { type: e.x.audioType || typeOf(e.x.audio) }));
      e.wave = await peaksOf(e.buf); e.wave.start = e.offset;
      setTotal(); redraw();
    }
    // The sound heard: the take's own (or the sketch synth's), else one another piece added.
    const soundOf = (key) => (key === "main" ? { buf: s.outBuf, url: mainUrl, offset: 0, name: outName, real: hasSound } : { buf: extra[key].buf, url: extra[key].url, offset: extra[key].offset, name: extra[key].name, real: true });
    const clockHidden = () => heard === "main" && clockPart >= 0 && s.hidden.has(clockPart);
    const hearMuted = () => { audio.muted = outside || clockHidden(); };
    // Hear another sound of the take: the clock plays it from the same moment, and goes on playing if it was.
    function hearSound(key, save = true) {
      heard = key;
      for (const r of root.querySelectorAll(`input[name="${hearGroup}"]`)) r.checked = r.value === String(key);
      if (save) remember("vp-hear", key === "main" ? "main" : extra[key].x.role || "wet");
      const snd = soundOf(key);
      if (snd.url && audio.src !== snd.url) {
        const t = now(), playing = !audio.paused;
        holdAt = t; shift = snd.offset;
        audio.src = snd.url;
        audio.addEventListener("loadedmetadata", () => { holdAt = null; setAt(t); setTotal(); if (playing) audio.play().catch(() => {}); }, { once: true });
      }
      hearMuted();
      spec = specs.get(heard) || null; specCache.key = null;
      if (spec) describeSpec(); else if (shown("spectrogram")) ensureSpec();
      redraw();
      feedChanged();
    }
    // The spectrogram of the sound heard, worked out once per sound.
    const specs = new Map();
    async function ensureSpec() {
      const key = heard, snd = soundOf(key);
      if (specs.has(key) || specBusy || !snd.buf) return;
      if (!snd.real) { specAbout.textContent = "The sketch synth has no spectrogram: pick a recorded sound to hear."; return; }
      specBusy = true; specAbout.textContent = "Working out the spectrogram\u2026";
      try {
        const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
        const a = await ctx.decodeAudioData(snd.buf.slice(0)), n = a.numberOfChannels, mono = new Float32Array(a.length);
        for (let ch = 0; ch < n; ch++) { const d = a.getChannelData(ch); for (let i = 0; i < d.length; i++) mono[i] += d[i] / n; }
        const sp = await spectrumOf(mono, a.sampleRate);
        sp.start = snd.offset; specs.set(key, sp);
      } catch (e) { specAbout.textContent = "Could not work out the spectrogram: " + e.message; }
      specBusy = false;
      if (heard !== key) { ensureSpec(); return; }   // another sound was picked meanwhile
      spec = specs.get(key) || null; specCache.key = null;
      if (spec) describeSpec();
      redraw();
    }
    function describeSpec() {
      const lit = [...spec.centroid].filter((v) => !Number.isNaN(v)).sort((x, y) => x - y), med = lit.length ? lit[lit.length >> 1] : NaN;
      specAbout.textContent = (extra.length ? `${soundOf(heard).name}: ` : "") + `${hz(spec.fLo)} to ${hz(spec.fHi)}, log scale` + (Number.isNaN(med) ? "" : `; brightness mostly near ${hz(med)}`);
      specCv.setAttribute("aria-label", `Spectrogram of ${soundOf(heard).name}: frequencies from ${hz(spec.fLo)} to ${hz(spec.fHi)} on a log scale over time, louder darker.` +
        (Number.isNaN(med) ? "" : ` The brightness (spectral centroid) is mostly near ${hz(med)}, ranging from ${hz(lit[Math.floor(lit.length * 0.05)])} to ${hz(lit[Math.floor(lit.length * 0.95)])}.`));
    }
    // Which views the take has something for, which are shown, and where.
    const available = (v) => v === "grid" ? !!grid : v === "tubs" ? !!tubs?.rows.length : v === "spectrogram" ? hasSound || extra.length > 0 : false;
    const shown = (v) => s.views.includes(v) && available(v);
    const laneViews = () => s.views.filter((v) => !(v === "grid" && gridSide));
    function layoutViews() {
      const focus = root.contains(document.activeElement) ? document.activeElement : null;
      const lanes = laneViews(), upright = gridSide && s.views.includes("grid");
      for (const [id, p] of Object.entries(panels)) p.el.hidden = !s.views.includes(id);
      addons.replaceChildren(...lanes.map((v) => panels[v].el), ...Object.keys(panels).filter((v) => !s.views.includes(v)).map((v) => panels[v].el));   // the hidden ones wait at the end
      side.replaceChildren(...(upright ? [panels.grid.el] : []));
      side.hidden = !upright;
      views.classList.toggle("vp-with-side", upright);
      for (const [id, p] of Object.entries(panels)) {
        const i = lanes.indexOf(id);
        p.up.hidden = p.down.hidden = i < 0 || lanes.length < 2;
        p.up.disabled = i === 0; p.down.disabled = i === lanes.length - 1;
      }
      const left = Object.keys(VIEWS).filter((v) => available(v) && !s.views.includes(v));
      addSel.replaceChildren(el("option", { value: "", text: left.length ? "Add a view\u2026" : "Every view is shown" }), ...left.map((v) => el("option", { value: v, text: VIEWS[v] })));
      addSel.value = ""; addSel.disabled = !left.length;
      viewBar.hidden = !Object.keys(VIEWS).some(available);
      // Focus stays where it was when that button is still there to use, else goes back to the menu.
      // When the menu itself can't take it (the last view was just added, so it is disabled), focus goes to the
      // Remove button of the view that came last, so the keyboard stays somewhere useful.
      const fallback = () => (addSel.disabled ? panels[lanes.at(-1)]?.off || (upright ? panels.grid.off : null) : addSel);
      if (focus && !focus.isConnected) fallback()?.focus();
      else if (focus && (focus.disabled || focus.hidden)) fallback()?.focus();
      else if (focus && focus !== document.activeElement) focus.focus();
      if (shown("spectrogram")) ensureSpec();
      redraw();
    }
    /** Shows these views, in this order, beside the lanes (only those the take has something for). */
    function setViews(list, keep) {
      s.views = [...new Set(list)].filter(available);
      if (keep) remember("vp-views", s.views.join(","));
      layoutViews();
    }
    function moveView(v, d) {
      const lanes = laneViews(), i = lanes.indexOf(v), j = i + d;
      if (i < 0 || j < 0 || j >= lanes.length) return;
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
      setViews(gridSide && s.views.includes("grid") ? ["grid", ...lanes] : lanes, true);
    }
    function setGridPlace(p, keep) {
      gridSide = p !== "lane";
      gridPlace.value = gridSide ? "side" : "lane";
      if (keep) remember("vp-grid-place", gridPlace.value);
      gridCv.style.height = "";
      if (s.base?.notes.length) setGrid(gridSel.value);
      layoutViews();
    }
    addSel.onchange = () => { if (addSel.value) setViews([...s.views, addSel.value], true); };
    for (const [id, p] of Object.entries(panels)) {
      p.up.onclick = () => moveView(id, -1);
      p.down.onclick = () => moveView(id, 1);
      p.off.onclick = () => setViews(s.views.filter((v) => v !== id), true);
    }
    gridPlace.onchange = () => setGridPlace(gridPlace.value, true);
    gridSel.onchange = () => { remember("vp-grid", gridSel.value); setGrid(gridSel.value); };
    tubsSel.onchange = () => { remember("vp-tubs-step", tubsSel.value); setTubs(tubsSel.value); };
    specLine.checked = data.brightness ?? remembered("vp-brightness") !== "off";
    specLine.onchange = () => { remember("vp-brightness", specLine.checked ? "on" : "off"); redraw(); };

    // The marks on the MIDI's time line: they follow its offset and tempo, as the notes do.
    let marksAt = null, marksKey = "";
    function markRows() {
      const k = s.base && s.bpm ? s.base.bpm / s.bpm : 1, key = k + "/" + s.off;
      if (marksKey !== key) { marksKey = key; marksAt = marksIn.rows.map((r) => ({ ...r, marks: r.marks.map((m) => ({ ...m, t: m.t * k + s.off })) })); }
      return marksAt;
    }
    // In "Now": the change you made last, for a few seconds after it (else the loops' own, if they're all there is).
    function nowDidText() {
      const rows = markRows(), t = now();
      for (const r of rows) {
        const m = lastMark(r.marks, t);
        if (m && t - m.t < 3) return rows.length > 1 ? `${r.short === "you" ? "You" : "The loops"}: ${m.text}` : m.text;
      }
      return "";
    }
    if (marksCv) {
      const yours = marksIn.rows[0].marks, more = yours.length > 24 ? `, and ${yours.length - 24} more` : "";
      marksCv.setAttribute("aria-label", `${marksIn.name || "What changed"}${marksIn.summary ? `: ${marksIn.summary}` : ""}` +
        (yours.length ? `. ${marksIn.rows.length > 1 ? "Yours: " : ""}${yours.slice(0, 24).map((m) => `${m.text} at ${words(m.t)}`).join(", ")}${more}` : ""));
    }

    // The MIDI as heard: offset, tempo, hidden parts.
    function view() {
      const m = retime(s.base, s.bpm ? s.base.bpm / s.bpm : 1, s.off);
      if (!s.hidden.size) return m;
      const keep = (p) => !s.hidden.has(p.part);
      return { ...m, notes: m.notes.filter(keep), cc: m.cc.filter((p) => p.part < 0 || keep(p)), expr: m.expr.filter((p) => p.part < 0 || keep(p)), parts: m.parts.map((p, i) => ({ ...p, hidden: s.hidden.has(i) })), voiceOf: null, _pl: null };
    }
    // The take's chords, from chords.js (window.EnkerliChords): written in the file, played on the chord
    // channel, or read from the notes. Recomputed when the timing, the parts shown or the channel change.
    function chords() {
      const C = window.EnkerliChords;
      if (!C || !s.midi) { s.lane = null; chordLaneEl.hidden = true; return; }
      const channel = +chordCh.value;
      s.lane = C.chordLane({ notes: s.midi.notes, markers: s.midi.markers || [], end: s.midi.duration }, { chordChannel: channel });
      const from = C.describeSource(s.lane, channel), sp = s.lane.spans;
      chordsHead.textContent = from;
      // No chords, no lane (the source line still says why, for the record and the tests).
      chordLaneEl.hidden = chordsCv.hidden = !sp.length;
      const list = sp.slice(0, 24).map((x) => `${x.name} at ${words(x.t)}`).join(", ");
      chordsCv.setAttribute("aria-label", sp.length ? `${from}: ${list}${sp.length > 24 ? `, and ${sp.length - 24} more` : ""}` : from);
      // The channel choice matters only when the take has notes on 1 or 16 and on other channels too.
      const chans = new Set(s.base.notes.map((n) => n.ch));
      chordChLabel.hidden = !((chans.has(0) || chans.has(15)) && chans.size > 1);
    }
    chordCh.onchange = () => { chords(); redraw(); };

    function setTiming(off, bpm) {
      s.off = Math.round(clamp(off, -60, 60) * 1000) / 1000; s.bpm = bpm > 0 ? Math.round(bpm * 1000) / 1000 : s.base?.bpm || 0;
      if (s.base && Math.abs(s.bpm - s.base.bpm) < 0.0005) s.bpm = s.base.bpm;   // the file's own tempo, exactly
      if (document.activeElement !== offMs) offMs.value = Math.round(s.off * 1000);
      if (document.activeElement !== bpmIn) bpmIn.value = +s.bpm.toFixed(2);
      if (!s.base) return;
      s.midi = view();
      chords();
      const k = s.base.bpm / s.bpm, changed = s.bpm !== s.base.bpm, keepBpm = changed ? s.bpm : baked.bpm;
      // Kept as the excerpt tool's options: the offset counted from the original MIDI, the tempo as it should be.
      const abs = Math.round((baked.offset * k + s.off) * 1000) / 1000;
      saveCode.textContent = [abs ? `--offset ${abs}` : "", keepBpm ? `--bpm ${+keepBpm.toFixed(3)}` : ""].filter(Boolean).join(" ") || "(nothing to change)";
      setTotal();
      feedChanged();
    }
    offMs.oninput = () => setTiming((+offMs.value || 0) / 1000, s.bpm);
    bpmIn.oninput = () => { if (+bpmIn.value >= 20) setTiming(s.off, +bpmIn.value); };
    offMs.onchange = bpmIn.onchange = () => setTiming(s.off, s.bpm);
    resetBtn.onclick = () => { setTiming(+data.offset || 0, +data.bpm || s.base?.bpm); guessOut.textContent = ""; undoBtn.hidden = true; };
    copyBtn.onclick = async () => { try { await navigator.clipboard.writeText(saveCode.textContent); copyBtn.textContent = "Copied"; } catch { copyBtn.textContent = "Select it"; } setTimeout(() => (copyBtn.textContent = "Copy"), 1500); };
    let before = null;
    undoBtn.onclick = () => { if (before) setTiming(before.off, before.bpm); undoBtn.hidden = true; guessOut.textContent = ""; };
    guessBtn.onclick = () => {
      if (!s.out?.env || !s.base) return;
      guessOut.textContent = "Listening…"; guessBtn.disabled = true;
      setTimeout(() => {
        try {
          const g = guessAlign(s.base, s.out.env, 100);
          before = { off: s.off, bpm: s.bpm }; undoBtn.hidden = false;
          setTiming(g.offset, g.bpm);
          const tempo = Math.abs(g.k - 1) > 1e-6 ? `, at ${+g.bpm.toFixed(2)} BPM (the file says ${+s.base.bpm.toFixed(2)})` : "";
          guessOut.textContent = `Best match: MIDI ${g.offset >= 0 ? "+" : "−"}${Math.abs(Math.round(g.offset * 1000))} ms${tempo}; match ${g.score.toFixed(2)}${g.score < 0.35 ? ", weak: check by ear" : ""}.`;
        } catch (e) { guessOut.textContent = "Could not guess: " + e.message; }
        guessBtn.disabled = false;
      }, 30);
    };

    fitBtn.onclick = () => {
      if (!s.out?.env || !s.base) return;
      try {
        const f = fitAlign(s.base, s.out.env, 100);
        before = { off: s.off, bpm: s.bpm }; undoBtn.hidden = false;
        setTiming(f.offset, f.bpm);
        guessOut.textContent = `The notes span ${f.midiSpan.toFixed(2)} s, the sound ${f.soundSpan.toFixed(2)} s: ×${f.ratio.toFixed(3)}, so ${+f.bpm.toFixed(2)} BPM (the file says ${+s.base.bpm.toFixed(2)}), MIDI ${f.offset >= 0 ? "+" : "−"}${Math.abs(Math.round(f.offset * 1000))} ms; match ${f.score.toFixed(2)}.`;
      } catch (e) { guessOut.textContent = "Could not fit: " + e.message; }
    };
    const exportData = () => ({ ...data, share: undefined, private: undefined, title, offset: s.off, bpm: s.base && s.bpm !== s.base.bpm ? s.bpm : undefined, video: null,
      view: undefined, hear: extra.length ? (heard === "main" ? "main" : extra[heard].x.role || "wet") : data.hear, views: s.views, laneOrder: s.laneOrder, gridPlace: gridSide ? "side" : "lane", grid: grid ? gridSel.value : data.grid, tubsStep: tubs ? tubsSel.value : data.tubsStep, brightness: specLine.checked });
    // A file name from the take's name: "Pretty Much (Wet)" → PrettyMuchWet, like the ones on the site.
    const fileStem = () => (title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Take").slice(0, 60);
    // A private take (data.private, from the library item's localOnly) leaves the musicker's devices only when
    // they say so: the first download asks, the next goes ahead. Every download counts: a file anyone can open.
    let privateOk = !data.private;
    const download = async (btn, make, name) => {
      if (!privateOk) { privateOk = true; dlOut.textContent = "This take is marked private. What you download here is a file anyone you give it to can open. Press again to go ahead."; return; }
      btn.disabled = true; dlOut.textContent = "Packing…";
      try { const blob = await make(); save(blob, name); dlOut.textContent = `${name}, ${(blob.size / 1048576).toFixed(1)} MB`; }
      catch (e) { dlOut.textContent = "Could not pack it: " + e.message; }
      btn.disabled = false;
    };
    dlHtml.onclick = () => download(dlHtml, () => exportHtml(exportData()), `${fileStem()}.html`);
    dlZip.onclick = () => download(dlZip, () => exportZip(exportData(), fileStem()), `${fileStem()}.zip`);
    if (canShare) dlShare.onclick = () => download(dlShare, () => data.share.make(exportData()), typeof data.share.name === "function" ? data.share.name(title) : `${fileStem()}.mtilt-take.zip`);

    play.onclick = () => { if (audio.paused) audio.play().catch((e) => (status.textContent = "Playback: " + e.message)); else audio.pause(); };
    stop.onclick = () => { audio.pause(); setAt(0); follow(); redraw(); };
    seek.oninput = () => { setAt(+seek.value); follow(); redraw(); };
    hear.onchange = () => { voice.muted = !hear.checked; root.querySelector(".vp-in-label").textContent = hear.checked ? "Voice input (you hear it with the sound)" : "Voice input (muted unless you turn it on)"; };
    labels.onchange = redraw;
    audio.addEventListener("play", () => { play.textContent = "Ⅱ Pause"; play.setAttribute("aria-label", "Pause"); follow(); for (const m of followers()) m.play().catch(() => {}); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); });
    audio.addEventListener("pause", () => { play.textContent = "▶ Play"; play.removeAttribute("aria-label"); for (const m of followers()) m.pause(); redraw(); });
    audio.addEventListener("seeked", () => { follow(); redraw(); });
    audio.addEventListener("ended", () => { if (loop.checked) { setAt(0); audio.play(); } else redraw(); });
    audio.addEventListener("durationchange", setTotal);

    // Click or drag on any lane to move the playhead.
    for (const cv of [roll, specCv, chordsCv, marksCv, outWave, inWave, ...partAudio.map((p) => p.cv)].filter(Boolean)) {
      cv.addEventListener("pointerdown", (e) => {
        const go = (ev) => { const r = cv.getBoundingClientRect(); setAt(tOf(ev.clientX - r.left, r.width, s.total)); follow(); redraw(); };
        go(e); cv.setPointerCapture(e.pointerId);
        cv.onpointermove = go; cv.onpointerup = () => { cv.onpointermove = null; };
      });
    }
    // Keyboard, when focus is in the player and not in a field: Space/K play-pause, ←/→ 2 s, Home/End, [ ] nudge the MIDI.
    document.addEventListener("keydown", (e) => {
      if (!(root.contains(e.target) || (e.target === document.body && document.querySelectorAll("[data-vane-player]").length === 1))) return;
      const tag = e.target.tagName;
      if (e.target === seek || tag === "INPUT" && e.target.type !== "checkbox" || tag === "SUMMARY" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === " " && tag !== "BUTTON" && tag !== "INPUT") || e.key === "k") { e.preventDefault(); play.click(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setAt(clamp(now() + (e.key === "ArrowLeft" ? -2 : 2), 0, s.total)); redraw(); }
      else if (e.key === "Home") { e.preventDefault(); setAt(0); redraw(); }
      else if (e.key === "End") { e.preventDefault(); setAt(s.total); redraw(); }
      else if (e.code === "BracketLeft" || e.code === "BracketRight") { e.preventDefault(); setTiming(s.off + (e.code === "BracketLeft" ? -1 : 1) * (e.shiftKey ? 0.001 : 0.01), s.bpm); }
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { th = readTheme(root); redraw(); });
    new ResizeObserver(() => redraw()).observe(views);

    (async () => {
      try {
        const parsed = [];
        for (const [i, p] of partsIn.entries()) {
          if (!p.midi) throw Error(`no MIDI for ${p.name || "part " + (i + 1)}`);
          parsed.push({ midi: retime(parseMIDI(await fetchBuf(p.midi)), 1, +p.offset || 0), name: p.name || (partsIn.length > 1 ? `Part ${i + 1}` : "") });
        }
        s.base = merge(parsed);
        if (!named) { const seq = parsed.length > 1 ? parsed.map((p) => p.name).join(" + ") : nameOf(parsed[0].midi); if (seq) setTitle(seq); }
        fileBpm.textContent = `(the file says ${+s.base.bpm.toFixed(2)}${s.base.tempoChanges ? `, then ${s.base.tempoChanges} tempo change${s.base.tempoChanges > 1 ? "s" : ""}` : ""})`;
        setTiming(s.off, s.bpm || s.base.bpm);
        gridSide = (data.gridPlace || remembered("vp-grid-place") || "side") !== "lane";
        gridPlace.value = gridSide ? "side" : "lane";
        if (s.base.notes.length) {   // a take with notes can show them on a grid or in boxes
          setGrid(data.grid || remembered("vp-grid") || "exquis");
          setTubs(data.tubsStep || remembered("vp-tubs-step") || "16");
        }
        // The views from the page, else the ones chosen last (a page or a choice from before lists one view, or "lanes").
        const one = (v) => (v && v !== "lanes" ? [v] : []), list = (v) => (Array.isArray(v) ? v : String(v).split(",")).filter(Boolean);
        const kept = remembered("vp-views");
        const chosen = data.views != null ? list(data.views) : data.view != null ? one(data.view) : kept != null ? list(kept) : one(remembered("vp-view"));
        // A take of drums (Serpe's) shows its boxes when nothing else was chosen: a grid of pitches says little about it.
        setViews(data.drums && !chosen.filter((v) => v !== "grid").length && s.base.notes.length ? ["tubs"] : chosen, false);
        const clockUrl = clockUrl0;
        const outBuf = clockUrl ? await fetchBuf(clockUrl) : await sketchOf(s.midi, { drums: !!data.drums });
        s.outBuf = outBuf;
        mainUrl = URL.createObjectURL(new Blob([outBuf], { type: clockUrl ? (data.audio && data.audioType) || typeOf(clockUrl) : "audio/wav" }));
        // The sound heard first: the page's choice, else the kind picked last, else an effect's wet sound.
        // A take with no recorded sound of its own and a render beside it (the Take Player's Add a sound…) is heard
        // through the render: the sketch synth is only a stand-in.
        const want = data.hear || remembered("vp-hear") || "wet";
        const first = want === "main" ? null : extra.find((e) => (e.x.role || "wet") === want) || (!hasSound ? extra.find((e) => e.x.role === "render") : null);
        if (first) try { await loadSound(first); } catch { /* the take's own sound, then */ }
        heard = first?.url ? first.k : "main";
        const snd = soundOf(heard); shift = snd.offset; audio.src = snd.url;
        for (const r of root.querySelectorAll(`input[name="${hearGroup}"]`)) r.checked = r.value === String(heard);
        hearMuted();
        feedChanged();   // the sound is in: what the host plays is whole now
        if (shown("spectrogram")) ensureSpec();
        const kinds = SOURCES.filter((src) => s.base.has[src.id]);
        const P = s.base.parts;
        stats.textContent = `${s.base.notes.length} notes${P.length > 1 ? ` · ${P.length} parts` : ""}${s.base.mpe ? " · MPE" : ""}${s.base.has.bend ? " · pitch bend" : ""}${kinds.length ? " · " + kinds.map((k) => k.label).join(", ") : ""}`;
        roll.setAttribute("aria-label", `Piano roll: ${s.base.notes.length} notes${P.length > 1 ? " in " + P.map((p) => p.name).join(", ") : ""}${s.base.has.bend ? ", bent notes drawn as pitch lines" : ""}${kinds.length ? "; below it, " + kinds.map((k) => k.label).join(", ") : ""}`);
        if (P.length > 1) {
          partKey.append(el("span", { text: "Parts:" }));
          P.forEach((pt, i) => {
            const box = el("input", { type: "checkbox", checked: true });
            box.onchange = () => {
              if (box.checked) s.hidden.delete(i); else s.hidden.add(i);
              const own = partAudio.find((pa) => pa.i === i); if (own) own.el.muted = outside || !box.checked; if (i === clockPart) hearMuted();
              setTiming(s.off, s.bpm);
            };
            partKey.append(el("label", {}, box, el("i", { style: `background:var(--${VOICES[i % VOICES.length]})` }), pt.name));
          });
        } else partKey.hidden = true;
        for (const src of kinds) {
          const box = el("input", { type: "checkbox", checked: true });
          box.onchange = () => { s.show[src.id] = box.checked; redraw(); };
          const perVoice = coloured(s.base) && (src.id === "pressure" || src.id === "slide" || (P.length > 1 && (src.id === "breath" || src.id === "expr")));
          const swatch = perVoice ? `border-top:3px ${src.id === "slide" || src.id === "expr" ? "dashed" : "solid"} var(--ink2);height:0` : `background:var(--${src.token})`;
          legend.append(el("label", {}, box, el("i", { style: swatch }), src.label + (perVoice ? (P.length > 1 ? " (per part)" : " (per note)") : "")));
        }
        play.disabled = stop.disabled = seek.disabled = false;
        setTotal();
        s.out = await peaksOf(outBuf); setTotal();
        guessBtn.disabled = fitBtn.disabled = !clockUrl;
        if (!clockUrl) guessOut.textContent = "(no recorded sound to match against)";
      } catch (e) { status.textContent = "Could not load this excerpt: " + e.message; }
      for (const e of extra) if (!e.buf) {
        try { await loadSound(e); } catch (err) { status.textContent = `${e.name} unavailable: ${err.message}`; }
      }
      for (const pa of partAudio) {
        try { const buf = await fetchBuf(partsIn[pa.i].audio); pa.buf = buf; pa.el.src = URL.createObjectURL(new Blob([buf], { type: typeOf(partsIn[pa.i].audio) })); pa.wave = await peaksOf(buf); redraw(); }
        catch (e) { status.textContent = `Audio of ${partsIn[pa.i].name || "a part"} unavailable: ${e.message}`; }
      }
      if (data.input) {
        try {
          const inBuf = await fetchBuf(data.input); s.inBuf = inBuf;
          voice.src = URL.createObjectURL(new Blob([inBuf], { type: typeOf(data.input) }));
          inLane.hidden = false;
          s.inp = await peaksOf(inBuf); redraw();
        } catch (e) { status.textContent = "Voice input unavailable: " + e.message; }
      }
    })();

    // ── Playing through somebody else ──
    // Inside the Take Player plugin the host plays the take: its sound on the plugin's output and its notes on
    // its MIDI out (plugins/takeplayer-dpf/core/HostPlayback.hpp). The page still decides everything (the sound
    // heard, where it begins, the timing, the parts shown) and hands the result over: hostFeed() is that result,
    // and a "vp-feed" event on the player's root says it changed. setOutside(true) silences the page's own sound
    // (its clock keeps running, for the cursor); showAt(t) puts the cursor where the host is.
    function feedChanged() { root.dispatchEvent(new CustomEvent("vp-feed")); }
    function hostFeed() {
      const snd = soundOf(heard), events = [];
      const m = s.midi;
      if (m) {
        for (const n of m.notes) { const ch = n.ch & 15; events.push([n.t, 0x90 | ch, n.n, Math.max(1, Math.min(127, n.vel || 100))], [n.end, 0x80 | ch, n.n, 0]); }
        // Breath (CC2) and expression (CC11) on the channel of their part's first note: the parser keeps their
        // part, not their channel. Bends and pressure are drawn here but not sent yet.
        const chOf = (part) => (m.notes.find((n) => part < 0 || n.part === part)?.ch ?? 0) & 15;
        for (const p of m.cc || []) events.push([p.t, 0xb0 | chOf(p.part), 2, p.v]);
        for (const p of m.expr || []) events.push([p.t, 0xb0 | chOf(p.part), 11, p.v]);
      }
      // In time order, a note's end before another's start at the same moment.
      events.sort((a, b) => a[0] - b[0] || (a[1] & 0xf0) - (b[1] & 0xf0));
      const recorded = snd.real && snd.buf ? { bytes: snd.buf, offset: snd.offset, name: snd.name } : null;
      return { sound: recorded, events: events.filter((e) => e[0] >= 0).map((e) => [Math.round(e[0] * 1e5) / 1e5, ...e.slice(1)]), length: s.total };
    }
    function setOutside(on) {
      outside = !!on;
      hearMuted();
      for (const pa of partAudio) pa.el.muted = outside || s.hidden.has(pa.i);
    }

    const api = {
      state: s, audio, voice, setTiming,
      hostFeed, setOutside, loopBox: loop, now: () => now(),
      showAt(t) { shownAt = t == null ? null : Math.max(0, t); redraw(); },
      at(t) { setAt(t); redraw(); },   // move the take to t (seconds), playing or not guess: () => guessAlign(s.base, s.out.env, 100), fit: () => fitAlign(s.base, s.out.env, 100),
      exportData: () => exportData(),   // what a download keeps (the page's data, with the timing and the views as they are now)
      exportHtml: () => exportHtml(exportData()), exportZip: () => exportZip(exportData(), fileStem()), setTitle: (n) => { nameIn.value = n; setTitle(n, true); }, recordVideo: (o) => recordVideo(o),
      // A video frame (1280×720 by default), light palette, drawn off-screen. Used by tools/player-kit/video.mjs.
      frame(t, W = 1280, H = 720) { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; return drawFrame(cv, t); },
      ready: () => !!(s.midi && s.out && (!data.input || s.inp)),
      // setViews(["spectrogram", "tubs"]): these views beside the lanes, in this order ([]: the lanes alone).
      // addView("grid", "wicki"), addView("tubs", "8"): the option is the grid's layout or the TUBS box.
      setViews: (list) => setViews(list, false),
      addView: (v, option) => { if (option) (v === "tubs" ? setTubs : setGrid)(option); setViews([...s.views, v], false); },
      removeView: (v) => setViews(s.views.filter((x) => x !== v), false),
      setView: (v, option) => { if (option) (v === "tubs" ? setTubs : setGrid)(option); setViews(v === "lanes" ? [] : [v], false); },   // one view beside the lanes (as before)
      setGridPlace: (p) => setGridPlace(p, false),
      spectrum: () => spec,
    };

    // One video frame on a canvas of any size (laid out for 16:9), in the light palette.
    function drawFrame(cv, t) {
        const W = cv.width, H = cv.height;
        const c = cv.getContext("2d"), th = LIGHT, k = W / 1280;
        c.fillStyle = th.bg; c.fillRect(0, 0, W, H);
        c.fillStyle = th.ink; c.font = `700 ${30 * k}px system-ui, sans-serif`; c.fillText(title, 40 * k, 52 * k);
        c.fillStyle = th.ink2; c.font = `${18 * k}px system-ui, sans-serif`;
        c.fillText([data.sound && `Sound: ${data.sound}`, data.preset && data.preset !== data.sound && `Preset: ${data.preset}`, data.appName && `made with ${data.appName}`].filter(Boolean).join("   ·   "), 40 * k, 82 * k);
        const laneH = s.lane?.spans.length ? 30 * k : 0, laneGap = laneH ? 6 * k : 0;
        const pad = 30 * k, spanH = 64 * k, rollH = H - 110 * k - 90 * k - 50 * k - spanH - 8 * k - laneH - laneGap, waveH = 80 * k;
        c.save(); c.translate(pad, 100 * k); drawSpan(c, W - 2 * pad, spanH, s, t, th, k); c.restore();
        if (laneH) { c.save(); c.translate(pad, 108 * k + spanH); drawChords(c, W - 2 * pad, laneH, s, t, th, k); c.restore(); }
        c.save(); c.translate(pad, 108 * k + spanH + laneH + laneGap); drawRoll(c, W - 2 * pad, rollH, { ...s, labels: true }, t, th, k); c.restore();
        c.save(); c.translate(pad, 118 * k + spanH + laneH + laneGap + rollH); drawWave(c, W - 2 * pad, waveH, s.out, s.total, t, th, th["vp-wave"], k); c.restore();
        c.fillStyle = th.ink2; c.font = `${17 * k}px ui-monospace, monospace`; c.fillText(`${fmt(t)} / ${fmt(s.total)}`, pad + LEFT, H - 24 * k);
        c.font = `${15 * k}px system-ui, sans-serif`;
        const url = data.pageHref || "enkerli.github.io/mtilt-suite/excerpts/", room = W - pad - c.measureText(url).width - 24 * k - (pad + LEFT + 230 * k);
        if (s.midi) {   // what sounds, smaller if it must be, so it never runs into the address
          const text = sounding(s.midi, t).map((p) => p.text).join("  ·  ");
          let size = 17; do { c.font = `${size * k}px ui-monospace, monospace`; } while (c.measureText(text).width > room && --size > 10);
          c.fillStyle = th.ink; c.fillText(text, pad + LEFT + 230 * k, H - 24 * k, room);
        }
        c.fillStyle = th.muted; c.font = `${15 * k}px system-ui, sans-serif`; c.textAlign = "right";
        c.fillText(url, W - pad, H - 24 * k); c.textAlign = "start";
        return cv;
    }

    // ── A video of the player, made in the page: the frames drawn on a canvas while the sound plays
    // through Web Audio, both recorded by MediaRecorder. It takes as long as the take. MP4 where the
    // browser records it (Safari, Chrome and Edge of 2024 on), else WebM (Firefox).
    let recording = null;
    async function recordVideo({ width = 1280, height = 720, fps = 30, onProgress } = {}) {
      if (!s.outBuf || !s.midi) throw Error("the take is still loading");
      const type = videoType();
      if (!type) throw Error("this browser cannot record video");
      const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
      const dest = ctx.createMediaStreamDestination(), mix = ctx.createGain();
      mix.connect(dest); mix.connect(ctx.destination);   // heard while it records
      // Safari ends the recording where the last sound stops: a silent source keeps its clock running.
      const hold = ctx.createConstantSource(); hold.offset.value = 0; hold.connect(dest); hold.start();
      const sources = [];
      const add = async (buf, delay = 0, gain = 1) => {
        if (!buf) return;
        const src = ctx.createBufferSource(); src.buffer = await new Promise((ok, no) => ctx.decodeAudioData(buf.slice(0), ok, no));
        const g = ctx.createGain(); g.gain.value = gain; src.connect(g).connect(mix); sources.push({ src, delay });
      };
      { const snd = soundOf(heard); await add(snd.buf, snd.offset, clockHidden() ? 0 : 1); }
      for (const pa of partAudio) if (pa.buf && !s.hidden.has(pa.i)) await add(pa.buf, pa.offset);
      if (s.inBuf && !voice.muted) await add(s.inBuf);
      const cv = document.createElement("canvas"); cv.width = width; cv.height = height;
      drawFrame(cv, 0);
      // Each frame handed over as it is drawn: left to sample the canvas by itself, Safari takes about one a second.
      const vtrack = cv.captureStream(0).getVideoTracks()[0], push = vtrack.requestFrame ? () => vtrack.requestFrame() : null;
      const stream = new MediaStream([push ? vtrack : cv.captureStream(fps).getVideoTracks()[0], ...dest.stream.getAudioTracks()]);
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6, audioBitsPerSecond: 192e3 }), chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((ok, no) => { rec.onstop = () => ok(new Blob(chunks, { type: rec.mimeType || type })); rec.onerror = (e) => no(e.error || Error("recording failed")); });
      if (ctx.state === "suspended") await ctx.resume();
      audio.pause();
      rec.start(1000);
      const t0 = ctx.currentTime + 0.25, end = s.total + 1;
      for (const { src, delay } of sources) src.start(t0 + Math.max(0, delay), Math.max(0, -delay));
      let stopped = false, timer = 0;
      recording = { cancel: () => { stopped = true; } };
      await new Promise((ok) => {
        const tick = () => {
          const t = Math.max(0, ctx.currentTime - t0);
          drawFrame(cv, Math.min(t, s.total)); push?.();
          onProgress?.(Math.min(1, t / end));
          if (stopped || t >= end) { clearInterval(timer); ok(); }
        };
        // A timer rather than animation frames: frames stop when the tab is hidden, a timer only slows down.
        timer = setInterval(tick, 1000 / fps); tick();
      });
      // Safari drops what it has not yet handed over when stopped: ask for it, let it arrive, then stop.
      if (rec.state === "recording") { rec.requestData(); await new Promise((ok) => setTimeout(ok, 400)); rec.stop(); }
      const blob = await done; sources.forEach(({ src }) => { try { src.stop(); } catch {} }); hold.stop(); ctx.close(); recording = null;
      if (stopped) return null;
      return blob;
    }
    dlVideo.onclick = async () => {
      if (recording) { recording.cancel(); return; }
      const name = fileStem(), label = dlVideo.textContent;
      dlVideo.textContent = "Stop"; dlHtml.disabled = dlZip.disabled = true;
      dlOut.textContent = `Recording, as long as the take (${words(s.total)}): keep this tab in front…`;
      try {
        const blob = await recordVideo({ onProgress: (f) => (dlOut.textContent = `Recording the video… ${Math.round(f * 100)}% (keep this tab in front)`) });
        if (blob) { const ext = /mp4/.test(blob.type) ? "mp4" : "webm", file = `${name}.${ext}`; save(blob, file); dlOut.textContent = `${file}, ${(blob.size / 1048576).toFixed(1)} MB (${blob.type.split(";")[0]})`; }
        else dlOut.textContent = "Video stopped.";
      } catch (e) { dlOut.textContent = "Could not make the video: " + e.message; }
      dlVideo.textContent = label; dlHtml.disabled = dlZip.disabled = false;
    };
    return api;
  }
  // The best kind of file this browser's MediaRecorder makes, MP4 first.
  const VIDEO_TYPES = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1,opus", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const videoType = () => (typeof MediaRecorder === "undefined" ? "" : VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "");
  const videoSupport = () => !!videoType() && !!HTMLCanvasElement.prototype.captureStream && !!(window.AudioContext || window.webkitAudioContext)?.prototype.createMediaStreamDestination;

  const players = [];
  function boot() {
    for (const root of document.querySelectorAll("[data-vane-player]")) {
      const json = root.querySelector('script[type="application/json"]');
      if (!json) continue;
      players.push(mount(root, JSON.parse(json.textContent)));
    }
  }
  window.VanePlayer = { ...(window.VanePlayer || {}), mount, parseMIDI, retime, merge, guessAlign, fitAlign, zip, save, pageOf, players, gridLayout, gridRatio, GRIDS, tubsLayout, TUBS_STEPS, spectrumOf };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
