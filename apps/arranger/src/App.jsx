/**
 * Consort (formerly the Arranger): chords, then a melody, then a sax soli, a barbershop quartet or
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
import { createMultiTrackSMF, readSmfNotes, writeSvp } from "@enkerli/midi";
import {
  framesFromLeadsheet, arrangeVersions, learnFromChoice, defaultWeights, monophonic, lineAndChords,
  createPreferenceModel, parsePreferenceModel, serializePreferenceModel, effectiveWeights, SECTIONS, sectionStyle,
  counterVersions, learnCounterChoice, defaultCounterWeights,
  perform, controlEvents, setupMessages, assignMpeChannels, leadIndex, labelLine, applyRoles, adaptiveTuning,
  shapeOf, shapeWords, shapeWeights, shapeCandidateOptions, shapeTies, spiceWeights, spiceCandidateOptions, colourFrames,
  voiceLeading, voiceLeadingSummary, voiceLeadingSummaryWords, changeWords, applyEdits, sanitizeEdits, spellOver, lineDirection,
} from "@enkerli/arrange";
import { melodyVersions, learnMelodyChoice, learnFromExample, defaultMelodyWeights } from "@enkerli/melody";
import { chordVersions, learnChordChoice, defaultHarmonyWeights, tonicPc } from "@enkerli/harmonize";
import ChordEditor, { barOf } from "./ChordEditor.jsx";
import Grid, { Legend, noteName } from "./Grid.jsx";
import { play, padNotes, tuned, adaptiveOf, noteCents, soundCents, TUNINGS } from "./audio.js";
import { midiSchedule, midiOutputs, playMidi, hasWebMidi } from "./midiout.js";
import { createBridge } from "./bridge.js";
import { playhead, follow, fromTick, pluginTick } from "./playhead.js";
import { makeZip } from "./zip.js";
import { svpTracks, SYNTHV_VOICES } from "./synthv.js";
import { svpLines, svpLine, singerMap, isSvpName } from "./svp-import.js";
import { ABC_ACCEPT, ABC_PATTERNS, isAbcName, addAbcFile, searchAbc, abcTuneLine, readAbcSheet, randomTune } from "./abc.js";
import {
  readSheet, framesFor, exactFrames, clipBars, tonicPcOf, arrangementScore, leadsheetScore,
  MUSICXML_ACCEPT, MUSICXML_PATTERNS, isMusicXmlName,
} from "./musicxml.js";
import {
  DEFAULT_SETTINGS, sanitizeSettings, sectionFor, withEmphasis, candidateOptions,
  loadSetups, saveSetups, mergeSetups, stampOf, fileName, snapTick, heardNotes, plainHarmony,
} from "./settings.js";
import { MelodySettings, ArrangeSettings, ShapeControls, SpiceControls, ChordColours, RoleSettings, Setups, PlayedSwitch, ExpressionSettings } from "./SettingsPanel.jsx";

// One page, two homes. In a browser it plays through Web Audio and downloads
// files. Inside the Consort plugin (plugins/consort-dpf) the same page plays
// through the host instead: the chosen version loops with the DAW's
// transport, a MIDI channel per part, and auditions play with the host (on
// the plugin's own clock while it's stopped, unless they wait for its Play);
// files go through native dialogs; a line
// (and chords) can be recorded from the plugin's MIDI input; and the whole
// state is kept in the DAW session.
const bridge = createBridge();
const inPlugin = bridge.inPlugin; // JUCE or DPF shell: the page needn't know which
const PAD_CHANNEL = 15; // 0-based: the chords under it go out on MIDI channel 16
let pendingOpen = null; // the handler waiting for a native file dialog's answer
// A line from a file: MIDI, or a SynthV project (a take converted from a recording, docs/CONSORT_SVP.md).
const LINE_ACCEPT = ".mid,.midi,.svp,audio/midi", LINE_PATTERNS = "*.mid;*.midi;*.svp";

const TPB = 480;
const TONICS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const ASCII_TONIC = (t) => t.replace("♭", "b");
/** How many tunes the ABC list shows at once. */
const ABC_SHOWN = 60;
// The storage keys keep the Arranger's names, so tastes taught before the rename stay.
const STORE = { melody: "arranger.melody-taste", arrange: "arranger.arrange-taste", counter: "arranger.counter-taste", harmonize: "arranger.chord-taste" };
const KINDS = Object.keys(STORE);
// Chords for a melody, in two styles (docs/HARMONIZE.md).
const HARMONY = {
  contemporary: "contemporary: colour chords, Lydian, roots moving freely",
  functional: "functional: the corpus's chords and moves",
};
// What step 3 can do with the melody: voice it for a section, or write lines against it.
// `file`: what a saved file calls it.
const TEXTURES = {
  "sax-soli": { label: "Five saxes", file: "Five saxes", names: SECTIONS["sax-soli"].map((p) => p.name),
    note: "The melody on top, in the first alto." },
  barbershop: { label: "Barbershop quartet", file: "Barbershop quartet", names: SECTIONS.barbershop.map((p) => p.name),
    note: "The melody in the lead, under the tenor; the baritone fills in above or below it, the bass on roots and fifths." },
  satb: { label: "Choir (SATB)", file: "Choir SATB", names: SECTIONS.satb.map((p) => p.name),
    note: "The melody in the soprano; chorale voice leading: complete chords, leading tones up, sevenths down, no parallel fifths or octaves, voices held under passing notes." },
  "counter-below": { label: "A countermelody below", file: "Countermelody below", lines: [{ position: "below" }], names: ["Melody", "Counterline"],
    note: "A second line under the melody with its own rhythm: it tends to move while the melody holds." },
  "counter-above": { label: "A descant above", file: "Descant", lines: [{ position: "above" }], names: ["Melody", "Counterline"],
    note: "A second line over the melody, with its own rhythm." },
  "counter-two": { label: "Two countermelodies", file: "Two countermelodies", lines: [{ position: "above" }, { position: "below" }],
    names: ["Melody", "Counterline 1", "Counterline 2"],
    note: "A descant and a lower line, each written against the melody and the other." },
  "counter-custom": { label: "Lines you set up", file: "Counterlines", custom: true,
    note: "One to three lines, each above or below the melody, as set in Line settings." },
};
const SAX_COUNT = ["", "One sax", "Two saxes", "Three saxes", "Four saxes", "Five saxes"];
const LETTER = (i) => String.fromCharCode(65 + i);

/** A stamp for a new batch: the minute it was made, with a letter if an earlier batch had that minute. */
function nextStamp(prev) {
  const s = stampOf();
  if (!prev?.startsWith(s)) return s;
  const tail = prev.slice(s.length);
  return s + String.fromCharCode(tail ? tail.charCodeAt(0) + 1 : 98);
}

// Settings and the wait-for-the-host preference, kept on this device too.
const SETTINGS = "consort.settings", WAIT = "consort.wait-for-host";
function loadSettings() {
  try { return sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS) ?? "null")); } catch { return sanitizeSettings(null); }
}
function loadWait() {
  try { return localStorage.getItem(WAIT) === "1"; } catch { return false; }
}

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
function FileButton({ label, accept, patterns, onFile, multiple = false }) {
  if (!inPlugin) {
    return (
      <label className="es-btn ar-file">{label}
        <input type="file" accept={accept} multiple={multiple} onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          for (const f of multiple ? files : files.slice(0, 1)) onFile(f);
        }} />
      </label>
    );
  }
  return <button className="es-btn" onClick={() => { pendingOpen = onFile; bridge.openFile(patterns); }}>{label}</button>;
}

/** Notes in ticks (channels 0-15) as a host clip: beats, channels 1-16. Whole bars,
 *  so a clip locked to the host's beats starts on its bar lines; a pickup
 *  (`lead`: ticks of rest before it) ends where the host's bar does. */
function toClip(notes, frames, { barTicks = 4 * TPB, lead = 0 } = {}) {
  const end = lead + Math.max(frames[frames.length - 1]?.end ?? 0, ...notes.map((n) => n.startTick + n.durationTicks));
  const bars = Math.max(1, Math.ceil(end / barTicks - 1e-9));
  return {
    lengthBeats: (bars * barTicks) / TPB,
    notes: notes.map((n) => ({
      startBeat: (n.startTick + lead) / TPB, lengthBeats: Math.max(1 / 32, n.durationTicks / TPB),
      pitch: n.pitch, velocity: Math.round(n.velocity ?? 96), channel: (n.channel ?? 0) + 1,
    })),
  };
}

/** A Web MIDI schedule ({ tick, bytes }) heard from `from` on: later events move back; earlier
 *  controllers and setup come at once (the synth's state there); earlier notes are skipped. */
