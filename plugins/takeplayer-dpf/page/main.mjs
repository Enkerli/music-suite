// The Take Player inside a plugin or an app (plugins/takeplayer-dpf). The library panel and the player are
// the excerpts page's own (docs/excerpts: lab-library.mjs and player.js, which this page carries built in);
// this file connects them to the shell, which reads the library and the takes folders for them.
import { createShell, folderDir } from "./shell.mjs";
import { openFromShell, openZips, chooseByKey, takeKey, addSoundHere, playLooseFiles, currentTake, canKeepWithTake, currentPlayer } from "../../../docs/excerpts/lab-library.mjs";
import { connectHost } from "./host.mjs";
import { connectManager } from "./manage.mjs";
import { curationChange } from "./manage-model.mjs";

const bridge = (window.__ENKERLI__ ??= {});
const shell = createShell(bridge);
const $ = (id) => document.getElementById(id);
const say = (text) => { $("lib-status").textContent = text; };

// Downloads become the shell's save dialog: a shared take, one HTML file, a folder for the web, a video.
window.VanePlayer = window.VanePlayer || {};
window.VanePlayer.saveFile = async (blob, name) => {
  shell.saveFile(name, new Uint8Array(await blob.arrayBuffer()));
  say(`Choose where to keep ${name}.`);
};

// ── The library out of the way once a take plays ──
// Wide windows keep it as a column on the left; narrow ones fold it away when a take is chosen. Either way,
// Hide the takes / Show the takes puts it back or takes it away.
const wide = window.matchMedia("(min-width: 1100px)");
function showLibrary(on) {
  document.body.classList.toggle("tp-lib-off", !on);
  $("tp-toggle").textContent = on ? "Hide the takes" : "Show the takes";
  $("tp-toggle").setAttribute("aria-expanded", String(on));
}
$("tp-toggle").addEventListener("click", () => {
  const on = document.body.classList.contains("tp-lib-off");
  showLibrary(on);
  (on ? $("lib-list").querySelector("[aria-current='true']") || $("look-again") : $("player")).focus?.();
});
function playing(t) {
  $("tp-bar").hidden = $("tp-take").hidden = false;
  if (!wide.matches) showLibrary(false);
  if (t.source !== "loose") shell.send("takePlayerRemember", { take: takeKey(t) });
}

// ── Files the musicker brings: a sound for the take that is open, or a MIDI file of its own ──
const SOUNDS = "*.wav;*.aif;*.aiff;*.flac;*.m4a;*.mp3;*.ogg;*.caf";
let dirNow = null;
$("add-sound").addEventListener("click", async () => {
  const t = currentTake();
  if (!t) return;
  const { name, bytes } = await shell.openFile(SOUNDS);
  const blob = new Blob([bytes]);
  if (canKeepWithTake(t) && dirNow?.pathOf(t.folderName)) {
    $("add-out").textContent = `Adding ${name} to the take…`;
    try {
      const file = await shell.addSound(dirNow.pathOf(t.folderName), name, bytes);
      await look();
      $("add-out").textContent = `${file} is kept with the take, in its folder, and listed in lanes/musicker.json.`;
    } catch (err) { $("add-out").textContent = `Couldn't keep ${name} with the take (${err.message}); it plays for now.`; addSoundHere({ name, blob }); }
    return;
  }
  addSoundHere({ name, blob });
  $("add-out").textContent = `${name} plays with the take for now. This take has no folder here to keep it in.`;
});
$("midi-open").addEventListener("click", async () => {
  const { name, bytes } = await shell.openFile("*.mid;*.midi");
  playLooseFiles({ midi: new File([bytes], name, { type: "audio/midi" }) });
  say(`Playing ${name}. Add its sound (a render) under the player.`);
});

// The take's sound and notes through the host (host.mjs), unless the musicker turns it off.
connectHost({ shell, root: $("player"), getPlayer: currentPlayer, box: $("host-on"), say: (t) => { $("host-out").textContent = t; } });

let remembered = "", first = true;
async function look() {
  $("look-again").disabled = true;
  say("Looking in the library and the takes folders…");
  try {
    const [lib, folders] = await Promise.all([shell.libraryTakes(), shell.takeFolders()]);
    $("where").textContent = [lib.dir && `Library: ${lib.dir}`, ...(folders.roots || []).map((r) => `Takes: ${r}`)].filter(Boolean).join(" · ");
    dirNow = folderDir(shell, folders);
    const n = await openFromShell({
      items: lib.items, dir: dirNow, roots: folders.roots || [], now: lib.now,
      hooks: {
        openZip: async () => { const { name, bytes } = await shell.openFile("*.zip"); await openZips([new File([bytes], name, { type: "application/zip" })]); },
        onChoose: playing,
        // A rating or a tag given in the rating panel goes to the library as a change record too, so the library
        // manager and every device the library syncs with see it (LIBRARY_SPEC §11).
        onCuration: (t, before, after) => {
          const payload = curationChange(t.id, before, after);
          if (payload) shell.change(payload).catch(() => { /* kept in the player and the take's folder still */ });
        },
      },
    });
    if (first && remembered) chooseByKey(remembered);
    first = false;
    if (!n && !(folders.folders || []).length) say("No takes yet. Keep one in any piece of the suite (Twirl, Serpe, Vane, GloriArp…), then press Look again.");
  } catch (err) {
    say(`The player couldn't ask for the library: ${err.message}. Is this page inside the Take Player?`);
  }
  $("look-again").disabled = false;
}
$("look-again").addEventListener("click", look);
// The library manager (manage.mjs): many items at once, and the trash. After a change, the takes are looked at again.
connectManager({ shell, afterChange: look });
shell.on("takePlayerSession", (p) => { remembered = p.take || ""; });
shell.send("takePlayerHello");
look();
