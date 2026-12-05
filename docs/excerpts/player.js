/* Excerpt player: MIDI piano roll + CC2 breath, the rendered sound, and an optional voice input,
 * all on one time axis. Every [data-vane-player] element holding a <script type="application/json">
 * becomes a player. Media are URLs (sibling files on Pages, or data: URLs in a standalone page).
 * No dependencies. Public Domain (CC0-1.0), like the rest of music-suite. */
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
    const events = [], tempos = [{ tick: 0, tempo: 500000 }];
    let maxTick = 0;
    for (let tr = 0; tr < tracks && p.i < d.byteLength; tr++) {
      if (tag() !== "MTrk") throw Error("Expected MTrk");
      const end = Math.min(d.byteLength, p.i + u32());
      let tick = 0, running = 0;
      while (p.i < end) {
        tick += vlq(end);
        let st = d.getUint8(p.i);
        if (st < 128) { if (!running) throw Error("Bad running status"); st = running; } else { p.i++; running = st < 0xf0 ? st : 0; }
        if (st === 0xff) {
          const typ = d.getUint8(p.i++), l = vlq(end);
          if (typ === 0x51 && l === 3) tempos.push({ tick, tempo: (d.getUint8(p.i) << 16) | (d.getUint8(p.i + 1) << 8) | d.getUint8(p.i + 2) });
          p.i += l;
          if (typ === 0x2f) { p.i = end; break; }
        } else if (st === 0xf0 || st === 0xf7) {
          p.i += vlq(end);
        } else {
          const type = st >> 4, ch = st & 15, a = d.getUint8(p.i++), b = type === 0xc || type === 0xd ? 0 : d.getUint8(p.i++);
          if (type !== 0xc) events.push({ tick, type, ch, a, b, order: events.length });
        }
      }
      maxTick = Math.max(maxTick, tick);
      p.i = end;
    }
    tempos.sort((x, y) => x.tick - y.tick);
    const map = [];
    for (const t of tempos) { if (map.length && map.at(-1).tick === t.tick) map[map.length - 1] = t; else map.push(t); }
    let sec = 0;
    map.forEach((t, i) => { if (i) sec += (t.tick - map[i - 1].tick) * map[i - 1].tempo / 1e6 / ppq; t.sec = sec; });
    const toSec = (tick) => { let k = map.length - 1; while (k > 0 && map[k].tick > tick) k--; return map[k].sec + (tick - map[k].tick) * map[k].tempo / 1e6 / ppq; };
    events.sort((x, y) => x.tick - y.tick || x.order - y.order);
    const active = new Map(), notes = [], cc = [], expr = [];
    const bend = {}, press = {}, poly = {}, slide = {}, range = {}, rpn = {};
    const push = (o, k, t, v) => (o[k] ||= []).push({ t, v });
    for (const e of events) {
      const t = toSec(e.tick), key = e.ch + ":" + e.a;
      if (e.type === 11) {
        if (e.a === 2) cc.push({ t, v: e.b });
        else if (e.a === 11) expr.push({ t, v: e.b });
        else if (e.a === 74) push(slide, e.ch, t, e.b / 127);
        else if (e.a === 101 || e.a === 100) (rpn[e.ch] ||= {})[e.a] = e.b;
        else if (e.a === 6 && rpn[e.ch]?.[101] === 0 && rpn[e.ch]?.[100] === 0) range[e.ch] = e.b;
        continue;
      }
      if (e.type === 14) { push(bend, e.ch, t, (((e.b << 7) | e.a) - 8192) / 8192); continue; }
      if (e.type === 13) { push(press, e.ch, t, e.a / 127); continue; }
      if (e.type === 10) { push(poly, key, t, e.b / 127); continue; }
      if (e.type === 9 && e.b > 0) { (active.get(key) || active.set(key, []).get(key)).push({ t, n: e.a, vel: e.b, ch: e.ch }); continue; }
      const q = active.get(key);
      if (q && q.length) { const n = q.shift(); n.end = Math.max(t, n.t + 0.005); notes.push(n); }
    }
    const duration = toSec(maxTick);
    for (const q of active.values()) for (const n of q) { n.end = Math.max(duration, n.t + 0.005); notes.push(n); }
    notes.sort((x, y) => x.t - y.t);
    const noteChans = new Set(notes.map((n) => n.ch));
    const mpe = noteChans.size > 1 && [...noteChans].some((ch) => bend[ch] || press[ch] || slide[ch]);
    // A note's share of a channel stream: the value in force at its start, then every change until it ends.
    const span = (stream, n, scale = 1) => {
      if (!stream) return null;
      let k = 0; while (k < stream.length && stream[k].t <= n.t) k++;
      const out = [{ t: n.t, v: (k ? stream[k - 1].v : 0) * scale }];
      for (; k < stream.length && stream[k].t < n.end; k++) out.push({ t: stream[k].t, v: stream[k].v * scale });
      return out;
    };
    for (const n of notes) {
      const r = range[n.ch] ?? (mpe && n.ch !== 0 && n.ch !== 15 ? 48 : 2);
      n.bend = span(bend[n.ch], n, r);
      if (n.bend && !n.bend.some((b) => Math.abs(b.v) > 0.005)) n.bend = null;
      n.press = span(poly[n.ch + ":" + n.n] || press[n.ch], n);
      n.slide = span(slide[n.ch], n);
    }
    const has = { breath: cc.length > 0, expr: expr.length > 0, pressure: notes.some((n) => n.press), slide: notes.some((n) => n.slide), bend: notes.some((n) => n.bend) };
    return { notes, cc, expr, duration, mpe, has };
  }

  // The last value at or before t in a {t, v} list (null before the first).
  const at = (list, t) => { if (!list || !list.length || t < list[0].t) return null; let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].t <= t) lo = m; else hi = m - 1; } return list[lo].v; };
  // What is sounding at t: name, and how far the bend has taken it (named after the nearest pitch).
  function sounding(midi, t, offset = 0) {
    return midi.notes.filter((n) => t >= n.t + offset && t < n.end + offset).map((n) => {
      const semis = at(n.bend, t - offset) || 0, sung = n.n + semis, near = Math.round(sung), cents = Math.round((sung - near) * 100);
      const text = pitch(near) + (cents ? ` ${cents > 0 ? "+" : "−"}${Math.abs(cents)}¢` : "") + (near !== n.n ? ` (${pitch(n.n)} bent)` : "");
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
    return { peaks, duration: audio.duration, top };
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
    const fs = 11 * big, top = 16 * big, ccH = Math.max(56 * big, h * 0.26), gap = 14 * big;
    const rollBottom = h - ccH - gap, ccTop = rollBottom + gap, ccBottom = h - 2;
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
      const playing = t >= n.t + offset && t < n.end + offset, colour = midi.mpe ? voiceColour(midi, n, th) : n.ch % 2 ? th["vp-note2"] : th["vp-note"];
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
      if (src.id === "breath") stair(midi.cc.map((p) => ({ t: p.t, v: p.v / 127 })), 0, true);
      else if (src.id === "expr") stair(midi.expr.map((p) => ({ t: p.t, v: p.v / 127 })), 0, true);
      else {
        // per note: in MPE each in its voice's colour (as on the roll and the span), slide dashed
        const key = src.id === "pressure" ? "press" : "slide";
        if (midi.mpe && src.id === "slide") c.setLineDash([5 * big, 3 * big]);
        for (const n of ns) if (n[key]) { if (midi.mpe) c.strokeStyle = voiceColour(midi, n, th); stair(n[key], x(n.end + offset)); }
        c.setLineDash([]);
      }
    }
    if (!SOURCES.some((src) => midi.has[src.id])) { c.fillStyle = th.muted; c.fillText("no breath or expression in this take", LEFT + 6, ccTop + fs + 4); }
    playhead(c, x(t), 0, h, th, big);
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
  function voiceColour(midi, n, th) {
    if (!midi.mpe) return th.ink;
    midi.voiceOf ||= new Map([...new Set(midi.notes.map((x) => x.ch))].sort((a, b) => a - b).map((ch, i) => [ch, i]));
    return th[VOICES[midi.voiceOf.get(n.ch) % VOICES.length]];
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
      const press = Math.max(p.pressure ?? 0, (at(midi.cc, tt) ?? 0) / 127, (at(midi.expr, tt) ?? 0) / 127);
      const slide = at(n.slide, tt) ?? 0.5, col = voiceColour(midi, n, th), mx = cx(clamp(sung, R.lo, R.hi)), mw = (3 + clamp(press, 0, 1) * 9) * big;
      c.globalAlpha = 0.9; c.fillStyle = col; c.fillRect(mx - mw / 2, 0, mw, cellsH);
      c.globalAlpha = 1; const dy = 3 * big + (1 - clamp(slide, 0, 1)) * (cellsH - 6 * big), r = 7 * big;
      c.beginPath(); c.arc(mx, dy, r, 0, 2 * Math.PI); c.fillStyle = col; c.fill(); c.lineWidth = 2 * big; c.strokeStyle = th["vp-plot"]; c.stroke();
    }
  }

  function drawWave(c, w, h, wave, total, t, th, colour, big = 1) {
    c.fillStyle = th["vp-plot"]; c.fillRect(0, 0, w, h);
    c.fillStyle = th["vp-cc-bg"]; c.fillRect(LEFT, 0, w - LEFT - RIGHT, h);
    if (wave) {
      const { peaks, duration, top } = wave, bins = peaks.length / 2, mid = h / 2, amp = (h / 2 - 1) / Math.max(top, 0.05);
      c.fillStyle = colour;
      const x0 = xOf(0, w, total), x1 = xOf(duration, w, total), px = (x1 - x0) / bins;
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
  async function sketchOf(midi) {
    const sr = 44100, dur = midi.duration + 0.5, ctx = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    const out = ctx.createGain(); out.gain.value = 0.22; out.connect(ctx.destination);
    const breath = ctx.createGain(); breath.gain.value = midi.cc.length ? 0 : 1; breath.connect(out);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.7; lp.frequency.value = 2400; lp.connect(breath);
    for (const p of midi.cc) { breath.gain.setTargetAtTime((p.v / 127) ** 1.5, p.t, 0.01); lp.frequency.setTargetAtTime(400 + 4000 * p.v / 127, p.t, 0.01); }
    for (const n of midi.notes) {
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

  // ── One player ──
  function mount(root, data) {
    root.replaceChildren();
    const s = { midi: null, total: Math.max(1, data.seconds || 1), offset: +data.offset || 0, labels: true, out: null, inp: null, show: {} };
    const title = data.title || "Untitled excerpt";
    const metaBits = [];
    if (data.sound) metaBits.push(el("span", {}, "Sound ", el("b", { text: data.sound })));
    if (data.preset && data.preset !== data.sound) metaBits.push(el("span", {}, "Preset ", el("b", { text: data.preset })));
    if (data.seconds) metaBits.push(el("span", { text: words(data.seconds) }));
    const meta = el("p", { class: "vp-meta" });
    metaBits.forEach((b, i) => { if (i) meta.append(" · "); meta.append(b); });

    const roll = el("canvas", { class: "vp-roll", role: "img", "aria-label": "Piano roll and CC2 breath curve" });
    const outWave = el("canvas", { role: "img", "aria-label": "Waveform of the rendered sound" });
    const inWave = el("canvas", { role: "img", "aria-label": "Waveform of the voice input" });
    const hear = el("input", { type: "checkbox" });
    const outLane = el("div", { class: "vp-lane" }, el("div", { class: "vp-lane-head" }, el("span", { class: "vp-out-label", text: data.audio ? `Rendered sound${data.appName ? ` (${data.appName})` : ""}` : "MIDI sketch (a plain built-in synth)" })), outWave);
    const inLane = el("div", { class: "vp-lane", hidden: true },
      el("div", { class: "vp-lane-head" }, el("span", { class: "vp-in-label", text: "Voice input (muted unless you turn it on)" }), el("label", { class: "vp-hear" }, hear, "Hear input")), inWave);
    const screen = data.screen ? el("video", { class: "vp-screen", src: data.screen, muted: true, playsinline: true, preload: "auto", "aria-label": "Screen capture, in sync with the sound" }) : null;
    if (screen) screen.muted = true;
    // What is sounding at the playhead, and which expression sources the lane shows.
    const nowNotes = el("span", { class: "vp-now-notes" }), legend = el("span", { class: "vp-legend" });
    const nowRow = el("div", { class: "vp-now" }, el("span", {}, "Now: ", nowNotes), legend);
    const spanCv = el("canvas", { class: "vp-span", role: "img", "aria-label": "The span: what sounds now, across the range" });
    const spanKey = el("div", { class: "vp-span-key", text: "line: note and bend · width: pressure or breath, whichever is stronger · dot: slide" });
    const views = el("div", { class: "vp-views" }, screen, nowRow, spanCv, spanKey, roll, outLane, inLane);

    const play = el("button", { class: "vp-play", type: "button", disabled: true, text: "▶ Play" });
    const stop = el("button", { type: "button", disabled: true, text: "■ Stop" });
    const seek = el("input", { class: "vp-seek", type: "range", min: 0, max: s.total, step: 0.01, value: 0, disabled: true, "aria-label": "Position" });
    const clock = el("span", { class: "vp-clock", "aria-hidden": "true", text: `${fmt(0)} / ${fmt(s.total)}` });
    const loop = el("input", { type: "checkbox" });
    const transport = el("div", { class: "vp-transport" }, play, stop, seek, clock, el("label", { class: "vp-check" }, loop, "Loop"));

    const labels = el("input", { type: "checkbox", checked: true });
    const offset = el("input", { type: "number", step: 0.01, value: s.offset });
    const stats = el("span");
    const moreBody = el("div", { class: "vp-more-body" }, stats,
      el("label", { class: "vp-check" }, labels, "Pitch names"),
      el("label", { class: "vp-check" }, "MIDI offset (s) ", offset),
      data.midi && !/^data:/.test(data.midi) ? link(data.midi, "MIDI file") : null,
      data.video ? link(data.video, "Video (MP4)") : null);
    const more = el("details", { class: "vp-more" }, el("summary", { text: "Details" }), moreBody);
    if (data.video) more.append(el("video", { class: "vp-video", src: data.video, controls: true, playsinline: true, preload: "none" }));

    const foot = el("p", { class: "vp-foot" });
    if (data.appHref) foot.append("Made with ", link(data.appHref, data.appName || "the suite"), " · ");
    foot.append(link(data.suiteHref || "https://enkerli.github.io/music-suite/", "MTILT music suite"));
    if (data.indexHref) foot.append(" · ", link(data.indexHref, "More excerpts"));
    if (inFrame && data.pageHref) foot.append(" · ", link(data.pageHref, "Open full page"));

    const status = el("p", { class: "vp-status", role: "status" });
    const audio = el("audio", { preload: "auto" }), voice = el("audio", { preload: "auto" });
    voice.muted = true;
    root.append(el("header", { class: "vp-head" }, el("h1", { class: "vp-title", text: title }), meta), views, transport, more, status, foot, audio, voice);
    if (data.headingLevel === 2) root.querySelector("h1").outerHTML = `<h2 class="vp-title">${title.replace(/[<&]/g, (m) => m === "<" ? "&lt;" : "&amp;")}</h2>`;

    let th = readTheme(root), raf = 0;
    const now = () => audio.currentTime || 0;
    function paint() {
      s.labels = labels.checked; s.offset = +offset.value || 0;
      const sp = fit(spanCv); drawSpan(sp.c, sp.w, sp.h, s, now(), th);
      const r = fit(roll); drawRoll(r.c, r.w, r.h, s, now(), th);
      const o = fit(outWave); drawWave(o.c, o.w, o.h, s.out, s.total, now(), th, th["vp-wave"]);
      if (!inLane.hidden) { const i = fit(inWave); drawWave(i.c, i.w, i.h, s.inp, s.total, now(), th, th["vp-wave-in"]); }
      const playing = s.midi ? sounding(s.midi, now(), s.offset) : [];
      nowNotes.textContent = playing.length ? playing.map((p) => p.text).join(" · ") : "—";
      seek.value = now(); seek.setAttribute("aria-valuetext", `${words(now())} of ${words(s.total)}${playing.length ? ", " + playing.map((p) => p.text).join(", ") : ""}`);
      clock.textContent = `${fmt(now())} / ${fmt(s.total)}`;
      if (!audio.paused) followVoice();
    }
    function frame() { paint(); raf = audio.paused ? 0 : requestAnimationFrame(frame); }
    const redraw = () => { if (!raf) paint(); };
    // The voice follows the rendered sound, which is the clock.
    // The voice and the screen capture follow the rendered sound, which is the clock.
    function followVoice() {
      for (const m of [s.inp && voice.src ? voice : null, screen]) {
        if (!m) continue;
        const t = Math.min(now() + (m === screen ? +data.screenOffset || 0 : 0), m.duration || Infinity);
        if (Math.abs(m.currentTime - t) > (m.paused ? 0.02 : 0.08)) try { m.currentTime = Math.max(0, t); } catch {}
      }
    }
    const setTotal = () => { s.total = Math.max(1, Number.isFinite(audio.duration) ? audio.duration : 0, s.out?.duration || 0, s.midi ? s.midi.duration + Math.max(0, s.offset) : 0); seek.max = s.total; redraw(); };

    play.onclick = () => { if (audio.paused) audio.play().catch((e) => (status.textContent = "Playback: " + e.message)); else audio.pause(); };
    stop.onclick = () => { audio.pause(); audio.currentTime = 0; followVoice(); redraw(); };
    seek.oninput = () => { audio.currentTime = +seek.value; followVoice(); redraw(); };
    hear.onchange = () => { voice.muted = !hear.checked; root.querySelector(".vp-in-label").textContent = hear.checked ? "Voice input (you hear it with the sound)" : "Voice input (muted unless you turn it on)"; };
    labels.onchange = redraw; offset.oninput = () => { setTotal(); };
    audio.addEventListener("play", () => { play.textContent = "Ⅱ Pause"; play.setAttribute("aria-label", "Pause"); followVoice(); if (s.inp) voice.play().catch(() => {}); if (screen) screen.play().catch(() => {}); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); });
    audio.addEventListener("pause", () => { play.textContent = "▶ Play"; play.removeAttribute("aria-label"); voice.pause(); if (screen) screen.pause(); redraw(); });
    audio.addEventListener("seeked", () => { followVoice(); redraw(); });
    audio.addEventListener("ended", () => { if (loop.checked) { audio.currentTime = 0; audio.play(); } else redraw(); });
    audio.addEventListener("durationchange", setTotal);

    // Click or drag on any lane to move the playhead.
    for (const cv of [roll, outWave, inWave]) {
      cv.addEventListener("pointerdown", (e) => {
        const go = (ev) => { const r = cv.getBoundingClientRect(); audio.currentTime = tOf(ev.clientX - r.left, r.width, s.total); followVoice(); redraw(); };
        go(e); cv.setPointerCapture(e.pointerId);
        cv.onpointermove = go; cv.onpointerup = () => { cv.onpointermove = null; };
      });
    }
    // Keyboard, when focus is in the player and not in a field: Space/K play-pause, ←/→ 2 s, Home/End.
    document.addEventListener("keydown", (e) => {
      if (!(root.contains(e.target) || (e.target === document.body && document.querySelectorAll("[data-vane-player]").length === 1))) return;
      const tag = e.target.tagName;
      if (e.target === seek || tag === "INPUT" && e.target.type !== "checkbox" || tag === "SUMMARY" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === " " && tag !== "BUTTON" && tag !== "INPUT") || e.key === "k") { e.preventDefault(); play.click(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); audio.currentTime = clamp(now() + (e.key === "ArrowLeft" ? -2 : 2), 0, s.total); redraw(); }
      else if (e.key === "Home") { e.preventDefault(); audio.currentTime = 0; redraw(); }
      else if (e.key === "End") { e.preventDefault(); audio.currentTime = s.total; redraw(); }
    });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { th = readTheme(root); redraw(); });
    new ResizeObserver(() => redraw()).observe(views);

    (async () => {
      try {
        const midiBuf = await fetchBuf(data.midi);
        s.midi = parseMIDI(midiBuf);
        const outBuf = data.audio ? await fetchBuf(data.audio) : await sketchOf(s.midi);
        audio.src = URL.createObjectURL(new Blob([outBuf], { type: data.audio ? data.audioType || typeOf(data.audio) : "audio/wav" }));
        const kinds = SOURCES.filter((src) => s.midi.has[src.id]);
        stats.textContent = `${s.midi.notes.length} notes${s.midi.mpe ? " · MPE" : ""}${s.midi.has.bend ? " · pitch bend" : ""}${kinds.length ? " · " + kinds.map((k) => k.label).join(", ") : ""}`;
        roll.setAttribute("aria-label", `Piano roll: ${s.midi.notes.length} notes${s.midi.has.bend ? ", bent notes drawn as pitch lines" : ""}; below it, ${kinds.length ? kinds.map((k) => k.label).join(", ") : "no breath or expression"}`);
        for (const src of kinds) {
          const box = el("input", { type: "checkbox", checked: true });
          box.onchange = () => { s.show[src.id] = box.checked; redraw(); };
          const perVoice = s.midi.mpe && (src.id === "pressure" || src.id === "slide");
          const swatch = perVoice ? `border-top:3px ${src.id === "slide" ? "dashed" : "solid"} var(--ink2);height:0` : `background:var(--${src.token})`;
          legend.append(el("label", {}, box, el("i", { style: swatch }), src.label + (perVoice ? " (per note)" : "")));
        }
        play.disabled = stop.disabled = seek.disabled = false;
        setTotal();
        s.out = await peaksOf(outBuf); setTotal();
      } catch (e) { status.textContent = "Could not load this excerpt: " + e.message; }
      if (data.input) {
        try {
          const inBuf = await fetchBuf(data.input);
          voice.src = URL.createObjectURL(new Blob([inBuf], { type: typeOf(data.input) }));
          inLane.hidden = false;
          s.inp = await peaksOf(inBuf); redraw();
        } catch (e) { status.textContent = "Voice input unavailable: " + e.message; }
      }
    })();

    return {
      state: s, audio, voice,
      // A video frame (1280×720 by default), light palette, drawn off-screen. Used by tools/player-kit/video.mjs.
      frame(t, W = 1280, H = 720) {
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        const c = cv.getContext("2d"), th = LIGHT, k = W / 1280;
        c.fillStyle = th.bg; c.fillRect(0, 0, W, H);
        c.fillStyle = th.ink; c.font = `700 ${30 * k}px system-ui, sans-serif`; c.fillText(title, 40 * k, 52 * k);
        c.fillStyle = th.ink2; c.font = `${18 * k}px system-ui, sans-serif`;
        c.fillText([data.sound && `Sound: ${data.sound}`, data.preset && data.preset !== data.sound && `Preset: ${data.preset}`, data.appName && `made with ${data.appName}`].filter(Boolean).join("   ·   "), 40 * k, 82 * k);
        const pad = 30 * k, spanH = 64 * k, rollH = H - 110 * k - 90 * k - 50 * k - spanH - 8 * k, waveH = 80 * k;
        c.save(); c.translate(pad, 100 * k); drawSpan(c, W - 2 * pad, spanH, s, t, th, k); c.restore();
        c.save(); c.translate(pad, 108 * k + spanH); drawRoll(c, W - 2 * pad, rollH, { ...s, labels: true }, t, th, k); c.restore();
        c.save(); c.translate(pad, 118 * k + spanH + rollH); drawWave(c, W - 2 * pad, waveH, s.out, s.total, t, th, th["vp-wave"], k); c.restore();
        c.fillStyle = th.ink2; c.font = `${17 * k}px ui-monospace, monospace`; c.fillText(`${fmt(t)} / ${fmt(s.total)}`, pad + LEFT, H - 24 * k);
        if (s.midi) { c.fillStyle = th.ink; c.fillText(sounding(s.midi, t, s.offset).map((p) => p.text).join("  ·  "), pad + LEFT + 230 * k, H - 24 * k); }
        c.fillStyle = th.muted; c.font = `${15 * k}px system-ui, sans-serif`; c.textAlign = "right";
        c.fillText(data.pageHref || "enkerli.github.io/music-suite/excerpts/", W - pad, H - 24 * k);
        return cv;
      },
      ready: () => !!(s.midi && s.out && (!data.input || s.inp)),
    };
  }

  const players = [];
  function boot() {
    for (const root of document.querySelectorAll("[data-vane-player]")) {
      const json = root.querySelector('script[type="application/json"]');
      if (!json) continue;
      players.push(mount(root, JSON.parse(json.textContent)));
    }
  }
  window.VanePlayer = { mount, parseMIDI, players };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
