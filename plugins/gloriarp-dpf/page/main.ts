/**
 * The GloriArp page: a mode switch, Listen and Play, what to play over, and
 * the take's few knobs. Everything it does goes through controller.ts.
 */
import { MODES, type Mode } from "@enkerli/learner";
import { createGlobalCluster } from "@enkerli/ui/global-cluster";
import { resolvedTheme, setTheme as applyTheme } from "@enkerli/ui/theme";
import { createTransport, bindPlayKey } from "@enkerli/ui/transport";
import { createPlayhead } from "@enkerli/ui/playhead";
import type { PlayState } from "@enkerli/ui/playback";
import { octaveOf } from "@enkerli/theory";
import { Controller, REST_SLOT, SLOTS, type Direction, type Source } from "./controller";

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

// The suite's global cluster: the theme toggle. Light unless the musicker
// chose dark; the choice lives in the plugin's saved state, not the WebView's.
applyTheme(c.ui.theme);
const cluster = createGlobalCluster($("cluster"), { onThemeChange: (next: "light" | "dark") => c.setTheme(next) });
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
const ownPort = $<HTMLInputElement>("ownPort");
const ownPortRow = $("ownPortRow");
const follow = $<HTMLInputElement>("follow");
const evolve = $<HTMLInputElement>("evolve");
const progression = $<HTMLInputElement>("progression");
const learnOver = $<HTMLInputElement>("learnOver");
const bars = $<HTMLSelectElement>("bars");
const variation = $<HTMLInputElement>("variation");
const wander = $<HTMLInputElement>("wander");
const rounds = $<HTMLSelectElement>("rounds");
const pocket = $<HTMLInputElement>("pocket");
const gate = $<HTMLSelectElement>("gate");
const slide = $<HTMLInputElement>("slide");
const rhythm = $<HTMLInputElement>("rhythm");
const patternCh = $<HTMLSelectElement>("patternCh");
const chordCh = $<HTMLSelectElement>("chordCh");
const outCh = $<HTMLSelectElement>("outCh");
const keepTakes = $<HTMLInputElement>("keepTakes");
const style = $<HTMLSelectElement>("style");

function channels(sel: HTMLSelectElement, zero: string) {
  sel.add(new Option(zero, "0"));
  for (let i = 1; i <= 16; i++) sel.add(new Option(String(i), String(i)));
}
channels(patternCh, "Any");
channels(chordCh, "None");
channels(outCh, "Auto (drums on 10)");

// Tap to play
const tapOn = $<HTMLInputElement>("tapOn");
const tapCh = $<HTMLSelectElement>("tapCh");
const tapBase = $<HTMLInputElement>("tapBase");
const memory = $<HTMLInputElement>("memory");
const idea = $<HTMLInputElement>("idea");
for (let i = 1; i <= 16; i++) tapCh.add(new Option(String(i), String(i)));
tapOn.onchange = () => c.setSettings({ tapping: tapOn.checked });
tapCh.onchange = () => c.setSettings({ tapChannel: Number(tapCh.value) });
const steerOn = $<HTMLInputElement>("steerOn");
steerOn.onchange = () => c.setSettings({ steer: steerOn.checked });
tapBase.onchange = () => {
  const n = Math.round(Number(tapBase.value));
  if (n >= 0 && n <= 127 - SLOTS) c.setSettings({ tapBase: n });
};
memory.onchange = () => c.setMemory(memory.value);
idea.onchange = () => c.setIdea(idea.value);
$("fillMemory").onclick = () => c.fillMemory();
$("keepChoices").onclick = () => c.keepChoices();
const pads = $("pads");
for (let i = 0; i <= REST_SLOT; i++) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.slot = String(i);
  // Pressed, not clicked: a tap lands when the finger goes down, as on a pad.
  b.onpointerdown = (e) => { e.preventDefault(); c.tap(i); };
  b.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); c.tap(i); } };
  pads.appendChild(b);
}

/** A MIDI note's name, middle C (60) as C4, the suite's convention (CONVENTIONS.md). */
const NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const noteName = (n: number) => `${NOTE_NAMES[n % 12]}${octaveOf(n)}`;

