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
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = dirname(fileURLToPath(import.meta.url));
const DOCS = resolve(HERE, "../../docs");
const OUT = join(DOCS, "excerpts");
const LIST = join(OUT, "excerpts.json");
const SITE = "https://enkerli.github.io/music-suite/";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    midi: { type: "string" }, audio: { type: "string" }, voice: { type: "string" }, screen: { type: "string" },
    title: { type: "string" }, slug: { type: "string" }, app: { type: "string" }, sound: { type: "string" }, preset: { type: "string" },
    note: { type: "string" }, offset: { type: "string" }, "screen-offset": { type: "string" },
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

export function pageHtml(e, { standalone = null } = {}) {
  const app = apps()[e.app] || {};
  const data = {
    title: e.title, sound: e.sound, preset: e.preset, seconds: e.seconds, offset: e.offset || 0, screenOffset: e.screenOffset || 0,
    midi: e.files.midi, audio: e.files.audio || null, input: e.files.voice || null, screen: e.files.screen || null, video: e.files.video || null,
    appName: app.name, appHref: fromDocs(app.link, 2), suiteHref: "../../", indexHref: "../", pageHref: `${SITE}excerpts/${e.slug}/`,
    ...(standalone?.data || {}),
  };
  const head = standalone
    ? `<style>${standalone.css}</style>`
    : `<link rel="stylesheet" href="../player.css">`;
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
${standalone ? `<script>${standalone.js}</script>` : `<script src="../player.js"></script>`}
</body>
</html>
`;
}

export function buildIndex() {
  const A = apps(), items = list().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const row = (e) => {
    const app = A[e.app] || {}, url = `${SITE}excerpts/${e.slug}/`;
    const iframe = `<iframe src="${url}" title="${esc(e.title)}" width="100%" height="${600 + (e.files.voice ? 80 : 0) + (e.files.screen ? 380 : 0)}" style="border:0;max-width:980px" loading="lazy" allow="autoplay"></iframe>`;
    const bits = [e.sound && `Sound <b>${esc(e.sound)}</b>`, e.preset && e.preset !== e.sound && `Preset <b>${esc(e.preset)}</b>`, e.seconds && `${Math.round(e.seconds)} s`, e.date && e.date.slice(0, 10)].filter(Boolean);
    const has = [e.files.audio ? "audio" : "MIDI sketch", e.files.screen && "screen capture", e.files.voice && "voice input (before/after)"].filter(Boolean).join(" · ");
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
<p class="ex-meta">Make your own: <a href="lab.html">load files into the player</a>, or see <a href="https://github.com/Enkerli/music-suite/tree/main/tools/player-kit">tools/player-kit</a>.</p>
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
  if (!midi) throw Error("Give a take folder or --midi FILE (see --help)");
  if (readFileSync(midi).subarray(0, 4).toString("latin1") !== "MThd") throw Error(`${midi}: not a MIDI file`);
  date ??= statSync(midi).mtime.toISOString();
  const all = list();
  const prior = (source && all.find((e) => e.source === source)) || (o.slug && all.find((e) => e.slug === o.slug));
  const title = o.title || prior?.title || [sound, date.slice(0, 10)].filter(Boolean).join(", ") || basename(midi, ".mid");
  let slug = o.slug || prior?.slug || slugify(title);
  if (!prior) for (let k = 2; all.some((e) => e.slug === slug); k++) slug = `${slugify(title)}-${k}`;
  const dir = join(OUT, slug);
  mkdirSync(dir, { recursive: true });

  const files = { midi: "take.mid" };
  copyFileSync(midi, join(dir, files.midi));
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
  const voice = tilde(o.voice) || (prior?.files.voice && join(dir, prior.files.voice));
  if (o.voice) files.voice = enc(voice, "voice.m4a"); else if (prior?.files.voice) files.voice = prior.files.voice;
  if (o.screen) { // screen capture: H.264, no sound (the player's clock is the rendered audio), at most 1280 wide
    ffmpeg(["-i", tilde(o.screen), "-an", "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(dir, "screen.mp4")]);
    files.screen = "screen.mp4";
  } else if (prior?.files.screen) files.screen = prior.files.screen;
  if (prior?.files.video) files.video = prior.files.video;

  const entry = {
    slug, title, source, app: o.app || prior?.app || "vane", sound: sound || null, preset: preset || null, date,
    seconds: files.audio ? seconds(join(dir, files.audio)) : prior?.seconds || null,
    audioSource: o.audio ? basename(o.audio) + (o.normalize ? ", normalized" : "") : keepAudio ? prior.audioSource : null, offset: +(o.offset ?? prior?.offset ?? 0), screenOffset: +(o["screen-offset"] ?? prior?.screenOffset ?? 0),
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
  if (o.standalone) {
    const toData = (f, type) => f && `data:${type};base64,${readFileSync(join(dir, f)).toString("base64")}`;
    const html = pageHtml(entry, { standalone: {
      css: readFileSync(join(OUT, "player.css"), "utf8"), js: readFileSync(join(OUT, "player.js"), "utf8"),
      data: { midi: toData(files.midi, "audio/midi"), audio: toData(files.audio, "audio/mp4"), input: toData(files.voice, "audio/mp4"), screen: toData(files.screen, "video/mp4"), video: null, suiteHref: SITE, indexHref: `${SITE}excerpts/`, appHref: fromDocs(apps()[entry.app]?.link, 0)?.replace(/^(?![a-z]+:)/, SITE) },
    } });
    writeFileSync(tilde(o.standalone), html);
    console.log(`✓ ${o.standalone} (standalone, ${(html.length / 1048576).toFixed(1)} MB)`);
  }
  const size = Object.values(files).reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  console.log(`✓ docs/excerpts/${slug}/ (${(size / 1048576).toFixed(2)} MB: ${Object.values(files).join(", ")})\n  ${SITE}excerpts/${slug}/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error("excerpt: " + e.message); process.exit(1); });
