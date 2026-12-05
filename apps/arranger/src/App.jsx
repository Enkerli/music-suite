/**
 * Arranger: chords, then a melody, then a sax soli, a barbershop quartet or
 * counterlines (docs/ARRANGE.md §15-17). Or a melody first: chords are suggested
 * for it (docs/HARMONIZE.md), and the one picked becomes step 1. One voicing taste serves both
 * sections: their techniques have separate weights, and the shared ones
 * (motion, crowding) mean the same thing in either. Counterpoint has a
 * taste of its own: its features are about lines, not chords.
 *
 * Each step offers versions. Picking one teaches a taste (melody, voicing),
 * kept on this device and exportable as the same JSON files `msuite melody`
 * and `msuite arrange` read with --model. Nothing leaves the page.
 *
 * Personas served (docs/personas.md): the theory explorer (each voicing
 * says why), the producer (MIDI out, a track per horn), the systematic maker
 * (taste files, the same engine as the CLI), the curious newcomer (a whole
 * chain from one button).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createGlobalCluster } from "@enkerli/ui/global-cluster";
import table from "@enkerli/proggen/data/transitions.json";
import { generateLabels, realizeLabel } from "@enkerli/proggen";
import { createSMF, readSmfNotes } from "@enkerli/midi";
import {
  framesFromLeadsheet, arrangeVersions, learnFromChoice, arrangementSmf, defaultWeights, monophonic, lineAndChords,
  createPreferenceModel, parsePreferenceModel, serializePreferenceModel, effectiveWeights, SECTIONS,
  counterVersions, learnCounterChoice, counterpointSmf, defaultCounterWeights,
} from "@enkerli/arrange";
import { melodyVersions, learnMelodyChoice, learnFromExample, defaultMelodyWeights } from "@enkerli/melody";
import { chordVersions, learnChordChoice, defaultHarmonyWeights, tonicPc } from "@enkerli/harmonize";
import Grid, { Legend, noteName } from "./Grid.jsx";
import { play, padNotes, tuned, TUNINGS } from "./audio.js";
import { createBridge } from "./bridge.js";

// One page, two homes. In a browser it plays through Web Audio and downloads
// files. Inside the Arranger plugin (plugins/arranger) the same page plays
// through the host instead: the chosen version loops with the DAW's
// transport, a MIDI channel per part; files go through native dialogs; a line
// (and chords) can be recorded from the plugin's MIDI input; and the whole
// state is kept in the DAW session.
const bridge = createBridge();
const inPlugin = bridge.kind === "juce";
const PAD_CHANNEL = 15; // 0-based: the chords under it go out on MIDI channel 16
let pendingOpen = null; // the handler waiting for a native file dialog's answer

const TPB = 480;
const TONICS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const ASCII_TONIC = (t) => t.replace("♭", "b");
const STORE = { melody: "arranger.melody-taste", arrange: "arranger.arrange-taste", counter: "arranger.counter-taste", harmonize: "arranger.chord-taste" };
const KINDS = Object.keys(STORE);
// Chords for a melody, in two styles (docs/HARMONIZE.md).
const HARMONY = {
  contemporary: "contemporary: colour chords, Lydian, roots moving freely",
  functional: "functional: the corpus's chords and moves",
};
// What step 3 can do with the melody: voice it for a section, or write lines against it.
const TEXTURES = {
  "sax-soli": { label: "Five saxes", file: "soli.mid", names: SECTIONS["sax-soli"].map((p) => p.name),
    note: "The melody on top, in the first alto." },
  barbershop: { label: "Barbershop quartet", file: "quartet.mid", names: SECTIONS.barbershop.map((p) => p.name),
    note: "The melody in the lead, under the tenor; the baritone fills in above or below it, the bass on roots and fifths." },
  satb: { label: "Choir (SATB)", file: "choir.mid", names: SECTIONS.satb.map((p) => p.name),
    note: "The melody in the soprano; chorale voice leading: complete chords, leading tones up, sevenths down, no parallel fifths or octaves, voices held under passing notes." },
  "counter-below": { label: "A countermelody below", file: "duo.mid", lines: [{ position: "below" }], names: ["Melody", "Counterline"],
    note: "A second line under the melody with its own rhythm: it tends to move while the melody holds." },
  "counter-above": { label: "A descant above", file: "duo.mid", lines: [{ position: "above" }], names: ["Melody", "Counterline"],
    note: "A second line over the melody, with its own rhythm." },
  "counter-two": { label: "Two countermelodies", file: "trio.mid", lines: [{ position: "above" }, { position: "below" }],
    names: ["Melody", "Counterline 1", "Counterline 2"],
    note: "A descant and a lower line, each written against the melody and the other." },
};

// Taste models live in localStorage: a per-device convenience, exportable as files.
function loadModel(kind) {
  try {
    const raw = localStorage.getItem(STORE[kind]);
    if (raw) return parsePreferenceModel(raw, kind);
  } catch { /* storage blocked or a bad file: start fresh */ }
  return createPreferenceModel(kind);
}
function saveModel(kind, m) {
  try { localStorage.setItem(STORE[kind], serializePreferenceModel(m)); } catch { /* storage blocked: the taste lasts this visit */ }
}
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Saving: a native dialog in the plugin (a blob download would kill the
// plugin's WebView), a download in a browser.
function save(name, data, type) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (!bridge.saveFile(name, bytes)) download(name, bytes, type);
}