listen.onchange = () => c.setSettings({ listening: listen.checked });
play.onchange = () => c.setSettings({ playing: play.checked });
thru.onchange = () => c.setSettings({ thru: thru.checked });
ownPort.onchange = () => c.setSettings({ listenToOwnPort: ownPort.checked });
patternCh.onchange = () => c.setSettings({ patternChannel: Number(patternCh.value) });
chordCh.onchange = () => c.setSettings({ chordChannel: Number(chordCh.value) });
follow.onchange = () => c.setUi({ follow: follow.checked });
evolve.onchange = () => c.setUi({ evolve: evolve.checked }, { retake: false });
progression.onchange = () => c.setUi({ progression: progression.value });
learnOver.onchange = () => c.setUi({ learnOver: learnOver.value }, { retake: false });
bars.onchange = () => c.setUi({ bars: Number(bars.value) });
variation.onchange = () => c.setSlider("variation", Number(variation.value));
wander.onchange = () => c.setSlider("wander", Number(wander.value));
rounds.onchange = () => c.setUi({ rounds: Number(rounds.value) });
pocket.onchange = () => c.setSlider("pocket", Number(pocket.value));
gate.onchange = () => c.setUi({ gate: gate.value as typeof c.ui.gate });
slide.onchange = () => c.setSlider("slide", Number(slide.value));
rhythm.onchange = () => c.setUi({ rhythm: rhythm.value.trim() });
outCh.onchange = () => c.setUi({ outChannel: Number(outCh.value) });
const sources = [...document.querySelectorAll<HTMLInputElement>('input[name="source"]')];
for (const r of sources) r.onchange = () => { if (r.checked) c.setUi({ source: r.value as Source }); };
$("newTake").onclick = () => c.newTake();
$("open").onclick = () => c.openDialog();
$("saveTake").onclick = () => c.saveTake();
$("saveModel").onclick = () => c.saveModel();
$("saveStyle").onclick = () => c.saveStyle();
$("exportStyle").onclick = () => c.exportStyle();
$("keepTake").onclick = () => c.keepTake();
keepTakes.onchange = () => c.setUi({ keepTakes: keepTakes.checked }, { retake: false });
style.onchange = () => { if (!style.value.startsWith("\u0000")) c.chooseStyle(style.value); };
style.onfocus = () => c.refreshLibrary();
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

/** What each slider does, in the source now playing (docs/SUITE_MAP.md §7). */
const SLIDERS: Record<Source, { variation: string; wander: string }> = {
  learned: {
    variation: "How far a take strays from what it learned: drops, borrows and loosens hits",
    wander: "How far it leaves the order the bars were learned in, and how much each time round changes",
  },
  replay: {
    variation: "How loosely it plays the bars heard: GloriArp's variety (octaves, other chord tones, passing tones)",
    wander: "How often it plays the heard bars in another order, and how much each time round changes",
  },
  style: {
    variation: "How loosely it plays the style: GloriArp's variety (octaves, other chord tones, passing tones)",
    wander: "How much each time round changes what it takes from the style",
  },
};
const TAKE_WORD: Record<Source, string> = { learned: "Take", replay: "Replay", style: "Style take" };

/*
 * Playback, the suite's shared control (@enkerli/ui/transport, docs: Playback
 * across the MTILT Suite). Under a host, the host starts and stops GloriArp:
 * no buttons, only the host's clock, Ready or Playing, and where the take is.
 * In the Mac and iPad apps no host gives a transport, so GloriArp runs its own
 * clock: one Play and Pause button (Space works too, Shift+Space starts over at
 * bar 1), and its tempo. A pause holds its place.
 */
const transportEl = $("transport");
let transport: ReturnType<typeof createTransport> | null = null;
let transportHost: boolean | null = null;
let positionBeat: number | null = null;

const toggleClock = () => { if (!c.transport.host) c.setSettings({ clock: !c.settings.clock }); };
bindPlayKey(toggleClock, { onRestart: () => { if (!c.transport.host) c.restartClock(); } });

function playState(): PlayState {
  const t = c.transport;
  // The own clock answers a press at once; the host's, as it reports.
  const running = t.host ? t.playing : c.settings.clock;
  return { external: t.host, clockRunning: running, userPaused: false, started: 0 };
}

