/**
 * The Learner page: a mode switch, Listen and Play, what to play over, and
 * the take's few knobs. Everything it does goes through controller.ts.
 */
import { MODES, type Mode } from "@enkerli/learner";
import { Controller, type Source } from "./controller";

declare global {
  interface Window {
    __ENKERLI__?: { framework?: string; post?: (s: string) => void; receive?: (id: string, payload: unknown) => void };
  }
}

const bridge = (window.__ENKERLI__ ??= {});
const c = new Controller({
  send(id, payload) {
    bridge.post?.("enkerli " + JSON.stringify({ id, payload: payload ?? null }));
  },
});
bridge.receive = (id, payload) => c.receive(id, payload);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LABEL: Record<Mode, string> = { comping: "Comping", bass: "Bass", melody: "Melody", drums: "Drums" };

// Mode switch
const modes = $("modes");
for (const m of MODES) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = LABEL[m];
  b.dataset.mode = m;
  b.setAttribute("role", "radio");
  b.onclick = () => c.setMode(m);
  modes.appendChild(b);
}

const listen = $<HTMLInputElement>("listen");
const play = $<HTMLInputElement>("play");
const thru = $<HTMLInputElement>("thru");
const follow = $<HTMLInputElement>("follow");
const evolve = $<HTMLInputElement>("evolve");
const progression = $<HTMLInputElement>("progression");
const learnOver = $<HTMLInputElement>("learnOver");
const bars = $<HTMLSelectElement>("bars");
const variation = $<HTMLInputElement>("variation");
const wander = $<HTMLInputElement>("wander");
const rounds = $<HTMLSelectElement>("rounds");
const patternCh = $<HTMLSelectElement>("patternCh");
const chordCh = $<HTMLSelectElement>("chordCh");
const outCh = $<HTMLSelectElement>("outCh");

function channels(sel: HTMLSelectElement, zero: string) {
  sel.add(new Option(zero, "0"));
  for (let i = 1; i <= 16; i++) sel.add(new Option(String(i), String(i)));
}
channels(patternCh, "Any");
channels(chordCh, "None");
channels(outCh, "Auto");

listen.onchange = () => c.setSettings({ listening: listen.checked });
play.onchange = () => c.setSettings({ playing: play.checked });
thru.onchange = () => c.setSettings({ thru: thru.checked });
patternCh.onchange = () => c.setSettings({ patternChannel: Number(patternCh.value) });
chordCh.onchange = () => c.setSettings({ chordChannel: Number(chordCh.value) });
follow.onchange = () => c.setUi({ follow: follow.checked });
evolve.onchange = () => c.setUi({ evolve: evolve.checked }, { retake: false });
progression.onchange = () => c.setUi({ progression: progression.value });
learnOver.onchange = () => c.setUi({ learnOver: learnOver.value }, { retake: false });
bars.onchange = () => c.setUi({ bars: Number(bars.value) });
variation.onchange = () => c.setUi({ variation: Number(variation.value) });
wander.onchange = () => c.setUi({ wander: Number(wander.value) });
rounds.onchange = () => c.setUi({ rounds: Number(rounds.value) });
outCh.onchange = () => c.setUi({ outChannel: Number(outCh.value) });
const sources = [...document.querySelectorAll<HTMLInputElement>('input[name="source"]')];
for (const r of sources) r.onchange = () => { if (r.checked) c.setUi({ source: r.value as Source }); };
$("newTake").onclick = () => c.newTake();
$("open").onclick = () => c.openDialog();
$("saveTake").onclick = () => c.saveTake();
$("saveModel").onclick = () => c.saveModel();
$("exportGloriArp").onclick = () => c.exportGloriArp();
const takeName = $<HTMLInputElement>("takeName");
takeName.onchange = () => c.setTakeName(takeName.value);
const modelName = $<HTMLInputElement>("modelName");
const library = $<HTMLSelectElement>("library");
modelName.onchange = () => c.setName(modelName.value);
$("newName").onclick = () => c.newName();
$("saveLibrary").onclick = () => c.saveToLibrary();
$("loadLibrary").onclick = () => c.loadFromLibrary(library.value);
library.onfocus = () => c.refreshLibrary();
$("forget").onclick = () => {
  if (confirm(`Forget everything learned as ${LABEL[c.session.mode].toLowerCase()}?`)) c.forget();
};

/** Don't overwrite a field the user is typing in. */
/*
 * A control in use keeps what you're doing with it. The page redraws many
 * times a second while the host plays (each transport message), and WebKit
 * on the Mac doesn't focus a slider or a menu you're dragging or opening, so
 * a focus check alone let the redraw put the slider back under your mouse.
 * A control counts as in use from the moment you press or type in it until
 * its change lands (or you let go and nothing changed).
 */
