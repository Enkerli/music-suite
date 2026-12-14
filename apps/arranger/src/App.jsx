/**
 * Consort: one line in, an ensemble out, and a musician in charge of how (docs/CONSORT_DESIGN_BRIEF.md).
 *
 * A workspace, not steps (docs/CONSORT_DESIGN_ANSWERS.md §5): the Tune strip on top (what you brought,
 * and the chords as heard), the version stage in the middle (where you listen and choose), and the layers
 * at the side (how it's made: Harmony, Section, Texture, Feel). A profile sets the layers at once; each
 * layer says when it has moved away from the profile, and goes back alone.
 *
 * One rule for time (§2): every control changes the versions on screen at once, with the same seeds, so
 * version 2 stays version 2 and an A/B before and after is fair. "More versions", "Write a melody" and
 * "Suggest chords" are the only things that make new ones. A version with edits is held, not remade.
 *
 * Each pick on the stage teaches a taste (chords, melody, voicing, counterpoint), kept on this device and
 * exportable as the files `msuite chords`, `msuite melody`, `msuite arrange` and `msuite counter` read.
 * The same pick is also kept as a choice record (choices.js): in the plugin, in the suite library folder on
 * this computer, for MTILT to learn from; in a browser, on this device, and in the Keep menu's zip.
 * Nothing leaves the computer.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createGlobalCluster } from "@enkerli/ui/global-cluster";
import { toast } from "@enkerli/ui/toast";
import { createTransport, clockText } from "@enkerli/ui/transport";
import { DIRECTIONS } from "@enkerli/ui/playback";
import table from "@enkerli/proggen/data/transitions.json";
import { generateLabels, realizeLabel } from "@enkerli/proggen";
import { createMultiTrackSMF, readSmfNotes, writeSvp } from "@enkerli/midi";
import {
  framesFromLeadsheet, arrangeVersions, learnFromChoice, defaultWeights, monophonic, lineAndChords,
  createPreferenceModel, parsePreferenceModel, serializePreferenceModel, effectiveWeights, sectionStyle,
  counterVersions, learnCounterChoice, defaultCounterWeights,
  perform, controlEvents, setupMessages, assignMpeChannels, leadIndex, labelLine, applyRoles, adaptiveTuning,
  shapeWeights, shapeCandidateOptions, shapeTies, spiceWeights, spiceCandidateOptions, planingWeights, colourFrames, colourReach,
  voiceLeading, voiceLeadingSummary, changeWords, applyEdits, sanitizeEdits, spellOver, lineDirection, smoothnessWords, tensionZone, TENSION_WORDS,
} from "@enkerli/arrange";
import { melodyVersions, learnMelodyChoice, learnFromExample, defaultMelodyWeights, spanFeatures, learnSpan, barSpan } from "@enkerli/melody";
import { chordVersions, learnChordChoice, defaultHarmonyWeights, tonicPc, languageTable, estimateMode } from "@enkerli/harmonize";
import ChordEditor, { barOf } from "./ChordEditor.jsx";
import Grid, { Legend, noteName } from "./Grid.jsx";
import { play, padNotes, tuned, adaptiveOf, noteCents, soundCents } from "./audio.js";
import { midiSchedule, midiOutputs, playMidi, hasWebMidi } from "./midiout.js";
import { createBridge } from "./bridge.js";
import { playhead, follow, fromTick, pluginTick } from "./playhead.js";
import { makeZip } from "./zip.js";
import { pickChoice, spanChoice, pickContext, keepChoice, browserChoiceItem } from "./choices.js";
import { svpTracks, SYNTHV_VOICES } from "./synthv.js";
import { svpLines, svpLine, singerMap, isSvpName } from "./svp-import.js";
import { ABC_ACCEPT, isAbcName, addAbcFile, searchAbc, abcTuneLine, readAbcSheet, randomTune } from "./abc.js";
import {
  readSheet, framesFor, exactFrames, clipBars, tonicPcOf, arrangementScore, leadsheetScore, MUSICXML_ACCEPT, isMusicXmlName,
} from "./musicxml.js";
import {
  DEFAULT_SETTINGS, sanitizeSettings, sectionFor, withEmphasis, candidateOptions, stampOf, fileName, snapTick, heardNotes,
  DEFAULT_PREFERENCES, sanitizePreferences, LANGUAGES,
  settingsChange,
} from "./settings.js";
import { LAYER_IDS, layerOf, withLayer, stable } from "./layers.js";
import {
  BUILT_IN, mergeProfiles, applyProfile, changedLayers, profileOf, profileFile, readProfile, loadProfiles, saveProfiles,
  setupToProfile, PROFILE_EXT,
} from "./profiles.js";
import {
  TEXTURES, HarmonyLayer, SectionLayer, TextureLayer, FeelLayer, MelodySettings, ProfileMenu, PlayedSwitch, SynthVVoices, COLOUR_MARK, COLOUR_SHORT,
} from "./SettingsPanel.jsx";
import { Lineage, Meters, HeldBadge, Trace, InView } from "./Stage.jsx";
import { StartStrip, loadStartHidden, saveStartHidden } from "./Start.jsx";
import { profileChanges, previewWords, appliedWords } from "./profile-words.js";
import { headlineOf, metersOf, measuresOf, compareWords, roleLines, batchHeadlines } from "./words.js";

// One page, two homes. In a browser it plays through Web Audio and downloads files. Inside the Consort
// plugin (plugins/consort-dpf) the same page plays through the host instead: the chosen version loops with
// the DAW's transport, a MIDI channel per part, and auditions play with the host (on the plugin's own clock
// while it's stopped, unless they wait for its Play); files go through native dialogs; a line (and chords)
// can be recorded from the plugin's MIDI input; and the whole session is kept in the DAW's project.
const bridge = createBridge();
const inPlugin = bridge.inPlugin; // JUCE or DPF shell: the page needn't know which
/** The chords under it go out on the suite's chord channel (SUITE_MAP §4): 16 by default, or 1. 0-based. */
const padChannelOf = (settings) => (settings?.chordChannel === 1 ? 0 : 15);
let pendingOpen = null; // the handler waiting for a native file dialog's answer
/** Everything Open… takes: a lead sheet (MusicXML), ABC tunes, a line (MIDI, or a SynthV take). */
const OPEN_ACCEPT = [MUSICXML_ACCEPT, ABC_ACCEPT, ".mid,.midi,.svp,audio/midi"].join(",");
const OPEN_PATTERNS = "*.musicxml;*.xml;*.mxl;*.abc;*.mid;*.midi;*.svp";
const isLineName = (n) => /\.(mid|midi|svp)$/i.test(n);

const TPB = 480;
const TONICS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const ASCII_TONIC = (t) => t.replace("♭", "b");
/** The church modes the Mode menu offers, each with the major or minor the engine works in. */
const CHURCH = { dorian: "minor", mixolydian: "major", lydian: "major", phrygian: "minor" };
/** A mode read from the notes, in a musician's words. */
const MODE_WORDS = { ionian: "major", aeolian: "minor", "major, open 7th": "major (no 7th)", "minor, open 6th": "minor (no 6th)", "minor, raised 7th": "harmonic minor" };
/** How many tunes the ABC list shows at once. */
const ABC_SHOWN = 60;
// The storage keys keep the Arranger's names, so tastes taught before the rename stay.
const STORE = { melody: "arranger.melody-taste", arrange: "arranger.arrange-taste", counter: "arranger.counter-taste", harmonize: "arranger.chord-taste" };
const KINDS = Object.keys(STORE);
const SAX_COUNT = ["", "One sax", "Two saxes", "Three saxes", "Four saxes", "Five saxes"];
const LETTER = (i) => String.fromCharCode(65 + i);
/** A starting seed for a page visit: any whole number from 1, different from one visit to the next. */
const freshSeed = () => 1 + Math.floor(Math.random() * 2 ** 20); // ×1000 per candidate stays inside 32 bits
/** The stage's three kinds of pick, and the taste each teaches. */
const STAGES = { chords: "Chords", melody: "Melody", arrangement: "Arrangement" };

/** A stamp for a new batch: the minute it was made, with a letter if an earlier batch had that minute. */
function nextStamp(prev) {
  const s = stampOf();
  if (!prev?.startsWith(s)) return s;
  const tail = prev.slice(s.length);
  return s + String.fromCharCode(tail ? tail.charCodeAt(0) + 1 : 98);
}

// Settings (the session's), preferences (the person's) and the wait-for-the-host choice, kept on this device too.
const SETTINGS = "consort.settings", PREFS = "consort.preferences", WAIT = "consort.wait-for-host";
function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}
const loadSettings = () => sanitizeSettings(loadJson(SETTINGS));
// Before preferences had a place of their own, the settings carried them.
const loadPrefs = () => sanitizePreferences(loadJson(PREFS) ?? loadJson(SETTINGS) ?? DEFAULT_PREFERENCES);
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
// Saving: a native dialog in the plugin (a blob download would kill the plugin's WebView), a download in a browser.
function save(name, data, type) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (!bridge.saveFile(name, bytes)) download(name, bytes, type);
}

/** A file picker: an <input type=file> in a browser, the host's native dialog in the plugin. */
function FileButton({ label, accept, patterns, onFile, multiple = false, small = false, primary = false }) {
  const cls = `es-btn${small ? " es-small" : ""}${primary ? " es-primary" : ""}`;
  if (!inPlugin) {
    return (
      <label className={`${cls} ar-file`}>{label}
        <input type="file" accept={accept} multiple={multiple} onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          for (const f of multiple ? files : files.slice(0, 1)) onFile(f);
        }} />
      </label>
    );
  }
  return <button type="button" className={cls} onClick={() => { pendingOpen = onFile; bridge.openFile(patterns); }}>{label}</button>;
}

/** Notes in ticks (channels 0-15) as a host clip: beats, channels 1-16. Whole bars, so a clip locked to the
 *  host's beats starts on its bar lines; a pickup (`lead`: ticks of rest before it) ends where the host's bar does. */
const CLIP_SLACK = TPB / 8; // a 32nd note

function toClip(notes, frames, { barTicks = 4 * TPB, lead = 0 } = {}) {
  const end = lead + Math.max(frames[frames.length - 1]?.end ?? 0, ...notes.map((n) => n.startTick + n.durationTicks));
  // A note that rings a hair past a bar line (a few ticks of release) doesn't earn a bar of silence:
  // that would loop through an empty bar, with the playhead off the grid's end.
  const bars = Math.max(1, Math.ceil((end - CLIP_SLACK) / barTicks - 1e-9));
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

/** Note events from the plugin's MIDI input ({ beat, note, velocity, on }) as notes in beats. */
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
  return <div ref={host} className="ar-cluster" />;
}