function drawTransport() {
  const t = c.transport;
  if (transport === null || transportHost !== t.host) {
    transport?.destroy();
    transportHost = t.host;
    transport = createTransport(transportEl, {
      label: "GloriArp playback",
      // The apps offer DrawnQurve's three directions: pressing the lit one plays or pauses, another turns.
      directions: t.host ? [] : ["reverse", "pingpong", "forward"],
      direction: c.settings.direction,
      onToggle: toggleClock,
      onDirection: (dir: string) => c.setSettings({ direction: dir as Direction }),
      onTempo: (bpm: number) => c.setSettings({ clockBpm: bpm }),
    });
  }
  transport.update({
    state: playState(),
    direction: c.settings.direction,
    clock: t.host ? { source: "host", bpm: t.bpm } : { source: "own", bpm: c.settings.clockBpm },
    position: positionBeat,
  });
  $("hearing").textContent = c.settings.listening && t.hearing > 0 ? "Hearing notes" : "";
}

// Where the take is, in words ("Bar 2, beat 3"), gliding between the plugin's reports.
createPlayhead({
  read: () => c.transport,
  lengthBeats: () => c.loopBeats,
  onFrame: (f) => {
    // The words change once a beat; redraw only then.
    const beat = f.beat === null ? null : Math.floor(f.beat + 1e-9);
    if (beat === positionBeat) return;
    positionBeat = beat;
    transport?.update({ position: positionBeat });
  },
});

function draw() {
  const mode = c.session.mode;
  if (resolvedTheme() !== c.ui.theme) { applyTheme(c.ui.theme); cluster.update(); }
  for (const b of modes.querySelectorAll<HTMLButtonElement>("button")) {
    const on = b.dataset.mode === mode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", String(on));
    b.title = `${c.session.bars(b.dataset.mode as Mode)} bar(s) learned`;
  }
  listen.checked = c.settings.listening;
  play.checked = c.settings.playing;
  thru.checked = c.settings.thru;
  ownPort.checked = c.settings.listenToOwnPort;
  // The switch means something only where the app's guard is (GloriArp.app on the Mac).
  ownPortRow.hidden = !c.transport.guard;
  set(patternCh, String(c.settings.patternChannel));
  set(chordCh, String(c.settings.chordChannel));
  for (const r of sources) r.checked = r.value === c.ui.source;
  keepTakes.checked = c.ui.keepTakes;
  follow.checked = c.ui.follow;
  evolve.checked = c.ui.evolve;
  set(progression, c.ui.progression);
  set(learnOver, c.ui.learnOver);
  set(bars, String(c.ui.bars));
  set(variation, String(c.ui.variation));
  set(wander, String(c.ui.wander));
  set(rounds, String(c.ui.rounds));
  set(pocket, String(c.ui.pocket));
  set(gate, c.ui.gate);
  set(slide, String(c.ui.slide));
  set(rhythm, c.ui.rhythm);
  set(outCh, String(c.ui.outChannel));

  const drums = mode === "drums";
  const source = c.ui.source;
  ($("sourceStyle") as HTMLInputElement).disabled = drums;
  $("styleRow").hidden = source !== "style";
  // GloriArp's shaping: only where its engine plays (the bars heard, a style), and not for drums.
  const shaping = source !== "learned" && !drums;
  $("shaping").hidden = $("rhythmRow").hidden = !shaping;
  rhythm.placeholder = source === "style" ? "blank: the style's own; or UPI, like E(3,8) or 10010010" : "blank: the rhythm heard; or UPI, like E(3,8) or 10010010";
  $("variationLabel").title = SLIDERS[source].variation;
  $("wanderLabel").title = SLIDERS[source].wander;
  $("harmony").hidden = drums;
  progression.disabled = c.ui.follow;
  $("over").textContent = drums ? "" : `Playing over: ${c.playingOver()}`;
  $("summary").textContent = c.summary();
  for (const id of ["saveTake", "newTake"]) ($(id) as HTMLButtonElement).disabled = !c.take;
  const hasModel = !!c.session.model();
  for (const id of ["saveModel", "saveLibrary"]) ($(id) as HTMLButtonElement).disabled = !hasModel;
  for (const id of ["saveStyle", "exportStyle"]) ($(id) as HTMLButtonElement).disabled = !hasModel || drums;
  ($("keepTake") as HTMLButtonElement).disabled = !c.take;
  set(modelName, c.ui.names[mode] ?? (hasModel ? c.modelName() : ""));
  modelName.placeholder = "named from the mode and the time when you save";
  set(takeName, c.ui.takeName);
  takeName.placeholder = c.take ? c.takeName() : source === "style" ? "named after the style" : "named after the model";
  takeName.disabled = !c.take;
  drawLibrary();
  drawStyles();
  $("take").textContent = c.take
    ? `${TAKE_WORD[source]} ${c.ui.seed}: ${c.take.notes.length} notes over ${c.take.bars} bars`
      + (c.ui.rounds > 1 ? `, changing each time round and repeating after ${c.ui.rounds}.` : ".")
    : "No take yet.";

  drawTapping(drums);

  drawTransport();
  $("message").textContent = c.message;
}