const inUse = new Set<Element>();
for (const el of document.querySelectorAll("input, select")) {
  el.addEventListener("pointerdown", () => inUse.add(el));
  el.addEventListener("mousedown", () => inUse.add(el));
  el.addEventListener("input", () => inUse.add(el));
  el.addEventListener("change", () => inUse.delete(el));
  el.addEventListener("blur", () => inUse.delete(el));
}
const letGo = () => setTimeout(() => {
  for (const el of [...inUse]) if (document.activeElement !== el && !(el instanceof HTMLSelectElement)) inUse.delete(el);
}, 0);
window.addEventListener("pointerup", letGo);
window.addEventListener("mouseup", letGo);

const set = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  if (document.activeElement !== el && !inUse.has(el)) el.value = v;
};

function draw() {
  const mode = c.session.mode;
  for (const b of modes.querySelectorAll<HTMLButtonElement>("button")) {
    const on = b.dataset.mode === mode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", String(on));
    b.title = `${c.session.bars(b.dataset.mode as Mode)} bar(s) learned`;
  }
  listen.checked = c.settings.listening;
  play.checked = c.settings.playing;
  thru.checked = c.settings.thru;
  set(patternCh, String(c.settings.patternChannel));
  set(chordCh, String(c.settings.chordChannel));
  for (const r of sources) r.checked = r.value === c.ui.source;
  follow.checked = c.ui.follow;
  evolve.checked = c.ui.evolve;
  set(progression, c.ui.progression);
  set(learnOver, c.ui.learnOver);
  set(bars, String(c.ui.bars));
  set(variation, String(c.ui.variation));
  set(wander, String(c.ui.wander));
  set(rounds, String(c.ui.rounds));
  set(outCh, String(c.ui.outChannel));

  const drums = mode === "drums";
  $("harmony").hidden = drums;
  progression.disabled = c.ui.follow;
  $("over").textContent = drums ? "" : `Playing over: ${c.playingOver()}`;
  $("summary").textContent = c.summary();
  for (const id of ["saveTake", "newTake"]) ($(id) as HTMLButtonElement).disabled = !c.take;
  const hasModel = !!c.session.model();
  for (const id of ["saveModel", "saveLibrary"]) ($(id) as HTMLButtonElement).disabled = !hasModel;
  ($("exportGloriArp") as HTMLButtonElement).disabled = !hasModel || drums;
  set(modelName, c.ui.names[mode] ?? (hasModel ? c.modelName() : ""));
  modelName.placeholder = "named from the mode and the time when you save";
  set(takeName, c.ui.takeName);
  takeName.placeholder = c.take ? c.takeName() : "named after the model when you save";
  takeName.disabled = !c.take;
  drawLibrary();
  $("take").textContent = c.take
    ? `${c.ui.source === "replay" ? "Replay" : "Take"} ${c.ui.seed}: ${c.take.notes.length} notes over ${c.take.bars} bars`
      + (c.ui.rounds > 1 ? `, changing each time round and repeating after ${c.ui.rounds}.` : ".")
    : "No take yet.";

  const t = c.transport;
  const hearing = c.settings.listening && t.hearing > 0;
  $("transport").textContent = t.playing
    ? `Bar ${t.bar + 1} · ${Math.round(t.bpm)} bpm${hearing ? " · hearing notes" : ""}`
    : "The host is stopped.";
  $("message").textContent = c.message;
}

/** The library's models: newest first, "title (mode, bars)". Keeps the choice across redraws. */
function drawLibrary() {
  const models = c.libraryModels();
  const keys = models.map((e) => e.file).join("\n");
  if (library.dataset.keys !== keys) {
    const was = library.value;
    library.replaceChildren();
    if (!models.length) library.add(new Option("(no models saved yet)", ""));
    for (const e of models) {
      const f = e.facets ?? {};
      const extra = [f.mode, f.bars !== undefined ? `${f.bars} bars` : ""].filter(Boolean).join(", ");
      library.add(new Option(extra ? `${e.title} (${extra})` : e.title, e.file));
    }
    if (models.some((e) => e.file === was)) library.value = was;
    library.dataset.keys = keys;
  }
  ($("loadLibrary") as HTMLButtonElement).disabled = !models.length;
  $("libraryDir").textContent = c.libraryDir ? `Suite library: ${c.libraryDir}` : "";
}

c.onChange = draw;
draw();
c.start();
