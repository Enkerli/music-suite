/**
 * Synthesizer V Studio projects (.svp): a track per part, with each note's
 * timing as played and its tuning in cents (`detune`), which MIDI and
 * MusicXML lose. Pure: notes in, the project's JSON text out.
 *
 * What a .svp holds (as SynthV Studio 2 writes it, version 204): JSON with
 * `time` (meter and tempo), a `library` of note groups and `tracks`. Each track
 * names its voice database in `mainRef` and refers to one library group, which
 * holds the notes. Time is in blicks, 705,600,000 to a quarter note; a tempo
 * mark sits at a blick position and counts quarters per minute. A note is a
 * pitch (MIDI number) and a `detune` in cents, an onset and a duration in
 * blicks, and its lyrics (one starting with "." is phonemes, e.g. ".l aa").
 */

/** Blicks to a quarter note. */
export const BLICKS_PER_QUARTER = 705_600_000;

/** A voice database, as SynthV names it. Only the name has to match an installed voice. */
export interface SvpVoice {
  name: string;
  language?: string;
  backendType?: string;
  version?: string;
}

/** The voice Consort asks for unless told otherwise. */
export const DEFAULT_SVP_VOICE: Readonly<Required<SvpVoice>> = Object.freeze({
  name: "Choir Voices #1", language: "english", backendType: "SVR3", version: "205",
});

/** Voices offered by name. SynthV picks another when the one named isn't installed. */
export const SVP_VOICES: readonly Readonly<Required<SvpVoice>>[] = Object.freeze([
  DEFAULT_SVP_VOICE,
  ...["SOLARIA II", "NYL II", "Liam", "ASTERIAN II"].map((name) =>
    Object.freeze({ name, language: "english", backendType: "SVR3", version: "201" })),
]);

export interface SvpNote {
  pitch: number;
  /** In the caller's ticks; may be fractional (a played note). */
  startTick: number;
  durationTicks: number;
  /** Away from equal temperament. */
  cents?: number;
  /** The syllable sung; the track's `lyric` when absent. */
  lyrics?: string;
}

export interface SvpTrack {
  name: string;
  notes: readonly SvpNote[];
  /** A database name or a voice; the project's voice when absent. */
  voice?: string | SvpVoice;
  /** The syllable for notes without lyrics (default "la"). */
  lyric?: string;
}

export interface SvpOptions {
  /** Ticks per quarter note (default 480). */
  ticksPerBeat?: number;
  /** Quarters per minute (default 120). */
  bpm?: number;
  timeSignature?: { beats: number; beatType: number };
  /** A tick where a bar begins (a pickup's length): the notes move so it falls on a bar line. */
  barStart?: number;
  /** The voice for tracks that don't name one (default Choir Voices #1). */
  voice?: string | SvpVoice;
  /** Shortest note written, in ticks (default a 32nd note). */
  minTicks?: number;
  /** Makes the project's, groups' and notes' ids; random by default. Tests pass a counter. */
  newId?: () => string;
}

export interface SvpResult {
  /** The project, as the .svp file's text. */
  text: string;
  /** The project as an object (the same JSON). */
  project: Record<string, unknown>;
  warnings: string[];
}

/** Ticks (at `ticksPerBeat` to a quarter) to blicks, rounded to whole blicks. */
export const ticksToBlicks = (ticks: number, ticksPerBeat = 480): number =>
  Math.round((ticks * BLICKS_PER_QUARTER) / ticksPerBeat);

/** A pitch and its cents as SynthV keeps them: the nearest key and the rest (-50..50) as `detune`. */
export function pitchAndDetune(pitch: number, cents = 0): { pitch: number; detune: number } {
  const total = Math.round(pitch * 100 + cents);
  const key = Math.round(total / 100);
  return { pitch: key, detune: total - key * 100 };
}

/** A voice as the project names it, with the defaults filled in. */
export function svpVoice(v: string | SvpVoice | undefined): Required<SvpVoice> {
  if (v === undefined || v === "") return { ...DEFAULT_SVP_VOICE };
  const given = typeof v === "string" ? { name: v } : v;
  const known = SVP_VOICES.find((k) => k.name === given.name);
  return { ...(known ?? { ...DEFAULT_SVP_VOICE, version: "201" }), ...stripUndefined(given) };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined)) as Partial<T>;
}

