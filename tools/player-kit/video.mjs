#!/usr/bin/env node
/**
 * video — an MP4 of an excerpt (for Substack, or anywhere an iframe won't go): the player's piano roll,
 * CC2 and waveform drawn frame by frame (not screen-recorded, so nothing drops), with the original
 * audio muxed in. Needs Playwright's Chromium (`npx playwright install chromium`) and ffmpeg.
 *
 *   node tools/player-kit/video.mjs <slug> [--audio take.wav] [--fps 30]
 * (excerpt.mjs --video calls this for you.)
 */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".mid": "audio/midi", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".svg": "image/svg+xml", ".wav": "audio/wav" };

function serve(root) {
  const srv = createServer((req, res) => {
    let p = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
    if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" });
    createReadStream(p).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

// Playwright wants its own browser build; if that one isn't installed, any headless shell already in its cache will do.
function cachedShell() {
  const cache = join(process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), process.platform === "darwin" ? "Library/Caches" : ".cache", "ms-playwright"));
  for (const d of existsSync(cache) ? readdirSync(cache).filter((n) => n.startsWith("chromium_headless_shell-")).sort().reverse() : []) {
    for (const sub of readdirSync(join(cache, d))) {
      const exe = join(cache, d, sub, process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell");
      if (existsSync(exe)) return exe;
    }
  }
  throw Error("No Chromium for Playwright: run `npx playwright install chromium`");
}

export async function renderVideo({ docs, slug, audio, out, fps = 30 }) {
  const { chromium } = await import("playwright");
  const srv = await serve(docs);
  const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: cachedShell() }));
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${srv.address().port}/excerpts/${slug}/`);
    await page.waitForFunction(() => window.VanePlayer?.players[0]?.ready(), null, { timeout: 60000 });
    const total = await page.evaluate(() => window.VanePlayer.players[0].state.total);
    const audioIn = audio || join(docs, "excerpts", slug, "audio.m4a");
    const ff = spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
      ...(existsSync(audioIn) ? ["-i", audioIn, "-c:a", "aac", "-b:a", "192k"] : []),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-preset", "medium", "-movflags", "+faststart", "-shortest", out], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((ok, no) => ff.on("close", (c) => (c ? no(Error("ffmpeg exited " + c)) : ok())));
    const frames = Math.ceil(total * fps);
    for (let i = 0; i < frames; i++) {
      const b64 = await page.evaluate((t) => window.VanePlayer.players[0].frame(t).toDataURL("image/jpeg", 0.9).split(",")[1], i / fps);
      if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
      if (i % (fps * 5) === 0) process.stdout.write(`\r  video ${Math.round((100 * i) / frames)}%`);
    }
    ff.stdin.end();
    await done;
    console.log(`\r✓ ${out} (${total.toFixed(1)} s, ${(statSync(out).size / 1048576).toFixed(2)} MB)`);
  } finally {
    await browser.close();
    srv.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { audio: { type: "string" }, fps: { type: "string", default: "30" } } });
  const docs = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs");
  const slug = positionals[0];
  if (!slug) { console.error("usage: video.mjs <slug> [--audio FILE] [--fps 30]"); process.exit(1); }
  renderVideo({ docs, slug, audio: o.audio && resolve(o.audio), out: join(docs, "excerpts", slug, `${slug}.mp4`), fps: +o.fps }).catch((e) => { console.error(e.message); process.exit(1); });
}