/** A file picker: an <input type=file> in a browser, the host's native dialog in the plugin. */
function FileButton({ label, accept, patterns, onFile }) {
  if (!inPlugin) {
    return (
      <label className="es-btn ar-file">{label}
        <input type="file" accept={accept} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      </label>
    );
  }
  return <button className="es-btn" onClick={() => { pendingOpen = onFile; bridge.openFile(patterns); }}>{label}</button>;
}

/** Notes in ticks (channels 0-15) as a host clip: beats, channels 1-16. */
function toClip(notes, frames) {
  const end = Math.max(frames[frames.length - 1]?.end ?? 0, ...notes.map((n) => n.startTick + n.durationTicks));
  return {
    lengthBeats: end / TPB,
    notes: notes.map((n) => ({
      startBeat: n.startTick / TPB, lengthBeats: Math.max(1 / 32, n.durationTicks / TPB),
      pitch: n.pitch, velocity: Math.round(n.velocity ?? 96), channel: (n.channel ?? 0) + 1,
    })),
  };
}

/**
 * Note events from the plugin's MIDI input ({ beat, note, velocity, on }) as
 * notes in beats. A note-on for a note already sounding closes it first; a
 * note still held at the end closes on the last event.
 */
function pairNotes(events) {
  const open = new Map(), out = [];
  const last = events.reduce((m, e) => Math.max(m, e.beat), 0);
  for (const e of events) {
    const held = open.get(e.note);
    if (held) { out.push({ ...held, endBeat: e.beat }); open.delete(e.note); }
    if (e.on) open.set(e.note, { pitch: e.note, startBeat: e.beat, velocity: e.velocity });
  }
  for (const held of open.values()) out.push({ ...held, endBeat: Math.max(last, held.startBeat + 0.25) });
  return out.sort((a, b) => a.startBeat - b.startBeat);
}

/** Detected chord frames as leadsheet bars: a chord per half bar, merged when they agree. */
function framesToBars(found, beatsPerBar = 4) {
  const bar = beatsPerBar * TPB, half = bar / 2;
  const end = found[found.length - 1].end;
  const at = (t) => (found.find((f) => t >= f.start && t < f.end) ?? found[found.length - 1]).chord.symbol;
  const bars = [];
  for (let t = 0; t < end; t += bar) {
    const a = at(t), b = at(t + half);
    bars.push(a === b ? a : `${a} ${b}`);
  }
  return bars.join(" | ");
}