function randomHex(n: number): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  const bytes = new Uint8Array(Math.ceil(n / 2));
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, n);
}
/** A random v4-style UUID. */
function randomUuid(): string {
  const h = randomHex(32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[parseInt(h.slice(16, 17), 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const PARAMETERS = ["pitchDelta", "vibratoEnv", "loudness", "tension", "breathiness", "voicing", "gender", "toneShift", "mouthOpening"];
const parameters = () => Object.fromEntries(PARAMETERS.map((k) => [k, { mode: "cubic", points: [] }]));
const takes = () => ({ activeTakeId: 0, takes: [{ id: 0, seedDuration: 0, seedPitch: 0, seedTimbre: 0, liked: false }] });
/** SynthV's own track colours, in its order. */
const COLOURS = ["ff7db235", "ff4794cb", "ffd14f5b", "ffd6bc43", "ff3bb26c", "ff9b6fd6", "ffe08a3c", "ff5cb8b2"];

/** A track's mixer as SynthV writes a new one: effects off. */
const mixer = () => ({
  gainDecibel: 0, pan: 0, mute: false, solo: false, display: true, fxPresetName: "",
  fxParams: {
    room: { enabled: false, positionX: 0, positionY: 0, size: 15, reflectionGain: 0 },
    postRoomEq: {
      enabled: false,
      filters: [{ freq: 117.7, gain: 0, q: 0.71 }, { freq: 692.8, gain: 0, q: 0.71 }, { freq: 4077.7, gain: 0, q: 0.71 }],
      lowShelf: { freq: 25, gain: 0 },
    },
    compressor: { enabled: false, attack: 0, ratio: 4, threshold: -10 },
    reverb: { enabled: false, type: "clean", preDelay: 0.05, decay: 1, dryWetRatio: 0.5 },
  },
});

function group(name: string, id: string, notes: unknown[]) {
  return { name, uuid: id, parameters: parameters(), vocalModes: {}, pitchControls: [], notes, musicalScale: { type: "Major", root: "C" } };
}

function ref(id: string, groupID: string, database: Record<string, string>) {
  return {
    uuid: id, groupID, blickAbsoluteBegin: 0, blickAbsoluteEnd: -1, blickOffset: 0, pitchOffset: 0,
    mute: false, isInstrumental: false, database, dictionary: "",
    voice: { vocalModeInherited: true, vocalModePreset: "", vocalModeParams: {} },
    voicePresetName: "", takes: takes(),
  };
}

/**
 * A SynthV project: a track per part, named after it, each note's onset and
 * duration (in ticks, fractional ones too) in blicks, its cents as `detune`.
 * A part is one line: notes that overlap the next are cut where it starts
 * (played legato runs over a little), and of two notes starting together
 * only the first is kept (with a warning).
 */
export function writeSvp(tracks: readonly SvpTrack[], opts: SvpOptions = {}): SvpResult {
  const tpb = opts.ticksPerBeat ?? 480;
  const bpm = opts.bpm ?? 120;
  const ts = opts.timeSignature ?? { beats: 4, beatType: 4 };
  const newId = opts.newId ?? randomUuid;
  const noteId = opts.newId ?? (() => randomHex(16));
  const barTicks = (ts.beats * 4 * tpb) / ts.beatType;
  const shift = opts.barStart ? ((barTicks - (opts.barStart % barTicks)) % barTicks + barTicks) % barTicks : 0;
  const minBlicks = ticksToBlicks(opts.minTicks ?? tpb / 8, tpb);
  const projectVoice = svpVoice(opts.voice);
  const warnings: string[] = [];

  const library: unknown[] = [];
  const out = tracks.map((t, ti) => {
    const v = t.voice === undefined || t.voice === "" ? projectVoice : svpVoice(t.voice);
    const sorted = [...t.notes]
      .map((n) => ({ n, on: Math.max(0, ticksToBlicks(n.startTick + shift, tpb)), off: ticksToBlicks(n.startTick + shift + n.durationTicks, tpb) }))
      .sort((a, b) => a.on - b.on || b.n.pitch - a.n.pitch);
    const kept = sorted.filter((x, i) => i === 0 || x.on !== sorted[i - 1]!.on);
    if (kept.length < sorted.length) {
      warnings.push(`${t.name}: ${sorted.length - kept.length} note${sorted.length - kept.length === 1 ? "" : "s"} starting with another left out (a SynthV track sings one note at a time)`);
    }
    const notes = kept.map((x, i) => {
      const next = kept[i + 1]?.on ?? Infinity;
      const { pitch, detune } = pitchAndDetune(x.n.pitch, x.n.cents ?? 0);
      return {
        uuid: noteId(), musicalType: "singing", lyrics: x.n.lyrics ?? t.lyric ?? "la", phonemes: "", accent: "",
        onset: x.on, duration: Math.min(Math.max(minBlicks, x.off - x.on), next - x.on), pitch, detune,
        attributes: { muted: false, evenSyllableDuration: true }, takes: takes(),
      };
    });
    const gid = newId();
    library.push(group(t.name, gid, notes));
    const main = group("main", newId(), []);
    const database = { name: v.name, language: v.language, languageOverride: "", backendType: v.backendType, version: v.version };
    const empty = { name: "", language: "", languageOverride: "", backendType: "", version: "-2" };
    return {
      name: t.name, dispColor: COLOURS[ti % COLOURS.length], dispOrder: ti, renderEnabled: false,
      mixer: mixer(),
      mainRef: ref(newId(), main.uuid, database),
      mainGroup: main,
      groups: [ref(newId(), gid, empty)],
    };
  });

  const project = {
    version: 204,
    uuid: newId(),
    time: {
      meter: [{ index: 0, numerator: ts.beats, denominator: ts.beatType }],
      tempo: [{ position: 0, bpm }],
      startTimeSeconds: 0,
    },
    library,
    tracks: out,
    renderConfig: {
      destination: "", filename: "untitled", numChannels: 1, aspirationFormat: "noAspiration", bitDepth: 24,
      sampleRate: 48000, exportMixDown: true, exportPitch: false, bypassPan: false, bypassGain: false, bypassEffects: false,
    },
    projectMixer: { linkRoomSettings: true },
    loopBegin: 0, loopEnd: 0, loopEnabled: false,
  };
  return { text: JSON.stringify(project), project, warnings };
}
