// The Take Player inside a plugin or an app (plugins/takeplayer-dpf). The library panel and the player are
// the excerpts page's own (docs/excerpts: lab-library.mjs and player.js, which this page carries built in);
// this file connects them to the shell, which reads the library and the takes folders for them.
import { createShell, folderDir } from "./shell.mjs";
import { openFromShell, openZips, chooseByKey, takeKey } from "../../../docs/excerpts/lab-library.mjs";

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

let remembered = "", first = true;
async function look() {
  $("look-again").disabled = true;
  say("Looking in the library and the takes folders…");
  try {
    const [lib, folders] = await Promise.all([shell.libraryTakes(), shell.takeFolders()]);
    $("where").textContent = [lib.dir && `Library: ${lib.dir}`, ...(folders.roots || []).map((r) => `Takes: ${r}`)].filter(Boolean).join(" · ");
    const n = await openFromShell({
      items: lib.items, dir: folderDir(shell, folders), roots: folders.roots || [],
      hooks: {
        openZip: async () => { const { name, bytes } = await shell.openFile("*.zip"); await openZips([new File([bytes], name, { type: "application/zip" })]); },
        onChoose: (t) => shell.send("takePlayerRemember", { take: takeKey(t) }),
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
shell.on("takePlayerSession", (p) => { remembered = p.take || ""; });
shell.send("takePlayerHello");
look();
