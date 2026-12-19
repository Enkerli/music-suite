// The take through the host: the player's sound and notes go to the plugin (core/HostPlayback.hpp), which
// plays them on the host's output and MIDI out, on the host's clock. The page stays the one deciding what is
// played (the sound heard, where it begins, the timing, the parts shown): player.js's hostFeed() is that, and
// its "vp-feed" event says it changed. The page's own sound goes quiet; its clock keeps running for the cursor,
// and while the host's transport runs the cursor follows the host instead.
//
// Messages (core/HostPlayback.hpp): takePlayerHostLoad / Play / Stop / Seek / Loop / Follow, and back
// takePlayerHostLoaded and takePlayerHostState { playing, at, following }.
import { bytesToB64 } from "./shell.mjs";

/** "RIFF....WAVE": the shell reads WAVs; anything else is decoded here first. */
export const isWav = (u8) => u8.length >= 12 && String.fromCharCode(...u8.subarray(0, 4)) === "RIFF" && String.fromCharCode(...u8.subarray(8, 12)) === "WAVE";

/** A decoded sound (an AudioBuffer, or anything with numberOfChannels, sampleRate, getChannelData) as a 16-bit stereo WAV. */
export function wavOf(buf) {
  const n = buf.length, rate = buf.sampleRate, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * 4, true); str(8, "WAVEfmt "); out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 4, true);
  out.setUint16(32, 4, true); out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, n * 4, true);
  const s16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  for (let i = 0, o = 44; i < n; i++, o += 4) { out.setInt16(o, s16(L[i]), true); out.setInt16(o + 2, s16(R[i]), true); }
  return new Uint8Array(out.buffer);
}

/**
 * Connects the player on `root` to the shell. getPlayer() is the player mounted now (it changes with each
 * take); box is the "through the host" checkbox; say(text) tells the musicker what is happening.
 */
export function connectHost({ shell, root, getPlayer, box, say, store = globalThis.localStorage, decode = defaultDecode }) {
  let on = true;
  try { on = store?.getItem("tp-host") !== "off"; } catch {}
  box.checked = on;
  const wired = new WeakSet(), wavs = new WeakMap();
  let following = false, sentKey = "", pending = 0, quietly = false;

  async function wavB64(bytes) {
    if (wavs.has(bytes)) return wavs.get(bytes);
    const u8 = new Uint8Array(bytes);
    const out = bytesToB64(isWav(u8) ? u8 : wavOf(await decode(bytes)));
    wavs.set(bytes, out);
    return out;
  }

  async function feed() {
    const api = getPlayer();
    if (!api?.hostFeed) return;
    wire(api);
    if (!on) return;
    const f = api.hostFeed(), ask = ++pending;
    const key = JSON.stringify([f.sound?.name, f.sound?.offset, f.sound?.bytes?.byteLength, f.length, f.events]);
    if (key === sentKey) return;
    let wav = "";
    try { if (f.sound) wav = await wavB64(f.sound.bytes); }
    catch (err) { say(`The host can't play ${f.sound.name} (${err.message}); its notes still go out on MIDI.`); }
    if (ask !== pending) return;   // a newer feed is on its way
    sentKey = key;
    shell.send("takePlayerHostLoad", { wav, soundStart: f.sound?.offset || 0, length: f.length, events: f.events });
    say(f.sound ? `Through the host: ${f.sound.name}, and the notes on MIDI out.`
      : f.events.length ? "Through the host: this take has no recorded sound, so its notes go out on MIDI, for a synth after the Take Player."
      : "Through the host: this take has nothing to play.");
  }

  // The page's transport becomes the plugin's own clock (used while the host is stopped).
  function wire(api) {
    api.setOutside?.(on);
    if (wired.has(api)) return;
    wired.add(api);
    const send = (id, p = {}) => { if (on && !quietly && getPlayer() === api) shell.send(id, p); };
    api.audio.addEventListener("play", () => { send("takePlayerHostLoop", { on: !!api.loopBox?.checked }); send("takePlayerHostPlay", { from: api.now() }); });
    api.audio.addEventListener("pause", () => send("takePlayerHostStop"));
    api.audio.addEventListener("seeked", () => send("takePlayerHostSeek", { to: api.now() }));
    api.loopBox?.addEventListener("change", () => send("takePlayerHostLoop", { on: api.loopBox.checked }));
  }

  shell.on("takePlayerHostLoaded", (p) => { if (p && p.ok === false) say(`The host couldn't take this take: ${p.error}.`); });
  shell.on("takePlayerHostState", (p) => {
    const api = getPlayer();
    if (!api || !on || !p) return;
    if (p.following) {
      if (!following) {   // the host started: the page's own clock steps aside
        following = true;
        quietly = true; if (!api.audio.paused) api.audio.pause(); quietly = false;
        say("Following the host's transport: the take starts where the host's timeline starts.");
      }
      api.showAt(p.at);
    } else if (following) {   // the host stopped: the page picks up where the host left the take
      following = false;
      api.showAt(null);
      quietly = true; api.at?.(p.at); quietly = false;
      say("The host stopped. Play here plays the take through the host on its own.");
    }
  });

  box.addEventListener("change", () => {
    on = box.checked;
    try { store?.setItem("tp-host", on ? "on" : "off"); } catch {}
    const api = getPlayer();
    shell.send("takePlayerHostFollow", { on });
    if (!on) {
      shell.send("takePlayerHostStop");
      following = false;
      api?.showAt?.(null);
      api?.setOutside?.(false);
      say("Through this computer's output, as in a browser: the host doesn't hear the take.");
    } else {
      sentKey = "";
      api?.setOutside?.(true);
      feed();
    }
  });
  shell.send("takePlayerHostFollow", { on });

  root.addEventListener("vp-feed", () => { clearTimeout(feed.timer); feed.timer = setTimeout(feed, 150); });
  return { feed, get on() { return on; } };
}

async function defaultDecode(bytes) {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  const ctx = new Ctx();
  try { return await new Promise((ok, no) => ctx.decodeAudioData(bytes.slice(0), ok, no)); }
  finally { ctx.close?.(); }
}