function Cluster({ densityTarget }) {
  const host = useRef(null);
  useEffect(() => {
    const c = createGlobalCluster(host.current, { midi: null, densityTarget: densityTarget.current, library: null });
    return () => c.destroy();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mounts once
  return <div ref={host} />;
}

export default function App() {
  const appRef = useRef(null);
  const [tonic, setTonic] = useState("C");
  const [mode, setMode] = useState("major");
  const [chords, setChords] = useState("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
  const [bpm, setBpm] = useState(132);
  const [sectionId, setSectionId] = useState("sax-soli");
  const [busy, setBusy] = useState(false);
  const [counterModel, setCounterModel] = useState(() => loadModel("counter"));
  const [withPad, setWithPad] = useState(true);
  const [tuning, setTuning] = useState("equal");
  const [progSeed, setProgSeed] = useState(1);
  const [seed, setSeed] = useState(1);
  const [melodyModel, setMelodyModel] = useState(() => loadModel("melody"));
  const [chordModel, setChordModel] = useState(() => loadModel("harmonize"));
  const [hStyle, setHStyle] = useState("contemporary");
  const [cLine, setCLine] = useState(null);     // { notes, source, key? }: the melody chords are suggested for
  const [cVersions, setCVersions] = useState([]);
  const [cLearned, setCLearned] = useState(false);
  const [arrangeModel, setArrangeModel] = useState(() => loadModel("arrange"));
  const [mVersions, setMVersions] = useState([]);
  const [mPick, setMPick] = useState(null);
  const [mLearned, setMLearned] = useState(false);
  const [aVersions, setAVersions] = useState([]);
  const [aPick, setAPick] = useState(null);
  const [aLearned, setALearned] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [note, setNote] = useState(null);
  const [message, setMessage] = useState("");
  const [armedReset, setArmedReset] = useState(false);
  const player = useRef(null);
  // Plugin only: the host's transport, whether the session state has arrived,
  // and a recording from MIDI in.
  const [host, setHost] = useState(null);
  const [hydrated, setHydrated] = useState(!inPlugin);
  const [recording, setRecording] = useState(false);
  const [heard, setHeard] = useState(0);
  const rec = useRef(null);

  const parsed = useMemo(() => {
    try { return { frames: framesFromLeadsheet(chords, { ticksPerBeat: TPB, tonic: ASCII_TONIC(tonic), mode }) }; }
    catch (e) { return { error: String(e.message ?? e) }; }
  }, [chords, tonic, mode]);
  const frames = parsed.frames ?? [];

  const melody = mPick !== null ? mVersions[mPick]?.melody.notes : null;
  const arrangement = aPick !== null ? aVersions[aPick]?.result : null;

  const pad = (fr = frames) => (withPad ? padNotes(fr).map((n) => ({ ...n, channel: PAD_CHANNEL })) : []);
  /** Plugin: hand notes to the host. `keep` marks the chosen version, which the session remembers. */
  function sendClip(notes, keep, fr = frames) {
    const all = [...notes, ...pad(fr)];
    if (!all.length) { bridge.send("enkerliClearClip", {}); return; }
    bridge.send("enkerliSetClip", { ...toClip(all, fr), loop: true, keep });
  }

  const stop = () => {
    if (inPlugin) { bridge.send("arrangerFreeRun", { on: false }); setPlaying(null); return; } // the chosen version comes back (effect below)
    player.current?.stop(); player.current = null; setPlaying(null);
  };
  /** Play notes over chords: the current ones, or a suggestion's (fr). */
  const start = (id, notes, fr = frames) => {
    stop();
    if (inPlugin) {
      // Audition through the host: in time with it when it plays, on the page's tempo when it doesn't.
      sendClip(notes, false, fr);
      if (!host?.playing) bridge.send("arrangerFreeRun", { on: true, bpm });
      setPlaying(id);
      return;
    }
    const h = play(tuned([...notes, ...(withPad ? padNotes(fr) : [])], fr, tuning).notes, { bpm, ticksPerBeat: TPB });
    player.current = h;
    setPlaying(id);
    h.done.then(() => { if (player.current === h) { player.current = null; setPlaying(null); } });
  };
  const toggle = (id, notes, fr = frames) => (playing === id ? stop() : start(id, notes, fr));

  function newProgression() {
    const s = progSeed + 1;
    setProgSeed(s);
    const labels = generateLabels(table[mode], mode, { length: 8, seed: s, method: "markov-cadence", variety: "faithful" });
    const key = { tonic: ASCII_TONIC(tonic), mode };
    const symbols = labels.map((l) => realizeLabel(l, key)?.symbol ?? l);
    // Prefer chord symbols; fall back to the Roman labels if the symbols don't parse.
    let text = symbols.join(" | ");
    try { framesFromLeadsheet(text, { tonic: key.tonic, mode }); } catch { text = labels.join(" | "); }
    setChords(text);
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null);
  }

  function writeMelodies() {
    if (!frames.length) return;
    const s = seed + 1;
    setSeed(s);
    const vs = melodyVersions(frames, { count: 3, seed: s, ticksPerBeat: TPB, weights: effectiveWeights(melodyModel, defaultMelodyWeights()) });
    setMVersions(vs); setMPick(null); setMLearned(false); setAVersions([]); setAPick(null);
    setMessage("");
  }

  const texture = TEXTURES[sectionId];
  function voice(notes, s = seed, id = sectionId, eighths = busy, fr = frames) {
    const tx = TEXTURES[id];
    const vs = tx.lines
      ? counterVersions(notes, fr, {
        count: 3, seed: s, ticksPerBeat: TPB, lines: tx.lines, grid: eighths ? 0.5 : 1,
        weights: effectiveWeights(counterModel, defaultCounterWeights()),
      })
      : arrangeVersions(notes, fr, {
        count: 3, seed: s, ticksPerBeat: TPB, section: SECTIONS[id], weights: effectiveWeights(arrangeModel, defaultWeights()),
      });
    setAVersions(vs); setAPick(null); setALearned(false); setNote(null);
  }

  function pickMelody(i) {
    if (!mLearned && mVersions.length > 1) {
      const m = learnMelodyChoice(melodyModel, mVersions, i);
      setMelodyModel(m); saveModel("melody", m); setMLearned(true);
    }
    setMPick(i);
    voice(mVersions[i].melody.notes);
  }

  function pickArrangement(i) {
    if (!aLearned && aVersions.length > 1) {
      if (texture.lines) {
        const m = learnCounterChoice(counterModel, aVersions, i);
        setCounterModel(m); saveModel("counter", m);
      } else {
        const m = learnFromChoice(arrangeModel, aVersions, i);
        setArrangeModel(m); saveModel("arrange", m);
      }
      setALearned(true);
    }
    setAPick(i);
  }

  // ── Chords for a melody (docs/HARMONIZE.md) ──
  /** Three chord versions for a line. key: the page's key (a melody written here), else estimated from the line. */
  function suggestChordsFor(notes, source, key, style = hStyle) {
    if (!notes?.length) return;
    const s = seed + 1;
    setSeed(s);
    const vs = chordVersions(notes, {
      table, style, count: 3, seed: s, ticksPerBeat: TPB, beatsPerBar: 4, ...(key && { key }),
      weights: effectiveWeights(chordModel, defaultHarmonyWeights(style)),
    });
    setCLine({ notes, source, key }); setCVersions(vs); setCLearned(false);
    setMessage("");
  }

  async function chordsForLine(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = monophonic(smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) })));
    if (!notes.length) { setMessage(`${file.name} has no notes.`); return; }
    suggestChordsFor(notes, `your line (${file.name})`);
  }

  /** The picked chords become step 1, and the line the chosen melody of step 2. */
  function pickChords(i) {
    const v = cVersions[i];
    if (!cLearned && cVersions.length > 1) {
      const m = learnChordChoice(chordModel, cVersions, i, hStyle);
      setChordModel(m); saveModel("harmonize", m); setCLearned(true);
    }
    const key = v.suggestion.key;
    setChords(v.suggestion.leadsheet);
    setTonic(TONICS[tonicPc(key.tonic)]); setMode(key.mode);
    setAVersions([]); setAPick(null);
    takeLine(cLine.notes, cLine.source, v.suggestion.frames);
    setCVersions([]);
    setMessage(`The chords of version ${String.fromCharCode(65 + i)} are now step 1, with ${cLine.source} as the melody.`);
  }

  async function bringLine(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = monophonic(smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) })));
    if (!notes.length) { setMessage(`${file.name} has no notes.`); return; }
    takeLine(notes, `your line (${file.name})`);
    setMessage(`Using the top line of ${file.name}.`);
  }

  function takeLine(notes, lean, fr = frames) {
    setMVersions([{ index: 0, lean, melody: { notes, form: "yours", roles: [], features: {}, cost: 0 } }]);
    setMPick(0); setMLearned(true);
    voice(notes, seed, sectionId, busy, fr);
  }

  // ── Plugin: record a line (and, if you play them, its chords) from MIDI in ──
  function startRecording() {
    stop();
    const under = withPad && frames.length;
    rec.current = { events: [], hostPlaying: !!host?.playing, passBeats: under ? frames[frames.length - 1].end / TPB : 0 };
    setHeard(0);
    bridge.send("arrangerRecord", { on: true, bpm });
    if (under) {
      // The chords loop under you while you play; one pass is kept.
      bridge.send("enkerliSetClip", { ...toClip(pad(), frames), loop: true, keep: false });
      if (!host?.playing) bridge.send("arrangerFreeRun", { on: true, bpm });
    }
    setRecording(true);
  }

  function stopRecording() {
    bridge.send("arrangerRecord", { on: false });
    bridge.send("arrangerFreeRun", { on: false });
    setRecording(false);
    const r = rec.current;
    rec.current = null;
    const played = pairNotes(r?.events ?? []);
    if (!played.length) { setMessage("Nothing came in on the plugin's MIDI input. Check that the track sends MIDI to it."); return; }
    // Where the take starts: the pass of the chords it began in, else the
    // host's bar, else the beat of its first note (a little early counts).
    const first = played[0].startBeat + 1 / 8;
    const span = r.passBeats || (r.hostPlaying ? 4 : 1);
    const origin = Math.floor(first / span) * span;
    const q = TPB / 4; // sixteenths
    let notes = played.map((n) => {
      const startTick = Math.round(((n.startBeat - origin) * TPB) / q) * q;
      return { pitch: n.pitch, velocity: n.velocity, startTick, durationTicks: Math.max(q, Math.round(((n.endBeat - n.startBeat) * TPB) / q) * q) };
    }).filter((n) => n.startTick >= 0);
    if (r.passBeats) notes = notes.filter((n) => n.startTick < r.passBeats * TPB);
    const { line, frames: found } = lineAndChords(notes, { ticksPerBeat: TPB });
    let fr = frames, chordsNote = "";
    if (found && !r.passBeats) {
      // You played chords with the line: offer them as the progression.
      const text = framesToBars(found);
      try {
        fr = framesFromLeadsheet(text, { ticksPerBeat: TPB, tonic: ASCII_TONIC(tonic), mode });
        setChords(text);
        chordsNote = ` and ${found.length} chord${found.length === 1 ? "" : "s"} under it (now in step 1)`;
      } catch { chordsNote = "; the chords under it didn't read as a progression, so step 1 is unchanged"; }
    }
    if (!fr.length) { setMessage("Recorded a line, but there are no chords to arrange it over. Type some in step 1 or play them with the line."); return; }
    takeLine(line, "your line (MIDI in)", fr);
    setMessage(`Recorded ${line.length} notes${chordsNote}.`);
  }

  async function learnFromTune(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) }));
    const { line, frames: found } = lineAndChords(notes, { ticksPerBeat: TPB });
    if (!found) { setMessage(`${file.name}: no chords under the tune to detect, so nothing learned. A file with its accompaniment works best.`); return; }
    const m = learnFromExample(melodyModel, line, found, { ticksPerBeat: TPB });
    setMelodyModel(m); saveModel("melody", m);
    setMessage(`Learned from ${file.name}: ${line.length} notes over ${found.length} chords. Only its features are kept.`);
  }

  const setTaste = { melody: setMelodyModel, arrange: setArrangeModel, counter: setCounterModel, harmonize: setChordModel };
  async function importTaste(kind, file) {
    try {
      const m = parsePreferenceModel(await file.text(), kind);
      setTaste[kind](m);
      saveModel(kind, m);
      setMessage(`Loaded the ${kind} taste from ${file.name} (${m.choices} choices).`);
    } catch (e) { setMessage(`${file.name}: ${e.message}`); }
  }

  function resetTastes() {
    if (!armedReset) { setArmedReset(true); setTimeout(() => setArmedReset(false), 4000); return; }
    for (const kind of KINDS) { const m = createPreferenceModel(kind); setTaste[kind](m); saveModel(kind, m); }
    setArmedReset(false);
    setMessage("All four tastes are back to their defaults.");
  }

  const trace = arrangement?.trace.notes ?? [];
  const current = note !== null ? trace.find((t) => t.tick === note) : null;
  const melodyAsPart = (notes) => [{ name: "Melody", notes }];
  const partsOf = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes }));
  const allNotes = (r) => r.parts.flatMap((p, i) => p.notes.map((n) => ({ ...n, channel: n.channel ?? p.part.channel, pan: (i - (r.parts.length - 1) / 2) * 0.3 })));
  const chosen = arrangement ? allNotes(arrangement) : melody;

  // ── Plugin wiring ──
  useEffect(() => {
    if (!inPlugin) return undefined;
    const offs = [
      // The session's state (null in a new instance): restore, then start sending.
      bridge.on("state", (s) => { if (s && s.v === 1) restore(s); setHydrated(true); }),
      bridge.on("transport", (t) => setHost((h) => (h && h.bpm === t.bpm && h.playing === t.playing ? h : { bpm: t.bpm, playing: !!t.playing }))),
      bridge.on("arrangerCapture", (d) => {
        if (!rec.current) return;
        rec.current.events.push(...(d?.events ?? []));
        setHeard(rec.current.events.filter((e) => e.on).length);
      }),
      bridge.on("fileOpened", ({ name, b64 }) => {
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const f = pendingOpen;
        pendingOpen = null;
        f?.(new File([bytes], name));
      }),
    ];
    bridge.ready();
    return () => offs.forEach((off) => off());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- wires once; restore uses setters only

  function restore(s) {
    if (typeof s.chords === "string") setChords(s.chords);
    if (TONICS.includes(s.tonic)) setTonic(s.tonic);
    if (s.mode === "major" || s.mode === "minor") setMode(s.mode);
    if (Number(s.bpm) > 0) setBpm(Number(s.bpm));
    if (TEXTURES[s.sectionId]) setSectionId(s.sectionId);
    setBusy(!!s.busy);
    setWithPad(s.withPad !== false);
    if (TUNINGS[s.tuning]) setTuning(s.tuning);
    // The session's tastes win: they are what this song was arranged with.
    const set = { melody: setMelodyModel, arrange: setArrangeModel, counter: setCounterModel, harmonize: setChordModel };
    for (const kind of Object.keys(set)) {
      try {
        if (s.tastes?.[kind]) { const m = parsePreferenceModel(s.tastes[kind], kind); set[kind](m); saveModel(kind, m); }
      } catch { /* a damaged taste: keep this device's */ }
    }
    if (Array.isArray(s.melody) && s.melody.length) {
      setMVersions([{ index: 0, lean: "the line kept with this session", melody: { notes: s.melody, form: "yours", roles: [], features: {}, cost: 0 } }]);
      setMPick(0); setMLearned(true);
    }
    if (s.arrangement?.result) { setAVersions([s.arrangement]); setAPick(0); setALearned(true); }
  }

  // The chosen version is what the host plays (and what the session keeps),
  // except while auditioning or recording.
  useEffect(() => {
    if (!inPlugin || !hydrated || playing || recording) return;
    if (chosen?.length) sendClip(chosen, true);
    else bridge.send("enkerliClearClip", {});
  }, [hydrated, playing, recording, melody, arrangement, withPad, frames]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the host plays, its tempo is the tempo.
  useEffect(() => {
    if (host?.playing && host.bpm > 0 && Math.round(host.bpm) !== bpm) setBpm(Math.round(host.bpm));
  }, [host]); // eslint-disable-line react-hooks/exhaustive-deps

  // Everything the session should bring back, sent after edits settle.
  useEffect(() => {
    if (!inPlugin || !hydrated) return undefined;
    const t = setTimeout(() => bridge.send("enkerliState", {
      v: 1, chords, tonic, mode, bpm, sectionId, busy, withPad, tuning,
      tastes: {
        melody: serializePreferenceModel(melodyModel), arrange: serializePreferenceModel(arrangeModel),
        counter: serializePreferenceModel(counterModel), harmonize: serializePreferenceModel(chordModel),
      },
      melody: melody ?? null,
      arrangement: aPick !== null ? aVersions[aPick] ?? null : null,
    }), 400);
    return () => clearTimeout(t);
  }, [hydrated, chords, tonic, mode, bpm, sectionId, busy, withPad, tuning, melodyModel, arrangeModel, counterModel, chordModel, melody, aPick, aVersions]);

  return (
    <div className="es-app ar-app" ref={appRef}>
      <header className="ar-head">
        <div>
          <p className="es-eyebrow">Music suite</p>
          <h2 className="ar-title">Arranger</h2>
          <p className="ar-sub">Chords, then a melody, then saxes, a barbershop quartet, a choir, or lines against it. Or a melody first, and chords suggested for it. Pick the version you like at each step: the picks teach it your taste.</p>
          {inPlugin && (
            <p className="ar-note" role="status">
              {host && host.bpm > 0 ? `Host: ${Math.round(host.bpm)} BPM, ${host.playing ? "playing" : "stopped"}. ` : host ? "No host transport here: Play uses the tempo below. " : ""}
              {chosen?.length
                ? `The chosen ${arrangement ? "arrangement" : "melody"} loops with the host's transport: ${arrangement ? arrangement.parts.map((p) => `${p.part.name} on channel ${p.part.channel + 1}`).join(", ") : "channel 1"}${withPad ? ", the chords on 16" : ""}.`
                : "Choose a melody or an arrangement and it loops with the host's transport, a MIDI channel per part."}
            </p>
          )}
        </div>
        <Cluster densityTarget={appRef} />
      </header>

      <section className="es-panel ar-step" aria-labelledby="s1">
        <h3 id="s1" className="es-eyebrow">1 · Chords</h3>
        <div className="ar-row">
          <label className="ar-field ar-grow">
            <span>Bars</span>
            <input className="es-control ar-mono" value={chords} onChange={(e) => { setChords(e.target.value); setMVersions([]); setMPick(null); setAVersions([]); setAPick(null); }} />
          </label>
          <label className="ar-field">
            <span>Key</span>
            <select className="es-control" value={tonic} onChange={(e) => setTonic(e.target.value)}>
              {TONICS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="ar-field">
            <span>Mode</span>
            <select className="es-control" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="major">major</option><option value="minor">minor</option>
            </select>
          </label>
          <button className="es-btn" onClick={newProgression}>New progression</button>
        </div>
        {parsed.error && <p className="ar-error" role="alert">{parsed.error}</p>}
        {!parsed.error && <p className="ar-note ar-mono">{frames.map((f) => f.chord.symbol).join("  ·  ")}</p>}
        {!parsed.error && tuning !== "equal" && <Readings frames={frames} tuning={tuning} />}
        <div className="ar-row">
          <FileButton label="Chords for a line (MIDI)" accept=".mid,.midi,audio/midi" patterns="*.mid;*.midi" onFile={chordsForLine} />
          <label className="ar-field"><span>Harmony</span>
            <select className="es-control" value={hStyle}
              onChange={(e) => { const st = e.target.value; setHStyle(st); if (cLine) suggestChordsFor(cLine.notes, cLine.source, cLine.key, st); }}>
              {Object.entries(HARMONY).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>
        {cVersions.length > 0 && (
          <>
            <p className="ar-note">
              Chords for {cLine.source}, in {cVersions[0].suggestion.key.tonic} {cVersions[0].suggestion.key.mode}
              {cLine.key ? "" : " (the key the line suggests)"}. Play each with the line; the one you pick becomes the bars above.
            </p>
            <ol className="ar-versions">
              {cVersions.map((v, i) => (
                <li key={i} className="ar-version">
                  <div className="ar-version-head">
                    <span className="es-num">{String.fromCharCode(65 + i)}</span>
                    <span className="ar-note">{v.lean}</span>
                    <button className="es-btn es-small" onClick={() => toggle(`c${i}`, cLine.notes, v.suggestion.frames)} aria-pressed={playing === `c${i}`}>
                      {playing === `c${i}` ? "Stop" : "Play"}
                    </button>
                    <button className="es-btn es-small" onClick={() => pickChords(i)}>These chords</button>
                  </div>
                  <p className="ar-note ar-mono">{v.suggestion.leadsheet}</p>
                  <Grid parts={melodyAsPart(cLine.notes)} frames={v.suggestion.frames} height={110}
                    label={`Chords ${String.fromCharCode(65 + i)}: ${v.suggestion.leadsheet}`} />
                  <details>
                    <summary>Why these chords</summary>
                    <ol className="ar-why">
                      {v.suggestion.trace.map((t, j) => (
                        <li key={j}>
                          <strong className="ar-mono">{t.symbol}</strong> <span className="ar-mono">{t.label}</span>
                          <span className="ar-mono ar-notes">{t.notes.length ? [...new Set(t.notes.map((n) => `${noteName(n.pitch)} ${n.role}${n.degree ? ` (${n.degree})` : ""}`))].join(" · ") : "no melody"}</span>
                          <span className="ar-note">{t.why}{t.runnerUp ? `. ${t.runnerUp.symbol} came second (by ${t.runnerUp.margin}); the difference that weighed most: ${t.runnerUp.decidedBy}.` : "."}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section className="es-panel ar-step" aria-labelledby="s2">
        <h3 id="s2" className="es-eyebrow">2 · Melody</h3>
        <div className="ar-row">
          <button className="es-btn es-primary" onClick={writeMelodies} disabled={!frames.length}>
            {mVersions.length ? "Three more" : "Write three melodies"}
          </button>
          <FileButton label="Bring your own line (MIDI)" accept=".mid,.midi,audio/midi" patterns="*.mid;*.midi" onFile={bringLine} />
          {melody && (
            <button className="es-btn" onClick={() => {
              suggestChordsFor(melody, "the chosen melody", { tonic: ASCII_TONIC(tonic), mode });
              document.getElementById("s1")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}>Suggest other chords for it</button>
          )}
          {inPlugin && (
            <button className={`es-btn${recording ? " ar-armed" : ""}`} aria-pressed={recording}
              onClick={recording ? stopRecording : startRecording}>
              {recording ? `Stop recording (${heard} note${heard === 1 ? "" : "s"})` : "Record from MIDI in"}
            </button>
          )}
          <label className="ar-check"><input type="checkbox" checked={withPad} onChange={(e) => setWithPad(e.target.checked)} /> chords under it</label>
          <label className="ar-field"><span>Tuning</span>
            <select className="es-control" value={tuning} onChange={(e) => setTuning(e.target.value)}
              title={inPlugin ? "Heard in the page's preview; the host still gets equal-tempered MIDI" : "Each chord a slice of one harmonic series"}>
              {Object.entries(TUNINGS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="ar-field ar-narrow"><span>Tempo</span>
            <input className="es-control es-num" type="number" min="40" max="260" value={bpm} onChange={(e) => setBpm(Number(e.target.value) || 120)} />
          </label>
        </div>
        {recording && (
          <p className="ar-note" role="status">
            Play a line into the plugin's MIDI input{withPad && frames.length ? ": the chords loop under you, and the pass you start in is kept" : ", with chords under it if you like: they become step 1"}.
            Stop when you're done; notes snap to sixteenths.
          </p>
        )}
        <ol className="ar-versions">
          {mVersions.map((v, i) => (
            <li key={i} className={`ar-version${mPick === i ? " ar-picked" : ""}`}>
              <div className="ar-version-head">
                <span className="es-num">{String.fromCharCode(65 + i)}</span>
                <span className="ar-note">{v.melody.form !== "yours" ? `${v.melody.form} · ${v.melody.notes.length} notes` : v.lean}</span>
                <button className="es-btn es-small" onClick={() => toggle(`m${i}`, v.melody.notes)} aria-pressed={playing === `m${i}`}>
                  {playing === `m${i}` ? "Stop" : "Play"}
                </button>
                <button className="es-btn es-small" onClick={() => pickMelody(i)} disabled={mPick === i}>
                  {mPick === i ? "Chosen" : "This one"}
                </button>
              </div>
              <Grid parts={melodyAsPart(v.melody.notes)} frames={frames} height={110}
                label={`Melody ${String.fromCharCode(65 + i)}: ${v.melody.notes.map((n) => noteName(n.pitch)).join(" ")}`} />
            </li>
          ))}
        </ol>
      </section>

      <section className="es-panel ar-step" aria-labelledby="s3">
        <h3 id="s3" className="es-eyebrow">3 · Arrange</h3>
        <div className="ar-row">
          <label className="ar-field">
            <span>With the melody</span>
            <select className="es-control" value={sectionId}
              onChange={(e) => { const id = e.target.value; setSectionId(id); if (melody) voice(melody, seed, id); }}>
              <optgroup label="Voice it for a section">
                {["sax-soli", "barbershop", "satb"].map((id) => <option key={id} value={id}>{TEXTURES[id].label}</option>)}
              </optgroup>
              <optgroup label="Write lines against it">
                {["counter-below", "counter-above", "counter-two"].map((id) => <option key={id} value={id}>{TEXTURES[id].label}</option>)}
              </optgroup>
            </select>
          </label>
          {texture.lines && (
            <label className="ar-check"><input type="checkbox" checked={busy}
              onChange={(e) => { setBusy(e.target.checked); if (melody) voice(melody, seed, sectionId, e.target.checked); }} /> busier (eighths)</label>
          )}
          {melody && <button className="es-btn" onClick={() => { const s = seed + 1; setSeed(s); voice(melody, s); }}>{aVersions.length ? "Three more versions" : "Three versions"}</button>}
          <Legend names={texture.names} />
        </div>
        <p className="ar-note">{texture.note}</p>
        {!melody && <p className="ar-note">Choose a melody first.</p>}
        {melody && aVersions[0]?.result.trace.header.options.leadShift
          ? <p className="ar-note">The melody moved {Math.abs(aVersions[0].result.trace.header.options.leadShift) / 12} octave{Math.abs(aVersions[0].result.trace.header.options.leadShift) === 12 ? "" : "s"} {aVersions[0].result.trace.header.options.leadShift < 0 ? "down" : "up"} to sit in the lead's range.</p>
          : null}
        {melody && (
          <>
            <ol className="ar-versions">
              {aVersions.map((v, i) => (
                <li key={i} className={`ar-version${aPick === i ? " ar-picked" : ""}`}>
                  <div className="ar-version-head">
                    <span className="es-num">{i + 1}</span>
                    <span className="ar-note">{Object.entries(v.result.trace.summary.techniques).map(([k, n]) => `${k} ${n}`).join(", ")}</span>
                    <button className="es-btn es-small" onClick={() => toggle(`a${i}`, allNotes(v.result))} aria-pressed={playing === `a${i}`}>
                      {playing === `a${i}` ? "Stop" : "Play"}
                    </button>
                    <button className="es-btn es-small" onClick={() => pickArrangement(i)} disabled={aPick === i}>
                      {aPick === i ? "Chosen" : "This one"}
                    </button>
                  </div>
                  <Grid parts={partsOf(v.result)} frames={frames} height={200} label={`Voicing ${i + 1}`}
                    highlight={aPick === i ? note : null} onPick={aPick === i ? setNote : undefined} />
                </li>
              ))}
            </ol>
            {arrangement && (
              <details className="ar-why" open>
                <summary>{texture.lines ? "Why each note of the lines is where it is" : "Why each chord sounds the way it does"}</summary>
                <p className="ar-note">Click a note in the chosen version to jump to it.</p>
                <ol className="ar-trace">
                  {trace.map((t) => (
                    <li key={t.index} className={current === t ? "ar-current" : ""} onClick={() => setNote(t.tick)}>
                      <span className="ar-mono">{t.chord} · {t.lead >= 0 ? noteName(t.lead) : "rest"}</span>
                      <strong>{t.technique}</strong>
                      <span className="ar-mono">{t.notes.map((n) => (n === null ? "rest" : noteName(n))).join(" ")}</span>
                      <span>{t.why}{t.runnerUp ? `; chosen over ${t.runnerUp.technique} because it ${t.runnerUp.decidedBy}` : ""}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
      </section>

      <section className="es-panel ar-step" aria-labelledby="s4">
        <h3 id="s4" className="es-eyebrow">4 · Take it with you</h3>
        <div className="ar-row">
          <button className="es-btn" disabled={!melody}
            onClick={() => save("line.mid", createSMF(melody, { ticksPerBeat: TPB, bpm, trackName: "Melody", markers: frames.map((f) => ({ tick: f.start, text: f.chord.symbol })) }), "audio/midi")}>
            Melody (MIDI)
          </button>
          <button className="es-btn" disabled={!arrangement}
            onClick={() => save(texture.file, (texture.lines ? counterpointSmf : arrangementSmf)(arrangement, frames, { ticksPerBeat: TPB, bpm }), "audio/midi")}>
            {texture.lines ? "Lines" : "Section"} (MIDI, a track per part)
          </button>
        </div>
        <h4 className="es-eyebrow">Your taste</h4>
        <p className="ar-note">
          Chords: {chordModel.choices} lesson{chordModel.choices === 1 ? "" : "s"} · Melody: {melodyModel.choices} lesson{melodyModel.choices === 1 ? "" : "s"} · Voicing: {arrangeModel.choices} lesson{arrangeModel.choices === 1 ? "" : "s"}
          {" "}· Counterpoint: {counterModel.choices} lesson{counterModel.choices === 1 ? "" : "s"}.
          Kept on this device. The files work with <code>msuite chords</code>, <code>msuite melody</code>, <code>msuite arrange</code> and <code>msuite counter</code> (<code>--model</code>).
        </p>
        <div className="ar-row">
          <button className="es-btn" onClick={() => save("chord-taste.json", serializePreferenceModel(chordModel), "application/json")}>Export chord taste</button>
          <button className="es-btn" onClick={() => save("melody-taste.json", serializePreferenceModel(melodyModel), "application/json")}>Export melody taste</button>
          <button className="es-btn" onClick={() => save("arrange-taste.json", serializePreferenceModel(arrangeModel), "application/json")}>Export voicing taste</button>
          <button className="es-btn" onClick={() => save("counter-taste.json", serializePreferenceModel(counterModel), "application/json")}>Export counterpoint taste</button>
          <FileButton label="Import a taste" accept=".json,application/json" patterns="*.json" onFile={async (f) => {
            let k;
            try { k = JSON.parse(await f.text()).kind; } catch { setMessage(`${f.name} isn't a taste file (not JSON).`); return; }
            importTaste(KINDS.includes(k) ? k : "melody", f);
          }} />
          <FileButton label="Learn from a tune (MIDI with its chords)" accept=".mid,.midi,audio/midi" patterns="*.mid;*.midi" onFile={learnFromTune} />
          <button className={`es-btn${armedReset ? " ar-armed" : ""}`} onClick={resetTastes}>
            {armedReset ? "Tap again to reset all four tastes" : "Reset tastes"}
          </button>
        </div>
        {message && <p className="ar-note" role="status">{message}</p>}
      </section>
    </div>
  );
}

const PC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const signed = (c) => `${c >= 0 ? "+" : "\u2212"}${Math.abs(c).toFixed(0)}`;
/**
 * Each chord as the preview tunes it: its root's offset from equal temperament (the pitch level, which drifts
 * freely), and, on hover, every note's offset and harmonic of the chord's fundamental.
 */
function Readings({ frames, tuning }) {
  const { readings } = tuned([], frames, tuning);
  if (!readings.length) return null;
  return (
    <p className="ar-note ar-mono" title="Cents from equal temperament: each chord read as harmonics of one fundamental, its common tones kept from the chord before">
      {readings.map((r, i) => (
        <span key={i} title={`over ${PC_NAMES[r.fundamentalPc]}: ${r.pcs.map((pc) => `${PC_NAMES[pc]} ${signed(r.offsets[pc])} (${r.harmonics[pc]})`).join(", ")}`}>
          {i ? "  \u00b7  " : ""}{frames[i].chord.symbol} {signed(r.offsets[r.rootPc])}
        </span>
      ))}
    </p>
  );
}