function scheduleFrom(schedule, from) {
  if (!(from > 0)) return schedule;
  const out = [];
  for (const e of schedule) {
    if (e.tick >= from) out.push({ ...e, tick: e.tick - from });
    else if ((e.bytes[0] & 0xf0) !== 0x90 && (e.bytes[0] & 0xf0) !== 0x80) out.push({ ...e, tick: 0 });
  }
  return out;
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
  // In a browser: a Web MIDI output the previews go to instead of the page's sound ("" = the page).
  const [midiOut, setMidiOut] = useState("");
  const [outs, setOuts] = useState([]);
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
  // The version the session says was auditioning, shown as playing once the
  // plugin confirms its audition is still on (the window was closed and opened).
  const [resumeId, setResumeId] = useState(null);
  // Settings, setups, and when each batch of versions was made (for file names).
  const [settings, setSettings] = useState(loadSettings);
  const [setups, setSetups] = useState(loadSetups);
  const [waitForHost, setWaitForHost] = useState(loadWait);
  const [stamps, setStamps] = useState({ c: null, m: null, a: null });
  // A lead sheet opened from MusicXML: its chords where the file puts them, its metre and pickup (musicxml.js).
  const [sheet, setSheet] = useState(null);
  /** Whether the melody being voiced came from an ABC tune ("auto" harmony is then plain, docs/ARRANGING_SPEC.md §3.4).
   *  The ref is for a voicing that runs before the state catches up. */
  const [fromAbc, setFromAbc] = useState(false);
  const fromAbcNow = useRef(false);
  fromAbcNow.current = fromAbc;
  const markAbc = (v) => { fromAbcNow.current = v; setFromAbc(v); };
  const [dragging, setDragging] = useState(false);
  // A SynthV project with more than one track of notes, waiting for one to be picked: { name, project, tracks, then }.
  const [svpChoice, setSvpChoice] = useState(null);
  // ABC tune books opened in step 1: the tunes, the search, the one picked.
  const [abcBook, setAbcBook] = useState([]);
  const [abcQuery, setAbcQuery] = useState("");
  const [abcPick, setAbcPick] = useState(null);
  const abcMatches = useMemo(() => searchAbc(abcBook, abcQuery), [abcBook, abcQuery]);
  // The tunes shown: the first ones that match, with the one picked kept in sight at the top.
  const abcShown = useMemo(() => {
    const first = abcMatches.slice(0, ABC_SHOWN);
    const picked = abcPick && !first.some((t) => t.id === abcPick) && abcMatches.find((t) => t.id === abcPick);
    return picked ? [picked, ...first.slice(0, ABC_SHOWN - 1)] : first;
  }, [abcMatches, abcPick]);
  // The tune picked (at random, say) scrolled into view in the list, when it is shown.
  useEffect(() => {
    if (abcPick) document.querySelector('.ar-abc-tune[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [abcPick]);
  const edit = (fn) => setSettings((s) => { const n = structuredClone(s); fn(n); return sanitizeSettings(n); });
  const restamp = (k) => setStamps((st) => ({ ...st, [k]: nextStamp(st[k]) }));

  const framesOf = (text, sh = sheet, t = tonic, m = mode) => framesFor(text, { sheet: sh, ticksPerBeat: TPB, tonic: ASCII_TONIC(t), mode: m });
  // The chord colours (packages/arrange/src/colours.ts) apply on top of the bars as typed, fitting the chosen
  // melody where there is one; `edits` says what they changed.
  const pickedLine = mPick !== null ? mVersions[mPick]?.melody.notes ?? null : null;
  const parsed = useMemo(() => {
    try {
      const base = framesOf(chords);
      const { frames: coloured, edits, notes } = colourFrames(base, settings.chordColours, {
        tonicPc: tonicPc(ASCII_TONIC(tonic)), mode, ticksPerBeat: TPB, ...(pickedLine && { melody: pickedLine }),
      });
      return { frames: coloured, edits, notes };
    } catch (e) { return { error: String(e.message ?? e) }; }
  }, [chords, tonic, mode, sheet, settings.chordColours, pickedLine]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = parsed.frames ?? [];
  /** The chords are the sheet's own, where its file puts them (step 1's text not edited). */
  const exact = !!sheet && chords === sheet.bars;
  const bars = clipBars(sheet, TPB);

  const melody = mPick !== null ? mVersions[mPick]?.melody.notes : null;
  /** The versions as heard: each part in its role (packages/arrange/src/roles/, docs/ROLES.md). aVersions stays as voiced, for learning and the session. */
  const roleMap = TEXTURES[sectionId]?.lines || TEXTURES[sectionId]?.custom ? null : settings.roles[sectionId] ?? null;
  const roled = useMemo(() => (roleMap
    ? aVersions.map((v) => ({ ...v, result: applyRoles(v.result, roleMap, {
      frames, ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB,
      key: { tonicPc: Math.max(0, TONICS.indexOf(tonic)), mode: settings.roleScale === "key" ? mode : settings.roleScale },
    }) }))
    : aVersions), [aVersions, roleMap, frames, bars.barTicks, tonic, mode, settings.roleScale]);
  /** Then each version's own edits by chord (ChordEditor, packages/arrange/src/edits.ts): heard, shown, saved and exported. */
  const shown = useMemo(() => roled.map((v) => (v.edits?.length ? { ...v, result: applyEdits(v.result, v.edits) } : v)), [roled]);
  /** The version being edited and the chord it is edited at. */
  const [editing, setEditing] = useState(null);
  const [editFrame, setEditFrame] = useState(0);
  /** A chord picked on a version's grid, not yet open: a second click, Enter or Edit opens it. */
  const [chordSel, setChordSel] = useState(null);
  const openEdit = (i, k) => { setEditing(i); setEditFrame(Math.max(0, k)); setChordSel(null); };
  const setEdits = (i, edits) => setAVersions((vs) => vs.map((v, k) => (k === i ? { ...v, edits } : v)));
  /** The key notes are spelled in (spellOver: the key's letters, chord tones by the chord). */
  const spellKey = useMemo(() => ({ tonicPc: Math.max(0, TONICS.indexOf(tonic)), mode }), [tonic, mode]);
  const chordAt = (tick) => frames.find((f) => tick >= f.start && tick < f.end)?.chord;
  const frameAt = (tick) => Math.max(0, frames.findIndex((f) => tick >= f.start && tick < f.end));
  const arrangement = aPick !== null ? shown[aPick]?.result : null;

  const pad = (fr = frames) => (withPad ? padNotes(fr).map((n) => ({ ...n, channel: PAD_CHANNEL })) : []);

  /**
   * Notes as they are heard (docs/CONSORT_EXPRESSION.md): a part per channel (the one marked
   * lead, else the first, carries the melody), played by the engine's perform with the
   * expression settings; "As written", the notes themselves. MPE (to the host, or out of the page
   * by Web MIDI) gives each note a channel of its own either way.
   */
  function playedOf(notes, toMidi = inPlugin) {
    const p = settings.perform;
    const mpe = toMidi && p.output === "mpe";
    const adaptive = adaptiveOf(tuning);
    const groups = new Map();
    for (const n of notes) {
      const ch = n.channel ?? 0;
      if (!groups.has(ch)) groups.set(ch, []);
      groups.get(ch).push(n);
    }
    const chans = [...groups.keys()].sort((a, b) => a - b);
    const leadCh = chans.find((c) => groups.get(c).some((n) => n.lead)) ?? chans[0];
    // A converted take's melody (svp-import.js): the singer's tuning and sung places, on the lead's notes.
    const sm = singerMap(notes.some((n) => n.detune !== undefined || n.sung) ? notes : melody);
    const singer = (n) => {
      const x = sm.get(n.startTick);
      if (!x) return n;
      return { ...n, ...(p.singerTuning && x.detune && { cents: x.detune }), ...(p.asSung && x.sung && { sung: x.sung }) };
    };
    const parts = chans.map((c) => ({ notes: c === leadCh && sm.size ? groups.get(c).map(singer) : groups.get(c), lead: c === leadCh, channel: c }));
    if (!p.on) {
      // As written, the page's own sound keeps the singer's tuning and adaptive tuning (as each
      // note's cents); MIDI out has no bends without Played. A singer's note keeps its own cents.
      if (toMidi) return mpe ? assignMpeChannels(notes.map((n) => ({ ...n, channel: n.channel ?? 0 }))) : notes;
      const lines = parts.map((x) => [...x.notes].sort((a, b) => a.startTick - b.startTick));
      const t = adaptive && lines.length
        ? adaptiveTuning(lines, Math.max(0, chans.indexOf(leadCh)), { ...adaptive, ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB, bpm })
        : null;
      if (!t && !(sm.size && p.singerTuning)) return notes;
      return lines.flatMap((l, pi) => l.map((n, i) => {
        const { sung: _, ...m } = n;
        if (m.cents) return { ...m, singer: true };
        return t ? { ...m, cents: t.cents[pi][i] } : m;
      }));
    }
    const played = perform(parts, {
      ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB, barStart: sheet?.pickup ?? 0, bpm, seed: p.take,
      swing: p.swing, lilt: p.lilt, drift: p.drift, accents: p.accents, jazzAccents: p.jazzAccents, blend: p.blend,
      timing: p.timing, dynamics: p.dynamics, vibrato: p.vibrato, tremolo: p.tremolo, scoop: p.scoop,
      output: mpe ? "mpe" : "section", tuning: adaptive, asSung: p.asSung,
    });
    return played.map((n) => ({ ...n, pan: groups.get(chans[n.part])[0].pan ?? 0 }));
  }

  /** Notes as MIDI sends them: played (with the pad on 16), their controllers, and what the synth
   *  must be told first (MPE or not, the bend range). The plugin's clip and the page's Web MIDI out both. */
  function midiOf(notes, fr = frames) {
    const p = settings.perform;
    const output = p.output === "mpe" ? "mpe" : "section";
    const played = notes.length ? playedOf(notes, true) : [];
    const all = [...played, ...pad(fr)];
    const range = p.bendRange || undefined;
    const events = p.on && played.length ? controlEvents(played, { output, ...(range && { bendRange: range }) }) : [];
    const setup = setupMessages(output, [...new Set(played.map((n) => n.channel ?? 0))], range);
    return { all, events, setup };
  }

  /** Plugin: hand notes to the host, as they are heard. `keep` marks the chosen version, which the session remembers. */
  function sendClip(notes, keep, fr = frames) {
    const { all, events, setup } = midiOf(heardNotes(notes, partStates), fr);
    if (!all.length) { bridge.send("enkerliClearClip", {}); return; }
    const clip = toClip(all, fr, bars);
    clipLength.current = clip.lengthBeats;
    bridge.send("enkerliSetClip", {
      ...clip, loop: true, keep,
      events: events.map((e) => [e.tick / TPB, ...e.bytes]),
      setup,
    });
  }

  const stop = () => {
    if (inPlugin) { bridge.send("consortAudition", { on: false }); setPlaying(null); return; } // the chosen version comes back (effect below)
    player.current?.stop(); player.current = null; setPlaying(null);
  };
  /** What is playing, so a change to how it's played can be heard at once. */
  const nowPlaying = useRef(null);
  /** The playhead's clock: the plugin's last transport ({ beat, at, bpm }), the clip's length in
   *  beats, and the page's own preview ({ startedAt, from }, ms and ticks). */
  const transportAt = useRef({ beat: -1, at: 0, bpm: 120 });
  const clipLength = useRef(0);
  const previewClock = useRef({ startedAt: 0, from: 0 });
  const lastSeek = useRef(0);
  /** Play notes over chords: the current ones, or a suggestion's (fr), from the cue (`from`, ticks). */
  const start = (id, notes, fr = frames, from = playhead.get().cue) => {
    stop();
    nowPlaying.current = { id, notes, fr };
    if (inPlugin) {
      // Audition through the host: locked to its beats while it plays (and
      // from whenever it starts); while it's stopped, on the plugin's own
      // clock at the page's tempo, or silent until its Play (waitForHost).
      // The seek starts its own clock at the cue (the host's position rules while it plays).
      sendClip(notes, false, fr);
      bridge.send("consortAudition", { on: true, bpm });
      bridge.send("consortSeek", { beat: (from + (bars.lead ?? 0)) / TPB });
      transportAt.current = { beat: (from + (bars.lead ?? 0)) / TPB, at: performance.now(), bpm };
      setPlaying(id);
      return;
    }
    // A MIDI output chosen: the notes go there (as the plugin would send them), not to the page's sound.
    let h;
    const notesHeard = heardNotes(notes, partStates);
    if (midiOut) {
      const m = midiOf(notesHeard, fr);
      h = playMidi(midiOut, scheduleFrom(midiSchedule(m.all, m), from), { bpm, ticksPerBeat: TPB });
    } else {
      const heard = [...playedOf(notesHeard), ...(withPad ? padNotes(fr) : [])];
      // A singer's notes keep their own tuning (in their bend when played, else their cents), not the chords' tuning.
      h = play(fromTick(soundCents(heard, tuned(heard, fr, tuning).notes), from), { bpm, ticksPerBeat: TPB });
    }
    if (!h) { setMessage("That MIDI output is gone: choose another, or this page's sound."); setMidiOut(""); return; }
    player.current = h;
    previewClock.current = { startedAt: performance.now() + 80, from }; // play() and playMidi() start 80 ms ahead
    setPlaying(id);
    h.done.then(() => { if (player.current === h) { player.current = null; setPlaying(null); } });
  };
  const toggle = (id, notes, fr = frames) => (playing === id ? stop() : start(id, notes, fr));

  /** The playhead follows what plays: the plugin's transport, or the page's own preview. */
  useEffect(() => {
    if (!playing) { follow(null); return undefined; }
    follow({
      id: playing,
      tick: () => {
        const now = performance.now();
        if (inPlugin) {
          const t = pluginTick(transportAt.current, now, clipLength.current, TPB);
          return t === null ? null : Math.max(0, t - (bars.lead ?? 0));
        }
        const c = previewClock.current;
        return c.from + Math.max(0, now - c.startedAt) / 60000 * bpm * TPB;
      },
    });
    return () => follow(null);
  }, [playing, bpm]); // eslint-disable-line react-hooks/exhaustive-deps -- the clock reads refs

  /** Scrubbing (a grid's chord row): the cue moves; what plays jumps there, a few times a second while dragging. */
  function seek(tick, final) {
    playhead.set({ cue: tick });
    const c = nowPlaying.current;
    if (!playing || !c || c.id !== playing) return;
    const now = performance.now();
    if (!final && now - lastSeek.current < 120) return;
    lastSeek.current = now;
    if (inPlugin) {
      if (host?.audition === "host") {
        if (final) setMessage("While the host plays, its playhead decides where Consort is: move the host's.");
        return;
      }
      const beat = (tick + (bars.lead ?? 0)) / TPB;
      bridge.send("consortSeek", { beat });
      transportAt.current = { beat, at: now, bpm: transportAt.current.bpm || bpm };
    } else start(c.id, c.notes, c.fr, tick);
  }

  function newProgression() {
    const s = progSeed + 1;
    setProgSeed(s);
    const labels = generateLabels(table[mode], mode, { length: 8, seed: s, method: "markov-cadence", variety: "faithful" });
    const key = { tonic: ASCII_TONIC(tonic), mode };
    const symbols = labels.map((l) => realizeLabel(l, key)?.symbol ?? l);
    // Prefer chord symbols; fall back to the Roman labels if the symbols don't parse.
    let text = symbols.join(" | ");
    try { framesFromLeadsheet(text, { tonic: key.tonic, mode }); } catch { text = labels.join(" | "); }
    setChords(text); setSheet(null);
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null);
  }

  function writeMelodies() {
    if (!frames.length) return;
    markAbc(false);
    const s = seed + 1;
    setSeed(s);
    const m = settings.melody;
    const vs = melodyVersions(frames, {
      count: settings.versions, seed: s, ticksPerBeat: TPB, weights: effectiveWeights(melodyModel, defaultMelodyWeights()),
      density: m.density, chromatic: m.chromatic, range: [m.low, m.high], rhythm: m.rhythm, ...(m.form !== "auto" && { form: m.form }),
    });
    setMVersions(vs); setMPick(null); setMLearned(false); setAVersions([]); setAPick(null); restamp("m");
    setMessage("");
  }

  /** The lines a counterpoint texture writes (null for a section). */
  const linesOf = (id, st = settings) => (TEXTURES[id].custom ? st.counter.lines : TEXTURES[id].lines ?? null);
  const texture = TEXTURES[sectionId];
  const lines = linesOf(sectionId);
  const section = lines ? null : sectionFor(sectionId, settings);
  const partNames = lines
    ? ["Melody", ...lines.map((_, i) => (lines.length > 1 ? `Counterline ${i + 1}` : "Counterline"))]
    : section.map((p) => p.name);
  /** What a file calls this texture: "Four saxes" when one sits out. */
  /** Each part's mute or solo in this texture (by part name): what is heard, never what is written. */
  const partStates = settings.mutes[sectionId] ?? {};
  const mutesKey = JSON.stringify(partStates);
  const setPartState = (name, st) => edit((s) => {
    const m = { ...(s.mutes[sectionId] ?? {}) };
    if (m[name] === st) delete m[name]; else m[name] = st;
    s.mutes[sectionId] = m;
  });
  const textureFile = sectionId === "sax-soli" ? SAX_COUNT[section.length] : texture.file;

  function voice(notes, s = seed, id = sectionId, eighths = busy, fr = frames, st = settings) {
    const ln = linesOf(id, st);
    let vs;
    try {
      if (ln) {
        vs = counterVersions(notes, fr, {
          count: st.versions, seed: s, ticksPerBeat: TPB, lines: ln, grid: eighths === "triplets" ? 1 / 3 : eighths ? 0.5 : 1, beam: st.counter.beam,
          weights: effectiveWeights(counterModel, defaultCounterWeights()),
        });
      } else {
        const parts = sectionFor(id, st);
        const style = sectionStyle(parts);
        vs = arrangeVersions(notes, fr, {
          count: st.versions, seed: s, ticksPerBeat: TPB, section: parts,
          weights: spiceWeights(shapeWeights(withEmphasis(effectiveWeights(arrangeModel, defaultWeights()), st.voicing), st.shape), style === "soli" ? st.spices : []),
          candidates: {
            style, ...candidateOptions(st.voicing, style, fromAbcNow.current), ...shapeCandidateOptions(st.shape),
            ...(style === "soli" ? spiceCandidateOptions(st.spices) : {}),
          },
          tie: shapeTies(st.shape),
          fitLead: st.voicing.fitLead, anticipation: st.voicing.anticipation,
        });
      }
    } catch (e) {
      setAVersions([]); setAPick(null);
      setMessage(`No versions with these settings (${e.message ?? e}). Allow more voicings or wider ranges, or go back to the default settings.`);
      return;
    }
    setAVersions(vs); setAPick(null); setALearned(false); setNote(null); setEditing(null); setChordSel(null); restamp("a");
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
      if (lines) {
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
  function suggestChordsFor(notes, source, key, style = hStyle, abc = false) {
    if (!notes?.length) return;
    const s = seed + 1;
    setSeed(s);
    const vs = chordVersions(notes, {
      table, style, count: settings.versions, seed: s, ticksPerBeat: TPB, beatsPerBar: 4, ...(key && { key }),
      weights: effectiveWeights(chordModel, defaultHarmonyWeights(style)),
    });
    setCLine({ notes, source, key, ...(abc && { abc: true }) }); setCVersions(vs); setCLearned(false); restamp("c");
    setMessage("");
  }

  async function chordsForLine(file) {
    if (isSvpName(file.name)) { openSvp(file, "chords"); return; }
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
    setChords(v.suggestion.leadsheet); setSheet(null);
    setTonic(TONICS[tonicPc(key.tonic)]); setMode(key.mode);
    setAVersions([]); setAPick(null);
    takeLine(cLine.notes, cLine.source, v.suggestion.frames, !!cLine.abc);
    setCVersions([]);
    setMessage(`The chords of version ${String.fromCharCode(65 + i)} are now step 1, with ${cLine.source} as the melody.`);
  }

  async function bringLine(file) {
    if (isSvpName(file.name)) { openSvp(file, "line"); return; }
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = monophonic(smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) })));
    if (!notes.length) { setMessage(`${file.name} has no notes.`); return; }
    takeLine(notes, `your line (${file.name})`);
    setMessage(`Using the top line of ${file.name}.`);
  }

  // ── A SynthV project: a track's notes, put on a beat (docs/CONSORT_SVP.md) ──
  async function openSvp(file, then) {
    let read;
    try { read = svpLines(new Uint8Array(await file.arrayBuffer())); }
    catch (e) { setMessage(`${file.name}: couldn't read it as a SynthV project (${e.message ?? e}).`); return; }
    const name = file.name.replace(/\.svp$/i, "");
    if (!read.tracks.length) { setMessage(`${file.name} has no notes in any track.`); return; }
    const choice = { name, project: read.project, tracks: read.tracks, then };
    if (read.tracks.length === 1) svpTrack(choice, read.tracks[0].index);
    else { setSvpChoice(choice); setMessage(`${file.name} has ${read.tracks.length} tracks with notes: pick one under step 2's buttons.`); }
  }

  function svpTrack(choice, index) {
    setSvpChoice(null);
    const line = svpLine(choice.project, index, { grid: settings.melody.recordGrid, beatsPerBar: bars.barTicks / TPB, ticksPerBeat: TPB });
    if (!line) return;
    const tempo = Math.min(260, Math.max(40, Math.round(line.fit.bpm)));
    setBpm(tempo);
    const source = `${line.name} (${choice.name}.svp)`;
    const warn = choice.project.warnings.length ? ` The reader says: ${choice.project.warnings.join("; ")}.` : "";
    if (choice.then === "chords") {
      suggestChordsFor(line.notes, source);
      setMessage(`Chords for ${source}: ${line.notes.length} notes, ${line.report}. The tempo is now ${tempo}.${warn}`);
      return;
    }
    takeLine(line.notes, `your line: ${source}`);
    setMessage(`Using ${source}: ${line.notes.length} notes, ${line.report}. The tempo is now ${tempo}.${warn}`);
  }

  /** New bars typed in step 1: the versions made over the old ones go, except a sheet's own melody, which stays to be voiced again. */
  function editChords(text) {
    setChords(text);
    setAVersions([]); setAPick(null);
    const sheetLine = sheet && mVersions.length === 1 && mVersions[0].melody.form === "yours";
    if (!sheetLine) { setMVersions([]); setMPick(null); }
  }

  // ── A lead sheet from MusicXML: its melody and chords, key, time, tempo and pickup ──
  async function openSheet(file) {
    let sh;
    try { sh = readSheet(new Uint8Array(await file.arrayBuffer()), { ticksPerBeat: TPB }); }
    catch (e) { setMessage(`${file.name}: couldn't read it as MusicXML (${e.message ?? e}).`); return; }
    takeSheet(sh, file.name);
  }

  // ── ABC tune books: every tune listed, searched, picked (or picked at random) ──
  async function openAbc(file) {
    const { book: tunes, added } = addAbcFile([], file.name, new Uint8Array(await file.arrayBuffer()));
    if (!added) { setMessage(`${file.name} has no tunes in ABC (an X: line, a K: line, then notes).`); return; }
    setAbcBook((b) => [...b.filter((t) => t.file !== file.name), ...tunes]);
    if (added === 1 && !abcBook.length) { pickAbc(tunes[0]); return; }
    setMessage(`${file.name}: ${added} tune${added === 1 ? "" : "s"} added to the list in step 1. Search them, pick one, or take one at random.`);
  }

  function pickAbc(tune) {
    if (!tune) return;
    let sh;
    try { sh = readAbcSheet(tune, { ticksPerBeat: TPB }); }
    catch (e) { setMessage(`${tune.title} (${tune.file}): couldn't read it (${e.message ?? e}).`); return; }
    if (!sh.title) sh.title = tune.title;
    setAbcPick(tune.id);
    takeSheet(sh, tune.file);
  }

  /** A lead sheet read from a file (MusicXML, or an ABC tune): its melody, chords, key, metre, tempo and pickup. */
  function takeSheet(sh, fileName) {
    const name = sh.title || fileName.replace(/\.[^.]+$/, "");
    sh.title = name;
    if (!sh.notes.length) { setMessage(`${fileName} has no melody notes in its first part.`); return; }
    stop();
    const t = TONICS[tonicPcOf(sh.key)];
    setSheet(sh); setTonic(t); setMode(sh.key.mode);
    if (sh.tempo) setBpm(Math.round(sh.tempo));
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null); setCVersions([]);
    const what = `${sh.measures.length} bar${sh.measures.length === 1 ? "" : "s"} of ${sh.time.beats}/${sh.time.beatType}${sh.pickup ? " after a pickup" : ""}, ${ASCII_TONIC(t)} ${sh.key.mode}${sh.tempo ? `, ${Math.round(sh.tempo)} bpm` : ""}`;
    const warn = sh.warnings.length ? ` The reader says: ${sh.warnings.join("; ")}.` : "";
    const fr = exactFrames(sh);
    if (!fr) {
      // No chord symbols: the melody alone, with chords suggested for it.
      setChords("");
      // A trad tune (ABC) with plain harmony on "auto": functional chords, not the contemporary colour chords.
      const trad = sh.source === "abc" && plainHarmony(settings.voicing, true) && hStyle === "contemporary";
      if (trad) setHStyle("functional");
      suggestChordsFor(sh.notes, `the melody of ${name}`, { tonic: ASCII_TONIC(t), mode: sh.key.mode }, trad ? "functional" : hStyle, sh.source === "abc");
      setMessage(`Opened ${name}: ${what}, ${sh.notes.length} notes and no chord symbols, so chords are suggested for its melody in step 1${trad ? " (functional chords, as for a trad tune: Harmony in step 1 changes it)" : ""}.${warn}`);
      return;
    }
    setChords(sh.bars);
    takeLine(sh.notes, `the melody of ${name}`, fr, sh.source === "abc");
    setMessage(`Opened ${name}: ${what}, ${sh.notes.length} notes, ${fr.length} chords. Its melody is step 2's, voiced in step 3.${warn}`);
  }

  function takeLine(notes, lean, fr = frames, abc = false) {
    markAbc(abc);
    setMVersions([{ index: 0, lean, melody: { notes, form: "yours", roles: [], features: {}, cost: 0 } }]);
    setMPick(0); setMLearned(true); restamp("m");
    voice(notes, seed, sectionId, busy, fr);
  }

  // ── Plugin: record a line (and, if you play them, its chords) from MIDI in ──
  function startRecording() {
    stop();
    const under = withPad && frames.length;
    rec.current = { events: [], hostPlaying: !!host?.playing, passBeats: under ? frames[frames.length - 1].end / TPB : 0 };
    setHeard(0);
    bridge.send("consortRecord", { on: true, bpm });
    if (under) {
      // The chords loop under you while you play; one pass is kept.
      bridge.send("enkerliSetClip", { ...toClip(pad(), frames, bars), loop: true, keep: false });
      if (!host?.playing) bridge.send("consortFreeRun", { on: true, bpm });
    }
    setRecording(true);
  }

  function stopRecording() {
    bridge.send("consortRecord", { on: false });
    bridge.send("consortFreeRun", { on: false });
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
    // Sixteenths, or (Melody settings) the nearer of a sixteenth and a triplet eighth.
    const snap = (beats) => snapTick(beats * TPB, settings.melody.recordGrid, TPB);
    let notes = played.map((n) => {
      const startTick = snap(n.startBeat - origin);
      const endTick = Math.max(snap(n.endBeat - origin), startTick + TPB / 4);
      return { pitch: n.pitch, velocity: n.velocity, startTick, durationTicks: endTick - startTick };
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

  // ── Files: every generated thing can be saved as it comes, and all of it at once ──
  const keyLabel = (t = tonic, m = mode) => `${ASCII_TONIC(t)} ${m}`;
  const markersOf = (fr) => fr.map((f) => ({ tick: f.start, text: f.chord.symbol }));
  const chordTrack = (fr, channel = PAD_CHANNEL) => ({
    name: "Chords", notes: padNotes(fr).map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: 64, channel })),
  });
  const smf = (tracks, fr) => createMultiTrackSMF(tracks, { bpm, ticksPerBeat: TPB, markers: markersOf(fr), timeSignature: sheet?.time ?? { beats: 4, beatType: 4 } });
  const withChords = (tracks, fr) => (withPad ? [...tracks, chordTrack(fr)] : tracks);
  const partTracks = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes.map((n) => ({ ...n, channel: n.channel ?? p.part.channel })) }));

  /** Each file the page can make now: { name, data, label } (data made on demand). */
  function chordsFile(stamp = stampOf()) {
    return { name: fileName({ stamp, what: "Chords", key: keyLabel(), bpm }), data: () => smf([chordTrack(frames, 0)], frames) };
  }
  function chordVersionFile(i) {
    const v = cVersions[i], k = v.suggestion.key;
    return {
      name: fileName({ stamp: stamps.c ?? stampOf(), what: `Chords ${LETTER(i)} for the line`, key: `${k.tonic} ${k.mode}`, bpm }),
      data: () => smf([{ name: "Melody", notes: cLine.notes.map((n) => ({ ...n, channel: 0 })) }, chordTrack(v.suggestion.frames)], v.suggestion.frames),
    };
  }
  function melodyFile(i) {
    const v = mVersions[i];
    const what = v.melody.form === "yours" ? "Your line" : `Melody ${LETTER(i)}`;
    return {
      name: fileName({ stamp: stamps.m ?? stampOf(), what, key: keyLabel(), bpm }),
      data: () => smf(withChords([{ name: "Melody", notes: v.melody.notes.map((n) => ({ ...n, channel: 0 })) }], frames), frames),
    };
  }
  function arrangementFile(i) {
    const v = shown[i];
    return {
      name: fileName({ stamp: stamps.a ?? stampOf(), what: `${textureFile} v${i + 1}`, key: keyLabel(), bpm }),
      data: () => smf(withChords(partTracks(v.result), frames), frames),
    };
  }
  const saveMidi = (f) => save(f.name, f.data(), "audio/midi");

  /** Scores (MusicXML): what every one shares; a sheet's own title, bars and chord symbols when there is one. */
  const scoreBase = () => ({ sheet, frames, exact, tonicPc: TONICS.indexOf(tonic), mode, bpm, ticksPerBeat: TPB });
  function arrangementScoreFile(i, stamp = stamps.a ?? stampOf()) {
    const v = shown[i];
    return {
      name: fileName({ stamp, what: `${textureFile} v${i + 1}`, key: keyLabel(), bpm, ext: "musicxml" }),
      score: () => arrangementScore({ ...scoreBase(), result: v.result, sectionId, subtitle: `${textureFile}, version ${i + 1}` }),
    };
  }
  function leadsheetScoreFile(i, stamp = stamps.m ?? stampOf()) {
    const v = mVersions[i];
    const what = v.melody.form === "yours" ? "Lead sheet" : `Lead sheet, melody ${LETTER(i)}`;
    return {
      name: fileName({ stamp, what, key: keyLabel(), bpm, ext: "musicxml" }),
      score: () => leadsheetScore({ ...scoreBase(), notes: v.melody.notes }),
    };
  }
  function saveScore(f) {
    let w;
    try { w = f.score(); } catch (e) { setMessage(`Couldn't write the score: ${e.message ?? e}`); return; }
    save(f.name, w.xml, "application/vnd.recordare.musicxml+xml");
    setMessage(`Saved ${f.name}.${w.warnings.length ? ` Notes from the writer: ${w.warnings.join("; ")}.` : ""}`);
  }

  /**
   * Synthesizer V projects (.svp): a track per part, the notes as they are heard. Played, their
   * performed onsets and lengths (swing, lilt, drift); as written, the score's. A tuning gives
   * each note its cents (SynthV's detune). Each part sings with its voice from the settings.
   */
  function arrangementSvpFile(i, stamp = stamps.a ?? stampOf()) {
    const v = shown[i];
    return {
      name: fileName({ stamp, what: `${textureFile} v${i + 1}`, key: keyLabel(), bpm, ext: "svp" }),
      svp: () => {
        const parts = v.result.parts.map((p) => ({ name: p.part.name, channel: p.part.channel }));
        const written = partTracks(v.result).flatMap((t) => t.notes);
        const played = settings.perform.on ? playedOf(written, false) : written;
        const heard = noteCents(played, tuned(played, frames, tuning).notes);
        return writeSvp(svpTracks(parts, heard, settings.synthv), {
          ticksPerBeat: TPB, bpm, timeSignature: sheet?.time ?? { beats: 4, beatType: 4 }, barStart: sheet?.pickup ?? 0,
        });
      },
    };
  }
  function saveSvp(f) {
    let w;
    try { w = f.svp(); } catch (e) { setMessage(`Couldn't write the SynthV project: ${e.message ?? e}`); return; }
    save(f.name, w.text, "application/json");
    setMessage(`Saved ${f.name} (${settings.perform.on ? "as played" : "as written"}${tuning !== "equal" ? ", tuned" : ""}).${w.warnings.length ? ` Notes from the writer: ${w.warnings.join("; ")}.` : ""}`);
  }

  /** Everything on the page as one zip: chords, each version of each step, the tastes and the settings. */
  function downloadAll() {
    const stamp = stampOf();
    const root = `Consort ${stamp} - all`;
    const files = [];
    if (frames.length) files.push(chordsFile(stamp));
    cVersions.forEach((_, i) => files.push(chordVersionFile(i)));
    mVersions.forEach((_, i) => files.push(melodyFile(i)));
    aVersions.forEach((_, i) => files.push(arrangementFile(i)));
    const entries = files.map((f) => ({ name: `${root}/${f.name}`, data: f.data() }));
    // Each arrangement as a score, and the chosen melody as a lead sheet.
    const scores = aVersions.map((_, i) => arrangementScoreFile(i));
    if (mPick !== null && frames.length) scores.push(leadsheetScoreFile(mPick));
    for (const f of scores) {
      try { entries.push({ name: `${root}/${f.name}`, data: f.score().xml }); } catch { /* a score that can't be written: the MIDI is there */ }
    }
    // Each arrangement as a SynthV project.
    const projects = aVersions.map((_, i) => arrangementSvpFile(i));
    for (const f of projects) {
      try { entries.push({ name: `${root}/${f.name}`, data: f.svp().text }); } catch { /* the MIDI is there */ }
    }
    const tastes = { chord: chordModel, melody: melodyModel, voicing: arrangeModel, counterpoint: counterModel };
    for (const [k, m] of Object.entries(tastes)) entries.push({ name: `${root}/tastes/${k}-taste.json`, data: serializePreferenceModel(m) });
    entries.push({ name: `${root}/setup.json`, data: JSON.stringify(currentSetup("(the page when saved)"), null, 2) });
    save(`${root} - ${keyLabel()}, ${bpm} bpm.zip`.replace(/[/\\:*?"<>|]/g, "-"), makeZip(entries), "application/zip");
    setMessage(`Saved ${files.length} MIDI file${files.length === 1 ? "" : "s"}${scores.length ? `, ${scores.length} score${scores.length === 1 ? "" : "s"} (MusicXML)` : ""}${projects.length ? `, ${projects.length} SynthV project${projects.length === 1 ? "" : "s"}` : ""}, the four tastes and the settings, in one zip.`);
  }

  // ── Setups ──
  function currentSetup(name) {
    return { name, settings, sectionId, busy, withPad, tuning, hStyle };
  }
  function applySetup(su) {
    const st = sanitizeSettings(su.settings);
    setSettings(st);
    if (TEXTURES[su.sectionId]) setSectionId(su.sectionId);
    if (typeof su.busy === "boolean" || su.busy === "triplets") setBusy(su.busy);
    if (typeof su.withPad === "boolean") setWithPad(su.withPad);
    if (TUNINGS[su.tuning]) setTuning(su.tuning);
    if (HARMONY[su.hStyle]) setHStyle(su.hStyle);
    setMessage(`Using the setup “${su.name}”.${melody ? " New versions use it; “More versions” in step 3 voices the melody with it." : ""}`);
  }
  function saveSetup(name) {
    const list = mergeSetups(setups, [currentSetup(name)]);
    setSetups(list); saveSetups(list);
    setMessage(`Saved the setup “${name}” on this device${inPlugin ? " and with this session" : ""}.`);
  }
  function deleteSetup(name) {
    const list = setups.filter((x) => x.name !== name);
    setSetups(list); saveSetups(list);
    setMessage(`Deleted the setup “${name}”.`);
  }

  const trace = arrangement?.trace.notes ?? [];
  const current = note !== null ? trace.find((t) => t.tick === note) : null;
  const melodyAsPart = (notes) => [{ name: "Melody", notes }];
  const partsOf = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes }));
  /** Each part's notes labelled over the chords (degree, non-chord tone), for the grid's lanes; off: none. */
  /** Each version's voice leading at its chord changes, when asked for (packages/arrange/src/voiceleading.ts). */
  const vl = useMemo(() => shown.map((v) => (settings.voiceLeading && !lines && frames.length > 1 ? voiceLeading(partsOf(v.result), frames) : null)),
    [shown, settings.voiceLeading, lines, frames]); // eslint-disable-line react-hooks/exhaustive-deps
  const degreesOf = (parts, fr) => (settings.degrees && fr?.length ? parts.map((p) => labelLine(p.notes, fr, { ticksPerBeat: TPB })) : undefined);
  const allNotes = (r) => {
    const li = leadIndex(r.parts.map((p) => p.part));
    return r.parts.flatMap((p, i) => p.notes.map((n) => ({
      ...n, part: p.part.name, channel: n.channel ?? p.part.channel, pan: (i - (r.parts.length - 1) / 2) * 0.3, ...(i === li && { lead: true }),
    })));
  };
  const chosen = arrangement ? allNotes(arrangement) : melody;

  // ── Plugin wiring ──
  useEffect(() => {
    if (!inPlugin) return undefined;
    const offs = [
      // The session's state (null in a new instance): restore, then start sending.
      bridge.on("state", (s) => { if (s && s.v === 1) restore(s); setHydrated(true); }),
      bridge.on("transport", (t) => {
        transportAt.current = { beat: t.beat, at: performance.now(), bpm: t.bpm };
        setHost((h) => (h && h.bpm === t.bpm && h.playing === t.playing && h.audition === t.audition
        ? h : { bpm: t.bpm, playing: !!t.playing, audition: t.audition ?? "off" }));
      }),
      bridge.on("consortCapture", (d) => {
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
    if (s.sheet && Array.isArray(s.sheet.harmonies) && Array.isArray(s.sheet.measures) && s.sheet.time) setSheet(s.sheet);
    if (s.fromAbc === true) markAbc(true);
    if (TONICS.includes(s.tonic)) setTonic(s.tonic);
    if (s.mode === "major" || s.mode === "minor") setMode(s.mode);
    if (Number(s.bpm) > 0) setBpm(Number(s.bpm));
    if (TEXTURES[s.sectionId]) setSectionId(s.sectionId);
    setBusy(s.busy === "triplets" ? "triplets" : !!s.busy);
    setWithPad(s.withPad !== false);
    if (TUNINGS[s.tuning]) setTuning(s.tuning);
    if (HARMONY[s.hStyle]) setHStyle(s.hStyle);
    if (s.settings) setSettings(sanitizeSettings(s.settings));
    if (typeof s.waitForHost === "boolean") setWaitForHost(s.waitForHost);
    // The session's setups join the device's (the session's win on a name clash).
    if (Array.isArray(s.setups)) setSetups((cur) => { const list = mergeSetups(cur, s.setups); saveSetups(list); return list; });
    // The session's tastes win: they are what this song was arranged with.
    const set = { melody: setMelodyModel, arrange: setArrangeModel, counter: setCounterModel, harmonize: setChordModel };
    for (const kind of Object.keys(set)) {
      try {
        if (s.tastes?.[kind]) { const m = parsePreferenceModel(s.tastes[kind], kind); set[kind](m); saveModel(kind, m); }
      } catch { /* a damaged taste: keep this device's */ }
    }
    if (s.stamps && typeof s.stamps === "object") setStamps({ c: s.stamps.c ?? null, m: s.stamps.m ?? null, a: s.stamps.a ?? null });
    const pickIn = (p, list) => (Number.isInteger(p) && p >= 0 && p < list.length ? p : null);
    // Every version, as it was: melodies, arrangements, chord suggestions, and the picks.
    const ms = Array.isArray(s.melodies?.versions) ? s.melodies.versions.filter((v) => Array.isArray(v?.melody?.notes)) : [];
    const as = (Array.isArray(s.arrangements?.versions) ? s.arrangements.versions.filter((v) => Array.isArray(v?.result?.parts)) : [])
      .map((v) => (v.edits === undefined ? v : { ...v, edits: sanitizeEdits(v.edits) }));
    const cs = Array.isArray(s.chordVersions?.versions) && Array.isArray(s.chordVersions.line?.notes)
      ? s.chordVersions.versions.filter((v) => Array.isArray(v?.suggestion?.frames)) : [];
    if (ms.length) {
      setMVersions(ms); setMPick(pickIn(s.melodies.pick, ms)); setMLearned(s.melodies.learned !== false);
    } else if (Array.isArray(s.melody) && s.melody.length) { // a session saved before every version was kept
      setMVersions([{ index: 0, lean: "the line kept with this session", melody: { notes: s.melody, form: "yours", roles: [], features: {}, cost: 0 } }]);
      setMPick(0); setMLearned(true);
    }
    if (as.length) {
      setAVersions(as); setAPick(pickIn(s.arrangements.pick, as)); setALearned(s.arrangements.learned !== false);
    } else if (s.arrangement?.result) { setAVersions([s.arrangement]); setAPick(0); setALearned(true); }
    if (cs.length) {
      setCLine(s.chordVersions.line); setCVersions(cs); setCLearned(s.chordVersions.learned !== false);
    }
    // What was auditioning: shown as playing if the plugin says it still is.
    const m = /^([cma])(\d+)$/.exec(s.playing ?? "");
    const lists = { c: cs, m: ms, a: as };
    setResumeId(m && Number(m[2]) < lists[m[1]].length ? s.playing : null);
  }

  // The chosen version is what the host plays (and what the session keeps),
  // except while auditioning or recording. An audition outlives the page (its
  // window closed and opened again): wait for the plugin to say whether one
  // is still playing, and leave it be until it stops.
  const auditionOn = !host || (host.audition ?? "off") !== "off";
  const performKey = JSON.stringify(settings.perform);

  // A move of a shape control makes the versions again (after the slider settles), when there are some.
  const shapeKey = JSON.stringify([settings.shape, settings.spices, settings.chordColours]);
  const lastShape = useRef(shapeKey);
  useEffect(() => {
    if (lastShape.current === shapeKey) return undefined;
    lastShape.current = shapeKey;
    if (!melody || !aVersions.length || linesOf(sectionId)) return undefined;
    const t = setTimeout(() => voice(melody), 350);
    return () => clearTimeout(t);
  }, [shapeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!inPlugin || !hydrated || playing || recording || auditionOn) return;
    if (chosen?.length) sendClip(chosen, true);
    else bridge.send("enkerliClearClip", {});
  }, [hydrated, playing, recording, auditionOn, melody, arrangement, withPad, frames, sheet, performKey, mutesKey, bpm]); // eslint-disable-line react-hooks/exhaustive-deps

  // A change to how it's played is heard at once: the plugin swaps the audition's clip in time;
  // the page starts the preview again (after the slider settles).
  useEffect(() => {
    const c = nowPlaying.current;
    if (!playing || !c || c.id !== playing) return undefined;
    const t = setTimeout(() => { if (inPlugin) sendClip(c.notes, false, c.fr); else start(c.id, c.notes, c.fr, playhead.get().tick ?? undefined); }, inPlugin ? 100 : 300);
    return () => clearTimeout(t);
  }, [performKey, mutesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Settings and the waiting preference stay on this device; the plugin hears the preference.
  useEffect(() => { try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* blocked */ } }, [settings]);
  useEffect(() => {
    try { localStorage.setItem(WAIT, waitForHost ? "1" : "0"); } catch { /* blocked */ }
    if (inPlugin && hydrated) bridge.send("consortWaitForHost", { on: waitForHost });
  }, [waitForHost, hydrated]);

  // While the host plays, its tempo is the tempo.
  useEffect(() => {
    if (host?.playing && host.bpm > 0 && Math.round(host.bpm) !== bpm) setBpm(Math.round(host.bpm));
  }, [host]); // eslint-disable-line react-hooks/exhaustive-deps

  // Everything the session should bring back: every version and pick, and
  // which version is auditioning (it plays on with the window closed). A new
  // batch, a pick or an audition goes at once; typing settles for 400 ms.
  // Whatever is still pending when the page goes away is sent then.
  const pendingState = useRef(null);
  const sentShape = useRef(null);
  const flushState = () => {
    const p = pendingState.current;
    pendingState.current = null;
    if (p) bridge.send("enkerliState", p);
  };
  useEffect(() => {
    if (!inPlugin || !hydrated) return undefined;
    pendingState.current = {
      v: 1, chords, sheet, fromAbc, tonic, mode, bpm, sectionId, busy, withPad, tuning, hStyle, settings, setups, waitForHost, stamps,
      tastes: {
        melody: serializePreferenceModel(melodyModel), arrange: serializePreferenceModel(arrangeModel),
        counter: serializePreferenceModel(counterModel), harmonize: serializePreferenceModel(chordModel),
      },
      melodies: { versions: mVersions, pick: mPick, learned: mLearned },
      // Each arrangement's candidate voicings are what it was chosen from:
      // most of its size, and nothing on the page needs them again.
      arrangements: { versions: aVersions.map(({ result: { candidates, ...result }, ...v }) => ({ ...v, result })), pick: aPick, learned: aLearned },
      chordVersions: cLine && cVersions.length ? { line: cLine, versions: cVersions, learned: cLearned } : null,
      playing: playing ?? resumeId, // still waiting to hear from the plugin: keep what was saved
    };
    const shape = [mVersions, mPick, aVersions, aPick, cVersions, playing, resumeId];
    const now = !sentShape.current || shape.some((x, i) => x !== sentShape.current[i]);
    sentShape.current = shape;
    const t = setTimeout(flushState, now ? 0 : 400);
    return () => clearTimeout(t);
  }, [hydrated, chords, sheet, fromAbc, tonic, mode, bpm, sectionId, busy, withPad, tuning, hStyle, settings, setups, waitForHost, stamps,
    melodyModel, arrangeModel, counterModel, chordModel, mVersions, mPick, mLearned, aVersions, aPick, aLearned,
    cLine, cVersions, cLearned, playing, resumeId]);
  useEffect(() => {
    if (!inPlugin) return undefined;
    const hidden = () => { if (document.visibilityState === "hidden") flushState(); };
    window.addEventListener("pagehide", flushState);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", flushState);
      document.removeEventListener("visibilitychange", hidden);
      flushState();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- flushState reads refs only

  // After a reopen, the version still auditioning shows as playing (its Stop
  // ends it). If the plugin says no audition is on, there is nothing to show.
  useEffect(() => {
    if (!resumeId || !host) return;
    if ((host.audition ?? "off") !== "off" && !playing) setPlaying(resumeId);
    setResumeId(null);
  }, [resumeId, host]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`es-app ar-app${dragging ? " ar-dropping" : ""}`} ref={appRef}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types ?? [])].includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (!files.length) return;
        e.preventDefault(); setDragging(false);
        const abc = files.filter((f) => isAbcName(f.name));
        const xml = files.find((f) => isMusicXmlName(f.name));
        abc.forEach((f) => openAbc(f));
        if (xml) openSheet(xml);
        if (!abc.length && !xml) setMessage(`${files[0].name}: drop a lead sheet in MusicXML (.musicxml, .xml or .mxl) or tunes in ABC (.abc) here.`);
      }}>
      <header className="ar-head">
        <div>
          <p className="es-eyebrow">Music suite</p>
          <h2 className="ar-title">Consort</h2>
          <p className="ar-sub">Chords, then a melody, then saxes, a barbershop quartet, a choir, or lines against it. Or a melody first, and chords suggested for it. Pick the version you like at each step: the picks teach it your taste. Every version can be saved as MIDI as soon as it's made, and arrangements as scores (MusicXML). A lead sheet in MusicXML, or a tune from an ABC tune book, brings its melody and chords: open one in step 1{inPlugin ? "" : " or drop it on the page"}.</p>
          {inPlugin && (
            <p className="ar-note" role="status">
              {host && host.bpm > 0 ? `Host: ${Math.round(host.bpm)} BPM, ${host.playing ? "playing" : "stopped"}. ` : host ? "No host transport here: Play uses the tempo below. " : ""}
              {playing && host?.audition === "host" && "Playing with the host. "}
              {playing && host?.audition === "free" && `Playing on its own clock at ${bpm} BPM; it locks to the host when the host plays. `}
              {playing && host?.audition === "waiting" && "Waiting for the host's Play. "}
              {!playing && host && (host.audition ?? "off") !== "off" && (
                <>An audition is still playing. <button type="button" className="es-btn" onClick={stop}>Stop it</button>{" "}</>
              )}
              {chosen?.length
                ? settings.perform.output === "mpe"
                  ? `The chosen ${arrangement ? "arrangement" : "melody"} loops with the host's transport in MPE: a channel per note (2-15)${withPad ? ", the chords on 16" : ""}.`
                  : `The chosen ${arrangement ? "arrangement" : "melody"} loops with the host's transport: ${arrangement ? arrangement.parts.map((p) => `${p.part.name} on channel ${p.part.channel + 1}`).join(", ") : "channel 1"}${withPad ? ", the chords on 16" : ""}.`
                : "Choose a melody or an arrangement and it loops with the host's transport, a MIDI channel per part."}
            </p>
          )}
          {inPlugin && (
            <label className="ar-check">
              <input type="checkbox" checked={waitForHost} onChange={(e) => setWaitForHost(e.target.checked)} />
              Play waits for the host's Play (otherwise, with the host stopped, it plays on its own clock)
            </label>
          )}
        </div>
        <Cluster densityTarget={appRef} />
      </header>

      <section className="es-panel ar-step" aria-labelledby="s0">
        <h3 id="s0" className="es-eyebrow">Setup</h3>
        <Setups setups={setups} onSave={saveSetup} onUse={applySetup} onDelete={deleteSetup}
          versions={settings.versions} onVersions={(n) => edit((st) => { st.versions = n; })}
          onReset={() => { setSettings(sanitizeSettings(DEFAULT_SETTINGS)); setMessage("Settings are back to their defaults (your tastes are unchanged)."); }} />
        <p className="ar-note">A setup keeps the melody and voicing settings, the section, busier lines, chords under it, the tuning and the harmony style{inPlugin ? ", on this device and with this session" : ", on this device"}.</p>
      </section>

      <section className="es-panel ar-step" aria-labelledby="s1">
        <h3 id="s1" className="es-eyebrow">1 · Chords</h3>
        <div className="ar-row">
          <label className="ar-field ar-grow">
            <span>Bars</span>
            <input className="es-control ar-mono" value={chords} onChange={(e) => editChords(e.target.value)} />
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
          <FileButton label="Open a lead sheet (MusicXML)" accept={MUSICXML_ACCEPT} patterns={MUSICXML_PATTERNS} onFile={openSheet} />
          <FileButton label={abcBook.length ? "Add ABC tunes" : "Open ABC tunes"} accept={ABC_ACCEPT} patterns={ABC_PATTERNS} onFile={openAbc} multiple />
          <button className="es-btn" disabled={!frames.length} onClick={() => saveMidi(chordsFile())}>Save chords (MIDI)</button>
        </div>
        {abcBook.length > 0 && (
          <div className="ar-abc" role="group" aria-labelledby="abc-head">
            <div className="ar-row">
              <label className="ar-field ar-grow">
                <span id="abc-head">ABC tunes: {abcQuery ? `${abcMatches.length} of ${abcBook.length}` : abcBook.length} from {[...new Set(abcBook.map((t) => t.file))].join(", ")}</span>
                <input type="search" className="es-control" value={abcQuery} placeholder="Search: title, key, metre, rhythm, book…"
                  aria-label="Search the ABC tunes" onChange={(e) => setAbcQuery(e.target.value)} />
              </label>
              <button className="es-btn" disabled={!abcMatches.length} onClick={() => pickAbc(randomTune(abcMatches, abcPick))}>
                {abcQuery ? "A random one of these" : "A random tune"}
              </button>
              <button className="es-btn es-small" onClick={() => { setAbcBook([]); setAbcQuery(""); setAbcPick(null); }}>Close the list</button>
            </div>
            {abcMatches.length ? (
              <ul className="ar-abc-list">
                {abcShown.map((t) => (
                  <li key={t.id}>
                    <button className="ar-abc-tune" aria-pressed={abcPick === t.id} onClick={() => pickAbc(t)}>
                      <span className="ar-abc-title">{t.title}</span> <span className="ar-abc-line">{abcTuneLine(t)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="ar-note">No tune matches every word of the search.</p>}
            {abcMatches.length > ABC_SHOWN && <p className="ar-note">The first {ABC_SHOWN} are shown: add a word to the search to narrow them, or take one at random.</p>}
          </div>
        )}
        {sheet && (
          <p className="ar-note">
            From <strong>{sheet.title}</strong>{sheet.composer ? ` (${sheet.composer})` : ""}: {sheet.time.beats}/{sheet.time.beatType}{sheet.modeName ? `, in ${sheet.modeName} (played as ${sheet.key.mode})` : ""}
            {sheet.pickup ? `, a pickup of ${pickupWords(sheet)}` : ""}.{" "}
            {!sheet.bars && !chords.trim()
              ? "It has no chord symbols: pick one of the chord versions suggested below, or type bars."
              : exact
              ? "The chords sit where the file puts them; edit the bars and they're spread evenly in each bar instead."
              : <>The bars are edited, so each one's chords are spread evenly. <button type="button" className="es-btn es-small" onClick={() => editChords(sheet.bars)}>The file's chords again</button></>}
          </p>
        )}
        {sheet?.warnings.length > 0 && (
          <details className="ar-note"><summary>What the reader set aside ({sheet.warnings.length})</summary>
            <ul>{sheet.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        )}
        {parsed.error && !(sheet && !chords.trim()) && <p className="ar-error" role="alert">{parsed.error}</p>}
        {!parsed.error && <p className="ar-note ar-mono">{frames.map((f) => f.chord.symbol).join("  ·  ")}</p>}
        <ChordColours settings={settings} edit={edit} edits={parsed.edits ?? []} notes={parsed.notes ?? []} />
        {!parsed.error && tuning !== "equal" && !adaptiveOf(tuning) && <Readings frames={frames} tuning={tuning} />}
        <div className="ar-row">
          <FileButton label="Chords for a line (MIDI or SynthV)" accept={LINE_ACCEPT} patterns={LINE_PATTERNS} onFile={chordsForLine} />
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
                    <button className="es-btn es-small" onClick={() => saveMidi(chordVersionFile(i))} aria-label={`Save chords ${LETTER(i)} as MIDI`}>MIDI</button>
                  </div>
                  <p className="ar-note ar-mono">{v.suggestion.leadsheet}</p>
                  <Grid parts={melodyAsPart(cLine.notes)} frames={v.suggestion.frames} height={110} degrees={degreesOf(melodyAsPart(cLine.notes), v.suggestion.frames)}
                    playId={`c${i}`} onSeek={seek}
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
            {mVersions.length ? `${settings.versions} more` : `Write ${settings.versions} melodies`}
          </button>
          <FileButton label="Bring your own line (MIDI or SynthV)" accept={LINE_ACCEPT} patterns={LINE_PATTERNS} onFile={bringLine} />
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
              title={adaptiveOf(tuning) ? "The voices tune to one another as they sound; with Played, MIDI out carries it on the pitch bends" : inPlugin ? "Heard in the page's preview; the host still gets equal-tempered MIDI" : "Each chord a slice of one harmonic series"}>
              {Object.entries(TUNINGS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="ar-field ar-narrow"><span>Tempo</span>
            <input className="es-control es-num" type="number" min="40" max="260" value={bpm} onChange={(e) => setBpm(Number(e.target.value) || 120)} />
          </label>
          {!inPlugin && hasWebMidi() && (
            <label className="ar-field"><span>Sound</span>
              <select className="es-control" value={midiOut} onChange={async (e) => {
                const v = e.target.value;
                if (v === "?") {
                  try {
                    const o = await midiOutputs();
                    setOuts(o);
                    setMessage(o.length ? `MIDI outputs: ${o.map((x) => x.name).join(", ")}. Choose one under Sound.` : "No MIDI outputs found.");
                  } catch { setMessage("This browser didn't allow MIDI."); }
                  return;
                }
                stop();
                setMidiOut(v);
              }}>
                <option value="">this page</option>
                {outs.map((o) => <option key={o.id} value={o.id}>MIDI out: {o.name}</option>)}
                <option value="?">{outs.length ? "Look for MIDI outputs again…" : "Find MIDI outputs…"}</option>
              </select>
            </label>
          )}
        </div>
        {svpChoice && (
          <div className="ar-row" role="group" aria-label={`Tracks of ${svpChoice.name}`}>
            <span className="ar-note">{svpChoice.name}: which track{svpChoice.then === "chords" ? " should chords be suggested for" : " is the line"}?</span>
            {svpChoice.tracks.map((t) => (
              <button key={t.index} className="es-btn es-small" onClick={() => svpTrack(svpChoice, t.index)}>{t.name} ({t.count} notes)</button>
            ))}
            <button className="es-btn es-small" onClick={() => { setSvpChoice(null); setMessage(""); }}>Cancel</button>
          </div>
        )}
        {melody?.some((n) => n.detune !== undefined || n.sung) && (
          <div className="ar-row" role="group" aria-label="The singer's take">
            <label className="ar-check" title={inPlugin || midiOut ? "With Played, MIDI out carries it on the melody's pitch bends (per note in MPE)" : "Each note's own cents, as SynthV heard them"}>
              <input type="checkbox" checked={settings.perform.singerTuning} onChange={(e) => edit((s) => { s.perform.singerTuning = e.target.checked; })} /> Keep the singer's tuning
            </label>
            <label className="ar-check" title="Played: the melody where it was sung on the beat found, every part with it (instead of swing, lilt, drift and timing)">
              <input type="checkbox" checked={settings.perform.asSung} onChange={(e) => edit((s) => { s.perform.asSung = e.target.checked; })} /> Play it as sung
            </label>
          </div>
        )}
        <PlayedSwitch settings={settings} edit={edit} />
        <MelodySettings settings={settings} edit={edit} inPlugin={inPlugin} />
        <ExpressionSettings settings={settings} edit={edit} midi={inPlugin || !!midiOut} inPlugin={inPlugin} />
        {recording && (
          <p className="ar-note" role="status">
            Play a line into the plugin's MIDI input{withPad && frames.length ? ": the chords loop under you, and the pass you start in is kept" : ", with chords under it if you like: they become step 1"}.
            Stop when you're done; notes snap to {settings.melody.recordGrid === "triplets" ? "sixteenths or triplet eighths, whichever is nearer" : settings.melody.recordGrid}.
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
                <button className="es-btn es-small" onClick={() => saveMidi(melodyFile(i))} aria-label={`Save melody ${LETTER(i)} as MIDI`}>MIDI</button>
              </div>
              <Grid parts={melodyAsPart(v.melody.notes)} frames={frames} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} height={110} spellKey={spellKey}
                degrees={degreesOf(melodyAsPart(v.melody.notes), frames)} playId={`m${i}`} onSeek={seek}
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
                {["counter-below", "counter-above", "counter-two", "counter-custom"].map((id) => <option key={id} value={id}>{TEXTURES[id].label}</option>)}
              </optgroup>
            </select>
          </label>
          {lines && (
            <label className="ar-field"><span>Lines move in</span>
              <select className="es-control" value={busy === "triplets" ? "triplets" : busy ? "eighths" : "quarters"}
                onChange={(e) => { const b = e.target.value === "triplets" ? "triplets" : e.target.value === "eighths"; setBusy(b); if (melody) voice(melody, seed, sectionId, b); }}>
                <option value="quarters">quarters</option>
                <option value="eighths">eighths (busier)</option>
                <option value="triplets">triplet eighths</option>
              </select>
            </label>
          )}
          {melody && <button className="es-btn" onClick={() => { const s = seed + 1; setSeed(s); voice(melody, s); }}>{aVersions.length ? `${settings.versions} more versions` : `${settings.versions} versions`}</button>}
          <label className="ar-check" title="Under each grid: every note's degree over its chord (R, 3, ♭7, 9…) and its kind of non-chord tone (PT passing, NT neighbour, SUS suspension, RET retardation, APP appoggiatura, ESC escape, ANT anticipation), outlined in the grid">
            <input type="checkbox" checked={settings.degrees} onChange={(e) => edit((s) => { s.degrees = e.target.checked; })} /> degrees
          </label>
          {!lines && (
            <label className="ar-check" title="On each grid: what every part does at each chord change. Dotted: a common tone (the same note, held or struck again). Solid: a step. Bold: a leap. Red: parallel fifths or octaves, or parts crossing. Named moves are written in: 7→3 (the 7th resolves to the next chord's 3rd), 3=7 (the 3rd stays and becomes the 7th), LT (the leading tone rises to the root). Under each grid, the same in words.">
              <input type="checkbox" checked={settings.voiceLeading} onChange={(e) => edit((s) => { s.voiceLeading = e.target.checked; })} /> voice leading
            </label>
          )}
          {!lines && (
            <label className="ar-field" title="Plain: a triad stays a triad (no 6th or 9th added), and the other parts hold the chord while the melody passes, instead of doubling its passing notes. Jazz: added 6ths and 9ths, tensions, approach chords, the sax soli sound. Auto: plain for tunes from ABC files, jazz otherwise.">
              <span>Harmony in the parts</span>
              <select className="es-control" value={settings.voicing.plain}
                onChange={(e) => { const v = e.target.value; edit((s) => { s.voicing.plain = v; }); if (melody) voice(melody, seed, sectionId, busy, frames, { ...settings, voicing: { ...settings.voicing, plain: v } }); }}>
                <option value="auto">{`auto (${plainHarmony(settings.voicing, fromAbc) ? "plain" : "jazz"} here)`}</option>
                <option value="plain">plain: triads, parts hold under passing notes</option>
                <option value="jazz">jazz: added 6ths and 9ths, approaches</option>
              </select>
            </label>
          )}
          <Legend names={partNames} states={partStates} onState={setPartState} />
        </div>
        <p className="ar-note">{texture.note}</p>
        {!lines && <ShapeControls settings={settings} edit={edit} />}
        {!lines && sectionStyle(sectionFor(sectionId, settings)) === "soli" && <SpiceControls settings={settings} edit={edit} />}
        <ArrangeSettings sectionId={sectionId} lines={lines} settings={settings} edit={edit} />
        {!lines && <RoleSettings sectionId={sectionId} parts={section} settings={settings} edit={edit} tonic={tonic} mode={mode} />}
        {!melody && <p className="ar-note">Choose a melody first.</p>}
        {melody && aVersions[0]?.result.trace.header.options.leadShift
          ? <p className="ar-note">The melody moved {Math.abs(aVersions[0].result.trace.header.options.leadShift) / 12} octave{Math.abs(aVersions[0].result.trace.header.options.leadShift) === 12 ? "" : "s"} {aVersions[0].result.trace.header.options.leadShift < 0 ? "down" : "up"} to sit in the lead's range.</p>
          : null}
        {melody && (
          <>
            <ol className="ar-versions">
              {shown.map((v, i) => (
                <li key={i} className={`ar-version${aPick === i ? " ar-picked" : ""}`}>
                  <div className="ar-version-head">
                    <span className="es-num">{i + 1}</span>
                    <span className="ar-note">{Object.entries(v.result.trace.summary.techniques).map(([k, n]) => `${k} ${n}`).join(", ")}
                      {!lines && aVersions[i] && frames.length > 0 && <><br /><span className="ar-shape-words">{shapeWords(shapeOf(aVersions[i].result, frames))}</span></>}</span>
                    <button className="es-btn es-small" onClick={() => toggle(`a${i}`, allNotes(v.result))} aria-pressed={playing === `a${i}`}>
                      {playing === `a${i}` ? "Stop" : "Play"}
                    </button>
                    <button className="es-btn es-small" onClick={() => pickArrangement(i)} disabled={aPick === i}>
                      {aPick === i ? "Chosen" : "This one"}
                    </button>
                    {!lines && frames.length > 0 && (
                      <button className="es-btn es-small" aria-pressed={editing === i} onClick={() => (editing === i ? setEditing(null) : openEdit(i, chordSel?.v === i ? chordSel.k : editFrame))}
                        title="Change notes chord by chord: a part's degree, a passing note, hold the note before, or rest. Undo any change.">
                        {editing === i ? "Done editing" : `Edit${v.edits?.length ? ` (${v.edits.length})` : ""}`}
                      </button>
                    )}
                    <button className="es-btn es-small" onClick={() => saveMidi(arrangementFile(i))} aria-label={`Save version ${i + 1} as MIDI`}>MIDI</button>
                    <button className="es-btn es-small" onClick={() => saveScore(arrangementScoreFile(i))} aria-label={`Save version ${i + 1} as a score (MusicXML)`}>MusicXML</button>
                    <button className="es-btn es-small" onClick={() => saveSvp(arrangementSvpFile(i))} aria-label={`Save version ${i + 1} for Synthesizer V (.svp)`}>SynthV</button>
                  </div>
                  <Grid parts={partsOf(v.result)} frames={frames} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} height={200} label={`Voicing ${i + 1}`}
                    degrees={degreesOf(partsOf(v.result), frames)} playId={`a${i}`} onSeek={seek} moves={vl[i]}
                    span={editing === i ? frames[editFrame] : undefined} spellKey={spellKey}
                    onChord={lines ? undefined : (k) => {
                      if (editing === i) setEditFrame(k);
                      else if (chordSel?.v === i && chordSel.k === k) openEdit(i, k);
                      else setChordSel({ v: i, k });
                    }}
                    selected={editing !== i && chordSel?.v === i ? chordSel.k : null}
                    onSelect={(k) => setChordSel(k === null ? null : { v: i, k })} onOpen={(k) => openEdit(i, k)}
                    highlight={aPick === i && editing !== i ? note : null}
                    onPick={editing === i ? (t) => setEditFrame(frameAt(t)) : aPick === i ? setNote : undefined} />
                  {editing !== i && chordSel?.v === i && frames[chordSel.k] && (
                    <p className="ar-note ar-sel-hint" aria-live="polite">
                      {`Bar ${barOf(frames[chordSel.k].start, bars.barTicks, sheet?.pickup ?? 0)} · ${frames[chordSel.k].chord.symbol} selected: click it again, press Enter, or Edit to change its notes. The arrows move along; Escape lets go.`}
                    </p>
                  )}
                  {editing === i && (
                    <ChordEditor result={v.result} written={roled[i].result} frames={frames} frame={Math.min(editFrame, frames.length - 1)} onFrame={setEditFrame}
                      edits={v.edits ?? []} onEdits={(e) => setEdits(i, e)} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} spellKey={spellKey}
                      labels={frames.length ? partsOf(v.result).map((p) => labelLine(p.notes, frames, { ticksPerBeat: TPB })) : undefined} />
                  )}
                  {vl[i] && <VoiceLeadingWords changes={vl[i]} names={partsOf(v.result).map((p) => p.name)} />}
                </li>
              ))}
            </ol>
            {arrangement && (
              <details className="ar-why" open>
                <summary>{lines ? "Why each note of the lines is where it is" : "Why each chord sounds the way it does"}</summary>
                <p className="ar-note">Click a note in the chosen version to jump to it.</p>
                <ol className="ar-trace">
                  {trace.map((t, ti) => (
                    <li key={t.index} className={current === t ? "ar-current" : ""} onClick={() => setNote(t.tick)}>
                      <span className="ar-mono">{t.chord} · {t.lead >= 0 ? spellOver(t.lead, chordAt(t.tick), spellKey, true,
                        lineDirection(trace[ti - 1]?.lead >= 0 ? trace[ti - 1].lead : undefined, t.lead, trace[ti + 1]?.lead >= 0 ? trace[ti + 1].lead : undefined)) : "rest"}</span>
                      <strong>{t.technique}</strong>
                      {/* Each voice spelled the way it moves from the step before to the step after. */}
                      <span className="ar-mono">{t.notes.map((n, j) => (n === null ? "rest" : spellOver(n, chordAt(t.tick), spellKey, true,
                        lineDirection(trace[ti - 1]?.notes[j] ?? undefined, n, trace[ti + 1]?.notes[j] ?? undefined)))).join(" ")}</span>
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
        <p className="ar-note">
          Each version above has its own MIDI button, and each arrangement a MusicXML one: a score with a part per voice,
          transposing instruments in their own keys, the chord symbols over the lead. Each arrangement also has a SynthV one:
          a Synthesizer V Studio project with a track per part, sung as heard, its timing as played and its tuning in cents. Files are named for when they were made, what they are, the key and the tempo
          (“Consort 2026-12-05 1432 - Five saxes v2 - Bb major, 132 bpm.mid”), a track per part{withPad ? ", the chords on their own track" : ""}.
        </p>
        <div className="ar-row">
          <button className="es-btn es-primary" disabled={!frames.length && !mVersions.length}
            onClick={downloadAll}>Download all (one zip)</button>
          <button className="es-btn" disabled={mPick === null} onClick={() => saveMidi(melodyFile(mPick))}>The chosen melody (MIDI)</button>
          <button className="es-btn" disabled={aPick === null} onClick={() => saveMidi(arrangementFile(aPick))}>
            The chosen {lines ? "lines" : "section"} (MIDI, a track per part)
          </button>
          <button className="es-btn" disabled={aPick === null} onClick={() => saveScore(arrangementScoreFile(aPick))}>
            The chosen {lines ? "lines" : "section"} (MusicXML, a part per voice)
          </button>
          <button className="es-btn" disabled={mPick === null || !frames.length} onClick={() => saveScore(leadsheetScoreFile(mPick))}>
            Lead sheet: the chosen melody and the chords (MusicXML)
          </button>
          <button className="es-btn" disabled={aPick === null} onClick={() => saveSvp(arrangementSvpFile(aPick))}>
            Save for SynthV (.svp)
          </button>
        </div>
        <SynthVVoices parts={partNames} synthv={settings.synthv} edit={edit} played={settings.perform.on} tuned={tuning !== "equal"} />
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

/** A pickup's length in the time signature's own note values: "1 eighth note", "3 quarter notes". */
function pickupWords({ pickup, time }) {
  const NOTE = { 1: "whole", 2: "half", 4: "quarter", 8: "eighth", 16: "sixteenth", 32: "thirty-second" };
  const n = +((pickup * time.beatType) / (4 * TPB)).toFixed(2);
  return NOTE[time.beatType] ? `${n} ${NOTE[time.beatType]} note${n === 1 ? "" : "s"}` : `${+(pickup / TPB).toFixed(2)} beats`;
}

const PC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const signed = (c) => `${c >= 0 ? "+" : "\u2212"}${Math.abs(c).toFixed(0)}`;
/**
 * Each chord as the preview tunes it: its root's offset from equal temperament (the pitch level, which drifts
 * freely), and, on hover, every note's offset and harmonic of the chord's fundamental.
 */
/** The voice each part sings with in a SynthV project: one for all, and any part's own. */
function SynthVVoices({ parts, synthv, edit, played, tuned }) {
  const set = (name, value) => edit((s) => {
    if (name === null) s.synthv.voice = value;
    else if (value) s.synthv.parts[name] = value;
    else delete s.synthv.parts[name];
  });
  return (
    <details className="ar-settings">
      <summary>SynthV voices</summary>
      <p className="ar-note">
        A Synthesizer V Studio project has a track per part, each note sung on “la”, {played ? "as played (Played is on: swing, accents in time, the drift)" : "as written (Played is off)"}
        {tuned ? ", each note's tuning in its detune" : ", in equal temperament (choose a tuning in step 2 to put just intonation in each note's detune)"}.
        Name the voice database each part sings with. If it isn't installed, SynthV sings with another voice when the project opens; choose the one you want there.
      </p>
      <datalist id="synthv-voices">{SYNTHV_VOICES.map((v) => <option key={v} value={v} />)}</datalist>
      <div className="ar-row">
        <label className="ar-field"><span>Every part</span>
          <input className="es-control" list="synthv-voices" value={synthv.voice} placeholder="Choir Voices #1"
            onChange={(e) => set(null, e.target.value)} />
        </label>
        {parts.map((name) => (
          <label key={name} className="ar-field"><span>{name}</span>
            <input className="es-control" list="synthv-voices" value={synthv.parts[name] ?? ""} placeholder={synthv.voice}
              onChange={(e) => set(name, e.target.value)} />
          </label>
        ))}
      </div>
    </details>
  );
}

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

/** A version's voice leading in words: counted in the summary, a line per chord change when opened. */
function VoiceLeadingWords({ changes, names }) {
  return (
    <details className="ar-vl-words">
      <summary className="ar-note">Voice leading: {voiceLeadingSummaryWords(voiceLeadingSummary(changes))}</summary>
      <ol className="ar-vl-list">
        {changes.map((c, k) => <li key={k} className={c.warnings.length ? "ar-vl-warned" : undefined}>{changeWords(c, names)}</li>)}
      </ol>
    </details>
  );
}