/** Tap to play: the switch, the chords to tap as pads, and what is waiting to be kept. */
function drawTapping(drums: boolean) {
  const on = c.settings.tapping;
  tapOn.checked = on;
  steerOn.checked = c.settings.steer;
  steerOn.disabled = !on || drums;
  set(tapCh, String(c.settings.tapChannel));
  set(tapBase, String(c.settings.tapBase));
  set(memory, c.ui.memory.join(" "));
  set(idea, c.ui.idea);
  const base = c.settings.tapBase;
  for (const b of pads.querySelectorAll<HTMLButtonElement>("button")) {
    const slot = Number(b.dataset.slot);
    const chord = slot < REST_SLOT ? (c.ui.memory[slot] ?? "") : "";
    b.textContent = slot === REST_SLOT ? "Rest" : chord || "·";
    b.title = `${slot === REST_SLOT ? "Rest" : chord || "No chord"}: note ${base + slot} (${noteName(base + slot)}) on channel ${c.settings.tapChannel}`;
    b.disabled = !on || (slot < REST_SLOT && !chord && !drums);
    b.classList.toggle("on", on && c.transport.slot === slot);
  }
  const n = c.choices.length;
  ($("keepChoices") as HTMLButtonElement).disabled = n === 0;
  ($("keepChoices") as HTMLButtonElement).textContent = n ? `Keep these choices (${n})` : "Keep these choices";
  $("tapNote").textContent = !on
    ? "Turn on Tap to play, then choose chords with the pads here or on a pad controller."
    : drums
      ? "Drums have no chords: the first pad plays the take and Rest stops it."
      : !c.ui.memory.length
        ? c.settings.steer && c.settings.chordChannel
          ? `Play a chord on channel ${c.settings.chordChannel}, or add the chords to tap.`
          : "Add the chords to tap, or take them from the chords played over."
        : `Pads ${noteName(base)} to ${noteName(base + SLOTS - 1)} on channel ${c.settings.tapChannel} choose a chord; ${noteName(base + SLOTS)} rests.`
          + (c.settings.steer && c.settings.chordChannel ? ` A chord on channel ${c.settings.chordChannel} chooses at once too.` : "")
          + " Nothing plays until the first tap.";
}

/** The styles to play: the library's GloriArp styles, and one opened from a file. */
function drawStyles() {
  const styles = c.libraryStyles();
  const chosen = c.ui.style;
  const fromFile = chosen && !chosen.file ? chosen.title : "";
  const keys = styles.map((e) => e.file).join("\n") + "\n" + fromFile;
  if (style.dataset.keys !== keys) {
    style.replaceChildren(new Option(styles.length || fromFile ? "(choose a style)" : "(no styles in the library yet)", ""));
    if (fromFile) style.add(new Option(`${fromFile} (from a file)`, "\u0000file"));
    for (const e of styles) {
      const f = e.facets ?? {};
      const extra = [f.role ?? f.mode, f.bars !== undefined ? `${f.bars} bars` : ""].filter(Boolean).join(", ");
      style.add(new Option(extra ? `${e.title} (${extra})` : e.title, e.file));
    }
    style.dataset.keys = keys;
  }
  set(style, chosen ? (chosen.file ?? "\u0000file") : "");
  $("styleNote").textContent = styles.length ? "" : "Save as style makes one from a model; MIDIcurator's GloriArp styles show up here too.";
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
