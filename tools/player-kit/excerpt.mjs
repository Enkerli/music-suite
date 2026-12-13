#!/usr/bin/env node
/**
 * excerpt — turn a take (or a MIDI file and friends) into an excerpt page under docs/excerpts/<slug>/.
 *
 *   node tools/player-kit/excerpt.mjs "~/Music/Vane/Takes/2026-11-30 05-23-12 Frankensax (Dio)" \
 *        --title "Tongued descent" [--voice voice.wav] [--screen screencap.mov] [--video]
 *   node tools/player-kit/excerpt.mjs --midi phrase.mid [--audio bounce.wav] [--app consort] --title "…"
 *   node tools/player-kit/excerpt.mjs --index          # only rebuild docs/excerpts/index.html
 *
 * What goes in, by tier: MIDI alone (the page plays a plain sketch synth) → + the bounced audio →
 * + a screen capture that plays in sync → + the audio input that drove the sound (voice → synth),
 * muted by default, for a before/after. A take folder (Vane's Takes/<date time Sound>/) gives
 * take.mid + take.wav, the Sound (take.json) and the preset name (take.vanepreset). The preset file
 * itself is never copied: only its name is read.
 *
 * Slugs are stable: a take already published keeps its slug (matched on the take folder name),
 * whatever the title becomes. --slug sets one by hand.
 *
 * The MIDI is made to line up with the audio, and the tool says what it did: --offset (seconds, later)
 * and --bpm (the tempo it should have had: a file written at the wrong tempo) or --guess (both found
 * from the sound, as the player's "Guess from the sound" does) or --fit-tempo (the notes stretched over the
 * sound's length, as "Fit to the sound's length" does); then the MIDI is fitted to the audio's
 * length (notes past the end cut, the end marker moved; --no-fit to leave it). The page's MIDI file is
 * that fixed file, so it also lines up when imported into a DAW at its tempo.
 *
 *   --part "Lead=lead.mid"  --part "Tenor=tenor.mid,tenor.wav"   parts from separate files (repeat)
 *   --package DIR      also write the excerpt as a folder (and DIR/<slug>.zip) for any web host
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const DOCS = resolve(HERE, "../../docs");
const OUT = join(DOCS, "excerpts");
const LIST = join(OUT, "excerpts.json");
const SITE = "https://enkerli.github.io/mtilt-suite/";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    midi: { type: "string" }, audio: { type: "string" }, voice: { type: "string" }, screen: { type: "string" },
    title: { type: "string" }, slug: { type: "string" }, app: { type: "string" }, sound: { type: "string" }, preset: { type: "string" },
    note: { type: "string" }, offset: { type: "string" }, "screen-offset": { type: "string" }, bpm: { type: "string" }, guess: { type: "boolean" }, "fit-tempo": { type: "boolean" },
    fit: { type: "boolean", default: true }, "no-fit": { type: "boolean" }, part: { type: "string", multiple: true }, package: { type: "string" },
    "audio-start": { type: "string" }, "align-from": { type: "string" }, normalize: { type: "boolean" },
    video: { type: "boolean" }, index: { type: "boolean" }, standalone: { type: "string" }, bitrate: { type: "string", default: "192k" },
    help: { type: "boolean", short: "h" },
  },
});
if (o.help) { console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]); process.exit(0); }

const tilde = (p) => p && resolve(p.replace(/^~(?=$|\/)/, homedir()));
const slugify = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "excerpt";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const json = (x) => JSON.stringify(x, null, 2).replace(/</g, "\\u003c");
const list = () => (existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : []);

// The player's own code (docs/excerpts/player.js) for parsing MIDI, guessing the alignment, pages and zips.
export const Player = (() => {
  const win = {};
  vm.runInNewContext(readFileSync(join(OUT, "player.js"), "utf8"), { window: win, document: { readyState: "complete", querySelectorAll: () => [], currentScript: null }, TextDecoder, TextEncoder, Blob, console });
  return win.VanePlayer;
})();
const parse = (file) => { const b = readFileSync(file); return Player.parseMIDI(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

// Rewrite a MIDI file: k times as slow (its tempo becomes bpm / k) and `offset` seconds later, then, given
// `length`, fitted to it: what starts after it is dropped, what lasts past it is cut, the end marker moved
// there. Seconds are kept through any tempo map; the file gets one tempo. Returns the bytes and what changed.
export function fixMidi(m, { k = 1, offset = 0, length = null } = {}) {
  const { ppq, toSec, tracks } = m.raw, bpm = m.bpm / k, tick = (sec) => Math.round(sec * ppq * bpm / 60);
  const T = (t) => toSec(t) * k + offset, L = length ?? Infinity, said = { dropped: 0, cut: 0, hanging: 0, controllers: 0, byTrack: [] };
  let lastNote = 0;
  const out = tracks.map((tr, i) => {
    const evs = [], open = new Map();
    for (const e of tr.events) {
      const [st, a, b] = e.bytes, type = st >> 4, sec = T(e.tick);
      if (st === 0xff) { evs.push({ sec: clampT(sec, L), bytes: e.bytes }); continue; }
      if (type === 9 && b > 0) { const ev = { sec, bytes: e.bytes, on: true }; (open.get((st & 15) + ":" + a) || open.set((st & 15) + ":" + a, []).get((st & 15) + ":" + a)).push(ev); evs.push(ev); continue; }
      if (type === 8 || type === 9) {
        const on = open.get((st & 15) + ":" + a)?.shift(), ev = { sec, bytes: e.bytes };
        if (on) { on.off = ev; ev.pairOf = on; }
        evs.push(ev); continue;
      }
      if (sec >= L) { said.controllers++; said.byTrack[i] = (said.byTrack[i] || 0) + 1; continue; }
      tr.kept = (tr.kept || 0) + 1;
      evs.push({ sec: Math.max(0, sec), bytes: e.bytes });
    }
    for (const q of open.values()) for (const on of q) { said.hanging++; const ev = { sec: Math.max(on.sec, Math.min(L, T(tr.end))), bytes: [0x80 | (on.bytes[0] & 15), on.bytes[1], 0], pairOf: on }; on.off = ev; evs.push(ev); }
    const keep = [];
    for (const ev of evs) {
      if (ev.on) {
        const end = ev.off.sec;
        if (ev.sec >= L || end <= 0) { said.dropped++; ev.gone = ev.off.gone = true; continue; }
        if (ev.sec < 0 || end > L) said.cut++;
        ev.sec = Math.max(0, ev.sec); ev.off.sec = Math.min(L, end); lastNote = Math.max(lastNote, ev.off.sec);
      }
      else if (!ev.pairOf && ev.bytes[0] !== 0xff && (ev.bytes[0] >> 4 === 8 || ev.bytes[0] >> 4 === 9)) ev.sec = clampT(ev.sec, L);   // a stray note-off
      if (!ev.gone) keep.push(ev);
    }
    keep.sort((x, y) => x.sec - y.sec);   // stable: same-time events keep their order
    const end = Number.isFinite(L) ? L : Math.max(T(tr.end), ...keep.map((e) => e.sec));
    return { name: tr.name, events: keep.filter((e) => !e.gone), end, first: i === 0 };
  });
  // write it
  const bytes = [], u32 = (v) => bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255), u16 = (v) => bytes.push((v >> 8) & 255, v & 255);
  const vlq = (v, into) => { const s = [v & 127]; while ((v >>= 7)) s.unshift((v & 127) | 128); into.push(...s); };
  bytes.push(..."MThd".split("").map((c) => c.charCodeAt(0))); u32(6); u16(out.length > 1 ? 1 : 0); u16(out.length); u16(ppq);
  const us = Math.round(60e6 / bpm);
  for (const tr of out) {
    const body = []; let at = 0;
    const put = (t, data) => { vlq(Math.max(0, t - at), body); at = Math.max(at, t); body.push(...data); };
    if (tr.first) put(0, [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]);
    for (const e of tr.events) {
      if (e.bytes[0] === 0xff) { const data = e.bytes.slice(2), len = []; vlq(data.length, len); put(tick(e.sec), [0xff, e.bytes[1], ...len, ...data]); }
      else put(tick(e.sec), e.bytes);
    }
    put(tick(tr.end), [0xff, 0x2f, 0]);
    bytes.push(..."MTrk".split("").map((c) => c.charCodeAt(0))); u32(body.length); bytes.push(...body);
  }
  return { bytes: Uint8Array.from(bytes), said, bpm, end: Math.max(...out.map((t) => t.end)), lastNote };
}
const clampT = (sec, L) => Math.min(Math.max(0, sec), L);
// The sound's loudness 100 times a second (for the guess).
function loudness(file) {
  const R = 12000, x = pcm(file, R), hop = R / 100, env = new Float32Array(Math.ceil(x.length / hop));
  for (let f = 0; f < env.length; f++) { let e = 0, n = 0; for (let j = f * hop; j < Math.min(x.length, (f + 1) * hop); j++) { e += x[j] * x[j]; n++; } env[f] = Math.sqrt(e / (n || 1)); }
  return env;
}
// Put a MIDI file in place, lined up with the audio (if any): returns what was done, in words.
function placeMidi(src, dest, { offset = 0, bpm = null, guess = false, fitTempo = false, audio = null, fit = true, label = "MIDI" }) {
  const m = parse(src), words = [];
  let k = bpm ? m.bpm / bpm : 1;
  if (guess) {
    if (!audio) throw Error("--guess needs audio to match against");
    const g = Player.guessAlign(m, loudness(audio), 100);
    k = g.k; offset = g.offset;
    words.push(`guessed from the sound: ${offset >= 0 ? "+" : ""}${Math.round(offset * 1000)} ms${Math.abs(k - 1) > 1e-6 ? `, ${+g.bpm.toFixed(2)} BPM (the file says ${+m.bpm.toFixed(2)})` : ", tempo as in the file"} (match ${g.score.toFixed(2)}${g.score < 0.35 ? ", weak: check by ear" : ""})`);
  }
  if (fitTempo) {
    if (!audio) throw Error("--fit-tempo needs audio to fit to");
    const f = Player.fitAlign(m, loudness(audio), 100);
    k = f.k; offset = f.offset;
    words.push(`fitted to the sound's length: the notes span ${f.midiSpan.toFixed(2)} s, the sound ${f.soundSpan.toFixed(2)} s, ×${f.ratio.toFixed(3)}, so ${+f.bpm.toFixed(2)} BPM (the file says ${+m.bpm.toFixed(2)}), ${offset >= 0 ? "+" : ""}${Math.round(offset * 1000)} ms (match ${f.score.toFixed(2)})`);
  }
  const length = fit && audio ? seconds(audio) : null;
  const changes = Math.abs(k - 1) > 1e-6 || offset || m.tempoChanges || (length != null && (Math.abs(m.duration * k + offset - length) > 0.01 || m.last * k + offset > length));
  if (!changes) { copyFileSync(src, dest); return { words, offset: 0, bpm: m.bpm }; }
  const f = fixMidi(m, { k, offset, length });
  writeFileSync(dest, f.bytes);
  if (Math.abs(k - 1) > 1e-6) words.push(`tempo ${+m.bpm.toFixed(2)} → ${+f.bpm.toFixed(2)} BPM (${k > 1 ? "slower" : "faster"}, ×${k.toFixed(4)} the time)`);
  else if (m.tempoChanges) words.push(`its ${m.tempoChanges + 1} tempos written as one (${+f.bpm.toFixed(2)} BPM), times kept`);
  if (offset) words.push(`moved ${offset > 0 ? "later" : "earlier"} by ${Math.abs(Math.round(offset * 1000))} ms`);
  if (length != null) {
    const was = m.duration * k + offset, s = f.said, d = (x) => `${x.toFixed(2)} s`;
    words.push(Math.abs(was - length) > 0.01 ? `${was > length ? "trimmed" : "extended"} to the audio's ${d(length)} (the MIDI ran ${d(was)})` : `fits the audio's ${d(length)}`);
    if (s.dropped) words.push(`${s.dropped} note${s.dropped > 1 ? "s" : ""} after the end dropped`);
    if (s.cut) words.push(`${s.cut} note${s.cut > 1 ? "s" : ""} cut at an edge`);
    s.byTrack.forEach((n, i) => {
      if (!n) return;
      const tr = m.raw.tracks[i], name = tr.name ? `“${tr.name}”` : `track ${i + 1}`;
      words.push(`${n} controller event${n > 1 ? "s" : ""} after the end dropped from ${name}${!tr.kept ? " (all of them: they sit after its notes, as when a DAW exports a clip of the wrong length)" : ""}`);
    });
  }
  if (f.said.hanging) words.push(`${f.said.hanging} note${f.said.hanging > 1 ? "s" : ""} without an end, ended`);
  return { words: words.map((w) => `${label}: ${w}`), offset, bpm: f.bpm };
}

// The suite's apps, from the cards in docs/site.md (id → name, link, icon), so excerpts link back to them.
export function apps() {
  const md = readFileSync(join(DOCS, "site.md"), "utf8"), out = {};
  const re = /^<!--\s+(?:card|side)\s+(\S+)([^>]*?)-->\s*\n+([^\n]+)/gm;
  for (const m of md.matchAll(re)) {
    const link = (m[2].match(/\blink=(\S+)/) || [])[1];
    out[m[1]] = { id: m[1], name: m[3].trim(), link, icon: existsSync(join(DOCS, "assets/icons", m[1] + ".svg")) ? `assets/icons/${m[1]}.svg` : null };
  }
  out.consort ??= out.arranger && { ...out.arranger, id: "consort", name: "Consort" }; // Arranger was renamed Consort
  return out;
}
// A link from docs/ (relative or absolute), seen from a page `depth` folders below docs/.
const fromDocs = (href, depth) => (!href || /^[a-z]+:/i.test(href) ? href : "../".repeat(depth) + href);

function ffmpeg(args) { execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" }); }
// Mono float samples at `rate`, through ffmpeg.
function pcm(file, rate) {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length >> 2);
}
function fft(re, im, inv) { // in place, radix 2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (2 * Math.PI / len) * (inv ? 1 : -1), wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < len / 2; k++) {
      const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
    }
  }
}
// How late `other` is against `ref` (seconds; negative = early), by cross-correlation, and how alike they are (0–1).
export function lag(ref, other) {
  const R = 11025, a = pcm(ref, R), b = pcm(other, R);
  let F = 1; while (F < a.length + b.length) F <<= 1;
  const ar = new Float64Array(F), ai = new Float64Array(F), br = new Float64Array(F), bi = new Float64Array(F);
  ar.set(a); br.set(b); fft(ar, ai); fft(br, bi);
  for (let k = 0; k < F; k++) { const r = br[k] * ar[k] + bi[k] * ai[k], i = bi[k] * ar[k] - br[k] * ai[k]; br[k] = r; bi[k] = i; }
  fft(br, bi, true);
  let best = 0; for (let k = 1; k < F; k++) if (br[k] > br[best]) best = k;
  const e = (x) => Math.sqrt(x.reduce((n, v) => n + v * v, 0));
  return { seconds: (best < F / 2 ? best : best - F) / R, match: br[best] / F / (e(a) * e(b) || 1) };
}
function peakDb(file) {
  const out = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-f", "null", "-"]).stderr.toString();
  return +(out.match(/max_volume: (-?[\d.]+) dB/) || [0, 0])[1];
}
function seconds(file) {
  try { return +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim(); } catch { return 0; }
}

export function pageHtml(e, { standalone = null, pkg = null } = {}) {
  const app = apps()[e.app] || {};
  const data = {
    title: e.title, sound: e.sound, preset: e.preset, seconds: e.seconds, screenOffset: e.screenOffset || 0, baked: e.offset || e.bpm ? { offset: e.offset || 0, bpm: e.bpm || undefined } : undefined,
    midi: e.files.midi, parts: e.files.parts || undefined, audio: e.files.audio || null, input: e.files.voice || null, screen: e.files.screen || null, video: e.files.video || null,
    appName: app.name, appHref: fromDocs(app.link, 2), suiteHref: "../../", indexHref: "../", pageHref: `${SITE}excerpts/${e.slug}/`,
    ...(standalone?.data || {}), ...(pkg || {}),
  };
  const up = pkg ? "" : "../";
  const head = standalone
    ? `<style>${standalone.css}</style>`
    : `<link rel="stylesheet" href="${up}player.css">`;
  const desc = [e.sound && `Sound: ${e.sound}`, e.preset && e.preset !== e.sound && `preset: ${e.preset}`, app.name && `made with ${app.name}`].filter(Boolean).join(", ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(e.title)} · MTILT excerpts</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(e.title)}">
<meta property="og:description" content="${esc(desc)}">
${e.files.video ? `<meta property="og:video" content="${SITE}excerpts/${e.slug}/${e.files.video}">\n` : ""}${head}
<!-- GENERATED by tools/player-kit/excerpt.mjs; its data is docs/excerpts/excerpts.json. -->
</head>
<body>
<main class="vp" data-vane-player>
<script type="application/json">${json(data)}</script>
<noscript><p>This player needs JavaScript. <a href="${esc(data.midi)}">MIDI</a>${data.audio ? ` · <a href="${esc(data.audio)}">audio</a>` : ""}</p></noscript>
</main>
${standalone ? `<script>${((standalone.chords ? standalone.chords + "\n" : "") + standalone.js).replace(/<\/script/gi, "<\\/script")}</script>` : `<script src="${up}chords.js"></script>\n<script src="${up}player.js"></script>`}
</body>
</html>
`;
}

export function buildIndex() {
  const A = apps(), items = list().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const row = (e) => {
    const app = A[e.app] || {}, url = `${SITE}excerpts/${e.slug}/`;
    const iframe = `<iframe src="${url}" title="${esc(e.title)}" width="100%" height="${600 + (e.files.voice ? 80 : 0) + (e.files.screen ? 380 : 0) + 30 + 70 * (e.files.parts || []).filter((p) => p.audio).length}" style="border:0;max-width:980px" loading="lazy" allow="autoplay"></iframe>`;
    const bits = [e.sound && `Sound <b>${esc(e.sound)}</b>`, e.preset && e.preset !== e.sound && `Preset <b>${esc(e.preset)}</b>`, e.seconds && `${Math.round(e.seconds)} s`, e.date && e.date.slice(0, 10)].filter(Boolean);
    const has = [e.files.audio || e.files.parts?.some((p) => p.audio) ? "audio" : "MIDI sketch", e.files.parts && `${e.files.parts.length} parts`, e.files.screen && "screen capture", e.files.voice && "voice input (before/after)"].filter(Boolean).join(" · ");
    return `<article class="ex">
  <h2><a href="${e.slug}/">${esc(e.title)}</a></h2>
  <p class="ex-meta">${bits.join(" · ")}</p>
  ${e.note ? `<p>${esc(e.note)}</p>\n  ` : ""}<p class="ex-app">${app.icon ? `<img src="../${app.icon}" alt="" width="20" height="20"> ` : ""}Made with ${app.link ? `<a href="${fromDocs(app.link, 1)}">${esc(app.name)}</a>` : esc(e.app || "the suite")} <span class="ex-has">(${has})</span></p>
  <details class="ex-share"><summary>Embed and share</summary>
    <p><b>WordPress</b> (Custom HTML block):</p>
    <div class="ex-code"><code>${esc(iframe)}</code><button type="button" data-copy="${esc(iframe)}">Copy</button></div>
    <p><b>Substack</b>: upload ${e.files.video ? `<a href="${e.slug}/${e.files.video}" download>the MP4</a>` : "the MP4 (make it with <code>--video</code>)"} with the video button, and link the player below it:</p>
    <div class="ex-code"><code>${esc(url)}</code><button type="button" data-copy="${esc(url)}">Copy</button></div>
  </details>
</article>`;
  };
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Excerpts · MTILT</title>
<meta name="description" content="Short recordings made with the MTILT music suite: the MIDI, the breath, the sound, side by side.">
<link rel="stylesheet" href="player.css">
<!-- GENERATED by tools/player-kit/excerpt.mjs from docs/excerpts/excerpts.json; do not edit by hand. -->
<style>
.ex-wrap { max-width: 860px; margin: 0 auto; padding: 24px 18px 48px; }
.ex-top { font-size: 14px; } .ex-top a { color: var(--ink2); }
.ex-wrap h1 { font-family: var(--sans); font-size: 32px; letter-spacing: -.02em; margin: 18px 0 6px; }
.ex-lede { color: var(--ink2); max-width: 62ch; }
.ex { background: var(--raised); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px 18px; margin: 16px 0; }
.ex h2 { font-family: var(--sans); font-size: 19px; margin: 0 0 2px; }
.ex h2 a { color: var(--ink); text-decoration: none; } .ex h2 a:hover { color: var(--accent); }
.ex-meta, .ex-has { color: var(--muted); font-size: 13px; margin: 0; } .ex-meta b { color: var(--ink2); font-weight: 600; }
.ex-app { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; margin: 8px 0 0; }
.ex-share { margin-top: 8px; font-size: 14px; } .ex-share summary { cursor: pointer; color: var(--muted); }
.ex-code { display: flex; gap: 8px; align-items: flex-start; }
.ex-code code { flex: 1; font: 12px/1.4 var(--mono); background: var(--sunken); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; overflow-wrap: anywhere; }
.ex-code button { font: 600 13px var(--sans); border-radius: 999px; padding: 6px 12px; border: 1px solid var(--border-strong); background: var(--bg); color: var(--ink); cursor: pointer; min-height: 32px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
</head>
<body>
<main class="ex-wrap">
<p class="ex-top"><a href="../">← MTILT music suite</a></p>
<h1>Excerpts</h1>
<p class="ex-lede">Short recordings made with the suite. Each one shows what was played (the notes and the breath, CC2) against what came out, on one time line; some add a screen capture or the voice that drove the sound. Every excerpt links back to the tool that made it.</p>
${items.length ? items.map(row).join("\n") : "<p>No excerpts yet.</p>"}
<p class="ex-meta">Make your own: <a href="lab.html">load files into the player</a>, or see <a href="https://github.com/Enkerli/mtilt-suite/tree/main/tools/player-kit">tools/player-kit</a>.</p>
</main>
<script>
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
  setTimeout(() => (b.textContent = "Copy"), 1600);
};
</script>
</body>
</html>
`;
  writeFileSync(join(OUT, "index.html"), html);
  console.log(`✓ docs/excerpts/index.html (${items.length} excerpts)`);
}

async function main() {
  if (o.index) return buildIndex();
  const take = tilde(positionals[0]);
  let midi = tilde(o.midi), audio = tilde(o.audio), sound = o.sound, preset = o.preset, date = null, source = null;
  if (take) {
    if (!existsSync(join(take, "take.mid"))) throw Error(`${take}: no take.mid (is this a Vane take folder?)`);
    source = basename(take);
    midi ??= join(take, "take.mid");
    audio ??= existsSync(join(take, "take.wav")) ? join(take, "take.wav") : undefined;
    const tj = existsSync(join(take, "take.json")) ? JSON.parse(readFileSync(join(take, "take.json"), "utf8")) : {};
    sound ??= tj.sound; date = tj.when || null;
    const vp = join(take, "take.vanepreset");
    if (!preset && existsSync(vp)) preset = (readFileSync(vp, "utf8").match(/presetName="([^"]*)"/) || [])[1];
  }
  // Parts from separate files: "Name=part.mid" or "Name=part.mid,part.wav"
  const partsIn = (o.part || []).map((spec, i) => {
    const m = spec.match(/^(?:([^=]+)=)?([^,]+)(?:,(.+))?$/);
    if (!m) throw Error(`--part ${spec}: give "Name=file.mid" or "Name=file.mid,file.wav"`);
    return { name: (m[1] || `Part ${i + 1}`).trim(), midi: tilde(m[2].trim()), audio: m[3] && tilde(m[3].trim()) };
  });
  if (!midi && !partsIn.length) throw Error("Give a take folder, --midi FILE or --part (see --help)");
  for (const f of [midi, ...partsIn.map((p) => p.midi)].filter(Boolean)) if (readFileSync(f).subarray(0, 4).toString("latin1") !== "MThd") throw Error(`${f}: not a MIDI file`);
  date ??= statSync(midi || partsIn[0].midi).mtime.toISOString();
  const all = list();
  const prior = (source && all.find((e) => e.source === source)) || (o.slug && all.find((e) => e.slug === o.slug));
  const title = o.title || prior?.title || [sound, date.slice(0, 10)].filter(Boolean).join(", ") || basename(midi || partsIn[0].midi, ".mid");
  let slug = o.slug || prior?.slug || slugify(title);
  if (!prior) for (let k = 2; all.some((e) => e.slug === slug); k++) slug = `${slugify(title)}-${k}`;
  const dir = join(OUT, slug);
  mkdirSync(dir, { recursive: true });

  const files = {};
  const enc = (src, name, filters = []) => { ffmpeg(["-i", src, "-vn", ...(filters.length ? ["-af", filters.join(",")] : []), "-c:a", "aac", "-b:a", o.bitrate, "-movflags", "+faststart", join(dir, name)]); return name; };
  // Audio recorded elsewhere (a DAW, after an effect) starts at another moment than the take: line it up.
  let start = o["audio-start"] != null ? +o["audio-start"] : 0;
  const takeWav = take && join(take, "take.wav");
  if (o["audio-start"] == null && o.audio && takeWav && existsSync(takeWav)) {
    const from = tilde(o["align-from"]) || audio, m = lag(takeWav, from);
    console.log(`  ${basename(from)} is ${(m.seconds * 1000).toFixed(1)} ms ${m.seconds >= 0 ? "late" : "early"} against take.wav (match ${m.match.toFixed(2)})`);
    if (m.match < 0.5) throw Error("that match is too weak to trust: give --align-from with a dry recording made at the same time, or --audio-start SECONDS");
    start = m.seconds;
  }
  const keepAudio = !o.audio && prior?.audioSource && prior.files.audio && existsSync(join(dir, prior.files.audio));
  if (keepAudio) { files.audio = prior.files.audio; console.log(`  keeping audio.m4a (from ${prior.audioSource}; give --audio to replace it)`); }
  else if (audio) {
    const f = [start > 0 ? `atrim=start=${start.toFixed(5)},asetpts=PTS-STARTPTS` : start < 0 ? `adelay=${Math.round(-start * 1000)}:all=1` : null].filter(Boolean);
    if (o.normalize) {
      const tmp = join(dir, ".norm.wav"); ffmpeg(["-i", audio, ...(f.length ? ["-af", f.join(",")] : []), "-c:a", "pcm_f32le", tmp]);
      const gain = -1 - peakDb(tmp); console.log(`  normalized: ${gain >= 0 ? "+" : ""}${gain.toFixed(1)} dB (peak −1 dB)`);
      f.push(`volume=${gain.toFixed(2)}dB`);
      execFileSync("rm", [tmp]);
    }
    files.audio = enc(audio, "audio.m4a", f);
  }

  // The MIDI, lined up with the audio and fitted to it (see the top of this file). Offsets and tempos given
  // before are kept on a rerun: they count from the original file.
  const timing = { offset: o.offset != null ? +o.offset : prior?.offset || 0, bpm: o.bpm != null ? +o.bpm : prior?.bpm || null, guess: !!o.guess, fitTempo: !!o["fit-tempo"], fit: o.fit && !o["no-fit"] };
  const said = [];
  let applied = { offset: 0, bpm: null };
  if (midi) {
    const r = placeMidi(midi, join(dir, "take.mid"), { ...timing, audio: files.audio && join(dir, files.audio) });
    files.midi = "take.mid"; said.push(...r.words); applied = { offset: r.offset, bpm: timing.bpm || timing.guess || timing.fitTempo ? r.bpm : null };
  }
  if (partsIn.length) {
    files.parts = partsIn.map((p, i) => {
      const part = { name: p.name, midi: `part-${i + 1}.mid` };
      if (p.audio) part.audio = enc(p.audio, `part-${i + 1}.m4a`);
      const r = placeMidi(p.midi, join(dir, part.midi), { ...timing, audio: part.audio ? join(dir, part.audio) : files.audio && join(dir, files.audio), label: p.name });
      said.push(...r.words);
      return part;
    });
    files.midi ??= files.parts[0].midi;
  } else if (prior?.files.parts && !midi) files.parts = prior.files.parts;
  for (const w of said) console.log("  " + w);

  const voice = tilde(o.voice) || (prior?.files.voice && join(dir, prior.files.voice));
  if (o.voice) files.voice = enc(voice, "voice.m4a"); else if (prior?.files.voice) files.voice = prior.files.voice;
  if (o.screen) { // screen capture: H.264, no sound (the player's clock is the rendered audio), at most 1280 wide
    ffmpeg(["-i", tilde(o.screen), "-an", "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(dir, "screen.mp4")]);
    files.screen = "screen.mp4";
  } else if (prior?.files.screen) files.screen = prior.files.screen;
  if (prior?.files.video) files.video = prior.files.video;

  const firstAudio = files.audio || files.parts?.find((p) => p.audio)?.audio;
  const entry = {
    slug, title, source, app: o.app || prior?.app || "vane", sound: sound || null, preset: preset || null, date,
    seconds: firstAudio ? seconds(join(dir, firstAudio)) : prior?.seconds || null,
    audioSource: o.audio ? basename(o.audio) + (o.normalize ? ", normalized" : "") : keepAudio ? prior.audioSource : null,
    offset: applied.offset || 0, bpm: applied.bpm || null, midiFixes: said.length ? said : null,
    screenOffset: +(o["screen-offset"] ?? prior?.screenOffset ?? 0),
    note: o.note ?? prior?.note ?? null, files,
  };
  const write = () => {
    writeFileSync(join(dir, "index.html"), pageHtml(entry));
    writeFileSync(LIST, JSON.stringify([...list().filter((e) => e.slug !== slug), entry].sort((a, b) => a.slug.localeCompare(b.slug)), null, 2) + "\n");
  };
  write();
  if (o.video) {
    const { renderVideo } = await import("./video.mjs");
    entry.files.video = `${slug}.mp4`;
    await renderVideo({ docs: DOCS, slug, out: join(dir, entry.files.video) }); // muxes audio.m4a: aligned and normalized
    write();
  }
  buildIndex();
  const media = [files.midi, files.audio, files.voice, files.screen, ...(files.parts || []).flatMap((p) => [p.midi, p.audio])].filter(Boolean);
  const outside = { video: null, pageHref: null, suiteHref: SITE, indexHref: `${SITE}excerpts/`, appHref: fromDocs(apps()[entry.app]?.link, 0)?.replace(/^(?![a-z]+:)/, SITE) };
  if (o.standalone) {
    const type = (f) => (/\.mid$/.test(f) ? "audio/midi" : /\.mp4$/.test(f) ? "video/mp4" : "audio/mp4");
    const toData = (f) => f && `data:${type(f)};base64,${readFileSync(join(dir, f)).toString("base64")}`;
    const html = pageHtml(entry, { standalone: {
      css: readFileSync(join(OUT, "player.css"), "utf8"), js: readFileSync(join(OUT, "player.js"), "utf8"), chords: readFileSync(join(OUT, "chords.js"), "utf8"),
      data: { ...outside, midi: toData(files.midi), audio: toData(files.audio), input: toData(files.voice), screen: toData(files.screen), parts: files.parts?.map((p) => ({ ...p, midi: toData(p.midi), audio: toData(p.audio) })) },
    } });
    writeFileSync(tilde(o.standalone), html);
    console.log(`✓ ${o.standalone} (standalone, ${(html.length / 1048576).toFixed(1)} MB)`);
  }
  if (o.package) await writePackage(entry, dir, media, outside, tilde(o.package));
  const size = [...new Set(media)].reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  console.log(`✓ docs/excerpts/${slug}/ (${(size / 1048576).toFixed(2)} MB: ${[...new Set(media)].join(", ")})\n  ${SITE}excerpts/${slug}/`);
}

// The excerpt as a folder for any web host (and a .zip of it): index.html, the player, the media, a README.
async function writePackage(entry, dir, media, outside, to) {
  const folder = join(to, entry.slug);
  mkdirSync(folder, { recursive: true });
  const html = pageHtml(entry, { pkg: outside });
  const readme = `${entry.title}

An excerpt player page: the MIDI, the expression and the sound on one time line.
Made with the MTILT music suite: ${SITE}excerpts/

Put this folder on any web host (GitHub Pages, Netlify, your own server, a WordPress
site's uploads folder) and open index.html there. Opened straight from the disk
(file://), most browsers will not let it load its media; for that, use the one-file
version (excerpt.mjs --standalone, or Details → Download → One HTML file).

To embed it in another page (a WordPress Custom HTML block, Ghost, any blog):

<iframe src="https://YOUR-HOST/PATH/${entry.slug}/" title="${esc(entry.title)}" width="100%" height="${600 + (entry.files.voice ? 80 : 0) + (entry.files.screen ? 380 : 0)}" style="border:0;max-width:980px" loading="lazy"></iframe>

Substack takes no iframes: link to the page, or upload a video of it.
`;
  const files = [["index.html", Buffer.from(html)], ["chords.js", readFileSync(join(OUT, "chords.js"))], ["player.js", readFileSync(join(OUT, "player.js"))], ["player.css", readFileSync(join(OUT, "player.css"))], ["README.txt", Buffer.from(readme)],
    ...[...new Set(media)].map((f) => [f, readFileSync(join(dir, f))])];
  for (const [name, buf] of files) writeFileSync(join(folder, name), buf);
  const zip = await Player.zip(files.map(([name, buf]) => ({ name: `${entry.slug}/${name}`, blob: new Blob([buf]) })));
  writeFileSync(join(to, entry.slug + ".zip"), Buffer.from(await zip.arrayBuffer()));
  console.log(`✓ ${join(to, entry.slug)}/ and ${entry.slug}.zip (${(zip.size / 1048576).toFixed(1)} MB), for any web host`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error("excerpt: " + e.message); process.exit(1); });