/** The window's width class (§5.2, §8): by the window, not the device. */
function useWidth() {
  const of = () => (typeof window === "undefined" ? "wide" : window.innerWidth >= 1100 ? "wide" : window.innerWidth >= 700 ? "medium" : "narrow");
  const [w, setW] = useState(of);
  useEffect(() => {
    const on = () => setW(of());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

/** The chord at a tick in a version's saved chords ([start, symbol] pairs). */
const savedChordAt = (chords, tick) => {
  let s = null;
  for (const [start, sym] of chords ?? []) if (start <= tick) s = sym;
  return s;
};

export default function App() {
  const appRef = useRef(null);
  const width = useWidth();
  const [tonic, setTonic] = useState("C");
  const [mode, setMode] = useState("major");
  /** A church mode on top of major or minor (dorian, mixolydian, lydian, phrygian): the tune's own, from its
   *  file or the person, and never moved by the engine (UX test P1.5). Null for plain major or minor. */
  const [modal, setModal] = useState(null);
  /** The tune's own name, composer and metre, kept apart from the sheet's chords, so picking chords doesn't
   *  lose them (UX test P1.6). Cleared on Open, on new chords made up, and when new melodies are written. */
  const [tune, setTune] = useState(null);
  const [chords, setChords] = useState("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
  const [bpm, setBpm] = useState(132);
  const [counterModel, setCounterModel] = useState(() => loadModel("counter"));
  // In a browser: a Web MIDI output the previews go to instead of the page's sound ("" = the page).
  const [midiOut, setMidiOut] = useState("");
  const [outs, setOuts] = useState([]);
  // New chords and new melodies start from a fresh seed each time the page opens: starting both at 1
  // made the first "Make chords" and "Write a melody" of every visit repeat the last visit's, note for note.
  const [progSeed, setProgSeed] = useState(freshSeed);
  const [seed, setSeed] = useState(freshSeed);
  const [melodyModel, setMelodyModel] = useState(() => loadModel("melody"));
  const [chordModel, setChordModel] = useState(() => loadModel("harmonize"));
  const [cLine, setCLine] = useState(null);     // { notes, source, key?, style, abc? }: the melody chords are suggested for
  const [cVersions, setCVersions] = useState([]);
  const [cPick, setCPick] = useState(null);
  const [cLearned, setCLearned] = useState(false);
  /** Where the chords came from, for the lineage line: { kind: typed | made-up | suggested | sheet | recorded, letter?, language? }. */
  const [chordsFrom, setChordsFrom] = useState({ kind: "typed" });
  const [arrangeModel, setArrangeModel] = useState(() => loadModel("arrange"));
  const [mVersions, setMVersions] = useState([]);
  const [mPick, setMPick] = useState(null);
  const [mLearned, setMLearned] = useState(false);
  /** The bars a span mark is about, on the picked melody ("keep this bit", "not this bit"), counted from 1. */
  const [markBars, setMarkBars] = useState({ from: 1, to: 2 });
  const [aVersions, setAVersions] = useState([]);
  const [aPick, setAPick] = useState(null);
  const [aLearned, setALearned] = useState(false);
  /** The arrangement batch's seed: every remake uses it (§2). */
  const [aSeed, setASeed] = useState(1);
  /** What the stage shows: the versions waiting for a choice (§6.1). */
  const [stage, setStage] = useState("arrangement");
  const [playing, setPlaying] = useState(null);
  const [note, setNote] = useState(null);
  const [message, setMessage] = useState("");
  const [remaking, setRemaking] = useState(false);
  const [armedReset, setArmedReset] = useState(false);
  const player = useRef(null);
  // Plugin only: the host's transport, whether the session state has arrived, and a recording from MIDI in.
  const [host, setHost] = useState(null);
  const [hydrated, setHydrated] = useState(!inPlugin);
  const [recording, setRecording] = useState(false);
  const [heard, setHeard] = useState(0);
  const rec = useRef(null);
  // The version the session says was auditioning, shown as playing once the plugin confirms its audition is still on.
  const [resumeId, setResumeId] = useState(null);
  const [settings, setSettings] = useState(loadSettings);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [mine, setMine] = useState(loadProfiles);
  const profiles = useMemo(() => mergeProfiles(BUILT_IN, mine), [mine]);
  const [waitForHost, setWaitForHost] = useState(loadWait);
  // Which way an audition plays in the plugin and the apps (DrawnQurve's three; kept with the session).
  const [direction, setDirection] = useState("forward");
  const [stamps, setStamps] = useState({ c: null, m: null, a: null });
  // A lead sheet opened from MusicXML or ABC: its chords where the file puts them, its metre and pickup (musicxml.js).
  const [sheet, setSheet] = useState(null);
  /** Whether the melody came from an ABC tune (kept with the session). */
  const [fromAbc, setFromAbc] = useState(false);
  const [dragging, setDragging] = useState(false);
  // A SynthV project with more than one track of notes, waiting for one to be picked: { name, project, tracks, then }.
  const [svpChoice, setSvpChoice] = useState(null);
  // ABC tune books: the tunes, the search, the one picked.
  const [abcBook, setAbcBook] = useState([]);
  const [abcQuery, setAbcQuery] = useState("");
  const [abcPick, setAbcPick] = useState(null);
  // The layers open (wide: any; medium: one at a time; narrow: the one in the sheet), the stage's compare and why.
  // All closed at first: a newcomer meets the start strip, not four layers of settings (experience review, rank 1).
  const [openLayers, setOpenLayers] = useState({ harmony: false, section: false, texture: false, feel: false });
  /** The layers the person opened or closed: theirs for the session; the others follow the stage (UX test P2.4). */
  const userLayers = useRef(new Set());
  /** The card last focused, by stage: with the one playing, it carries the one primary This one (P2.4). */
  const [focusCard, setFocusCard] = useState({});
  const melodyFold = useRef(null);
  /** The melody writing fold was opened by the page (choosing melodies), not the person: it folds again after. */
  const melodyAuto = useRef(false);
  /** The header's profile picker, so the start strip's "Choose a profile" can open it. */
  const profilePicker = useRef(null);
  /** The start strip put away for good on this device (Hide). */
  const [startHidden, setStartHidden] = useState(loadStartHidden);
  const [sheetLayer, setSheetLayer] = useState(null);
  // Escape closes the narrow layer sheet (UX test P2.6), unless a menu is open (its own Escape comes first).
  useEffect(() => {
    if (!sheetLayer) return undefined;
    const on = (e) => { if (e.key === "Escape" && !document.querySelector("details.ar-menu[open]")) setSheetLayer(null); };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [sheetLayer]);
  /** Narrow: the header's second row (tempo, Played, sound, theme) shown (UX test P1.8). */
  const [headOpen, setHeadOpen] = useState(false);
  /** The ABC list folded to one line once a tune is picked (P1.8). */
  const [abcFolded, setAbcFolded] = useState(false);
  /** Narrow: the Tune strip opened past its title row (it folds once there are versions to hear: P1.8). */
  const [tuneOpen, setTuneOpen] = useState(false);
  const [compare, setCompare] = useState({ on: false, sel: [] });
  const [whyOpen, setWhyOpen] = useState(null);
  const [step, setStep] = useState(0); // narrow: the version shown
  const abcMatches = useMemo(() => searchAbc(abcBook, abcQuery), [abcBook, abcQuery]);
  const abcShown = useMemo(() => {
    const first = abcMatches.slice(0, ABC_SHOWN);
    const picked = abcPick && !first.some((t) => t.id === abcPick) && abcMatches.find((t) => t.id === abcPick);
    return picked ? [picked, ...first.slice(0, ABC_SHOWN - 1)] : first;
  }, [abcMatches, abcPick]);
  useEffect(() => {
    if (abcPick) document.querySelector('.ar-abc-tune[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [abcPick]);
  // Undo and redo for settings (UX test P1.4): the remake with the same recipes brings the same versions back,
  // so the settings are all there is to keep. A burst of moves (a slider dragged) is one step.
  const history = useRef({ past: [], future: [], at: 0 });
  const [, setHistoryTick] = useState(0);
  const commit = (next) => setSettings((s) => {
    const out = typeof next === "function" ? next(s) : next;
    const h = history.current, now = Date.now();
    if (out !== s && JSON.stringify(out) !== JSON.stringify(s) && h.past.at(-1) !== s && h.lastFrom !== s) {
      if (now - h.at > 700 || !h.past.length) { h.past.push(s); if (h.past.length > 50) h.past.shift(); }
      h.at = now; h.future = []; h.lastFrom = s;
    }
    return out;
  });
  const edit = (fn) => commit((s) => { const n = structuredClone(s); fn(n); return sanitizeSettings(n); });
  const restamp = (k) => setStamps((st) => ({ ...st, [k]: nextStamp(st[k]) }));
  // The status line says what the last action did, and goes quiet after a while rather than go stale (P1.3).
  const sayTimer = useRef(null);
  const say = (m) => {
    setMessage(m);
    clearTimeout(sayTimer.current);
    if (m) sayTimer.current = setTimeout(() => setMessage(""), 12000);
  };
  function undo(redo = false) {
    const h = history.current, from = redo ? h.future : h.past, to = redo ? h.past : h.future;
    if (!from.length) return;
    const target = from.pop();
    setSettings((cur) => { to.push(cur); h.at = 0; h.lastFrom = null; say(`${redo ? "Redone" : "Undone"}: ${settingsChange(cur, target, { profileName })}.`); return target; });
    setHistoryTick((x) => x + 1);
  }

  // The layers' settings, read where the page used to keep them apart.
  const sectionId = settings.section, busy = settings.busy, withPad = settings.pad, padChannel = padChannelOf(settings), tuning = settings.tuning, language = settings.language;

  const framesOf = (text, sh = sheet, t = tonic, m = mode) => framesFor(text, { sheet: sh, ticksPerBeat: TPB, tonic: ASCII_TONIC(t), mode: m });
  // The chord colours (colours.ts) apply on top of the bars as typed, fitting the chosen melody where there is one.
  const pickedLine = mPick !== null ? mVersions[mPick]?.melody.notes ?? null : null;
  const colourOpts = { tonicPc: tonicPc(ASCII_TONIC(tonic)), mode, ticksPerBeat: TPB, ...(pickedLine && { melody: pickedLine }) };
  const parsed = useMemo(() => {
    try {
      const base = framesOf(chords);
      const { frames: coloured, edits, notes } = colourFrames(base, settings.chordColours, colourOpts);
      return { base, frames: coloured, edits, notes };
    } catch (e) { return { error: String(e.message ?? e) }; }
  }, [chords, tonic, mode, sheet, settings.chordColours, pickedLine]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = parsed.frames ?? [];
  /** What each colour would find in these chords (the Harmony layer lists those first). */
  const reach = useMemo(() => (parsed.base?.length ? colourReach(parsed.base, colourOpts) : {}),
    [parsed.base, pickedLine]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The chords are the sheet's own, where its file puts them (the bars not edited). */
  const exact = !!sheet && chords === sheet.bars;
  const bars = clipBars(sheet, TPB);
  const barAt = (tick) => barOf(tick, bars.barTicks, sheet?.pickup ?? 0);

  const melody = mPick !== null ? mVersions[mPick]?.melody.notes : null;
  /** Bars a span mark can name: 1 to the last bar of the chords. */
  const lastBar = frames.length ? Math.max(1, barAt(frames[frames.length - 1].end - 1)) : 1;
  const mark = { from: Math.min(markBars.from, lastBar), to: Math.min(markBars.to, lastBar) };
  const markLabel = mark.from === mark.to ? `bar ${mark.from}` : `bars ${Math.min(mark.from, mark.to)}–${Math.max(mark.from, mark.to)}`;
  const markSpan = barSpan(mark.from, mark.to, { ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB, pickup: sheet?.pickup ?? 0 });
  const texture = TEXTURES[sectionId];
  /** The lines a counterpoint texture writes (null for a section). */
  const linesOf = (id, st = settings) => (TEXTURES[id].custom ? st.counter.lines : TEXTURES[id].lines ?? null);
  const lines = linesOf(sectionId);
  const section = lines ? null : sectionFor(sectionId, settings);
  const partNames = lines
    ? ["Melody", ...lines.map((_, i) => (lines.length > 1 ? `Counterline ${i + 1}` : "Counterline"))]
    : section.map((p) => p.name);
  /** The versions as heard: each part in its role (packages/arrange/src/roles/). aVersions stays as voiced. */
  const roleMap = lines ? null : settings.roles[sectionId] ?? null;
  const roled = useMemo(() => (roleMap
    ? aVersions.map((v) => (v.stale ? v : { ...v, result: applyRoles(v.result, roleMap, {
      frames, ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB,
      key: { tonicPc: Math.max(0, TONICS.indexOf(tonic)), mode: settings.roleScale === "key" ? mode : settings.roleScale },
    }) }))
    : aVersions), [aVersions, roleMap, frames, bars.barTicks, tonic, mode, settings.roleScale]);
  /** Then each version's own edits by chord (ChordEditor, edits.ts): heard, shown, saved and exported. */
  const shown = useMemo(() => roled.map((v) => (v.edits?.length ? { ...v, result: applyEdits(v.result, v.edits) } : v)), [roled]);
  const [editing, setEditing] = useState(null);
  const [editFrame, setEditFrame] = useState(0);
  const [chordSel, setChordSel] = useState(null);
  const openEdit = (i, k) => { setEditing(i); setEditFrame(Math.max(0, k)); setChordSel(null); };
  const setEdits = (i, edits) => setAVersions((vs) => vs.map((v, k) => (k === i ? { ...v, edits } : v)));
  const spellKey = useMemo(() => ({ tonicPc: Math.max(0, TONICS.indexOf(tonic)), mode }), [tonic, mode]);
  const chordAt = (tick) => frames.find((f) => tick >= f.start && tick < f.end)?.chord;
  const frameAt = (tick) => Math.max(0, frames.findIndex((f) => tick >= f.start && tick < f.end));
  const arrangement = aPick !== null ? shown[aPick]?.result : null;

  const pad = (fr = frames) => (withPad ? padNotes(fr).map((n) => ({ ...n, channel: padChannel })) : []);

  /** Notes as they are heard (docs/CONSORT_EXPRESSION.md): a part per channel, played by the engine's perform. */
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
    const sm = singerMap(notes.some((n) => n.detune !== undefined || n.sung) ? notes : melody);
    const singer = (n) => {
      const x = sm.get(n.startTick);
      if (!x) return n;
      return { ...n, ...(p.singerTuning && x.detune && { cents: x.detune }), ...(p.asSung && x.sung && { sung: x.sung }) };
    };
    const parts = chans.map((c) => ({ notes: c === leadCh && sm.size ? groups.get(c).map(singer) : groups.get(c), lead: c === leadCh, channel: c }));
    if (!p.on) {
      if (toMidi) return mpe ? assignMpeChannels(notes.map((n) => ({ ...n, channel: n.channel ?? 0 }))) : notes;
      const ls = parts.map((x) => [...x.notes].sort((a, b) => a.startTick - b.startTick));
      const t = adaptive && ls.length
        ? adaptiveTuning(ls, Math.max(0, chans.indexOf(leadCh)), { ...adaptive, ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB, bpm })
        : null;
      if (!t && !(sm.size && p.singerTuning)) return notes;
      return ls.flatMap((l, pi) => l.map((n, i) => {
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

  /** Notes as MIDI sends them: played (with the pad on 16), their controllers, and the synth's setup. */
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
    bridge.send("enkerliSetClip", { ...clip, loop: true, keep, events: events.map((e) => [e.tick / TPB, ...e.bytes]), setup });
  }

  const stop = () => {
    if (inPlugin) { bridge.send("consortAudition", { on: false }); setPlaying(null); return; }
    player.current?.stop(); player.current = null; setPlaying(null);
  };
  /** Pause that holds (the suite's shared playback): stop, and the next Play starts where this one was. */
  const pause = () => {
    const at = playhead.get().tick;
    stop();
    if (at !== null && at >= 0) playhead.set({ cue: Math.round(at) });
  };
  const nowPlaying = useRef(null);
  const transportAt = useRef({ beat: -1, at: 0, bpm: 120 });
  const clipLength = useRef(0);
  const previewClock = useRef({ startedAt: 0, from: 0 });
  const lastSeek = useRef(0);
  /** The direction and travel that play a clip beat the way the plugin plays it (reverse travels from the end). */
  const glide = (beat) => {
    const L = clipLength.current;
    return { direction, travel: direction === "reverse" ? (beat > 0 && L > 0 ? L - beat : 0) : beat };
  };
  /** Play notes over chords: the current ones, or a suggestion's (fr), from the cue (`from`, ticks). */
  const start = (id, notes, fr = frames, from = playhead.get().cue) => {
    stop();
    nowPlaying.current = { id, notes, fr };
    if (inPlugin) {
      sendClip(notes, false, fr);
      bridge.send("consortAudition", { on: true, bpm });
      const beat = (from + (bars.lead ?? 0)) / TPB;
      bridge.send("consortSeek", { beat });
      // Until the plugin's first report, the playhead runs from here the way it plays.
      transportAt.current = { beat, at: performance.now(), bpm, ...glide(beat) };
      setPlaying(id);
      return;
    }
    let h;
    const notesHeard = heardNotes(notes, partStates);
    if (midiOut) {
      const m = midiOf(notesHeard, fr);
      h = playMidi(midiOut, scheduleFrom(midiSchedule(m.all, m), from), { bpm, ticksPerBeat: TPB });
    } else {
      const sounding = [...playedOf(notesHeard), ...(withPad ? padNotes(fr) : [])];
      h = play(fromTick(soundCents(sounding, tuned(sounding, fr, tuning).notes), from), { bpm, ticksPerBeat: TPB });
    }
    if (!h) { say("That MIDI output is gone: choose another, or this page's sound."); setMidiOut(""); return; }
    player.current = h;
    previewClock.current = { startedAt: performance.now() + 80, from };
    setPlaying(id);
    h.done.then(() => { if (player.current === h) { player.current = null; setPlaying(null); } });
  };
  /**
   * Play or stop a version. Another version of the same kind while one plays: switch at the same spot, the
   * transport running on (A/B at the same tick, §6.2).
   */
  const toggle = (id, notes, fr = frames) => {
    if (playing === id) { stop(); return; }
    if (playing && playing[0] === id[0]) {
      const at = playhead.get().tick;
      if (inPlugin) { nowPlaying.current = { id, notes, fr }; sendClip(notes, false, fr); setPlaying(id); return; }
      start(id, notes, fr, at ?? undefined);
      return;
    }
    start(id, notes, fr);
  };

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

  /** Scrubbing (a grid's chord row): the cue moves; what plays jumps there. */
  function seek(tick, final) {
    playhead.set({ cue: tick });
    const c = nowPlaying.current;
    if (!playing || !c || c.id !== playing) return;
    const now = performance.now();
    if (!final && now - lastSeek.current < 120) return;
    lastSeek.current = now;
    if (inPlugin) {
      if (host?.audition === "host") {
        if (final) say("While the host plays, its playhead decides where Consort is: move the host's.");
        return;
      }
      const beat = (tick + (bars.lead ?? 0)) / TPB;
      bridge.send("consortSeek", { beat });
      // Until the plugin's next report, the playhead runs on from here the way it plays.
      transportAt.current = { beat, at: now, bpm: transportAt.current.bpm || bpm, ...glide(beat) };
    } else start(c.id, c.notes, c.fr, tick);
  }

  // ── Chords: made up in the Harmony layer's language (§3.1) ──
  const langTable = useMemo(() => languageTable(table, language), [language]);
  function newProgression() {
    const s = progSeed + 1;
    setProgSeed(s);
    const labels = generateLabels(langTable[mode] ?? table[mode], mode, { length: 8, seed: s, method: "markov-cadence", variety: "faithful" });
    const key = { tonic: ASCII_TONIC(tonic), mode };
    const symbols = labels.map((l) => realizeLabel(l, key)?.symbol ?? l);
    let text = symbols.join(" | ");
    try { framesFromLeadsheet(text, { tonic: key.tonic, mode }); } catch { text = labels.join(" | "); }
    setChords(text); setSheet(null); setTune(null); setChordsFrom({ kind: "made-up", language });
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null);
    say(`Made up chords in the ${language} language. Write a melody over them, or type over them.`);
  }

  function writeMelodies() {
    if (!frames.length) return;
    setFromAbc(false); setTune(null);
    const s = seed + 1;
    setSeed(s);
    const m = settings.melody;
    const vs = melodyVersions(frames, {
      count: prefs.versions, seed: s, ticksPerBeat: TPB, weights: effectiveWeights(melodyModel, defaultMelodyWeights()),
      density: m.density, chromatic: m.chromatic, range: [m.low, m.high], rhythm: m.rhythm, ...(m.form !== "auto" && { form: m.form }),
    });
    setMVersions(vs); setMPick(null); setMLearned(false); setAVersions([]); setAPick(null); restamp("m");
    setStage("melody");
    say(`${vs.length} melodies over these chords: play each, and pick one to hear it arranged.`);
  }

  // ── Arranging: a new batch, or the same batch made again (§2) ──
  /** What the versions are made from: a change to any of it remakes them (roles, mutes and the feel are heard, not remade). */
  const voiceKeyOf = (st, fr) => stable([st.section, st.busy, st.counter, st.shape, st.spices, st.voicing, st.ranges[st.section] ?? {},
    st.leaveOut[st.section] ?? [], fr.map((f) => `${f.start}:${f.chord.symbol}`)]);
  const lastVoiceKey = useRef(null);
  /** The settings the versions on screen were last made with, and when: a remake says what changed since (P2.8). */
  const voiced = useRef({ st: null, at: 0 });

  /** Versions from a seed, with these settings over these chords; with recipes, the same versions made again. */
  function makeVersions(notes, s, fr, st, recipes) {
    const ln = linesOf(st.section, st);
    const count = recipes?.length ?? prefs.versions;
    if (ln) {
      return counterVersions(notes, fr, {
        count, seed: s, ticksPerBeat: TPB, lines: ln, grid: st.busy === "triplets" ? 1 / 3 : st.busy ? 0.5 : 1, beam: st.counter.beam,
        weights: effectiveWeights(counterModel, defaultCounterWeights()), ...(recipes && { recipes }),
      });
    }
    const parts = sectionFor(st.section, st);
    const style = sectionStyle(parts);
    const soli = style === "soli";
    const w = withEmphasis(effectiveWeights(arrangeModel, defaultWeights()), st.voicing);
    return arrangeVersions(notes, fr, {
      count, seed: s, ticksPerBeat: TPB, section: parts,
      weights: soli ? planingWeights(spiceWeights(shapeWeights(w, st.shape), st.spices), st.shape.planing) : shapeWeights(w, st.shape),
      candidates: {
        style, ...candidateOptions(st.voicing, style, st.shape.tension), ...shapeCandidateOptions(st.shape),
        ...(soli ? spiceCandidateOptions(st.spices) : {}),
      },
      tie: shapeTies(st.shape), fitLead: st.voicing.fitLead, anticipation: st.voicing.anticipation, ...(recipes && { recipes }),
    });
  }
  /** Each version keeps the chords it was made over, so a remake knows which edits still fit. */
  const withChords = (vs, fr) => vs.map((v) => ({ ...v, chords: fr.map((f) => [f.start, f.chord.symbol]) }));

  /** A new batch of arrangement versions: a new seed, or the one given. */
  function voice(notes, s = seed, fr = frames, st = settings) {
    let vs;
    try { vs = makeVersions(notes, s, fr, st); }
    catch (e) {
      setAVersions([]); setAPick(null);
      say(`No versions with these settings (${e.message ?? e}). Allow more techniques or wider ranges, or start from defaults (the profile menu).`);
      return;
    }
    lastVoiceKey.current = voiceKeyOf(st, fr); voiced.current = { st, at: Date.now(), batch: Date.now() };
    setAVersions(withChords(vs, fr)); setASeed(s); setAPick(null); setALearned(false); setNote(null); setEditing(null); setChordSel(null);
    setCompare({ on: false, sel: [] }); setStep(0); restamp("a"); setStage("arrangement");
  }

  /** The versions on screen made again with the settings as they are now, the same seed and recipes: version 2 stays version 2. */
  function remake(st = settings, fr = frames) {
    if (!melody || !aVersions.length) return;
    const names = (v) => v.result.parts.map((p) => p.part.name).join("|");
    const ln = linesOf(st.section, st);
    const nowNames = (ln ? ["Melody", ...ln.map((_, i) => (ln.length > 1 ? `Counterline ${i + 1}` : "Counterline"))] : sectionFor(st.section, st).map((p) => p.name)).join("|");
    const sameSection = aVersions.every((v) => names(v) === nowNames);
    const recipes = sameSection && aVersions.every((v) => v.recipe) ? aVersions.map((v) => v.recipe) : null;
    let vs;
    try { vs = withChords(makeVersions(melody, aSeed, fr, st, recipes), fr); }
    catch (e) { say(`These settings leave no version (${e.message ?? e}): the versions on screen stay as they were.`); return; }
    const held = [], dropped = [];
    const next = vs.map((v, i) => {
      const old = aVersions[i];
      if (old?.edits?.length) {
        if (sameSection) { held.push(i + 1); return { ...old, stale: true }; }
        dropped.push(i + 1);
      }
      return v;
    });
    lastVoiceKey.current = voiceKeyOf(st, fr);
    const before = voiced.current;
    voiced.current = { st, at: Date.now(), batch: before.batch ?? 0 };
    setAVersions(next);
    setAPick((p) => (p !== null && p < next.length ? p : null));
    setNote(null);
    if (editing !== null && held.includes(editing + 1) === false) setEditing(null);
    // Right after a batch was made (a pick of chords re-reads them), the pick's own message stays.
    if (Date.now() - (before.batch ?? 0) < 1500 && !held.length && !dropped.length) return;
    // A profile just chosen: its own words (what it set), not the settings' ids (review rank 2).
    const note = profileNote.current;
    const fromProfile = !!note && before.st?.profile !== st.profile && st.profile === note.id;
    const what = fromProfile ? note.words.replace(/\.$/, "") : before.st ? settingsChange(before.st, st, { profileName }) : "nothing";
    if (note && st.profile === note.id) profileNote.current = null;
    const n = next.length - held.length;
    say([`${what === "nothing" ? "The chords changed" : what}.`,
      recipes ? `Remade ${n === next.length ? `versions 1–${n}` : `${n} version${n === 1 ? "" : "s"}`}: the same ${n === 1 ? "one" : ["", "", "two", "three", "four", "five", "six"][n] ?? n}, so you can compare.` : "A new section: new versions.",
      held.length ? `Version${held.length > 1 ? "s" : ""} ${held.join(", ")} ${held.length > 1 ? "are" : "is"} held for your edits.` : "",
      dropped.length ? `The edits of version${dropped.length > 1 ? "s" : ""} ${dropped.join(", ")} were for the other section; they're gone with it.` : "",
      fromProfile ? "Undo takes it back." : ""].filter(Boolean).join(" "));
  }

  /** A held version made again, keeping each edit whose note is still there and whose chord didn't change. */
  function remakeHeld(i) {
    const old = aVersions[i];
    if (!old?.recipe) return;
    let v;
    try { [v] = withChords(makeVersions(melody, aSeed, frames, settings, [old.recipe]), frames); }
    catch (e) { say(`Couldn't remake version ${i + 1}: ${e.message ?? e}`); return; }
    const kept = [], lost = [];
    for (const e of old.edits ?? []) {
      const part = v.result.parts.find((p) => p.part.id === e.part);
      const there = part?.notes.some((n) => n.startTick === e.tick);
      const sameChord = savedChordAt(old.chords, e.tick) === chordAt(e.tick)?.symbol;
      (there && sameChord ? kept : lost).push(e);
    }
    setAVersions((vs) => vs.map((x, k) => (k === i ? { ...v, index: i, edits: kept } : x)));
    say(`Version ${i + 1} remade: ${kept.length} edit${kept.length === 1 ? "" : "s"} kept${lost.length ? `, ${lost.length} dropped (${lost.map((e) => `${e.part} at bar ${barAt(e.tick)}`).join(", ")}: the chord or the note changed)` : ""}.`);
  }

  // Any change to what the versions are made from remakes them, after the slider settles (§2).
  const voiceKey = voiceKeyOf(settings, frames);
  useEffect(() => {
    if (lastVoiceKey.current === null) { lastVoiceKey.current = voiceKey; return undefined; }
    if (lastVoiceKey.current === voiceKey || !melody || !aVersions.length) return undefined;
    const slow = !!lines;
    if (slow) setRemaking(true);
    const t = setTimeout(() => { remake(); setRemaking(false); }, slow ? 400 : 150);
    return () => { clearTimeout(t); };
  }, [voiceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const tasteOf = { chords: chordModel, melody: melodyModel, arrangement: lines ? counterModel : arrangeModel };
  const tasteName = { chords: "chord", melody: "melody", arrangement: lines ? "counterpoint" : "voicing" };

  /**
   * The pick as a choice record for the suite library (choices.js), beside the taste it teaches: the same
   * moment, kept in the suite's shape so MTILT can learn from it. Called only where a taste learns (a first
   * pick from two or more), so the record and the taste count the same picks. Returns words for the message.
   */
  function noteChoice(kind, versions, i, texture) {
    const context = pickContext({ tune, tonic, mode, modal, texture, language: kind === "chords" ? (cLine?.style ?? language) : language, chordsFrom: chordsFrom.kind });
    const where = keepChoice(pickChoice(kind, versions, i, context), kind, { bridge, inPlugin });
    return where === "library" ? " Noted in the suite library." : "";
  }

  function pickMelody(i) {
    let taught = "";
    if (!mLearned && mVersions.length > 1) {
      const m = learnMelodyChoice(melodyModel, mVersions, i);
      setMelodyModel(m); saveModel("melody", m); setMLearned(true);
      taught = ` Your melody taste learned from it (${m.choices} pick${m.choices === 1 ? "" : "s"}).` + noteChoice("melody", mVersions, i);
    }
    setMPick(i);
    voice(mVersions[i].melody.notes);
    say(`Melody ${LETTER(i)}, arranged.${taught}`);
  }

  /**
   * A mark on part of the picked melody: "keep this bit" or "not this bit". The taste learns from the
   * stretch against the rest of the same line (@enkerli/melody learnSpan), and the mark is kept as a
   * choice record beside the picks (choices.js spanChoice).
   */
  function markMelody(keep) {
    const v = mPick !== null ? mVersions[mPick] : null;
    if (!v) return;
    const opts = { ticksPerBeat: TPB, beatsPerBar: bars.barTicks / TPB };
    const f = spanFeatures(v.melody.notes, frames, markSpan, opts);
    if (!f) {
      say(`Melody ${LETTER(mPick)} has too few notes in ${markLabel}, or outside it, to learn from. Try a different stretch.`);
      return;
    }
    const m = learnSpan(melodyModel, v.melody.notes, frames, markSpan, keep ? "keep" : "cut", opts);
    setMelodyModel(m); saveModel("melody", m);
    const context = pickContext({ tune, tonic, mode, modal, language, chordsFrom: chordsFrom.kind });
    const where = keepChoice(spanChoice("melody", mVersions, mPick, { ...markSpan, ticksPerBeat: TPB, label: markLabel }, keep, f, context), "melody", { bridge, inPlugin });
    say(`Your melody taste now leans ${keep ? "toward" : "away from"} what ${markLabel} of melody ${LETTER(mPick)} ${mark.from === mark.to ? "does" : "do"} (learned from ${m.choices} choice${m.choices === 1 ? "" : "s"} so far).${where === "library" ? " Noted in the suite library." : ""}`);
  }

  function pickArrangement(i) {
    let taught = "";
    if (!aLearned && aVersions.length > 1) {
      const m = lines ? learnCounterChoice(counterModel, aVersions, i) : learnFromChoice(arrangeModel, aVersions, i);
      if (lines) { setCounterModel(m); saveModel("counter", m); } else { setArrangeModel(m); saveModel("arrange", m); }
      setALearned(true);
      taught = ` Your ${tasteName.arrangement} taste learned from it (${m.choices} pick${m.choices === 1 ? "" : "s"}).`
        + noteChoice(lines ? "counterlines" : "arrangement", aVersions, i, sectionId);
    }
    setAPick(i);
    say(`Version ${i + 1} chosen${inPlugin ? ": it loops with the host's transport" : ""}.${taught} Keep it from the Keep menu.`);
  }

  // ── Chords for a melody (docs/HARMONIZE.md), in the Harmony layer's language ──
  function suggestChordsFor(notes, source, key, style = language, abc = false) {
    if (!notes?.length) return;
    const s = seed + 1;
    setSeed(s);
    const vs = chordVersions(notes, {
      table, style, count: prefs.versions, seed: s, ticksPerBeat: TPB, beatsPerBar: 4,
      ...(key && { key: { tonic: key.tonic, mode: key.mode } }), ...(key?.modal && { modeName: key.modal }),
      weights: effectiveWeights(chordModel, defaultHarmonyWeights(style)),
    });
    setCLine({ notes, source, key, style, ...(abc && { abc: true }) }); setCVersions(vs); setCPick(null); setCLearned(false); restamp("c");
    setStage("chords");
    const md = vs[0]?.suggestion.modeName;
    const modeSaid = md && !key ? ` (read from its notes: ${vs[0].suggestion.key.tonic} ${MODE_WORDS[md] ?? md})` : "";
    say(`${vs.length} sets of chords for ${source}, in the ${style} language${modeSaid}: play each with the line, and pick one.`);
  }

  /** The picked chords become the bars, and the line the melody, arranged at once. */
  function pickChords(i) {
    const v = cVersions[i];
    let taught = "";
    if (!cLearned && cVersions.length > 1) {
      const m = learnChordChoice(chordModel, cVersions, i, cLine.style ?? language);
      setChordModel(m); saveModel("harmonize", m); setCLearned(true);
      taught = ` Your chord taste learned from it (${m.choices} pick${m.choices === 1 ? "" : "s"}).` + noteChoice("chords", cVersions, i);
    }
    const key = v.suggestion.key;
    setChords(v.suggestion.leadsheet); setSheet(null);
    // A tune with its own key keeps it (UX test P1.5); a line with none takes the key its chords were found in.
    if (!cLine.key) { setTonic(TONICS[tonicPc(key.tonic)]); setMode(key.mode); setModal(CHURCH[v.suggestion.modeName] ? v.suggestion.modeName : null); }
    setCPick(i); setChordsFrom({ kind: "suggested", letter: LETTER(i), language: cLine.style ?? language });
    takeLine(cLine.notes, cLine.source, v.suggestion.frames, !!cLine.abc);
    say(`Chords ${LETTER(i)} are now the bars, with ${cLine.source} as the melody.${taught}`);
  }

  /** A line from a file (MIDI, or a SynthV take): chords are suggested for it; "Keep the bars" arranges it over the bars instead. */
  async function openLine(file) {
    if (isSvpName(file.name)) { openSvp(file); return; }
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = monophonic(smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) })));
    if (!notes.length) { say(`${file.name} has no notes.`); return; }
    suggestChordsFor(notes, `your line (${file.name})`);
  }

  // ── A SynthV project: a track's notes, put on a beat (docs/CONSORT_SVP.md) ──
  async function openSvp(file) {
    let read;
    try { read = svpLines(new Uint8Array(await file.arrayBuffer())); }
    catch (e) { say(`${file.name}: couldn't read it as a SynthV project (${e.message ?? e}).`); return; }
    const name = file.name.replace(/\.svp$/i, "");
    if (!read.tracks.length) { say(`${file.name} has no notes in any track.`); return; }
    const choice = { name, project: read.project, tracks: read.tracks };
    if (read.tracks.length === 1) svpTrack(choice, read.tracks[0].index);
    else { setSvpChoice(choice); say(`${file.name} has ${read.tracks.length} tracks with notes: pick one in the Tune strip.`); }
  }

  function svpTrack(choice, index) {
    setSvpChoice(null);
    const line = svpLine(choice.project, index, { grid: settings.melody.recordGrid, beatsPerBar: bars.barTicks / TPB, ticksPerBeat: TPB });
    if (!line) return;
    const tempo = Math.min(260, Math.max(40, Math.round(line.fit.bpm)));
    setBpm(tempo);
    const source = `${line.name} (${choice.name}.svp)`;
    const warn = choice.project.warnings.length ? ` The reader says: ${choice.project.warnings.join("; ")}.` : "";
    suggestChordsFor(line.notes, source);
    say(`Chords for ${source}: ${line.notes.length} notes, ${line.report}. The tempo is now ${tempo}.${warn}`);
  }

  /** New bars typed: the versions made over the old ones go, except a sheet's own melody, which stays to be voiced again. */
  function editChords(text) {
    setChords(text); setChordsFrom({ kind: "typed" });
    setAVersions([]); setAPick(null);
    const sheetLine = mVersions.length === 1 && mVersions[0].melody.form === "yours";
    if (!sheetLine) { setMVersions([]); setMPick(null); }
  }

  // ── Open…: one picker, the page decides by the file's type (§1.2) ──
  function openAny(file) {
    if (isMusicXmlName(file.name)) openSheet(file);
    else if (isAbcName(file.name)) openAbc(file);
    else if (isLineName(file.name)) openLine(file);
    else say(`${file.name}: Consort opens lead sheets (MusicXML: .musicxml, .xml, .mxl), tunes in ABC (.abc), and lines (MIDI, or a SynthV .svp).`);
  }

  async function openSheet(file) {
    let sh;
    try { sh = readSheet(new Uint8Array(await file.arrayBuffer()), { ticksPerBeat: TPB }); }
    catch (e) { say(`${file.name}: couldn't read it as MusicXML (${e.message ?? e}).`); return; }
    takeSheet(sh, file.name);
  }

  async function openAbc(file) {
    const { book: tunes, added } = addAbcFile([], file.name, new Uint8Array(await file.arrayBuffer()));
    if (!added) { say(`${file.name} has no tunes in ABC (an X: line, a K: line, then notes).`); return; }
    setAbcBook((b) => [...b.filter((t) => t.file !== file.name), ...tunes]); setAbcFolded(false);
    if (added === 1 && !abcBook.length) { pickAbc(tunes[0]); return; }
    say(`${file.name}: ${added} tune${added === 1 ? "" : "s"} in the list under the bars. Search them, pick one, or take one at random.`);
  }

  function pickAbc(tune) {
    if (!tune) return;
    let sh;
    try { sh = readAbcSheet(tune, { ticksPerBeat: TPB }); }
    catch (e) { say(`${tune.title} (${tune.file}): couldn't read it (${e.message ?? e}).`); return; }
    if (!sh.title) sh.title = tune.title;
    setAbcPick(tune.id); setAbcFolded(true);
    takeSheet(sh, tune.file);
    // the stage, what there is to hear now, comes into view (P1.8)
    setTimeout(() => document.querySelector(".ar-stage")?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }

  /** A lead sheet read from a file (MusicXML, or an ABC tune): its melody, chords, key, metre, tempo and pickup. */
  function takeSheet(sh, file) {
    const name = sh.title || file.replace(/\.[^.]+$/, "");
    sh.title = name;
    if (!sh.notes.length) { say(`${file} has no melody notes in its first part.`); return; }
    stop();
    const t = TONICS[tonicPcOf(sh.key)];
    // The tune's mode: its file's (K:Edor), or for a trad tune in plain major or minor, read from its notes
    // around the file's own tonic (a Mixolydian tune written in major).
    let church = CHURCH[sh.modeName] ? sh.modeName : null;
    if (!church && sh.source === "abc") {
      const r = estimateMode(sh.notes, { tonic: ASCII_TONIC(t), mode: sh.key.mode }).mode;
      if (CHURCH[r]) church = r;
    }
    setSheet(sh); setTonic(t); setMode(sh.key.mode); setModal(church);
    setTune({ title: name, composer: sh.composer, time: sh.time, source: sh.source });
    if (sh.tempo) setBpm(Math.round(sh.tempo));
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null); setCVersions([]); setCPick(null);
    const what = `${sh.measures.length} bar${sh.measures.length === 1 ? "" : "s"} of ${sh.time.beats}/${sh.time.beatType}${sh.pickup ? " after a pickup" : ""}, ${ASCII_TONIC(t)} ${church ?? sh.key.mode}${sh.tempo ? `, ${Math.round(sh.tempo)} bpm` : ""}`;
    const warnings = church ? sh.warnings.filter((w) => !/read as/.test(w)) : sh.warnings;
    const warn = warnings.length ? ` The reader says: ${warnings.join("; ")}.` : "";
    // Where a trad tune starts (§3.3, docs/CONSORT_IRISH.md): modal trad chords (the tune's own mode, read from
    // its notes), consonant parts, unless a profile says otherwise.
    const abc = sh.source === "abc";
    let st = settings, lang = language, trad = "";
    if (abc && !settings.profile && (language !== "modal" || settings.shape.tension >= 0.25)) {
      st = sanitizeSettings({ ...settings, language: "modal", shape: { ...settings.shape, tension: Math.min(settings.shape.tension, 0.2) } });
      commit(st); lang = "modal";
      trad = " As a trad tune with no profile chosen, Harmony starts modal and Tension consonant.";
    }
    setFromAbc(abc);
    const fr = exactFrames(sh);
    if (!fr) {
      setChords(""); setChordsFrom({ kind: "suggested" });
      suggestChordsFor(sh.notes, `the melody of ${name}`, { tonic: ASCII_TONIC(t), mode: sh.key.mode, modal: church }, lang, abc);
      say(`Opened ${name}: ${what}, ${sh.notes.length} notes and no chord symbols, so chords are suggested for its melody.${trad}${warn}`);
      return;
    }
    setChords(sh.bars); setChordsFrom({ kind: "sheet" });
    takeLine(sh.notes, `the melody of ${name}`, fr, abc, st);
    say(`Opened ${name}: ${what}, ${sh.notes.length} notes, ${fr.length} chords, arranged at once.${trad}${warn}`);
  }

  function takeLine(notes, lean, fr = frames, abc = false, st = settings) {
    setFromAbc(abc);
    setMVersions([{ index: 0, lean, melody: { notes, form: "yours", roles: [], features: {}, cost: 0 } }]);
    setMPick(0); setMLearned(true); restamp("m");
    voice(notes, seed, fr, st);
  }

  // ── Plugin: record a line (and, if you play them, its chords) from MIDI in ──
  function startRecording() {
    stop();
    const under = withPad && frames.length;
    rec.current = { events: [], hostPlaying: !!host?.playing, passBeats: under ? frames[frames.length - 1].end / TPB : 0 };
    setHeard(0);
    bridge.send("consortRecord", { on: true, bpm });
    if (under) {
      bridge.send("enkerliSetClip", { ...toClip(pad(), frames, bars), loop: true, keep: false });
      if (!host?.playing) bridge.send("consortFreeRun", { on: true, bpm });
    }
    setRecording(true);
    say(`Play a line into the plugin's MIDI input${under ? ": the chords loop under you, and the pass you start in is kept" : ", with chords under it if you like: they become the bars"}. Stop when you're done.`);
  }

  function stopRecording() {
    bridge.send("consortRecord", { on: false });
    bridge.send("consortFreeRun", { on: false });
    setRecording(false);
    const r = rec.current;
    rec.current = null;
    const played = pairNotes(r?.events ?? []);
    if (!played.length) { say("Nothing came in on the plugin's MIDI input. Check that the track sends MIDI to it."); return; }
    const first = played[0].startBeat + 1 / 8;
    const span = r.passBeats || (r.hostPlaying ? 4 : 1);
    const origin = Math.floor(first / span) * span;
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
      const text = framesToBars(found);
      try {
        fr = framesFromLeadsheet(text, { ticksPerBeat: TPB, tonic: ASCII_TONIC(tonic), mode });
        setChords(text); setChordsFrom({ kind: "recorded" });
        chordsNote = ` and ${found.length} chord${found.length === 1 ? "" : "s"} under it (now the bars)`;
      } catch { chordsNote = "; the chords under it didn't read as a progression, so the bars are unchanged"; }
    }
    if (!fr.length) { suggestChordsFor(line, "your line (MIDI in)"); return; }
    takeLine(line, "your line (MIDI in)", fr);
    say(`Recorded ${line.length} notes${chordsNote}. Suggest chords for it if the bars don't fit.`);
  }

  async function learnFromTune(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) }));
    const { line, frames: found } = lineAndChords(notes, { ticksPerBeat: TPB });
    if (!found) { say(`${file.name}: no chords under the tune to detect, so nothing learned. A file with its accompaniment works best.`); return; }
    const m = learnFromExample(melodyModel, line, found, { ticksPerBeat: TPB });
    setMelodyModel(m); saveModel("melody", m);
    say(`Learned from ${file.name}: ${line.length} notes over ${found.length} chords. Only its features are kept.`);
  }

  const setTaste = { melody: setMelodyModel, arrange: setArrangeModel, counter: setCounterModel, harmonize: setChordModel };
  async function importTaste(kind, file) {
    try {
      const m = parsePreferenceModel(await file.text(), kind);
      setTaste[kind](m); saveModel(kind, m);
      say(`Loaded the ${kind} taste from ${file.name} (${m.choices} choices).`);
    } catch (e) { say(`${file.name}: ${e.message}`); }
  }

  /** Resetting the tastes can't be undone (they are learned, pick by pick): the two-tap confirm (DESIGN.md D1). */
  function resetTastes() {
    if (!armedReset) { setArmedReset(true); setTimeout(() => setArmedReset(false), 4000); return; }
    for (const kind of KINDS) { const m = createPreferenceModel(kind); setTaste[kind](m); saveModel(kind, m); }
    setArmedReset(false);
    say("All four tastes are back to their defaults.");
  }

  // ── Profiles (§4) ──
  const profile = profiles.find((p) => p.id === settings.profile) ?? null;
  const changed = profile ? changedLayers(settings, profile) : [];
  /** Profile words take the section's label from the page (TEXTURES), so no id reaches the screen. */
  const wordsOpts = { sectionLabel: (id) => TEXTURES[id]?.label ?? id };
  const profileName = (id) => profiles.find((p) => p.id === id)?.name;
  /** The picker's preview line for a profile: what choosing it would change here, now (review rank 2). */
  const describeProfile = (p) => previewWords(profileChanges(settings, p, wordsOpts));
  /** The words of the profile just chosen, for the remake's status line (it would otherwise say the settings' ids). */
  const profileNote = useRef(null);
  /**
   * Choosing a profile applies at once, like every other control (the rule of time), and Undo takes it back
   * in one step: the picker has already said what it would change, so there is no confirm step to answer.
   */
  function chooseProfile(id) {
    if (!id) { edit((s) => { s.profile = ""; }); profileNote.current = null; say(appliedWords(null, { changes: [] })); return; }
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    const words = appliedWords(p, profileChanges(settings, p, wordsOpts));
    profileNote.current = { id: p.id, words };
    commit((s) => applyProfile(s, p));
    say(`${words}${aVersions.length ? " The versions on screen are remade with it." : ""} Undo takes it back.`);
  }
  const revertLayer = (id) => { if (profile?.layers[id]) commit((s) => withLayer(s, id, profile.layers[id])); };
  function saveProfile(name, layers, id) {
    const p = profileOf(settings, name, { layers, ...(id && { id }), about: id ? profile?.about ?? "" : "" });
    if (!p) return;
    if (BUILT_IN.some((b) => b.id === p.id)) p.id = `${p.id}-mine`;
    const list = [...mine.filter((x) => x.id !== p.id), p];
    setMine(list); saveProfiles(list);
    edit((s) => { s.profile = p.id; });
    say(`Saved the profile “${p.name}” (${layers.join(", ")}) on this device${inPlugin ? " and with this session" : ""}.`);
  }
  function deleteProfile(p) {
    const before = mine;
    const list = mine.filter((x) => x.id !== p.id);
    setMine(list); saveProfiles(list);
    edit((s) => { s.profile = ""; });
    toast(`Deleted the profile “${p.name}”`, { undo: () => { setMine(before); saveProfiles(before); edit((s) => { s.profile = p.id; }); } });
  }
  async function importProfile(file) {
    const r = readProfile(await file.text());
    if (r.error) { say(`${file.name}: ${r.error}.`); return; }
    const p = BUILT_IN.some((b) => b.id === r.profile.id) ? { ...r.profile, id: `${r.profile.id}-imported` } : r.profile;
    const list = [...mine.filter((x) => x.id !== p.id), { ...p, source: p.source === "built in" ? "yours" : p.source }];
    setMine(list); saveProfiles(list);
    say(`Imported the profile “${p.name}”: choose it in the profile menu.`);
  }
  const exportProfile = (p) => save(`${p.name.replace(/[/\\:*?"<>|]/g, "-")}${PROFILE_EXT}`, profileFile(p), "application/json");
  function startFromDefaults() {
    commit((s) => {
      let n = { ...s, profile: "" };
      for (const id of LAYER_IDS) n = withLayer(n, id, {});
      return n;
    });
    say("Every layer is back to its defaults (your tastes are unchanged).");
  }

  // ── Files: every generated thing can be saved as it comes, and all of it at once ──
  const keyLabel = (t = tonic, m = modal ?? mode) => `${ASCII_TONIC(t)} ${m}`;
  const textureFile = sectionId === "sax-soli" ? SAX_COUNT[section.length] : texture.file;
  const markersOf = (fr) => fr.map((f) => ({ tick: f.start, text: f.chord.symbol }));
  const chordTrack = (fr, channel = padChannelOf(settings)) => ({
    name: "Chords", notes: padNotes(fr).map((n) => ({ pitch: n.pitch, startTick: n.startTick, durationTicks: n.durationTicks, velocity: 64, channel })),
  });
  const smf = (tracks, fr) => createMultiTrackSMF(tracks, { bpm, ticksPerBeat: TPB, markers: markersOf(fr), timeSignature: sheet?.time ?? { beats: 4, beatType: 4 } });
  const withChordTrack = (tracks, fr) => (withPad ? [...tracks, chordTrack(fr)] : tracks);
  const partTracks = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes.map((n) => ({ ...n, channel: n.channel ?? p.part.channel })) }));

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
      data: () => smf(withChordTrack([{ name: "Melody", notes: v.melody.notes.map((n) => ({ ...n, channel: 0 })) }], frames), frames),
    };
  }
  function arrangementFile(i) {
    const v = shown[i];
    return {
      name: fileName({ stamp: stamps.a ?? stampOf(), what: `${textureFile} v${i + 1}`, key: keyLabel(), bpm }),
      data: () => smf(withChordTrack(partTracks(v.result), frames), frames),
    };
  }
  const saveMidi = (f) => { save(f.name, f.data(), "audio/midi"); say(`Saved ${f.name}.`); };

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
    return { name: fileName({ stamp, what, key: keyLabel(), bpm, ext: "musicxml" }), score: () => leadsheetScore({ ...scoreBase(), notes: v.melody.notes }) };
  }
  function saveScore(f) {
    let w;
    try { w = f.score(); } catch (e) { say(`Couldn't write the score: ${e.message ?? e}`); return; }
    save(f.name, w.xml, "application/vnd.recordare.musicxml+xml");
    say(`Saved ${f.name}.${w.warnings.length ? ` Notes from the writer: ${w.warnings.join("; ")}.` : ""}`);
  }
  /** Synthesizer V projects (.svp): a track per part, the notes as heard, each part with its voice. */
  function arrangementSvpFile(i, stamp = stamps.a ?? stampOf()) {
    const v = shown[i];
    return {
      name: fileName({ stamp, what: `${textureFile} v${i + 1}`, key: keyLabel(), bpm, ext: "svp" }),
      svp: () => {
        const parts = v.result.parts.map((p) => ({ name: p.part.name, channel: p.part.channel }));
        const written = partTracks(v.result).flatMap((t) => t.notes);
        const played = settings.perform.on ? playedOf(written, false) : written;
        const sung = noteCents(played, tuned(played, frames, tuning).notes);
        return writeSvp(svpTracks(parts, sung, settings.synthv), {
          ticksPerBeat: TPB, bpm, timeSignature: sheet?.time ?? { beats: 4, beatType: 4 }, barStart: sheet?.pickup ?? 0,
        });
      },
    };
  }
  function saveSvp(f) {
    let w;
    try { w = f.svp(); } catch (e) { say(`Couldn't write the SynthV project: ${e.message ?? e}`); return; }
    save(f.name, w.text, "application/json");
    say(`Saved ${f.name} (${settings.perform.on ? "as played" : "as written"}${tuning !== "equal" ? ", tuned" : ""}).${w.warnings.length ? ` Notes from the writer: ${w.warnings.join("; ")}.` : ""}`);
  }

  /** Everything as one zip: chords, each version of each kind, the tastes, the session. */
  function downloadAll() {
    const stamp = stampOf();
    const root = `Consort ${stamp} - all`;
    const files = [];
    if (frames.length) files.push(chordsFile(stamp));
    cVersions.forEach((_, i) => files.push(chordVersionFile(i)));
    mVersions.forEach((_, i) => files.push(melodyFile(i)));
    aVersions.forEach((_, i) => files.push(arrangementFile(i)));
    const entries = files.map((f) => ({ name: `${root}/${f.name}`, data: f.data() }));
    const scores = aVersions.map((_, i) => arrangementScoreFile(i));
    if (mPick !== null && frames.length) scores.push(leadsheetScoreFile(mPick));
    for (const f of scores) {
      try { entries.push({ name: `${root}/${f.name}`, data: f.score().xml }); } catch { /* a score that can't be written: the MIDI is there */ }
    }
    const projects = aVersions.map((_, i) => arrangementSvpFile(i));
    for (const f of projects) {
      try { entries.push({ name: `${root}/${f.name}`, data: f.svp().text }); } catch { /* the MIDI is there */ }
    }
    const tastes = { chord: chordModel, melody: melodyModel, voicing: arrangeModel, counterpoint: counterModel };
    for (const [k, m] of Object.entries(tastes)) entries.push({ name: `${root}/tastes/${k}-taste.json`, data: serializePreferenceModel(m) });
    // In a browser the picks are kept on this device (choices.js); the zip carries them as one suite library
    // item, ready to drop into the library folder. In the plugin they are already in the folder.
    const picks = inPlugin ? null : browserChoiceItem();
    if (picks) entries.push({ name: `${root}/choices/consort-picks.choice-log.json`, data: JSON.stringify(picks, null, 1) });
    entries.push({ name: `${root}/session.consort.json`, data: JSON.stringify(sessionState(), null, 2) });
    save(`${root} - ${keyLabel()}, ${bpm} bpm.zip`.replace(/[/\\:*?"<>|]/g, "-"), makeZip(entries), "application/zip");
    say(`Saved ${files.length} MIDI file${files.length === 1 ? "" : "s"}${scores.length ? `, ${scores.length} score${scores.length === 1 ? "" : "s"} (MusicXML)` : ""}${projects.length ? `, ${projects.length} SynthV project${projects.length === 1 ? "" : "s"}` : ""}, the four tastes${picks ? `, your ${picks.payload.choices.length} pick${picks.payload.choices.length === 1 ? "" : "s"}` : ""} and the session, in one zip.`);
  }

  // ── The session: this piece, kept by the host, or as a .consort.json file in a browser (§10) ──
  function sessionState() {
    return {
      v: 1, chords, sheet, tune, modal, fromAbc, tonic, mode, bpm, settings, profiles: mine, waitForHost, direction, stamps, chordsFrom, stage,
      tastes: {
        melody: serializePreferenceModel(melodyModel), arrange: serializePreferenceModel(arrangeModel),
        counter: serializePreferenceModel(counterModel), harmonize: serializePreferenceModel(chordModel),
      },
      melodies: { versions: mVersions, pick: mPick, learned: mLearned },
      // Each arrangement's candidate voicings are what it was chosen from: most of its size, and nothing needs them again.
      arrangements: { versions: aVersions.map(({ result: { candidates, ...result }, ...v }) => ({ ...v, result })), pick: aPick, learned: aLearned, seed: aSeed },
      chordVersions: cLine && cVersions.length ? { line: cLine, versions: cVersions, learned: cLearned, pick: cPick } : null,
      playing: playing ?? resumeId,
    };
  }

  function restore(s) {
    if (typeof s.chords === "string") setChords(s.chords);
    if (s.sheet && Array.isArray(s.sheet.harmonies) && Array.isArray(s.sheet.measures) && s.sheet.time) setSheet(s.sheet);
    if (s.fromAbc === true) setFromAbc(true);
    if (TONICS.includes(s.tonic)) setTonic(s.tonic);
    if (s.mode === "major" || s.mode === "minor") setMode(s.mode);
    setModal(CHURCH[s.modal] ? s.modal : null);
    setTune(s.tune && typeof s.tune.title === "string" && s.tune.time ? s.tune : s.sheet?.title && s.sheet.time ? { title: s.sheet.title, composer: s.sheet.composer, time: s.sheet.time } : null);
    if (Number(s.bpm) > 0) setBpm(Number(s.bpm));
    // An older session kept the section, busier lines, chords under it, tuning and harmony style beside the settings.
    const st = sanitizeSettings(s.settings, s);
    lastVoiceKey.current = null; // what comes back isn't a change to remake for
    setSettings(st); history.current = { past: [], future: [], at: 0 };
    if (typeof s.waitForHost === "boolean") setWaitForHost(s.waitForHost);
    if (DIRECTIONS.includes(s.direction)) setDirection(s.direction);
    // The session's profiles (and an older session's setups) join the device's.
    const theirs = [...(Array.isArray(s.profiles) ? s.profiles : []), ...(Array.isArray(s.setups) ? s.setups.map(setupToProfile).filter(Boolean) : [])];
    if (theirs.length) setMine((cur) => { const list = mergeProfiles(cur, theirs); saveProfiles(list); return list; });
    const set = { melody: setMelodyModel, arrange: setArrangeModel, counter: setCounterModel, harmonize: setChordModel };
    for (const kind of Object.keys(set)) {
      try {
        if (s.tastes?.[kind]) { const m = parsePreferenceModel(s.tastes[kind], kind); set[kind](m); saveModel(kind, m); }
      } catch { /* a damaged taste: keep this device's */ }
    }
    if (s.stamps && typeof s.stamps === "object") setStamps({ c: s.stamps.c ?? null, m: s.stamps.m ?? null, a: s.stamps.a ?? null });
    if (s.chordsFrom && typeof s.chordsFrom.kind === "string") setChordsFrom(s.chordsFrom);
    const pickIn = (p, list) => (Number.isInteger(p) && p >= 0 && p < list.length ? p : null);
    const ms = Array.isArray(s.melodies?.versions) ? s.melodies.versions.filter((v) => Array.isArray(v?.melody?.notes)) : [];
    const as = (Array.isArray(s.arrangements?.versions) ? s.arrangements.versions.filter((v) => Array.isArray(v?.result?.parts)) : [])
      .map((v) => (v.edits === undefined ? v : { ...v, edits: sanitizeEdits(v.edits) }));
    const cs = Array.isArray(s.chordVersions?.versions) && Array.isArray(s.chordVersions.line?.notes)
      ? s.chordVersions.versions.filter((v) => Array.isArray(v?.suggestion?.frames)) : [];
    if (ms.length) { setMVersions(ms); setMPick(pickIn(s.melodies.pick, ms)); setMLearned(s.melodies.learned !== false); }
    else if (Array.isArray(s.melody) && s.melody.length) {
      setMVersions([{ index: 0, lean: "the line kept with this session", melody: { notes: s.melody, form: "yours", roles: [], features: {}, cost: 0 } }]);
      setMPick(0); setMLearned(true);
    }
    if (as.length) { setAVersions(as); setAPick(pickIn(s.arrangements.pick, as)); setALearned(s.arrangements.learned !== false); }
    else if (s.arrangement?.result) { setAVersions([s.arrangement]); setAPick(0); setALearned(true); }
    if (Number.isFinite(Number(s.arrangements?.seed))) setASeed(Number(s.arrangements.seed));
    if (cs.length) {
      setCLine({ style: st.language, ...s.chordVersions.line }); setCVersions(cs); setCLearned(s.chordVersions.learned !== false);
      setCPick(pickIn(s.chordVersions.pick, cs));
    }
    setStage(STAGES[s.stage] ? s.stage : as.length ? "arrangement" : ms.length > 1 ? "melody" : cs.length ? "chords" : "arrangement");
    const m = /^([cma])(\d+)$/.exec(s.playing ?? "");
    const ls = { c: cs, m: ms, a: as };
    setResumeId(m && Number(m[2]) < ls[m[1]].length ? s.playing : null);
  }
  async function openSession(file) {
    let s;
    try { s = JSON.parse(await file.text()); } catch { say(`${file.name} isn't a Consort session (not JSON).`); return; }
    if (!s || s.v !== 1) { say(`${file.name} isn't a Consort session.`); return; }
    stop(); restore(s);
    say(`Opened the session ${file.name}.`);
  }

  const trace = arrangement?.trace.notes ?? [];
  const current = note !== null ? trace.find((t) => t.tick === note) : null;
  const melodyAsPart = (notes) => [{ name: "Melody", notes }];
  const partsOf = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes }));
  /** Each version's voice leading at its chord changes (meters and, when asked for, on the grid). */
  const vl = useMemo(() => shown.map((v) => (!lines && frames.length > 1 ? voiceLeading(partsOf(v.result), frames) : null)),
    [shown, lines, frames]); // eslint-disable-line react-hooks/exhaustive-deps
  const degreesOf = (parts, fr) => (prefs.degrees && fr?.length ? parts.map((p) => labelLine(p.notes, fr, { ticksPerBeat: TPB })) : undefined);
  const allNotes = (r) => {
    const li = leadIndex(r.parts.map((p) => p.part));
    return r.parts.flatMap((p, i) => p.notes.map((n) => ({
      ...n, part: p.part.name, channel: n.channel ?? p.part.channel, pan: (i - (r.parts.length - 1) / 2) * 0.3, ...(i === li && { lead: true }),
    })));
  };
  const chosen = arrangement ? allNotes(arrangement) : melody;

  /** Each part's mute or solo in this texture (by part name): what is heard, never what is written. */
  const partStates = settings.mutes[sectionId] ?? {};
  /** The parts not heard, by name: dimmed on the grids and the legend (UX test P2.7). */
  const silentParts = Object.values(partStates).includes("solo")
    ? (partNames ?? []).filter((n) => partStates[n] !== "solo") : Object.keys(partStates).filter((n) => partStates[n] === "mute");
  const mutesKey = JSON.stringify(partStates);
  const setPartState = (name, st) => {
    const off = partStates[name] === st;
    edit((s) => {
      const m = { ...(s.mutes[sectionId] ?? {}) };
      if (m[name] === st) delete m[name]; else m[name] = st;
      s.mutes[sectionId] = m;
    });
    say(off ? `${name} ${st === "mute" ? "unmuted" : "no longer soloed"}.`
      : st === "mute" ? `${name} muted: not heard or sent, kept in the score.` : `${name} soloed: heard alone, the others kept in the score.`);
  };

  // Each version in words and meters (§6.2, §7.1): from the arrangement as voiced, with the roles its parts play.
  const roleWords = roleLines(section, settings.roles[sectionId]);
  const cards = useMemo(() => {
    const cs = aVersions.map((v, i) => {
      if (lines || !frames.length) return { headline: v.lean, shape: null };
      const { shape } = measuresOf(v.result, frames);
      return { headline: headlineOf(v.result, frames, roleWords), shape, meanSemis: vl[i] ? voiceLeadingSummary(vl[i]).meanSemis : undefined,
        techniques: v.result.trace?.summary?.techniques };
    });
    if (lines || !frames.length) return cs;
    const heads = batchHeadlines(cs);
    return cs.map((c, i) => ({ ...c, headline: heads[i] }));
  }, [aVersions, frames, lines, vl, stable(roleWords)]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The Texture slider's targets, as ticks on the meters: what the person asked for. */
  const targets = {
    ...(settings.shape.independence > 0 && { with: Math.max(0, 0.75 - settings.shape.independence * 0.5) }),
    ...(settings.shape.space > 0 && sectionStyle(section ?? []) === "soli" && { rests: settings.shape.space * 0.5 }),
  };

  // The Texture layer's effect line: what the controls did to the version shown, against before the last remake (§7.2).
  const shownShape = cards[aPick ?? 0]?.shape;
  const prevShape = useRef({ key: null, shape: null, last: null });
  if (shownShape && prevShape.current.key !== voiceKey) prevShape.current = { key: voiceKey, shape: prevShape.current.last, last: shownShape };
  else if (shownShape) prevShape.current.last = shownShape;
  const was = prevShape.current.shape;
  const textureEffect = shownShape ? [
    `Tension ${TENSION_WORDS[tensionZone(settings.shape.tension)]}: ${Math.round(shownShape.outsideChord * 100)}% of notes outside the chord${was ? ` (was ${Math.round(was.outsideChord * 100)}%)` : ""}`,
    `${Math.round(shownShape.withLead * 100)}% moving with the melody${was ? ` (was ${Math.round(was.withLead * 100)}%)` : ""}`,
    sectionStyle(section ?? []) === "soli" ? `parts rest ${Math.round(shownShape.resting * 100)}%` : "",
  ].filter(Boolean).join(" · ") + ` (version ${(aPick ?? 0) + 1}).` : "";

  // ── Plugin wiring ──
  useEffect(() => {
    if (!inPlugin) return undefined;
    const offs = [
      bridge.on("state", (s) => { if (s && s.v === 1) restore(s); setHydrated(true); }),
      bridge.on("transport", (t) => {
        transportAt.current = { beat: t.beat, at: performance.now(), bpm: t.bpm, travel: t.travel, direction: t.direction };
        setHost((h) => (h && h.bpm === t.bpm && h.playing === t.playing && h.audition === t.audition
          ? h : { bpm: t.bpm, playing: !!t.playing, audition: t.audition ?? "off" }));
      }),
      bridge.on("consortCapture", (d) => {
        if (!rec.current) return;
        rec.current.events.push(...(d?.events ?? []));
        setHeard(rec.current.events.filter((e) => e.on).length);
      }),
      // A pick the suite library folder refused (no home folder, a full disk): say so, since the pick was
      // announced as noted. The taste learned from it all the same.
      bridge.on("enkerliLibrarySaved", (r) => { if (r && r.ok === false) say(`Couldn't note that pick in the suite library: ${r.error ?? "unknown error"}.`); }),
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

  const auditionOn = !host || (host.audition ?? "off") !== "off";
  const performKey = JSON.stringify(settings.perform);
  useEffect(() => {
    if (!inPlugin || !hydrated || playing || recording || auditionOn) return;
    if (chosen?.length) sendClip(chosen, true);
    else bridge.send("enkerliClearClip", {});
  }, [hydrated, playing, recording, auditionOn, melody, arrangement, withPad, padChannel, frames, sheet, performKey, mutesKey, bpm, tuning]); // eslint-disable-line react-hooks/exhaustive-deps

  // A change to how it's played, or to the versions themselves (a remake), is heard at once.
  useEffect(() => {
    const c = nowPlaying.current;
    if (!playing || !c || c.id !== playing) return undefined;
    const t = setTimeout(() => {
      // The notes of a remade version are its new ones.
      const k = /^a(\d+)$/.exec(playing);
      const notes = k && shown[Number(k[1])] ? allNotes(shown[Number(k[1])].result) : c.notes;
      if (inPlugin) { nowPlaying.current = { ...c, notes }; sendClip(notes, false, c.fr); } else start(c.id, notes, c.fr, playhead.get().tick ?? undefined);
    }, inPlugin ? 100 : 300);
    return () => clearTimeout(t);
  }, [performKey, mutesKey, shown, tuning, withPad, padChannel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Settings and preferences stay on this device; the plugin hears the waiting choice.
  useEffect(() => { try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* blocked */ } }, [settings]);
  useEffect(() => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* blocked */ } }, [prefs]);
  useEffect(() => {
    try { localStorage.setItem(WAIT, waitForHost ? "1" : "0"); } catch { /* blocked */ }
    if (inPlugin && hydrated) bridge.send("consortWaitForHost", { on: waitForHost });
  }, [waitForHost, hydrated]);
  useEffect(() => {
    if (inPlugin && hydrated) bridge.send("consortDirection", { direction });
  }, [direction, hydrated]);

  useEffect(() => {
    if (host?.playing && host.bpm > 0 && Math.round(host.bpm) !== bpm) setBpm(Math.round(host.bpm));
  }, [host]); // eslint-disable-line react-hooks/exhaustive-deps

  // The session goes to the host: a new batch, a pick or an audition at once; typing settles for 400 ms.
  const pendingState = useRef(null);
  const sentShape = useRef(null);
  const flushState = () => {
    const p = pendingState.current;
    pendingState.current = null;
    if (p) bridge.send("enkerliState", p);
  };
  useEffect(() => {
    if (!inPlugin || !hydrated) return undefined;
    pendingState.current = sessionState();
    const shape = [mVersions, mPick, aVersions, aPick, cVersions, playing, resumeId];
    const now = !sentShape.current || shape.some((x, i) => x !== sentShape.current[i]);
    sentShape.current = shape;
    const t = setTimeout(flushState, now ? 0 : 400);
    return () => clearTimeout(t);
  }, [hydrated, chords, sheet, tune, modal, fromAbc, tonic, mode, bpm, settings, mine, waitForHost, direction, stamps, chordsFrom, stage, aSeed, cPick,
    melodyModel, arrangeModel, counterModel, chordModel, mVersions, mPick, mLearned, aVersions, aPick, aLearned,
    cLine, cVersions, cLearned, playing, resumeId]); // eslint-disable-line react-hooks/exhaustive-deps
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

  useEffect(() => {
    if (!resumeId || !host) return;
    if ((host.audition ?? "off") !== "off" && !playing) setPlaying(resumeId);
    setResumeId(null);
  }, [resumeId, host]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The stage: what is waiting for a choice (§6.1) ──
  const stageCount = { chords: cVersions.length, melody: mVersions.length > 1 ? mVersions.length : 0, arrangement: shown.length };
  const onStage = stageCount[stage] ? stage : (["arrangement", "melody", "chords"].find((k) => stageCount[k]) ?? "arrangement");
  /** Play one of the stage's versions by its index (keys 1-6, the transport's Play). */
  function playIndex(i) {
    if (onStage === "arrangement" && shown[i]) toggle(`a${i}`, allNotes(shown[i].result));
    else if (onStage === "melody" && mVersions[i]) toggle(`m${i}`, mVersions[i].melody.notes);
    else if (onStage === "chords" && cVersions[i]) toggle(`c${i}`, cLine.notes, cVersions[i].suggestion.frames);
  }
  const pickIndex = (i) => (onStage === "arrangement" ? pickArrangement(i) : onStage === "melody" ? pickMelody(i) : pickChords(i));
  const stagePick = onStage === "arrangement" ? aPick : onStage === "melody" ? mPick : cPick;
  const transportIndex = stagePick ?? (width === "narrow" ? step : 0);
  // Keys: 1-6 play a version (A/B at the same spot), Space plays or pauses (Shift+Space: from the start), Enter picks the focused card, C compares (§6.2).
  const keys = useRef(null);
  const toggleCompare = () => setCompare((c) => { say(c.on ? "Compare off: every version shown." : "Compare: tick two versions to see them side by side."); return { on: !c.on, sel: [] }; });
  /** The header's Play and Pause, and Space: play the stage's version from the cue, or pause where it is. */
  const playOrPause = () => (playing ? pause() : stageCount[onStage] ? playIndex(transportIndex) : say(nothingToPlay));
  /** Shift+Space: back to the start, playing. */
  const startOver = () => { seek(0, true); if (!playing && stageCount[onStage]) playIndex(transportIndex); };
  keys.current = { toggleCompare, playIndex, pickIndex, onStage, transportIndex, playing, stop, playOrPause, startOver, count: stageCount[onStage], undo };
  useEffect(() => {
    const on = (e) => {
      const t = e.target;
      // ⌘Z / Ctrl+Z undo a setting, ⇧⌘Z / Ctrl+Y redo it; never while typing in a field (P1.4)
      const typing = t.closest?.("textarea, [contenteditable], select") || (t.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes(t.type));
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !typing && (e.key === "z" || e.key === "Z" || e.key === "y")) {
        e.preventDefault(); keys.current.undo(e.key === "y" || e.shiftKey); return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || t.closest?.("input, select, textarea, [contenteditable]")) return;
      const k = keys.current;
      if (/^[1-6]$/.test(e.key) && Number(e.key) <= k.count) { e.preventDefault(); k.playIndex(Number(e.key) - 1); return; }
      if (e.key === " " && !t.closest?.("button, a, summary, [role=radio]")) { e.preventDefault(); if (e.shiftKey) k.startOver(); else k.playOrPause(); return; }
      if (e.key === "Enter" && t.dataset?.card !== undefined) { e.preventDefault(); k.pickIndex(Number(t.dataset.card)); return; }
      if ((e.key === "c" || e.key === "C") && k.onStage === "arrangement" && !t.closest?.("button")) k.toggleCompare();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);

  // The header's menus (profile, Keep, host) close on a click elsewhere or Escape, as menus do.
  useEffect(() => {
    const close = (keep) => document.querySelectorAll("details.ar-menu[open]").forEach((d) => { if (d !== keep) d.open = false; });
    const click = (e) => close(e.target.closest?.("details.ar-menu"));
    const key = (e) => {
      if (e.key !== "Escape") return;
      const open = e.target.closest?.("details.ar-menu[open]");
      close(null);
      open?.querySelector("summary")?.focus();
    };
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, []);

  // The lineage line (§6.1): what each kind's pick is, each bringing its versions back.
  const chordsValue = chordsFrom.kind === "suggested" && cPick !== null ? `${LETTER(cPick)} (${cLine?.style ?? chordsFrom.language})`
    : chordsFrom.kind === "suggested" ? (cVersions.length ? "choosing" : "suggested")
    : { typed: "as typed", "made-up": `made up (${chordsFrom.language})`, sheet: "the sheet's", recorded: "played in" }[chordsFrom.kind] ?? "as typed";
  const melodyValue = mPick === null ? (mVersions.length ? "choosing" : "none yet")
    : mVersions[mPick].melody.form === "yours" ? (tune ? tune.title : "your line") : `${LETTER(mPick)} (${mVersions[mPick].melody.form})`;
  const lineage = [
    { kind: "chords", label: "Chords", value: chordsValue, available: cVersions.length > 0 },
    { kind: "melody", label: "Melody", value: melodyValue, available: mVersions.length > 1 },
    { kind: "arrangement", label: TEXTURES[sectionId].label, value: aPick !== null ? `version ${aPick + 1}` : shown.length ? `${shown.length} to choose from` : "none yet", available: shown.length > 0 },
  ];

  const tuneFolded = width === "narrow" && aVersions.length > 0 && !tuneOpen;
  /** Something to choose from has been made: chords, melodies or arrangements (layers and the start strip follow it). */
  const madeAny = cVersions.length > 0 || mVersions.length > 0 || aVersions.length > 0;
  /** Why Play has nothing to play: said on the button and in the status line when it's pressed. */
  const nothingToPlay = frames.length ? "Nothing to play yet: write a melody first, then pick one to hear it arranged." : "Nothing to play yet: open a tune or type some chords first.";
  /** The start strip: shown until anything is made or opened, unless the person hid it (review rank 1). */
  const showStart = !startHidden && hydrated && !madeAny && !cLine && !tune && !melody;
  // Opened after this click has gone by: the page's click-outside rule closes any menu the click wasn't in.
  const openProfiles = () => setTimeout(() => {
    const d = profilePicker.current;
    if (!d) return;
    d.open = true;
    d.scrollIntoView?.({ block: "nearest" });
    d.querySelector("summary")?.focus();
  }, 0);
  /** The next useful action is the one primary button (§5.1). */
  const primary = !frames.length && !melody ? (cLine ? null : "open") : !melody ? "melody" : !aVersions.length ? "voice" : null;

  // ── Layers: wide, any open; medium, one at a time; narrow, the one in the sheet ──
  const toggleLayer = (id) => {
    userLayers.current.add(id);
    if (width === "narrow") { setSheetLayer((x) => (x === id ? null : id)); return; }
    setOpenLayers((o) => (width === "medium" ? { harmony: false, section: false, texture: false, feel: false, [id]: !o[id] } : { ...o, [id]: !o[id] }));
  };
  // The layer that acts on what is being chosen opens: chords → Harmony, an arrangement → Texture; choosing
  // melodies opens the melody writing fold. A layer the person opened or closed stays as they left it.
  // Until there is something to choose, every layer stays closed: the start strip and the aside's note say
  // where to begin (experience review, rank 1). The melody fold folds again once a melody is picked, unless
  // the person opened it themselves.
  useEffect(() => {
    const fold = melodyFold.current;
    if (fold && onStage === "melody" && width !== "narrow" && !fold.open) { fold.open = true; melodyAuto.current = true; }
    if (fold && onStage !== "melody" && melodyAuto.current) { fold.open = false; melodyAuto.current = false; }
    if (width === "narrow") return;
    const want = { harmony: onStage === "chords", section: false, texture: onStage === "arrangement" && aVersions.length > 0, feel: false };
    setOpenLayers((o) => {
      if (width === "medium" && userLayers.current.size) return o;
      const n = { ...want };
      for (const id of userLayers.current) n[id] = o[id];
      return Object.keys(n).every((k) => !!n[k] === !!o[k]) ? o : n;
    });
  }, [onStage, width, aVersions.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Which card's This one is the primary button: the one playing, else the one focused, else the first not chosen. */
  const primaryCard = (prefix, count, picked) => {
    const p = typeof playing === "string" && playing.startsWith(prefix) ? Number(playing.slice(1)) : NaN;
    if (Number.isInteger(p) && p !== picked) return p;
    const f = focusCard[prefix];
    if (f !== undefined && f < count && f !== picked) return f;
    return picked === 0 ? (count > 1 ? 1 : -1) : 0;
  };
  const layerProps = (id) => ({
    id, open: width === "narrow" ? sheetLayer === id : !!openLayers[id], onToggle: () => toggleLayer(id),
    changed: changed.includes(id), onRevert: () => revertLayer(id),
  });
  // The Harmony layer's offer: chords suggested in another language, suggested again in this one (§3.1).
  const offer = cLine && chordsFrom.kind === "suggested" && (cLine.style ?? language) !== language
    ? { label: `The chords came from ${cLine.style}: suggest them again in ${language}`, onClick: () => suggestChordsFor(cLine.notes, cLine.source, cLine.key, language, !!cLine.abc) }
    : null;
  const readings = !parsed.error && tuning !== "equal" && !adaptiveOf(tuning) ? <Readings frames={frames} tuning={tuning} /> : null;

  // The heard line, with each changed chord marked by the colour that changed it (§3.5).
  const marks = new Map((parsed.edits ?? []).map((e) => [e.index, e]));
  // The heard line with its bar lines, as the Bars field writes them (UX test P3): a chord held over bars
  // gets one | per bar line it crosses, so the line reads against the bars above.
  const heardBar = (t) => Math.floor((t - (sheet?.pickup ?? 0)) / (bars.barTicks ?? 1920));
  const heardLine = frames.map((f, i) => {
    const e = marks.get(i);
    const crossed = i ? heardBar(f.start) - heardBar(frames[i - 1].start) : 0;
    return (
      <span key={i} className={e ? "ar-heard-changed" : undefined} title={e ? `${e.from} → ${e.to}: ${COLOUR_SHORT[e.colour]}` : undefined}>
        {i ? (crossed > 0 ? ` ${"| ".repeat(crossed)}` : " ") : ""}{f.chord.symbol}{e && <sup className="ar-mark">{COLOUR_MARK[e.colour]}</sup>}
      </span>
    );
  });

  const compareSel = compare.sel.filter((i) => shown[i]);
  const versionsHere = onStage === "arrangement" ? shown : onStage === "melody" ? mVersions : cVersions;
  const stepShown = Math.min(step, Math.max(0, versionsHere.length - 1));
  /** Narrow: one version at a time, with ◀ ▶ (§8). */
  const visible = (i) => width !== "narrow" || i === stepShown;

  // ── The version in view while a layer covers the stage (review rank 3) ──
  // Narrow: the layer sheet sits over the stage; medium: the open layer pushes the cards out of sight.
  // Which version: narrow, the one ◀ ▶ shows; otherwise the one playing, then the one focused, then the one
  // chosen, then the first.
  const layerCovers = width === "narrow" ? !!sheetLayer : width === "medium" && Object.values(openLayers).some(Boolean);
  const inViewIndex = (() => {
    if (onStage !== "arrangement" || !shown.length) return -1;
    if (width === "narrow") return stepShown;
    const p = typeof playing === "string" && playing.startsWith("a") ? Number(playing.slice(1)) : NaN;
    for (const i of [p, focusCard.a, aPick, 0]) if (Number.isInteger(i) && shown[i]) return i;
    return -1;
  })();
  const inView = layerCovers && inViewIndex >= 0 ? (() => {
    const i = inViewIndex, card = cards[i] ?? {};
    return (
      <InView index={i} count={shown.length} headline={card.headline} stale={!!shown[i].stale}
        meters={card.shape ? metersOf(card.shape, vl[i], targets) : null} playing={playing === `a${i}`}
        onPlay={() => toggle(`a${i}`, allNotes(shown[i].result))} onStep={width === "narrow" ? setStep : undefined} />
    );
  })() : null;

  const layerPanel = (
    <>
      <HarmonyLayer settings={settings} edit={edit} edits={parsed.edits ?? []} notes={parsed.notes ?? []} reach={reach} offer={offer} layer={layerProps("harmony")} />
      <SectionLayer settings={settings} edit={edit} sectionId={sectionId} lines={lines} section={section} partNames={partNames}
        partStates={partStates} onPartState={setPartState} tonic={tonic} mode={mode} layer={layerProps("section")}
        synthv={<SynthVVoices parts={partNames} synthv={settings.synthv} edit={edit} voices={SYNTHV_VOICES} />} />
      <TextureLayer settings={settings} edit={edit} sectionId={sectionId} lines={lines} effect={textureEffect} layer={layerProps("texture")} />
      <FeelLayer settings={settings} edit={edit} midi={inPlugin || !!midiOut} inPlugin={inPlugin} bpm={bpm} onBpm={setBpm}
        singer={melody?.some((n) => n.detune !== undefined || n.sung)} readings={readings} layer={layerProps("feel")} />
    </>
  );

  return (
    <div className={`es-app ar-app ar-w-${width}${inPlugin ? " ar-plugin" : ""}${dragging ? " ar-dropping" : ""}${headOpen ? " ar-head-open" : ""}`} ref={appRef}
      onDragOver={(e) => { if ([...(e.dataTransfer?.types ?? [])].includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (!files.length) return;
        e.preventDefault(); setDragging(false);
        files.forEach(openAny);
      }}>
      <header className="ar-head">
        <h1 className="ar-brand">Consort</h1>
        <ProfileMenu profiles={profiles} current={settings.profile} changed={changed} onChoose={chooseProfile} onSave={saveProfile}
          onDelete={deleteProfile} onExport={exportProfile} onImport={importProfile} FileButton={FileButton}
          describe={describeProfile} pickerRef={profilePicker}
          onRevertAll={() => { if (profile) commit((s) => applyProfile(s, profile)); }} onDefaults={startFromDefaults} />
        <div className="ar-transport" role="group" aria-label="Transport">
          {/* The suite's shared Play and Pause: its state in words and where it is. Always pressable: with nothing to play, a press says why (review rank 1; touch has no tooltips) */}
          <SharedTransport playing={!!playing} waiting={inPlugin && !!playing && host?.audition === "waiting"}
            beatsPerBar={bars.barTicks / TPB} unavailable={!stageCount[onStage] && !playing ? nothingToPlay : null} onToggle={playOrPause}
            directions={inPlugin ? DIRECTIONS : ["forward"]} direction={inPlugin ? direction : "forward"} onDirection={setDirection} />
          {width === "narrow" && (
            <button type="button" className="es-btn ar-head-more" aria-expanded={headOpen} aria-label="Tempo, Played, sound and theme"
              onClick={() => setHeadOpen((x) => !x)}>⋯</button>
          )}
          <label className="ar-field ar-narrow ar-tempo ar-head-extra"><span className="es-sr-only">Tempo</span>
            <input className="es-control es-num" type="number" min="40" max="260" value={bpm} aria-label="Tempo (bpm)" onChange={(e) => setBpm(Number(e.target.value) || 120)} />
          </label>
          <span className="ar-head-extra"><PlayedSwitch settings={settings} edit={edit} small /></span>
          {!inPlugin && hasWebMidi() && (
            <label className="ar-field ar-head-extra"><span className="es-sr-only">Sound</span>
              <select className="es-control" aria-label="Sound" value={midiOut} onChange={async (e) => {
                const v = e.target.value;
                if (v === "?") {
                  try {
                    const o = await midiOutputs();
                    setOuts(o);
                    say(o.length ? `MIDI outputs: ${o.map((x) => x.name).join(", ")}. Choose one under Sound.` : "No MIDI outputs found.");
                  } catch { say("This browser didn't allow MIDI."); }
                  return;
                }
                stop(); setMidiOut(v);
              }}>
                <option value="">Sound: this page</option>
                {outs.map((o) => <option key={o.id} value={o.id}>MIDI out: {o.name}</option>)}
                <option value="?">{outs.length ? "Look for MIDI outputs again…" : "Find MIDI outputs…"}</option>
              </select>
            </label>
          )}
          {inPlugin && <HostChip host={host} playing={playing} bpm={bpm} waitForHost={waitForHost} setWaitForHost={setWaitForHost} onStop={stop} />}
        </div>
        <span className="ar-head-extra"><KeepMenu {...{
          frames, mPick, aPick, cVersions, lines, chordModel, melodyModel, arrangeModel, counterModel, armedReset, prefs, setPrefs,
          onAll: downloadAll, onChords: () => saveMidi(chordsFile()), onMelody: () => saveMidi(melodyFile(mPick)),
          onMidi: () => saveMidi(arrangementFile(aPick)), onScore: () => saveScore(arrangementScoreFile(aPick)), onSvp: () => saveSvp(arrangementSvpFile(aPick)),
          onLeadsheet: () => saveScore(leadsheetScoreFile(mPick)), onSession: () => save(`Consort ${stampOf()} - ${tune?.title ?? keyLabel()}.consort.json`.replace(/[/\\:*?"<>|]/g, "-"), JSON.stringify(sessionState(), null, 2), "application/json"),
          onOpenSession: openSession, onTaste: (name, m) => save(`${name}-taste.json`, serializePreferenceModel(m), "application/json"),
          onImportTaste: async (f) => {
            let k;
            try { k = JSON.parse(await f.text()).kind; } catch { say(`${f.name} isn't a taste file (not JSON).`); return; }
            importTaste(KINDS.includes(k) ? k : "melody", f);
          },
          onLearn: learnFromTune, onReset: resetTastes, FileButton,
        }} /></span>
        <span className="ar-head-extra"><PrefsMenu prefs={prefs} setPrefs={setPrefs} /></span>
        <span className="ar-head-extra"><Cluster densityTarget={appRef} /></span>
      </header>

      <div className="ar-work">
        <main className="ar-main">
          {showStart && (
            <StartStrip
              openButton={<FileButton label="Open…" accept={OPEN_ACCEPT} patterns={OPEN_PATTERNS} onFile={openAny} multiple />}
              onMakeChords={newProgression} onWriteMelody={writeMelodies} canWrite={frames.length > 0}
              onProfiles={openProfiles}
              onHide={() => { saveStartHidden(); setStartHidden(true); say("The start strip is hidden on this device. The Tune strip has the same buttons."); }} />
          )}
          <section className="es-panel ar-tune" aria-labelledby="tune-h">
            <div className="ar-tune-head">
              <h2 id="tune-h" className="es-eyebrow">Tune</h2>
              <span className="ar-tune-title">{tune ? <><strong>{tune.title}</strong>{tune.composer ? ` (${tune.composer})` : ""} · {tune.time.beats}/{tune.time.beatType}</> : cLine && !frames.length ? cLine.source : "Your chords"}</span>
              <label className="ar-field ar-inline"><span>Key</span>
                <select className="es-control" value={tonic} onChange={(e) => setTonic(e.target.value)}>{TONICS.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="ar-field ar-inline"><span className="es-sr-only">Mode</span>
                <select className="es-control" aria-label="Mode" value={modal ?? mode} onChange={(e) => {
                  const v = e.target.value;
                  if (CHURCH[v]) { setModal(v); setMode(CHURCH[v]); } else { setModal(null); setMode(v); }
                }}>
                  <option value="major">major</option><option value="minor">minor</option>
                  {Object.keys(CHURCH).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              {tuneFolded && <button type="button" className="es-btn es-small" aria-expanded="false" onClick={() => setTuneOpen(true)}>Edit tune ▾</button>}
              {width === "narrow" && tuneOpen && aVersions.length > 0 && <button type="button" className="es-btn es-small" aria-expanded="true" onClick={() => setTuneOpen(false)}>Fold ▴</button>}
            </div>
            {!tuneFolded && <>
            <div className="ar-row ar-tune-actions">
              <FileButton label="Open…" accept={OPEN_ACCEPT} patterns={OPEN_PATTERNS} onFile={openAny} multiple primary={primary === "open"} />
              <button type="button" className="es-btn" onClick={newProgression} title={`New chords in the ${language} language (Harmony)`}>Make up chords</button>
              <button type="button" className={`es-btn${primary === "melody" ? " es-primary" : ""}`} onClick={writeMelodies} disabled={!frames.length}>
                {mVersions.length > 1 ? "More melodies" : "Write a melody"}
              </button>
              {melody && (
                <button type="button" className="es-btn" onClick={() => suggestChordsFor(melody, tune ? `the melody of ${tune.title}` : "the chosen melody", { tonic: ASCII_TONIC(tonic), mode, modal })}>
                  Suggest chords
                </button>
              )}
              {inPlugin && (
                <button type="button" className={`es-btn${recording ? " ar-armed" : ""}`} aria-pressed={recording} onClick={recording ? stopRecording : startRecording}>
                  {recording ? `Stop recording (${heard} note${heard === 1 ? "" : "s"})` : "Record"}
                </button>
              )}
            </div>
            <label className="ar-field ar-bars">
              <span>Bars</span>
              <input className="es-control ar-mono" value={chords} onChange={(e) => editChords(e.target.value)}
                placeholder={!chords && cVersions.length && cPick === null ? "No chords yet: pick a set in Versions below" : "Type bars (Dm7 | G7 | C), or make up chords"} />
            </label>
            {parsed.error && !(sheet && !chords.trim()) && chords.trim() && <p className="ar-error" role="alert">{parsed.error}</p>}
            {!parsed.error && frames.length > 0 && (
              <p className="ar-heard ar-mono"><span className="ar-heard-label">Heard</span> {heardLine}</p>
            )}
            {abcBook.length > 0 && abcFolded && abcPick && (
              <p className="ar-row ar-abc-folded">
                <span className="ar-note">{abcBook.find((t) => t.id === abcPick)?.title} · from {abcBook.find((t) => t.id === abcPick)?.file} ({abcBook.length} tune{abcBook.length === 1 ? "" : "s"})</span>
                <button type="button" className="es-btn es-small" aria-expanded="false" onClick={() => setAbcFolded(false)}>Change tune ▾</button>
              </p>
            )}
            {abcBook.length > 0 && !(abcFolded && abcPick) && (
              <div className="ar-abc" role="group" aria-labelledby="abc-head">
                <div className="ar-row">
                  <label className="ar-field ar-grow">
                    <span id="abc-head">ABC tunes: {abcQuery ? `${abcMatches.length} of ${abcBook.length}` : abcBook.length} from {[...new Set(abcBook.map((t) => t.file))].join(", ")}</span>
                    <input type="search" className="es-control" value={abcQuery} placeholder="Search: title, key, metre, rhythm, book…"
                      aria-label="Search the ABC tunes" onChange={(e) => setAbcQuery(e.target.value)} />
                  </label>
                  <button type="button" className="es-btn" disabled={!abcMatches.length} onClick={() => pickAbc(randomTune(abcMatches, abcPick))}>
                    {abcQuery ? "A random one of these" : "A random tune"}
                  </button>
                  <button type="button" className="es-btn es-small" onClick={() => { if (abcPick) setAbcFolded(true); else { setAbcBook([]); setAbcQuery(""); } }}>Close</button>
                </div>
                {abcMatches.length ? (
                  <ul className="ar-abc-list">
                    {abcShown.map((t) => (
                      <li key={t.id}>
                        <button type="button" className="ar-abc-tune" aria-pressed={abcPick === t.id} onClick={() => pickAbc(t)}>
                          <span className="ar-abc-title">{t.title}</span> <span className="ar-abc-line">{abcTuneLine(t)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="ar-note">No tune matches every word of the search.</p>}
                {abcMatches.length > ABC_SHOWN && <p className="ar-note">The first {ABC_SHOWN} are shown: add a word to the search to narrow them, or take one at random.</p>}
              </div>
            )}
            {svpChoice && (
              <div className="ar-row" role="group" aria-label={`Tracks of ${svpChoice.name}`}>
                <span className="ar-note">{svpChoice.name}: which track is the line?</span>
                {svpChoice.tracks.map((t) => <button type="button" key={t.index} className="es-btn es-small" onClick={() => svpTrack(svpChoice, t.index)}>{t.name} ({t.count} notes)</button>)}
                <button type="button" className="es-btn es-small" onClick={() => { setSvpChoice(null); say(""); }}>Cancel</button>
              </div>
            )}
            {sheet && chords.trim() && (
              <p className="ar-note">
                {exact ? "The chords sit where the file puts them; edit the bars and they're spread evenly in each bar instead."
                  : sheet.bars ? <>The bars are edited, so each one's chords are spread evenly. <button type="button" className="es-btn es-small" onClick={() => editChords(sheet.bars)}>The file's chords again</button></> : null}
                {sheet.pickup ? ` A pickup of ${pickupWords(sheet)}.` : ""}{sheet.modeName ? ` In ${sheet.modeName} (played as ${sheet.key.mode}).` : ""}
              </p>
            )}
            {sheet?.warnings.length > 0 && (
              <details className="ar-note"><summary>What the reader set aside ({sheet.warnings.length})</summary>
                <ul>{sheet.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
              </details>
            )}
            <details className="ar-depth" ref={melodyFold}>
              <summary>Melody writing (for the next melodies)</summary>
              <div className="ar-depth-body"><MelodySettings settings={settings} edit={edit} inPlugin={inPlugin} /></div>
            </details>
            </>}
          </section>

          <section className="es-panel ar-stage" aria-labelledby="stage-h">
            <div className="ar-stage-head">
              <h2 id="stage-h" className="es-eyebrow">Versions</h2>
              <span className="ar-note">choosing: {STAGES[onStage] === "Arrangement" ? texture.label : STAGES[onStage]}</span>
              {remaking && <span className="ar-note" role="status">Remaking…</span>}
            </div>
            <Lineage items={lineage} stage={onStage} onStage={(k) => { setStage(k); say(k === "arrangement" ? "Showing the arrangements again." : `Showing the ${k === "chords" ? "chord" : "melody"} versions again; your arrangement is kept.`); }} />
            {onStage === "arrangement" && (
              <div className="ar-row ar-stage-tools" role="group" aria-label="Views">
                <button type="button" className="es-btn es-small" aria-pressed={prefs.degrees} onClick={() => { say(prefs.degrees ? "Degrees hidden." : "Degrees under each grid: R, 3, ♭7, 9…, and PT, NT, APP for notes outside the chord."); setPrefs((p) => ({ ...p, degrees: !p.degrees })); }}
                  title="Under each grid: every note's degree over its chord (R, 3, ♭7, 9…) and its kind of non-chord tone (PT, NT, SUS, APP…)">Degrees</button>
                {!lines && <button type="button" className="es-btn es-small" aria-pressed={prefs.voiceLeading} onClick={() => { say(prefs.voiceLeading ? "Voice leading hidden." : "Voice leading on each grid: dotted a common tone, solid a step, bold a leap."); setPrefs((p) => ({ ...p, voiceLeading: !p.voiceLeading })); }}
                  title="On each grid, each part's move at every chord change: dotted a common tone, solid a step, bold a leap; red for parallel fifths or octaves">Voice leading</button>}
                {shown.length > 1 && <button type="button" className="es-btn es-small" aria-pressed={compare.on} onClick={toggleCompare}
                  title="Pick two versions to see them together, with their differences in words (C)">Compare</button>}
                {melody && <button type="button" className={`es-btn es-small${primary === "voice" ? " es-primary" : ""}`} onClick={() => { const s = seed + 1; setSeed(s); voice(melody, s); }}>
                  {aVersions.length ? `${prefs.versions} more versions` : `${prefs.versions} versions`}
                </button>}
                <Legend names={partNames} states={partStates} />
              </div>
            )}
            {onStage === "arrangement" && shown.length > 0 && (
              <p className="ar-note ar-taste">Your {tasteName.arrangement} taste: {tasteOf.arrangement.choices} pick{tasteOf.arrangement.choices === 1 ? "" : "s"}. Keys: 1–{Math.min(6, shown.length)} play a version, Space plays or stops, Enter picks the focused one.</p>
            )}
            {width === "narrow" && versionsHere.length > 1 && (
              <div className="ar-row ar-stepper" role="group" aria-label="Versions, one at a time">
                <button type="button" className="es-btn" aria-label="The version before" disabled={stepShown === 0} onClick={() => setStep(stepShown - 1)}>◀</button>
                <span className="ar-note">{onStage === "arrangement" ? stepShown + 1 : LETTER(stepShown)} of {versionsHere.length}</span>
                <button type="button" className="es-btn" aria-label="The next version" disabled={stepShown >= versionsHere.length - 1} onClick={() => setStep(stepShown + 1)}>▶</button>
              </div>
            )}

            {onStage === "chords" && cVersions.length > 0 && (
              <>
                <p className="ar-note">
                  Chords for {cLine.source}, in {cLine.key
                    ? keyLabel(TONICS[tonicPc(cLine.key.tonic)], cLine.key.modal ?? cLine.key.mode)
                    : `${cVersions[0].suggestion.key.tonic} ${MODE_WORDS[cVersions[0].suggestion.modeName] ?? cVersions[0].suggestion.modeName ?? cVersions[0].suggestion.key.mode} (the key the line suggests)`}, in the {cLine.style ?? language} language.{" "}
                  {cLine.key && cVersions[0].suggestion.alsoFits && (() => {
                    const o = cVersions[0].suggestion.alsoFits, name = `${o.key.tonic} ${MODE_WORDS[o.mode] ?? o.mode}`;
                    const church = CHURCH[o.mode] ? o.mode : null;
                    return <> The notes also fit {name}, centred on {o.key.tonic}.{" "}
                      <button type="button" className="es-btn es-small" onClick={() => {
                        setTonic(TONICS[tonicPc(o.key.tonic)]); setMode(o.key.mode); setModal(church);
                        suggestChordsFor(cLine.notes, cLine.source, { tonic: o.key.tonic, mode: o.key.mode, modal: church }, cLine.style ?? language, !!cLine.abc);
                      }}>Use {name}</button>{" "}</>;
                  })()}
                  Play each with the line; the one you pick becomes the bars. Your chord taste: {chordModel.choices} pick{chordModel.choices === 1 ? "" : "s"}.
                  {frames.length > 0 && !sheet && <> <button type="button" className="es-btn es-small" onClick={() => { takeLine(cLine.notes, cLine.source); say(`${cLine.source}, arranged over the bars as they are.`); }}>Keep the bars, arrange the line over them</button></>}
                </p>
                <ol className="ar-versions">
                  {cVersions.map((v, i) => visible(i) && (
                    <li key={i} className={`ar-version${cPick === i ? " ar-picked" : ""}`} tabIndex={0} data-card={i} onFocus={() => setFocusCard((f) => (f.c === i ? f : { ...f, c: i }))} aria-label={`Chords ${LETTER(i)}`}>
                      <div className="ar-version-head">
                        <span className="es-num">{LETTER(i)}</span>
                        <span className="ar-headline">{v.lean}</span>
                        <button type="button" className="es-btn es-small" onClick={() => toggle(`c${i}`, cLine.notes, v.suggestion.frames)} aria-pressed={playing === `c${i}`}>{playing === `c${i}` ? "Stop" : "Play"}</button>
                        <PickButton picked={cPick === i} teaches={!cLearned && cVersions.length > 1} taste="chord" count={chordModel.choices} onPick={() => pickChords(i)} label="These chords" primary={primaryCard("c", cVersions.length, cPick) === i} />
                      </div>
                      <p className="ar-note ar-mono">{v.suggestion.leadsheet}</p>
                      <Grid parts={melodyAsPart(cLine.notes)} frames={v.suggestion.frames} height={110} degrees={degreesOf(melodyAsPart(cLine.notes), v.suggestion.frames)}
                        playId={`c${i}`} onSeek={seek} label={`Chords ${LETTER(i)}: ${v.suggestion.leadsheet}`} />
                      <details className="ar-why-chords">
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

            {onStage === "melody" && mVersions.length > 0 && (
              <>
                <p className="ar-note">Melodies over the bars: play each, and pick one to hear it arranged. Your melody taste: {melodyModel.choices} pick{melodyModel.choices === 1 ? "" : "s"}.</p>
                <ol className="ar-versions">
                  {mVersions.map((v, i) => visible(i) && (
                    <li key={i} className={`ar-version${mPick === i ? " ar-picked" : ""}`} tabIndex={0} data-card={i} onFocus={() => setFocusCard((f) => (f.m === i ? f : { ...f, m: i }))} aria-label={`Melody ${LETTER(i)}`}>
                      <div className="ar-version-head">
                        <span className="es-num">{LETTER(i)}</span>
                        <span className="ar-headline">{v.melody.form !== "yours" ? `${v.melody.form} · ${v.melody.notes.length} notes` : v.lean}</span>
                        <button type="button" className="es-btn es-small" onClick={() => toggle(`m${i}`, v.melody.notes)} aria-pressed={playing === `m${i}`}>{playing === `m${i}` ? "Stop" : "Play"}</button>
                        <PickButton picked={mPick === i} teaches={!mLearned && mVersions.length > 1} taste="melody" count={melodyModel.choices} onPick={() => pickMelody(i)} primary={primaryCard("m", mVersions.length, mPick) === i} />
                      </div>
                      <Grid parts={melodyAsPart(v.melody.notes)} frames={frames} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} height={110} spellKey={spellKey}
                        degrees={degreesOf(melodyAsPart(v.melody.notes), frames)} playId={`m${i}`} onSeek={seek}
                        span={mPick === i && lastBar > 1 ? markSpan : undefined}
                        label={`Melody ${LETTER(i)}: ${v.melody.notes.map((n) => noteName(n.pitch)).join(" ")}`} />
                      {mPick === i && lastBar > 1 && (
                        <div className="ar-row ar-mark" role="group" aria-label={`Mark part of melody ${LETTER(i)}`}>
                          <span className="ar-note">Part of it:</span>
                          <label className="ar-field ar-inline"><span>From bar</span>
                            <select className="es-control" value={mark.from} onChange={(e) => { const n = Number(e.target.value); setMarkBars((b) => ({ from: n, to: Math.max(n, Math.min(b.to, lastBar)) })); }}>
                              {Array.from({ length: lastBar }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}
                            </select>
                          </label>
                          <label className="ar-field ar-inline"><span>to</span>
                            <select className="es-control" value={mark.to} onChange={(e) => { const n = Number(e.target.value); setMarkBars((b) => ({ from: Math.min(Math.min(b.from, lastBar), n), to: n })); }}>
                              {Array.from({ length: lastBar }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}
                            </select>
                          </label>
                          <button type="button" className="es-btn es-small" onClick={() => markMelody(true)}
                            title={`Teaches your melody taste to lean toward what ${markLabel} ${mark.from === mark.to ? "does" : "do"}, compared with the rest of this line`}>Keep this bit</button>
                          <button type="button" className="es-btn es-small" onClick={() => markMelody(false)}
                            title={`Teaches your melody taste to lean away from what ${markLabel} ${mark.from === mark.to ? "does" : "do"}, compared with the rest of this line`}>Not this bit</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            )}

            {onStage === "arrangement" && (
              <>
                {!melody && <p className="ar-note ar-empty">{frames.length ? "Write a melody over the bars, or open a tune: its versions come here." : "Open a tune or a lead sheet, type bars, or make up chords: the versions come here."}</p>}
                {melody && aVersions[0]?.result.trace.header.options.leadShift
                  ? <p className="ar-note ar-lead-shift">The melody moved {Math.abs(aVersions[0].result.trace.header.options.leadShift) / 12} octave{Math.abs(aVersions[0].result.trace.header.options.leadShift) === 12 ? "" : "s"} {aVersions[0].result.trace.header.options.leadShift < 0 ? "down" : "up"} to sit in the lead's range.</p>
                  : null}
                {compare.on && (
                  <p className="ar-note ar-compare" aria-live="polite">
                    {compareSel.length < 2 ? `Compare: pick two versions (${compareSel.length} of 2).`
                      : compareWords({ n: compareSel[0] + 1, shape: cards[compareSel[0]]?.shape, techniques: shown[compareSel[0]].result.trace.summary.techniques, meanSemis: cards[compareSel[0]]?.meanSemis },
                        { n: compareSel[1] + 1, shape: cards[compareSel[1]]?.shape, techniques: shown[compareSel[1]].result.trace.summary.techniques, meanSemis: cards[compareSel[1]]?.meanSemis })}
                  </p>
                )}
                <ol className={`ar-versions${melody && remaking ? " ar-dim" : ""}`}>
                  {shown.map((v, i) => {
                    if (!visible(i)) return null;
                    if (compare.on && compareSel.length === 2 && !compareSel.includes(i)) return null;
                    const card = cards[i] ?? {};
                    const meters = card.shape ? metersOf(card.shape, vl[i], targets) : null;
                    return (
                      <li key={i} className={`ar-version${aPick === i ? " ar-picked" : ""}${v.stale ? " ar-stale" : ""}`} tabIndex={0} data-card={i} onFocus={() => setFocusCard((f) => (f.a === i ? f : { ...f, a: i }))} aria-label={`Version ${i + 1}: ${card.headline ?? ""}`}>
                        <div className="ar-version-head">
                          <span className="es-num">{i + 1}</span>
                          <span className="ar-headline">{card.headline}</span>
                          {compare.on && (
                            <label className="ar-check"><input type="checkbox" checked={compareSel.includes(i)}
                              onChange={(e) => { const on = e.target.checked; setCompare((c) => ({ ...c, sel: on ? [...c.sel.filter((x) => x !== i), i].slice(-2) : c.sel.filter((x) => x !== i) })); }} /> compare</label>
                          )}
                          <button type="button" className="es-btn es-small" onClick={() => toggle(`a${i}`, allNotes(v.result))} aria-pressed={playing === `a${i}`}>{playing === `a${i}` ? "Stop" : "Play"}</button>
                          <PickButton picked={aPick === i} teaches={!aLearned && aVersions.length > 1} taste={tasteName.arrangement} count={tasteOf.arrangement.choices} onPick={() => pickArrangement(i)} primary={primaryCard("a", shown.length, aPick) === i} />
                          <button type="button" className="es-btn es-small" aria-pressed={whyOpen === i} onClick={() => { setWhyOpen(whyOpen === i ? null : i); if (aPick !== i) setNote(null); }}>Why</button>
                          {!lines && frames.length > 0 && (
                            <button type="button" className="es-btn es-small" aria-pressed={editing === i} onClick={() => (editing === i ? setEditing(null) : openEdit(i, chordSel?.v === i ? chordSel.k : editFrame))}
                              title="Change notes chord by chord: a part's degree, a passing note, hold the note before, or rest. Undo any change.">
                              {editing === i ? "Done editing" : `Edit${v.edits?.length ? ` (${v.edits.length})` : ""}`}
                            </button>
                          )}
                        </div>
                        {v.stale && <HeldBadge count={v.edits?.length ?? 0} onRemake={() => remakeHeld(i)} />}
                        {meters && <Meters meters={meters} />}
                        <Grid parts={partsOf(v.result)} frames={frames} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} height={200} label={`Version ${i + 1}`}
                          degrees={degreesOf(partsOf(v.result), frames)} playId={`a${i}`} silent={silentParts} onSeek={seek} moves={prefs.voiceLeading ? vl[i] : null}
                          span={editing === i ? frames[editFrame] : undefined} spellKey={spellKey}
                          onChord={lines ? undefined : (k) => {
                            if (editing === i) setEditFrame(k);
                            else if (chordSel?.v === i && chordSel.k === k) openEdit(i, k);
                            else setChordSel({ v: i, k });
                          }}
                          selected={editing !== i && chordSel?.v === i ? chordSel.k : null}
                          onSelect={(k) => setChordSel(k === null ? null : { v: i, k })} onOpen={(k) => openEdit(i, k)}
                          highlight={whyOpen === i && editing !== i ? note : null}
                          onPick={editing === i ? (t) => setEditFrame(frameAt(t)) : whyOpen === i ? setNote : undefined} />
                        {editing !== i && chordSel?.v === i && frames[chordSel.k] && (
                          <p className="ar-note ar-sel-hint" aria-live="polite">
                            {`Bar ${barAt(frames[chordSel.k].start)} · ${frames[chordSel.k].chord.symbol} selected: click it again, press Enter, or Edit to change its notes. The arrows move along; Escape lets go.`}
                          </p>
                        )}
                        {editing === i && (
                          <ChordEditor result={v.result} written={roled[i].result} frames={frames} frame={Math.min(editFrame, frames.length - 1)} onFrame={setEditFrame}
                            edits={v.edits ?? []} onEdits={(e) => setEdits(i, e)} barTicks={bars.barTicks} pickup={sheet?.pickup ?? 0} spellKey={spellKey}
                            labels={frames.length ? partsOf(v.result).map((p) => labelLine(p.notes, frames, { ticksPerBeat: TPB })) : undefined} />
                        )}
                        {vl[i] && prefs.voiceLeading && <VoiceLeadingWords changes={vl[i]} names={partsOf(v.result).map((p) => p.name)} barbershop={sectionId === "barbershop"} />}
                        {whyOpen === i && (
                          <Trace trace={v.result.trace.notes} bar={barAt}
                            title={lines ? "Why each note of the lines is where it is, four bars at a time." : "Why each chord sounds the way it does, four bars at a time."}
                            row={(t, ti) => {
                              const tr = v.result.trace.notes;
                              return (
                                <li key={t.index} className={note === t.tick ? "ar-current" : ""} onClick={() => setNote(t.tick)}>
                                  <span className="ar-mono">{t.chord} · {t.lead >= 0 ? spellOver(t.lead, chordAt(t.tick), spellKey, true,
                                    lineDirection(tr[ti - 1]?.lead >= 0 ? tr[ti - 1].lead : undefined, t.lead, tr[ti + 1]?.lead >= 0 ? tr[ti + 1].lead : undefined)) : "rest"}</span>
                                  <strong>{t.technique}</strong>
                                  <span className="ar-mono">{t.notes.map((n, j) => (n === null ? "rest" : spellOver(n, chordAt(t.tick), spellKey, true,
                                    lineDirection(tr[ti - 1]?.notes[j] ?? undefined, n, tr[ti + 1]?.notes[j] ?? undefined)))).join(" ")}</span>
                                  <span>{t.why}{t.runnerUp ? `; chosen over ${t.runnerUp.technique} because it ${t.runnerUp.decidedBy}` : ""}</span>
                                </li>
                              );
                            }} />
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </section>
        </main>

        <aside id="ar-layers" className={`ar-layers${width === "narrow" && sheetLayer ? " ar-sheet-open" : ""}`} aria-label="How it's made">
          {width === "narrow" && sheetLayer && (
            <button type="button" className="es-btn es-small ar-sheet-close" title="Close (Escape)" onClick={() => setSheetLayer(null)}>Close</button>
          )}
          {inView}
          {!madeAny && width !== "narrow" && (
            <p className="ar-note ar-layers-intro">These four layers shape the versions you make. They open by themselves once there's something to choose, and you can open any of them now.</p>
          )}
          {layerPanel}
        </aside>
      </div>

      <footer className="ar-status">
        <p className="ar-note" role="status">{message}</p>
        <span className="ar-undo">
          <button type="button" className="es-btn es-small" disabled={!history.current.past.length} onClick={() => undo(false)}
            title={history.current.past.length ? `Undo: ${settingsChange(settings, history.current.past.at(-1), { profileName })} (⌘Z)` : "Nothing to undo"}>Undo</button>
          <button type="button" className="es-btn es-small" disabled={!history.current.future.length} onClick={() => undo(true)}
            title={history.current.future.length ? `Redo: ${settingsChange(settings, history.current.future.at(-1), { profileName })} (⇧⌘Z)` : "Nothing to redo"}>Redo</button>
        </span>
      </footer>
      {width === "narrow" && (
        <nav className="ar-tabbar" aria-label="Layers">
          {[["harmony", "Harmony"], ["section", "Section"], ["texture", "Texture"], ["feel", "Feel"]].map(([id, label]) => (
            <button key={id} type="button" className="ar-tab" aria-expanded={sheetLayer === id} aria-controls="ar-layers" onClick={() => toggleLayer(id)}>
              {label}{changed.includes(id) && <span className="ar-tab-dot" aria-label=" (changed)">●</span>}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** "This one", with the taste it teaches at the moment of choosing (§6.3). */
function PickButton({ picked, teaches, taste, count, onPick, label = "This one", primary = false }) {
  return (
    <button type="button" className={`es-btn es-small ar-pick${primary && !picked ? " es-primary" : ""}`} onClick={onPick} disabled={picked}
      title={teaches ? `Picking it teaches your ${taste} taste (${count} → ${count + 1} picks)` : undefined}>
      {picked ? "Chosen" : label}{teaches && !picked && <span className="ar-teaches"> · teaches your {taste} taste ({count} → {count + 1})</span>}
    </button>
  );
}

/**
 * Play and Pause, the suite's shared control (@enkerli/ui/transport): one button, the state in words
 * (Playing, Paused, Ready while it waits for the host), and where it is ("Bar 3, beat 2"), from the
 * playhead store, redrawn once a beat. Paused, it shows where the next Play starts (the cue).
 * The tempo and the host chip stay the page's own (clock: null).
 */
function SharedTransport({ playing, waiting, beatsPerBar, unavailable, onToggle, directions = ["forward"], direction = "forward", onDirection }) {
  const el = useRef(null);
  const ctl = useRef(null);
  const toggle = useRef(onToggle);
  toggle.current = onToggle;
  const turn = useRef(onDirection);
  turn.current = onDirection;
  const bpb = useRef(beatsPerBar);
  bpb.current = beatsPerBar;
  useEffect(() => {
    // In the plugin and the apps, DrawnQurve's three directions: the lit one plays or pauses, another turns.
    ctl.current = createTransport(el.current, {
      label: "Transport", directions, direction, clock: null,
      onToggle: () => toggle.current(), onDirection: (d) => turn.current?.(d),
    });
    let last;
    const where = () => {
      const s = playhead.get();
      const tick = s.tick ?? (s.cue > 0 ? s.cue : null);
      const beat = tick === null ? null : Math.floor(tick / TPB + 1e-9);
      if (beat !== last) { last = beat; ctl.current?.update({ position: beat, beatsPerBar: bpb.current }); }
    };
    where();
    const off = playhead.subscribe(where);
    return () => { off(); ctl.current?.destroy(); ctl.current = null; };
  }, []);
  useEffect(() => {
    ctl.current?.update({
      beatsPerBar, unavailable,
      state: { external: waiting, clockRunning: playing && !waiting, userPaused: false, started: 0 },
    });
  }, [playing, waiting, beatsPerBar, unavailable]);
  useEffect(() => { ctl.current?.update({ direction }); }, [direction]);
  return <span ref={el} className="ar-shared-transport" />;
}

/** The plugin's host, in the header (§8): its tempo and transport, and how an audition plays while it is stopped. */
function HostChip({ host, playing, bpm, waitForHost, setWaitForHost, onStop }) {
  // The clock in the suite's shared words ("Host, 96 BPM", "Own clock"), then the host's state.
  const words = host && host.bpm > 0 && host.playing ? clockText({ source: "host", bpm: host.bpm })
    : host && host.bpm > 0 ? `${clockText({ source: "host", bpm: host.bpm })}, stopped`
    : host ? clockText({ source: "own" }) : "Host…";
  return (
    <details className="ar-menu ar-host">
      <summary className="es-btn es-small">{words}{playing && host?.audition === "waiting" ? " · waiting" : ""}</summary>
      <div className="ar-menu-panel">
        <p className="ar-note">
          {playing && host?.audition === "host" && "Playing with the host. "}
          {playing && host?.audition === "free" && `Playing on its own clock at ${bpm} bpm; it locks to the host when the host plays. `}
          {playing && host?.audition === "waiting" && "Waiting for the host's Play. "}
          The chosen version loops with the host's transport, a MIDI channel per part (or MPE, under Feel).
        </p>
        <div className="ar-seg" role="radiogroup" aria-label="While the host is stopped, Play">
          <button type="button" className="es-btn es-small" role="radio" aria-checked={!waitForHost} onClick={() => setWaitForHost(false)}>plays on its own clock</button>
          <button type="button" className="es-btn es-small" role="radio" aria-checked={waitForHost} onClick={() => setWaitForHost(true)}>waits for the host's Play</button>
        </div>
        {!playing && host && (host.audition ?? "off") !== "off" && <button type="button" className="es-btn es-small" onClick={onStop}>An audition is still playing: stop it</button>}
      </div>
    </details>
  );
}

/** Keep (§1.2, §10): files of the chosen versions, everything at once, the session, the tastes, and the preferences. */
function KeepMenu(p) {
  const { FileButton } = p;
  const taste = (n, k) => `${n}: ${k.choices} pick${k.choices === 1 ? "" : "s"}`;
  return (
    <details className="ar-menu ar-keep">
      <summary className="es-btn">Keep</summary>
      <div className="ar-menu-panel">
        <div className="ar-keep-group">
          <h3 className="es-eyebrow">The chosen version</h3>
          <button type="button" className="es-btn es-small" disabled={p.aPick === null} onClick={p.onMidi}>MIDI, a track per part</button>
          <button type="button" className="es-btn es-small" disabled={p.aPick === null} onClick={p.onScore}>MusicXML, a part per voice</button>
          <button type="button" className="es-btn es-small" disabled={p.aPick === null} onClick={p.onSvp}>For SynthV (.svp)</button>
          {p.aPick === null && <p className="ar-note">Pick a version (This one) to keep it.</p>}
        </div>
        <div className="ar-keep-group">
          <h3 className="es-eyebrow">The tune</h3>
          <button type="button" className="es-btn es-small" disabled={p.mPick === null || !p.frames.length} onClick={p.onLeadsheet}>Lead sheet (MusicXML)</button>
          <button type="button" className="es-btn es-small" disabled={p.mPick === null} onClick={p.onMelody}>The melody (MIDI)</button>
          <button type="button" className="es-btn es-small" disabled={!p.frames.length} onClick={p.onChords}>The chords (MIDI)</button>
        </div>
        <div className="ar-keep-group">
          <h3 className="es-eyebrow">Everything</h3>
          <button type="button" className="es-btn es-small es-primary" disabled={!p.frames.length} onClick={p.onAll}>Download all (one zip)</button>
          {!inPlugin && <button type="button" className="es-btn es-small" onClick={p.onSession}>Save session…</button>}
          {!inPlugin && <FileButton label="Open session…" accept=".json,application/json" patterns="*.json" onFile={p.onOpenSession} small />}
          {inPlugin && <p className="ar-note">The session is kept with the host's project.</p>}
        </div>
        <div className="ar-keep-group">
          <h3 className="es-eyebrow">Tastes</h3>
          <p className="ar-note">{[taste("Chords", p.chordModel), taste("Melody", p.melodyModel), taste("Voicing", p.arrangeModel), taste("Counterpoint", p.counterModel)].join(" · ")}. Kept on this device; the files work with <code>msuite</code> (<code>--model</code>).</p>
          <div className="ar-row">
            <button type="button" className="es-btn es-small" onClick={() => p.onTaste("chord", p.chordModel)}>Export chords</button>
            <button type="button" className="es-btn es-small" onClick={() => p.onTaste("melody", p.melodyModel)}>Export melody</button>
            <button type="button" className="es-btn es-small" onClick={() => p.onTaste("arrange", p.arrangeModel)}>Export voicing</button>
            <button type="button" className="es-btn es-small" onClick={() => p.onTaste("counter", p.counterModel)}>Export counterpoint</button>
            <FileButton label="Import a taste" accept=".json,application/json" patterns="*.json" onFile={p.onImportTaste} small />
            <FileButton label="Learn from a tune (MIDI with its chords)" accept=".mid,.midi,audio/midi" patterns="*.mid;*.midi" onFile={p.onLearn} small />
            <button type="button" className={`es-btn es-small${p.armedReset ? " ar-armed" : ""}`} onClick={p.onReset}>{p.armedReset ? "Tap again to reset all four" : "Reset tastes"}</button>
          </div>
        </div>
      </div>
    </details>
  );
}

/**
 * The person's preferences, beside the global controls (UX test P3, design answers §10): kept on this device,
 * not with the session. Versions each time, for now.
 */
function PrefsMenu({ prefs, setPrefs }) {
  return (
    <details className="ar-menu ar-prefs">
      <summary className="es-btn es-small" title="Preferences, kept on this device">Preferences</summary>
      <div className="ar-menu-panel">
        <label className="ar-field ar-inline"><span>Versions each time</span>
          <select className="es-control" value={prefs.versions} onChange={(e) => { const n = Number(e.target.value); setPrefs((x) => ({ ...x, versions: n })); }}>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}{n === DEFAULT_PREFERENCES.versions ? " (default)" : ""}</option>)}
          </select>
        </label>
        <p className="ar-note">Degrees and voice leading are switched on the stage; all three stay on this device.</p>
      </div>
    </details>
  );
}

/** A pickup's length in the time signature's own note values: "1 eighth note", "3 quarter notes". */
function pickupWords({ pickup, time }) {
  const NOTE = { 1: "whole", 2: "half", 4: "quarter", 8: "eighth", 16: "sixteenth", 32: "thirty-second" };
  const n = +((pickup * time.beatType) / (4 * TPB)).toFixed(2);
  return NOTE[time.beatType] ? `${n} ${NOTE[time.beatType]} note${n === 1 ? "" : "s"}` : `${+(pickup / TPB).toFixed(2)} beats`;
}

const PC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const signed = (c) => `${c >= 0 ? "+" : "−"}${Math.abs(c).toFixed(0)}`;
/** Each chord as the preview tunes it: its root's offset from equal temperament, and, on hover, every note's. */
function Readings({ frames, tuning }) {
  const { readings } = tuned([], frames, tuning);
  if (!readings.length) return null;
  return (
    <p className="ar-note ar-mono" title="Cents from equal temperament: each chord read as harmonics of one fundamental, its common tones kept from the chord before">
      {readings.map((r, i) => (
        <span key={i} title={`over ${PC_NAMES[r.fundamentalPc]}: ${r.pcs.map((pc) => `${PC_NAMES[pc]} ${signed(r.offsets[pc])} (${r.harmonics[pc]})`).join(", ")}`}>
          {i ? "  ·  " : ""}{frames[i].chord.symbol} {signed(r.offsets[r.rootPc])}
        </span>
      ))}
    </p>
  );
}

/** A version's voice leading in words: the smoothness in the summary, a line per chord change when opened. */
function VoiceLeadingWords({ changes, names, barbershop }) {
  return (
    <details className="ar-vl-words">
      <summary className="ar-note">Voice leading, {smoothnessWords(changes, { crossingsAreStyle: barbershop })}</summary>
      <ol className="ar-vl-list">
        {changes.map((c, k) => <li key={k} className={c.warnings.some((w) => w.kind !== "crossing" || !barbershop) ? "ar-vl-warned" : undefined}>{changeWords(c, names)}</li>)}
      </ol>
    </details>
  );
}

// Unused here but kept exported for the CLI's docs and tests that read them.
export { LANGUAGES, DEFAULT_SETTINGS, layerOf };
