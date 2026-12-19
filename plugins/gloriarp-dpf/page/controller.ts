/**
 * The GloriArp page's logic, without the DOM: what to do with each message
 * from the plugin and each change on the page. main.ts draws it; the tests
 * drive it directly.
 *
 * The plugin (core/GloriArpCore.hpp) captures bars and loops the take; this
 * side learns (packages/learner's LiveSession) and makes the takes.
 *
 * Messages, plugin → page:
 *   gloriarpSession { settings, ui, live, pending: [bar], clip }   once the page says uiReady
 *   gloriarpBars    { bars: [bar] }                                bars heard since
 *   transport      { playing, bar, bpm, beat, hearing, slot, host, clock }   10 times a second
 *   gloriarpTaps   { taps: [{slot, q}] }                          taps since (Tap to play)
 *   gloriarpChordHeard { mask, bass }                              a chord on the chord channel no memorized chord matches (Follow at once)
 *   fileOpened     { name, b64 }                                  after enkerliOpenFile
 *   enkerliLibrary      { dir, items: [{file, id, kind, format, title, savedAt, app?, facets?}] }   the suite library's items (the page keeps GloriArp's models, styles and takes)
 *   enkerliLibrarySaved { file, ok, error? }                        after enkerliLibrarySave
 *   enkerliLibraryItem  { file, text | error }                      after enkerliLibraryLoad
 *   (the suite's names, as every shell answers them: LibraryMessages.hpp; the older
 *   gloriarpLibrary, gloriarpLibrarySaved and gloriarpLibraryItem are still understood)
 * Page → plugin:
 *   uiReady, gloriarpSettings {listening, playing, patternChannel, chordChannel, thru, tapping, tapChannel, tapBase, steer},
 *   gloriarpUi {…}, gloriarpLive {mode, models, heard}, gloriarpLearned {upTo},
 *   gloriarpSetClip {notes, lengthQ}, enkerliSaveFile {name, b64}, enkerliOpenFile {patterns},
 *   enkerliLibraryList {kinds}, enkerliLibrarySave {file, text}, enkerliLibraryLoad {file},
 *   gloriarpTap {slot}, gloriarpTapsKept {count}, gloriarpChordMap {entries: [{mask, slot}]},
 *   gloriarpRestartClock (its own clock back to bar 1)
 *
 * Tap to play: with tapping on, the page renders one loop per memorized
 * chord (ui.memory, up to eight), each over that chord alone with the same
 * seed and length, so they share one rhythm; the notes go to the plugin as
 * one clip, each note marked with its chord's `group`. A tap (a pad on the
 * tap channel, or one of the page's pads) switches the group in the plugin,
 * without waiting for the page. The taps come back here and become choice
 * records (@enkerli/learner's fromTap): how long each chord was held, and
 * whether you came back to it. Variation, Wander, Pocket and Slides, set by
 * hand, join them as steering choices (fromSlider): where each slider settled, toward which
 * end. Keep these choices saves them all to the suite library as a
 * local-only choice log.
 *
 * Follow at once (settings.steer, with tapping on): a chord struck on the
 * chord channel switches the groove at once, as a tap does, so ProgGenie's
 * Tap to play (or a keyboard) can steer GloriArp mid-bar. The page sends the
 * plugin a chord map, each memorized chord's pitch-class set with its slot,
 * plus the sets heard before that were read as one of them. A chord the map
 * doesn't know comes back as gloriarpChordHeard: the page names it, adds it
 * to the chords to tap (in place of the one chosen longest ago when all
 * eight are full), makes the loops again and sends the map, and the plugin
 * switches to it if it is still held. Steered chords are not taps, so they
 * make no choice records: ProgGenie keeps those.
 */

import {
  LiveSession, followedProgression, clipFromSmf, takeToSmf, describeModel,
  heardPhrase, replay, playStyle, isGate, rhythmProblem, MODES, defaultModelName, uniqueName, wrapLearnerModel, itemFileName, serializeItem, readModelText,
  slugify, toStyleModel, wrapGloriArpStyle, wrapLearnerTake, nextTakeName, learnerSaveKind, serializeModel,
  fromTap, fromSlider, wrapChoiceLog, emptyLog, tryChord, distinctItems,
  type Choice, type ChoiceContext, type Gate, type Shaping, type ShapedNote, type LoopClip, type LearnerTake, type CapturedBar, type LearnerModel, type GenerateResult, type LiveState, type Mode, type ReplayResult,
} from "@enkerli/learner";
import { createSMF } from "@enkerli/midi";
import { serializeModel as serializeStyleModel, looksLikeModel, validateModel, type StyleModel } from "@enkerli/accompaniment";
import { detectChord, prettyChordText } from "@enkerli/theory";

/** The sliders that steer how a take is played, and the ends each runs between (low, high). */
export type SliderName = "variation" | "wander" | "pocket" | "slide";
export const SLIDER_ENDS: Readonly<Record<SliderName, [string, string]>> = {
  variation: ["close to what it learned", "loose"],
  wander: ["in the order learned", "wandering"],
  pocket: ["on the grid", "deep in the pocket"],
  slide: ["detached", "sliding"],
};
/** What each slider's choice is about (choice.ts DIMENSIONS): Slides shapes articulation, the rest how it moves. */
const SLIDER_DIMENSION: Readonly<Record<SliderName, "rhythm" | "expression">> = {
  variation: "rhythm", wander: "rhythm", pocket: "rhythm", slide: "expression",
};

export interface Settings {
  listening: boolean;
  playing: boolean;
  /** 0 = every channel but the chord channel. */
  patternChannel: number;
  /** 0 = none. */
  chordChannel: number;
  thru: boolean;
  /** Mac app only: also hear a port it plays to (off: what it plays never comes back in as learning). */
  listenToOwnPort: boolean;
  /** Tap to play: notes on the tap channel choose a memorized chord. */
  tapping: boolean;
  /** 1-16. */
  tapChannel: number;
  /** The note that chooses the first chord; the next seven choose the others, the one after them rests. */
  tapBase: number;
  /** Follow at once: a chord on the chord channel chooses its memorized chord at once, as a tap does. */
  steer: boolean;
  /** Its own clock, where no host gives a transport (the Mac and iPad apps): 4/4 from bar 1; off holds its place. */
  clock: boolean;
  /** The clock's tempo, 20-400. */
  clockBpm: number;
  /** Which way the take plays (DrawnQurve's three): forward, reverse, or forward then back (pingpong). */
  direction: Direction;
}

export type Direction = "forward" | "reverse" | "pingpong";

/**
 * Where a take comes from: a new phrase from what the mode's model learned,
 * the bars just heard, played again over the chords (GloriArp's way), or a
 * GloriArp style from the suite library.
 */
export type Source = "learned" | "replay" | "style";

/** The GloriArp style the style source plays, kept whole in the session. */
export interface ChosenStyle {
  title: string;
  /** Its library file, when it came from the library. */
  file?: string;
  model: StyleModel;
}

export type Theme = "light" | "dark";

export interface UiState {
  source: Source;
  /** Chords to play over, bar notation. */
  progression: string;
  /** Play over the chords coming in on the chord channel instead. */
  follow: boolean;
  /** Chords to learn over (blank: the chord channel, else read from the notes). */
  learnOver: string;
  bars: number;
  seed: number;
  variation: number;
  /** How often Play leaves the learned bar order, and how much each round re-rolls (0…1). */
  wander: number;
  /**
   * GloriArp's shaping, for the two sources that play through its engine
   * (the bars just heard and a style; @enkerli/learner's shaping.ts):
   * push and pull in time with dynamics (0…1), the rhythm to play the notes
   * on (UPI, blank: the rhythm heard), how long the notes sound, and how
   * many joined steps of a line slide into the next note (0…1).
   */
  pocket: number;
  rhythm: string;
  gate: Gate;
  slide: number;
  /** Times round the progression in one loop: the loop drifts round to round and repeats after this many. */
  rounds: number;
  /** 0: the mode's own (10 for drums, 1 otherwise). */
  outChannel: number;
  /** A new take each time a loop's worth of new bars has been learned. */
  evolve: boolean;
  /** Each mode's model's name, as saved to the library or a file. */
  names: Partial<Record<Mode, string>>;
  /** The take's own name; blank for one made from the model's name ("… take 3"). */
  takeName: string;
  /** The style the style source plays. */
  style: ChosenStyle | null;
  /** Each new take goes to the suite library under its own name. */
  keepTakes: boolean;
  /** The page's look; light is the suite's default. */
  theme: Theme;
  /** The chords to tap, in pad order (up to eight). */
  memory: string[];
  /** What the taps are takes of, for the choice records ("verse groove", say). */
  idea: string;
  /** Chords heard on the chord channel (as pitch-class sets) that steer to a memorized chord with other notes. */
  heardAs: HeardAs[];
}

/** A pitch-class set heard on the chord channel (bit 0 is C) and the memorized chord it steers to. */
export interface HeardAs { mask: number; chord: string }

/** How many heard sets the page remembers. */
export const HEARD_AS = 24;
/** How many entries the plugin's chord map holds. */
export const CHORD_MAP = 32;

/** Chords a tap can choose. */
export const SLOTS = 8;
/** The slot a rest is (the note after the eight chords). */
export const REST_SLOT = SLOTS;

/** The loop lengths offered, in times round the progression. */
export const ROUNDS = [1, 2, 4, 8];

export const DEFAULT_SETTINGS: Settings = {
  listening: true, playing: false, patternChannel: 0, chordChannel: 16, thru: true, listenToOwnPort: false,
  tapping: false, tapChannel: 15, tapBase: 36, steer: false, clock: false, clockBpm: 120,
  direction: "forward",
};
export const DEFAULT_UI: UiState = {
  source: "learned", progression: "Dm7 | G7 | Cmaj7 | A7", follow: false, learnOver: "",
  bars: 4, seed: 1, variation: 0.25, wander: 0.5, pocket: 0.125, rhythm: "", gate: "as-played", slide: 0, rounds: 4, outChannel: 0, evolve: true, names: {}, takeName: "",
  style: null, keepTakes: true, theme: "light", memory: [], idea: "", heardAs: [],
};

/** Something GloriArp saved in the suite library, as the plugin lists it (no payload). */
/** General MIDI's drum channel: where drum takes play when the channel is Auto. */
export const DRUM_CHANNEL = 10;

export interface LibraryEntry {
  file: string;
  id: string;
  /** "style-model" or "clip"; with format, says whether it's a model, a GloriArp style or a take. */
  kind?: string;
  format?: string;
  title: string;
  savedAt: string;
  facets?: Record<string, string | number | boolean>;
}

export interface Host {
  send(id: string, payload?: unknown): void;
}

interface WireBar extends CapturedBar { serial: number }

const FOLLOW_BARS = 16;
/** Bars kept for a replay (the most it can use is the longest loop, 16 bars). */
const HEARD_BARS = 16;

/** What the page shows of a take, from either source. */
export interface TakeView {
  notes: { length: number };
  bars: number;
}

export class Controller {
  settings: Settings = { ...DEFAULT_SETTINGS };
  ui: UiState = { ...DEFAULT_UI };
  session = new LiveSession();
  /** The last take, for saving and for the page to show. */
  take: TakeView | null = null;
  private learned: GenerateResult | null = null;
  private replayed: ReplayResult | null = null;
  private styled: ReplayResult | null = null;
  /** The library file asked for as the style source, until it arrives. */
  private pendingStyle = "";
  /** The take last kept in the library, so keeping it again unchanged writes nothing new. */
  private keptTake: { sig: string; id: string; title: string; base: string } | null = null;
  /** Each mode's style as last saved, like savedModel. */
  private savedStyle: Partial<Record<Mode, { sig: string; title: string }>> = {};
  /** The last bars heard, newest last, for a replay. */
  heard: CapturedBar[] = [];
  /** Bars with chord-channel notes, most recent last, for following. */
  private chordBars: CapturedBar[] = [];
  private followed = "";
  private sinceTake = 0;
  /**
   * host: a host gives a transport (false in the apps); clock: its own clock runs;
   * beat: where the take is, in beats (-1: not playing); at: when this report came (ms, `clock`),
   * so the playhead can glide between reports.
   */
  transport = { playing: false, bar: -1, bpm: 120, beat: -1, travel: -1, direction: "forward" as Direction, hearing: 0, slot: REST_SLOT, host: true, clock: false, guard: false, at: 0 };
  /** The loop last made, as sent (or not) to the plugin. */
  private lastLoop: LoopClip | null = null;
  /** The take's length in beats (quarters), for the playhead to wrap at; 0 with no take. */
  get loopBeats(): number { return this.lastLoop?.lengthQ ?? 0; }
  /** Choices from taps, not yet kept in the library. */
  choices: Choice[] = [];
  /** The slider whose choice is last and may still be replaced (setSlider); null once a tap or a keep comes. */
  private settling: SliderName | null = null;
  /** The last tap, until the next one says how long it was held. */
  private lastTap: { slot: number; q: number; chord: string; offered: string[]; phrase?: number } | null = null;
  /** Chords tapped since the last keep, in order, to tell a return. */
  private tapped: string[] = [];
  /** Which take of the idea the taps are: one more after each keep. */
  tapTake = 1;
  /** What GloriArp has saved in the suite library (models, styles, takes), newest first. */
  library: LibraryEntry[] = [];
  /** Each mode's model as last saved to the library, so saving it again unchanged writes nothing new. */
  private savedModel: Partial<Record<Mode, { sig: string; id: string; title: string }>> = {};
  libraryDir = "";
  /** Clock for new names (the tests set it). */
  now: () => Date = () => new Date();
  /** Milliseconds, for when a transport report came (the tests set it). */
  clock: () => number = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  message = "";
  /** Called after anything the page should redraw. */
  onChange: () => void = () => {};

  constructor(private readonly host: Host) {}

  start(): void {
    this.host.send("uiReady");
    this.listLibrary();
  }

  receive(id: string, p: any): void {
    if (id === "gloriarpSession") this.restore(p);
    else if (id === "gloriarpBars") this.learnBars(p?.bars ?? []);
    else if (id === "transport") {
      this.transport = { ...this.transport, ...p, at: this.clock() };
      if (this.transport.slot < REST_SLOT) this.used(this.transport.slot);
    }
    else if (id === "fileOpened") this.openFile(p?.name ?? "", p?.b64 ?? "");
    else if (id === "enkerliLibrary" || id === "gloriarpLibrary") {
      // The folder holds every piece's items; GloriArp keeps its own kinds.
      this.library = (Array.isArray(p?.items) ? p.items : []).filter((e: LibraryEntry) => entryKind(e) !== null);
      this.libraryDir = typeof p?.dir === "string" ? p.dir : "";
    } else if (id === "enkerliLibrarySaved" || id === "gloriarpLibrarySaved") {
      this.message = p?.ok ? `Saved ${this.describeFile(p.file)} to the suite library.` : `Couldn't save to the library: ${p?.error ?? "unknown error"}`;
      if (p?.ok && id === "enkerliLibrarySaved") this.listLibrary();
    } else if (id === "enkerliLibraryItem" || id === "gloriarpLibraryItem") this.libraryItem(p?.file ?? "", p?.text, p?.error);
    else if (id === "gloriarpTaps") this.takeTaps(Array.isArray(p?.taps) ? p.taps : []);
    else if (id === "gloriarpChordHeard") this.chordHeard(Number(p?.mask), Number(p?.bass));
    this.onChange();
  }

  // ── From the plugin ──────────────────────────────────────────────────────

  private restore(p: any): void {
    this.settings = { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) };
    if (!["forward", "reverse", "pingpong"].includes(this.settings.direction)) this.settings.direction = "forward";
    if (typeof this.settings.listenToOwnPort !== "boolean") this.settings.listenToOwnPort = false;
    const saved = p?.ui && typeof p.ui === "object" ? p.ui : {};
    this.ui = { ...DEFAULT_UI, ...saved };
    if (!this.ui.names || typeof this.ui.names !== "object") this.ui.names = {};
    if (!(this.ui.wander >= 0 && this.ui.wander <= 1)) this.ui.wander = DEFAULT_UI.wander;
    // A session saved before Pocket had its own slider played half the Variation as its pocket: it still does.
    if (!("pocket" in saved) && this.ui.variation >= 0 && this.ui.variation <= 1) this.ui.pocket = this.ui.variation / 2;
    if (!(this.ui.pocket >= 0 && this.ui.pocket <= 1)) this.ui.pocket = DEFAULT_UI.pocket;
    if (!(this.ui.slide >= 0 && this.ui.slide <= 1)) this.ui.slide = DEFAULT_UI.slide;
    if (!isGate(this.ui.gate)) this.ui.gate = DEFAULT_UI.gate;
    if (typeof this.ui.rhythm !== "string") this.ui.rhythm = "";
    if (!ROUNDS.includes(this.ui.rounds)) this.ui.rounds = DEFAULT_UI.rounds;
    if (typeof this.ui.takeName !== "string") this.ui.takeName = "";
    if (!["learned", "replay", "style"].includes(this.ui.source)) this.ui.source = "learned";
    const st = this.ui.style;
    if (st && !(typeof st === "object" && typeof st.title === "string" && looksLikeModel(st.model) && validateModel(st.model).ok)) this.ui.style = null;
    if (typeof this.ui.keepTakes !== "boolean") this.ui.keepTakes = DEFAULT_UI.keepTakes;
    if (this.ui.theme !== "light" && this.ui.theme !== "dark") this.ui.theme = DEFAULT_UI.theme;
    this.ui.memory = Array.isArray(this.ui.memory) ? this.ui.memory.filter((x) => typeof x === "string").slice(0, SLOTS) : [];
    if (typeof this.ui.idea !== "string") this.ui.idea = "";
    this.ui.heardAs = Array.isArray(this.ui.heardAs)
      ? this.ui.heardAs.filter((h) => h && Number.isInteger(h.mask) && h.mask > 0 && h.mask < 4096 && typeof h.chord === "string").slice(-HEARD_AS)
      : [];
    this.ui.progression = prettyChordText(String(this.ui.progression ?? DEFAULT_UI.progression));
    this.ui.learnOver = prettyChordText(String(this.ui.learnOver ?? ""));
    const live = p?.live && typeof p.live === "object" ? p.live as Partial<LiveState> : undefined;
    try { this.session = new LiveSession(live); }
    catch { this.session = new LiveSession(); this.message = "The saved models couldn't be read; starting fresh."; }
    const heard = (live as { heard?: unknown } | undefined)?.heard;
    this.heard = Array.isArray(heard) ? (heard as CapturedBar[]).slice(-HEARD_BARS) : [];
    const pending: WireBar[] = p?.pending ?? [];
    if (pending.length) this.learnBars(pending, { quiet: true });
    // A session with nothing new keeps its take as it was saved (the plugin already plays it).
    else if (p?.clip && (this.ui.source === "replay" ? this.heard.length : this.ui.source === "style" ? this.ui.style : this.session.model())) this.retake({ send: false });
    this.sendChordMap();
  }

  private learnBars(bars: WireBar[], opts: { quiet?: boolean } = {}): void {
    if (!bars.length) return;
    let learned = 0;
    let played = 0;
    for (const b of bars) {
      if (b.chordNotes?.length) this.chordBars.push(b);
      const { serial: _serial, ...bar } = b;
      this.heard.push(bar);
      if (b.notes?.length) played++;
      if (this.session.learnBar(b, this.ui.learnOver.trim() ? { learnOver: this.ui.learnOver.trim() } : {})) learned++;
    }
    this.chordBars = this.chordBars.slice(-FOLLOW_BARS);
    this.heard = this.heard.slice(-HEARD_BARS);
    this.host.send("gloriarpLearned", { upTo: Math.max(...bars.map((b) => b.serial)) });
    if (learned || played) this.saveLive();
    // A replay changes with every bar played; a learned take, with every bar
    // learned; a style, with neither (only the chords it follows).
    const fresh = this.ui.source === "replay" ? played : this.ui.source === "learned" ? learned : 0;
    this.sinceTake += fresh;

    const followChanged = this.ui.follow && this.followedText() !== this.followed;
    const grown = fresh > 0 && this.ui.evolve && this.sinceTake >= this.ui.bars;
    const first = fresh > 0 && !this.take;
    if (grown || first) this.retake({ isNew: true });
    else if (followChanged) this.retake();
    if (!opts.quiet && learned) this.message = "";
  }

  private openFile(name: string, b64: string): void {
    const bytes = fromBase64(b64);
    try {
      if (/\.json$/i.test(name)) {
        const text = new TextDecoder().decode(bytes);
        const style = readStyleText(text);
        if (style) {
          this.adoptStyle({ title: style.title || name.replace(/(\.style-model)?\.json$/i, ""), model: style.model });
          this.message = `Playing the GloriArp style “${this.ui.style!.title}” from ${name}.`;
          return;
        }
        const r = readModelText(text);
        this.adoptNamed(r.model, r.item ? r.name : name.replace(/\.json$/i, ""));
        this.message = `Loaded the ${r.model.mode} model “${this.modelName()}” from ${name}.`;
      } else {
        const lo = this.ui.learnOver.trim();
        const clip = clipFromSmf(bytes, name, { mode: this.session.mode, ...(lo ? { chords: lo } : {}) });
        this.session.learnClip(clip);
        this.message = `Learned ${name}.`;
      }
      this.saveLive();
      this.retake({ isNew: true });
    } catch (e) {
      this.message = `Couldn't learn ${name}: ${(e as Error).message}`;
    }
  }

  // ── From the page ────────────────────────────────────────────────────────

  setMode(mode: Mode): void {
    if (!MODES.includes(mode) || mode === this.session.mode) return;
    this.session.mode = mode;
    this.saveLive();
    this.retake({ isNew: true });
    this.onChange();
  }

  /** Its own clock back to bar 1 (it holds its place when paused). */
  restartClock(): void {
    this.host.send("gloriarpRestartClock");
  }

  setSettings(patch: Partial<Settings>): void {
    const was = this.settings.tapping;
    this.settings = { ...this.settings, ...patch };
    this.host.send("gloriarpSettings", this.settings);
    // The loop's notes are grouped by chord only while tapping.
    if (this.settings.tapping !== was) this.retake();
    if (patch.steer) this.sendChordMap();
    this.onChange();
  }

  /**
   * Changes what the page shows and how takes are made. A change to the take
   * remakes it (the same take, tweaked); `isNew` says it is a new take, which
   * the library keeps when Keep every new take is on. Chords are kept with
   * ♭ and ♯, however they were typed.
   */
  setUi(patch: Partial<UiState>, opts: { retake?: boolean; isNew?: boolean } = {}): void {
    const p = { ...patch };
    if (typeof p.progression === "string") p.progression = prettyChordText(p.progression);
    if (typeof p.learnOver === "string") p.learnOver = prettyChordText(p.learnOver);
    if (p.source !== undefined && p.source !== this.ui.source) opts = { ...opts, isNew: true };
    this.ui = { ...this.ui, ...p };
    this.host.send("gloriarpUi", this.ui);
    if (opts.retake !== false) this.retake({ isNew: !!opts.isNew });
    if (p.memory !== undefined || p.heardAs !== undefined) this.sendChordMap();
    this.onChange();
  }

  /** A new take is a new thing, so it takes a name of its own again (blank: from the model's). */
  newTake(): void {
    this.setUi({ seed: (this.ui.seed % 9999) + 1, takeName: "" }, { isNew: true });
  }

  setTheme(theme: Theme): void {
    this.setUi({ theme }, { retake: false });
  }

  forget(): void {
    this.session.forget();
    this.heard = [];
    this.take = this.learned = this.replayed = this.styled = null;
    this.saveLive();
    this.host.send("gloriarpSetClip", null);
    this.newName();
    this.message = `Forgot what was learned as ${this.session.mode}.`;
    this.onChange();
  }

  openDialog(): void {
    this.host.send("enkerliOpenFile", { patterns: "*.mid *.midi *.json" });
  }

  // ── The style source ─────────────────────────────────────────────────────

  /**
   * The GloriArp styles in the suite library, saved here or by anyone else,
   * for the style source. A style kept more than once (here and again from
   * MIDIcurator, say) shows once, as its newest copy: the list had every
   * style twice on the iPad, with nothing to tell the two apart.
   */
  libraryStyles(): LibraryEntry[] {
    return distinctItems(this.library.filter((e) => entryKind(e) === "style"));
  }

  /** Plays a style from the library: asks the plugin for it, and takes from it once it arrives. */
  chooseStyle(file: string): void {
    if (!file) return;
    this.pendingStyle = file;
    this.host.send("enkerliLibraryLoad", { file });
  }

  private adoptStyle(style: ChosenStyle): void {
    this.setUi({ source: "style", style, takeName: "" }, { isNew: true });
  }

  /**
   * Keeps the take in the suite library under its name (a `clip` item with
   * the notes, the chords and what made it), without a file. Kept already,
   * unchanged and under the same name: nothing new is written.
   */
  keepTake(opts: { quiet?: boolean } = {}): ReturnType<typeof wrapLearnerTake> | null {
    const t = this.currentTake();
    if (!t) return null;
    const kept = this.keptTitle(t);
    if (kept) {
      if (!opts.quiet) this.message = `“${kept}” is already in the suite library.`;
      return null;
    }
    const name = this.takeName();
    const sig = signature(JSON.stringify(t.notes));
    const smf = toBase64(this.takeBytes(t, name));
    const fromModel = t.source === "learned" ? this.savedModelId() : undefined;
    const item = wrapLearnerTake({ ...t, smf }, { name, ...(fromModel ? { fromModel } : {}) });
    item.facets = { ...item.facets, model: this.takeBase() };
    this.toLibrary(item);
    this.keptTake = { sig, id: item.id, title: name, base: this.takeBase() };
    // A typed name has been used; the next take gets a number.
    if (this.ui.takeName) this.setUi({ takeName: "" }, { retake: false });
    return item;
  }

  /**
   * Exports the take as a .mid file of your choosing, and keeps it in the
   * suite library (once: a take kept already keeps its name for the file).
   */
  saveTake(): void {
    const t = this.currentTake();
    if (!t) return;
    const kept = this.keptTitle(t);
    const name = kept ?? this.takeName();
    if (!kept) this.keepTake({ quiet: true });
    this.host.send("enkerliSaveFile", { name: `${slugify(name)}.mid`, b64: toBase64(this.takeBytes(t, name)) });
  }

  /**
   * The name the take was kept under, when it is the take last kept: the same
   * notes, under the name typed now or (none typed) after the same model or style.
   */
  private keptTitle(t: LearnerTake): string | null {
    const k = this.keptTake;
    if (!k || k.sig !== signature(JSON.stringify(t.notes))) return null;
    const typed = this.ui.takeName.trim();
    return (typed ? typed === k.title : k.base === this.takeBase()) ? k.title : null;
  }

  /** The take as a standard MIDI file. */
  private takeBytes(t: LearnerTake, name: string): Uint8Array {
    // A learned take keeps its chord markers (and channels) in the file; the
    // others have the notes, and their slides as portamento (CC65, CC5).
    if (t.source === "learned" && this.learned) return takeToSmf(this.learned, { bpm: t.bpm, trackName: name });
    const r = t.source === "replay" ? this.replayed : t.source === "style" ? this.styled : null;
    const controllers = r ? portamentoOf(r.notes) : [];
    return createSMF(t.notes.map((n) => ({ pitch: n.pitch, startTick: n.start, durationTicks: n.dur, velocity: n.vel })),
      { bpm: t.bpm, ticksPerBeat: t.ticksPerBeat, trackName: name, ...(controllers.length ? { controllers } : {}) });
  }

  /**
   * GloriArp's shaping for a replay or a style take. A rhythm it can't read
   * is left out, with a word on the page, so the take plays on without it.
   */
  private shaping(): Shaping {
    const { pocket, gate, slide } = this.ui;
    const rhythm = this.ui.rhythm.trim();
    const problem = rhythmProblem(rhythm);
    if (problem) this.message = problem;
    else if (this.message.startsWith(RHYTHM_PROBLEM)) this.message = "";
    return { pocket, gate, slide, ...(rhythm && !problem ? { rhythm } : {}) };
  }

  /** What a take is named after: the model, or the style it plays. */
  private takeBase(): string {
    return this.ui.source === "style" && this.ui.style ? this.ui.style.title : this.modelName();
  }
  /** The take now playing, in the shape the library keeps. */
  private currentTake(): LearnerTake | null {
    const bpm = this.transport.bpm || 120;
    const mode = this.session.mode;
    const common = {
      mode, bpm, chords: this.playingOver(), seed: this.ui.seed,
      variation: this.ui.variation, wander: this.ui.wander, rounds: this.ui.rounds,
    };
    const { pocket, gate, slide, rhythm } = this.ui;
    const shaped = { pocket, gate, slide, ...(rhythm.trim() ? { rhythm: rhythm.trim() } : {}) };
    const notes = (ns: Array<{ pitch: number; start: number; dur: number; vel: number }>) =>
      ns.map(({ pitch, start, dur, vel }) => ({ pitch, start, dur, vel }));
    if (this.ui.source !== "learned") {
      const r = this.ui.source === "replay" ? this.replayed : this.styled;
      if (!r) return null;
      return { ...common, ...shaped, source: this.ui.source, notes: notes(r.notes), ticksPerBeat: r.ticksPerBeat, bars: r.bars, meter: r.meter };
    }
    const m = this.session.model();
    if (!this.learned || !m) return null;
    return { ...common, source: "learned", notes: notes(this.learned.notes), ticksPerBeat: this.learned.ticksPerBeat, bars: this.learned.bars, meter: m.meter };
  }

  /** The take's name: the one typed, else the model's name and the next free number ("Funk take 3"). */
  takeName(): string {
    const takes = this.libraryTitles("take");
    const typed = this.ui.takeName.trim();
    return typed ? uniqueName(typed, takes) : nextTakeName(this.takeBase(), takes, this.ui.source);
  }

  setTakeName(name: string): void {
    this.setUi({ takeName: name.trim() }, { retake: false });
  }

  // ── Names and the library ────────────────────────────────────────────────

  /** The current mode's model's name; a new one from the time when it has none. */
  modelName(): string {
    const mode = this.session.mode;
    let n = this.ui.names[mode];
    if (!n) {
      n = defaultModelName(mode, this.now());
      this.ui = { ...this.ui, names: { ...this.ui.names, [mode]: n } };
      this.host.send("gloriarpUi", this.ui);
    }
    return n;
  }

  setName(name: string): void {
    const n = name.trim();
    this.setUi({ names: { ...this.ui.names, [this.session.mode]: n || defaultModelName(this.session.mode, this.now()) } }, { retake: false });
  }

  /** A fresh name from the mode and the time. */
  newName(): void {
    this.setName(defaultModelName(this.session.mode, this.now()));
  }

  /**
   * Saves the current mode's model to the suite library, under its name. A
   * name the library already has gets a number ("… 2"), so nothing is
   * replaced; a model saved before and unchanged since isn't written twice.
   */
  saveToLibrary(): void {
    this.modelItem();
  }

  /** Saves the current mode's model as a file of your choosing, and to the suite library (one item, one id). */
  saveModel(): void {
    const item = this.modelItem();
    if (!item) return;
    this.host.send("enkerliSaveFile", { name: `${slugify(item.title)}.json`, b64: toBase64(new TextEncoder().encode(serializeItem(item))) });
  }

  /**
   * Saves the model as a GloriArp style in the suite library: the model
   * folded into one bar of statistics over the chord it heard most, the
   * format every player in the suite reads (MIDIcurator's GloriArp,
   * Workspace, `msuite accompany`, and GloriArp's own style source). Linked
   * to the model when that is saved. Unchanged since it was saved: nothing
   * new is written.
   */
  saveStyle(): { name: string; style: StyleModel } | null {
    const m = this.session.model();
    if (!m) return null;
    const mode = this.session.mode;
    const modelName = this.modelName();
    const sig = signature(serializeModel(m));
    const last = this.savedStyle[mode];
    try {
      if (last && last.sig === sig) {
        this.message = `“${last.title}” is already in the suite library as a style, unchanged.`;
        return { name: last.title, style: toStyleModel(m, { id: slugify(last.title), note: `GloriArp model "${modelName}"` }) };
      }
      const name = uniqueName(modelName, this.libraryTitles("style"));
      const style = toStyleModel(m, { id: slugify(name), note: `GloriArp model "${modelName}"` });
      const fromModel = this.savedModelId();
      const item = wrapGloriArpStyle(style, { name, ...(fromModel ? { fromModel } : {}) });
      item.facets = { ...item.facets, model: modelName };
      this.toLibrary(item);
      this.savedStyle[mode] = { sig, title: name };
      this.message = `Saved “${name}” as a GloriArp style: ${style.takes} bars folded into one, over ${prettyChordText(style.frame.symbol)}.`;
      return { name, style };
    } catch (e) {
      this.message = `No GloriArp style: ${(e as Error).message}.`;
      return null;
    } finally {
      this.onChange();
    }
  }

  /** Saves the style (as Save as style does) and exports it as a file of your choosing (`name.style-model.json`). */
  exportStyle(): void {
    const r = this.saveStyle();
    if (!r) return;
    this.host.send("enkerliSaveFile", {
      name: `${slugify(r.name)}.style-model.json`,
      b64: toBase64(new TextEncoder().encode(serializeStyleModel(r.style))),
    });
  }

  /**
   * The current model as a library item, saved: written now if it changed
   * since its last save (under a name no model in the library has), or the
   * item it was saved as.
   */
  private modelItem(): ReturnType<typeof wrapLearnerModel> | null {
    const m = this.session.model();
    if (!m) return null;
    const mode = this.session.mode;
    const sig = signature(serializeModel(m));
    const last = this.savedModel[mode];
    if (last && last.sig === sig && last.title === this.modelName()) {
      this.message = `“${last.title}” is already in the suite library, unchanged.`;
      return wrapLearnerModel(m, { name: last.title, id: last.id });
    }
    const name = uniqueName(this.modelName(), this.libraryTitles("model"));
    if (name !== this.modelName()) this.setName(name);
    const item = wrapLearnerModel(m, { name });
    this.toLibrary(item);
    this.savedModel[mode] = { sig, id: item.id, title: name };
    return item;
  }

  /** The library id of the current model, when it's saved there and hasn't changed since. */
  private savedModelId(): string | undefined {
    const m = this.session.model();
    const last = this.savedModel[this.session.mode];
    return m && last && last.sig === signature(serializeModel(m)) && last.title === this.modelName() ? last.id : undefined;
  }

  private toLibrary(item: ReturnType<typeof wrapLearnerModel>): void {
    const file = itemFileName(item);
    this.host.send("enkerliLibrarySave", { file, text: serializeItem(item) });
    this.library = [{
      file, id: item.id, kind: item.kind, format: item.format, title: item.title, savedAt: item.savedAt,
      ...(item.facets ? { facets: item.facets } : {}),
    }, ...this.library];
  }

  /** The titles of one kind of save in the library. */
  private libraryTitles(kind: "model" | "style" | "take"): string[] {
    return this.library.filter((e) => entryKind(e) === kind).map((e) => e.title);
  }

  /** The library's GloriArp models, for Load. */
  libraryModels(): LibraryEntry[] {
    return this.library.filter((e) => entryKind(e) === "model");
  }

  loadFromLibrary(file: string): void {
    if (file) this.host.send("enkerliLibraryLoad", { file });
  }

  refreshLibrary(): void {
    this.listLibrary();
  }

  /** Asks the shell for the folder's items of GloriArp's kinds (models, styles, takes). */
  private listLibrary(): void {
    this.host.send("enkerliLibraryList", { kinds: ["style-model", "clip"] });
  }

  private titleOf(file: string): string {
    return this.library.find((e) => e.file === file)?.title ?? file;
  }

  /** "the take “Funk take 2”", for messages. */
  private describeFile(file: string): string {
    const e = this.library.find((x) => x.file === file);
    if (!e) return `“${file}”`;
    const word = { model: "the model", style: "the GloriArp style", take: "the take" }[entryKind(e) ?? "model"];
    return `${word} “${e.title}”`;
  }

  private libraryItem(file: string, text: unknown, error: unknown): void {
    if (typeof text !== "string") { this.message = `Couldn't open ${file}: ${String(error ?? "no text")}`; return; }
    if (file === this.pendingStyle) {
      this.pendingStyle = "";
      const style = readStyleText(text);
      if (!style) { this.message = `${this.titleOf(file)} isn't a GloriArp style.`; return; }
      this.adoptStyle({ title: style.title || this.titleOf(file), file, model: style.model });
      this.message = `Playing the GloriArp style “${this.ui.style!.title}”.`;
      return;
    }
    try {
      const r = readModelText(text);
      this.adoptNamed(r.model, r.name);
      this.message = `Loaded “${r.name}” (${r.model.mode}) from the suite library.`;
      this.saveLive();
      this.retake({ isNew: true });
    } catch (e) {
      this.message = `Couldn't load ${this.titleOf(file)}: ${(e as Error).message}`;
    }
  }

  /** Takes a model in as its mode's, under its name. */
  private adoptNamed(m: LearnerModel, name: string): void {
    this.session.adopt(m);
    this.session.mode = m.mode;
    this.ui = { ...this.ui, names: { ...this.ui.names, [m.mode]: name.trim() || defaultModelName(m.mode, this.now()) } };
    this.host.send("gloriarpUi", this.ui);
  }

  // ── What the page shows ──────────────────────────────────────────────────

  /** The chords a take is played over now, in bar notation. */
  playingOver(): string {
    if (this.session.mode === "drums") return "";
    return prettyChordText(this.ui.follow ? (this.followedText() || "(waiting for chords on the chord channel)") : this.ui.progression);
  }

  /** A few lines about the current mode's model. */
  summary(): string {
    const m = this.session.model();
    if (this.ui.source === "replay") {
      const h = heardPhrase(this.heard, this.session.mode, { maxBars: this.ui.bars });
      return h ? `Replaying the last ${h.bars} bar(s) heard (${h.notes.length} notes).` : "Nothing heard yet. Play a few bars with Listen on, and they come back over the chords.";
    }
    if (this.ui.source === "style") {
      const st = this.ui.style;
      if (!st) return "No style chosen yet. Pick one from the library (Save as style makes one from a model; MIDIcurator's GloriArp styles appear there too).";
      return `Playing the GloriArp style “${st.title}”: ${st.model.role}, ${st.model.takes} bar(s) learned over ${prettyChordText(st.model.frame.symbol)}.`;
    }
    if (!m) return `Nothing learned as ${this.session.mode} yet. Play a clip into the plugin with Listen on.`;
    return describeModel(m, { cells: 0 }).split("\n").filter((l) => l.trim()).slice(0, 6).join("\n");
  }

  // ── Takes ────────────────────────────────────────────────────────────────

  /**
   * Makes the take again from the current source and settings, and sends it
   * to the plugin. A new take (`isNew`) is also kept in the library when Keep
   * every new take is on; a tweak of the same take is not.
   */
  retake(opts: { send?: boolean; isNew?: boolean } = {}): void {
    this.sinceTake = 0;
    if (this.tapsGrouped()) { this.tapTakes(opts); return; }
    this.fromSource(opts);
    if (opts.isNew && this.ui.keepTakes && this.take) this.keepTake({ quiet: true });
  }

  /** The take from the current source, sent unless `send` is false. */
  private fromSource(opts: { send?: boolean }): void {
    this.lastLoop = null;
    if (this.ui.source === "replay") { this.replayTake(opts); return; }
    if (this.ui.source === "style") { this.styleTake(opts); return; }
    this.replayed = this.styled = null;
    if (!this.session.model()) { this.take = this.learned = null; return; }
    const pitched = this.session.mode !== "drums";
    let frames;
    if (pitched && this.ui.follow) {
      const f = followedProgression(this.chordBars.slice(-this.ui.bars));
      this.followed = this.followedText();
      if (!f.frames.length) { this.message = "Waiting for chords on the chord channel."; return; }
      frames = f.frames;
    }
    try {
      const out = this.session.take({
        ...(frames ? { frames } : pitched ? { progression: this.ui.progression } : {}),
        bars: this.ui.bars, seed: this.ui.seed, variation: this.ui.variation,
        wander: this.ui.wander, morph: this.ui.wander, rounds: this.ui.rounds,
        ...this.outChannel(),
      });
      if (!out) return;
      this.take = this.learned = out.take;
      this.lastLoop = out.loop;
      if (opts.send !== false) this.host.send("gloriarpSetClip", out.loop);
    } catch (e) {
      this.message = `No take: ${(e as Error).message}`;
    }
  }

  /** The bars just heard, played again over the chords the take is played over. */
  private replayTake(opts: { send?: boolean }): void {
    this.learned = this.styled = null;
    const mode = this.session.mode;
    const lo = this.ui.learnOver.trim();
    const heard = heardPhrase(this.heard, mode, { maxBars: this.ui.bars, ...(lo ? { learnOver: lo } : {}) });
    if (!heard) { this.take = this.replayed = null; return; }
    let progression: string | undefined;
    if (mode !== "drums") {
      if (this.ui.follow) {
        this.followed = this.followedText();
        if (!this.followed) { this.message = "Waiting for chords on the chord channel."; return; }
        progression = this.followed;
      } else progression = this.ui.progression;
    }
    try {
      const r = replay(heard, mode, {
        ...(progression ? { progression } : {}),
        // The same two sliders as a take from the model: Variation is how far
        // it strays (GloriArp's variety), Wander how far it leaves the order
        // heard and how much each round changes. Then GloriArp's shaping.
        bars: this.ui.bars, seed: this.ui.seed, variety: this.ui.variation,
        wander: this.ui.wander, rounds: this.ui.rounds,
        ...this.shaping(),
        ...this.outChannel(),
      });
      this.take = this.replayed = r;
      this.lastLoop = r.loop;
      if (opts.send !== false) this.host.send("gloriarpSetClip", r.loop);
    } catch (e) {
      this.message = `No replay: ${(e as Error).message}`;
    }
  }

  /**
   * The channel a take plays on: the one chosen, else (Auto) drums on 10, the
   * General MIDI drum channel, and other parts on the channels they came in on.
   */
  private outChannel(): { channel?: number } {
    if (this.ui.outChannel) return { channel: this.ui.outChannel };
    return this.session.mode === "drums" ? { channel: DRUM_CHANNEL } : {};
  }

  /** A GloriArp style from the library, played over the chords the take is played over. */
  private styleTake(opts: { send?: boolean }): void {
    this.learned = this.replayed = null;
    const st = this.ui.style;
    if (!st) { this.take = this.styled = null; return; }
    if (this.session.mode === "drums") {
      this.take = this.styled = null;
      this.message = "A style plays over chords: choose comping, bass or melody to play it.";
      return;
    }
    let progression = this.ui.progression;
    if (this.ui.follow) {
      this.followed = this.followedText();
      if (!this.followed) { this.message = "Waiting for chords on the chord channel."; return; }
      progression = this.followed;
    }
    try {
      const r = playStyle(st.model, {
        progression, bars: this.ui.bars, seed: this.ui.seed,
        variation: this.ui.variation, wander: this.ui.wander, rounds: this.ui.rounds,
        ...this.shaping(),
        ...this.outChannel(),
      }, this.session.mode);
      this.take = this.styled = r;
      this.lastLoop = r.loop;
      if (opts.send !== false) this.host.send("gloriarpSetClip", r.loop);
    } catch (e) {
      this.take = this.styled = null;
      this.message = `No take from the style: ${(e as Error).message}`;
    }
  }

  // ── Tap to play ──────────────────────────────────────────────────────────

  /** The memorized chords that are filled, with their slots. */
  memorySlots(): Array<{ slot: number; chord: string }> {
    return this.ui.memory.map((chord, slot) => ({ slot, chord: chord.trim() })).filter((m) => m.chord);
  }

  /** Whether takes are made one loop per memorized chord, for tapping (not for drums, which have no chords). */
  private tapsGrouped(): boolean {
    return this.settings.tapping && this.session.mode !== "drums" && this.memorySlots().length > 0;
  }

  /**
   * One loop per memorized chord, from the current source, over that chord
   * alone, with the same seed, bars and settings, so the loops share one
   * rhythm; sent as one clip with each note marked with its chord's group.
   * The take the page shows (and Keep take keeps) is the first chord's.
   */
  private tapTakes(opts: { send?: boolean }): void {
    const ui = this.ui;
    const notes: Array<LoopClip["notes"][number] & { group: number }> = [];
    let lengthQ = 0;
    let first: { take: TakeView | null; learned: GenerateResult | null; replayed: ReplayResult | null; styled: ReplayResult | null } | null = null;
    try {
      for (const { slot, chord } of this.memorySlots()) {
        this.ui = { ...ui, follow: false, progression: Array.from({ length: ui.bars }, () => chord).join(" | ") };
        this.fromSource({ send: false });
        const loop = this.lastLoop;
        if (!loop) continue;
        lengthQ = Math.max(lengthQ, loop.lengthQ);
        for (const n of loop.notes) notes.push({ ...n, group: slot });
        first ??= { take: this.take, learned: this.learned, replayed: this.replayed, styled: this.styled };
      }
    } finally {
      this.ui = ui;
    }
    if (first) ({ take: this.take, learned: this.learned, replayed: this.replayed, styled: this.styled } = first);
    this.lastLoop = notes.length ? { notes, lengthQ } : null;
    if (this.lastLoop && opts.send !== false) this.host.send("gloriarpSetClip", this.lastLoop);
  }

  /** The chords to tap, typed: up to eight, separated by spaces, commas or bars. */
  setMemory(text: string): void {
    const chords = prettyChordText(text).split(/[\s,|]+/).filter(Boolean);
    this.setUi({ memory: [...new Set(chords)].slice(0, SLOTS) });
  }

  /** Fills the chords to tap from the chords played over (or followed): each chord once, in order, up to eight. */
  fillMemory(): void {
    const over = this.ui.follow ? this.followedText() : this.ui.progression;
    const chords = prettyChordText(over).split(/[\s,|]+/).filter((c) => c && tryChord(c));
    if (!chords.length) { this.message = "No chords to take: type some to play over, or follow the chord channel."; this.onChange(); return; }
    this.setUi({ memory: [...new Set(chords)].slice(0, SLOTS) });
  }

  setIdea(idea: string): void {
    this.setUi({ idea: idea.trim() }, { retake: false });
  }

  /** A tap from the page's pads: the plugin switches at once and sends the tap back with the others. */
  tap(slot: number): void {
    if (!(slot >= 0 && slot <= REST_SLOT)) return;
    this.host.send("gloriarpTap", { slot });
    this.transport = { ...this.transport, slot };
    this.onChange();
  }

  /**
   * Taps from the plugin, in order, become choices: each chord tapped is
   * kept when the next tap comes, held for the beats between them (under a
   * beat counts as a skip), and counted as a return when you came back to it
   * after another. A rest ends the chord before it. The plugin is told how
   * many it can let go.
   */
  private takeTaps(taps: Array<{ slot?: unknown; q?: unknown }>): void {
    for (const t of taps) {
      const slot = Number(t.slot);
      const q = Number(t.q);
      if (!Number.isInteger(slot) || slot < 0 || slot > REST_SLOT || !Number.isFinite(q)) continue;
      this.closeTap(q);
      if (slot < REST_SLOT) this.used(slot);
      const chord = slot < REST_SLOT ? (this.ui.memory[slot] ?? "").trim() : "";
      const len = this.lastLoop?.lengthQ ?? 0;
      this.lastTap = chord
        ? { slot, q, chord, offered: this.memorySlots().map((m) => m.chord), ...(len > 0 ? { phrase: round3((((q % len) + len) % len) / len) } : {}) }
        : null;
    }
    if (taps.length) { this.settling = null; this.host.send("gloriarpTapsKept", { count: taps.length }); }
  }

  /** Records the last tap as a choice, held until `q` (quarter notes). */
  private closeTap(q: number | null): void {
    const t = this.lastTap;
    if (!t) return;
    this.lastTap = null;
    const held = q === null ? 1 : Math.max(0, q - t.q);
    const before = this.tapped;
    const returned = before.includes(t.chord) && before[before.length - 1] !== t.chord;
    const context: ChoiceContext = { ...this.choiceContext(), ...(t.phrase !== undefined ? { phrase: t.phrase } : {}) };
    this.choices.push(fromTap(t.offered.map((id) => ({ id })), t.chord, held, { returned, context, at: this.now().toISOString() }));
    this.tapped = [...before, t.chord];
  }

  /** What every choice made here shares: the take, the idea, and the mode and source as tags. */
  private choiceContext(): ChoiceContext {
    return {
      take: `take ${this.tapTake}`,
      ...(this.ui.idea ? { idea: this.ui.idea } : {}),
      ...(this.session.mode !== "drums" ? { tags: [this.session.mode, this.ui.source] } : {}),
    };
  }

  /**
   * Variation, Wander, Pocket or Slides set by hand. The setting changes as setUi would
   * change it, and becomes a steering choice beside the taps: a slider runs
   * between two ends (SLIDER_ENDS), so its position says which end is wanted
   * and how strongly (the middle says neither). Moving the same slider again,
   * with nothing chosen in between, replaces its last choice: where it
   * settled is the choice, not the way there. The log learns steering fades
   * as playing shows otherwise (choice.ts, profile), so this can't outweigh
   * the taps for long.
   */
  setSlider(name: SliderName, value: number): void {
    if (!Number.isFinite(value)) return;
    const v = Math.max(0, Math.min(1, value));
    this.setUi({ [name]: v } as Partial<UiState>);
    const toward = SLIDER_ENDS[name];
    const c = fromSlider("gloriarp", SLIDER_DIMENSION[name], toward, v * 2 - 1, { context: this.choiceContext(), at: this.now().toISOString() });
    // A tap closes into a choice only when the next one comes, so "nothing in
    // between" is tracked here rather than read off the last choice.
    if (this.settling === name && this.choices.length) this.choices[this.choices.length - 1] = c;
    else this.choices.push(c);
    this.settling = name;
    this.onChange();
  }

  /**
   * Keeps the choices from the taps in the suite library as a choice log
   * (local only: it is about you), and starts the next take of the idea. The
   * chord playing now counts as held for a beat.
   */
  keepChoices(): ReturnType<typeof wrapChoiceLog> | null {
    this.closeTap(null);
    if (!this.choices.length) { this.message = "No taps or slider settings to keep yet."; this.onChange(); return null; }
    const log = { ...emptyLog(this.ui.idea || undefined), choices: this.choices };
    const name = `${this.ui.idea || "Tapped chords"}, take ${this.tapTake}`;
    const item = wrapChoiceLog(log, { name, app: "gloriarp", savedAt: this.now().toISOString() });
    this.host.send("enkerliLibrarySave", { file: itemFileName(item), text: serializeItem(item) });
    this.message = `Kept ${this.choices.length} choice(s) as “${name}” in the suite library.`;
    this.choices = [];
    this.settling = null;
    this.tapped = [];
    this.tapTake++;
    this.onChange();
    return item;
  }

  // ── Follow at once ───────────────────────────────────────────────────────

  /**
   * The chord map for the plugin: each memorized chord's pitch-class set
   * with its slot, then the sets heard as one of them. The first entry for
   * a set wins; the plugin holds 32.
   */
  chordMap(): Array<{ mask: number; slot: number }> {
    const entries: Array<{ mask: number; slot: number }> = [];
    const seen = new Set<number>();
    const add = (mask: number, slot: number) => {
      if (mask > 0 && !seen.has(mask) && entries.length < CHORD_MAP) { seen.add(mask); entries.push({ mask, slot }); }
    };
    const slots = this.memorySlots();
    for (const { slot, chord } of slots) add(chordMask(chord), slot);
    for (const h of [...this.ui.heardAs].reverse()) {
      const m = slots.find((s) => s.chord === h.chord);
      if (m) add(h.mask, m.slot);
    }
    return entries;
  }

  private sendChordMap(): void {
    this.host.send("gloriarpChordMap", { entries: this.chordMap() });
  }

  /** When each slot was last chosen (by a tap, a steer or the pads), to know which to give up. */
  private slotUsed: number[] = [];
  private useClock = 0;
  private used(slot: number): void {
    if (this.slotUsed[slot] !== this.useClock) this.slotUsed[slot] = ++this.useClock;
  }

  /**
   * A chord on the chord channel that the chord map doesn't know. A set
   * that reads as a memorized chord steers to it from now on, and so, when
   * all eight pads are full, does one that holds a memorized chord on the
   * same root (Dm9 plays as Dm7); any other chord joins the chords to tap,
   * in place of the one chosen longest ago (never the one playing) when all
   * eight are full. Either way the plugin gets the new map, and switches if
   * the chord is still held.
   */
  private chordHeard(mask: number, bass: number): void {
    if (!this.settings.tapping || !this.settings.steer || this.session.mode === "drums") return;
    if (!Number.isInteger(mask) || mask <= 0 || mask >= 4096) return;
    const pcs = Array.from({ length: 12 }, (_, pc) => pc).filter((pc) => mask & (1 << pc));
    const low = Number.isInteger(bass) && bass >= 0 && bass < 128 ? bass : 48 + pcs[0];
    const pitches = [low, ...pcs.map((pc) => low + 1 + ((((pc - low - 1) % 12) + 12) % 12))];
    const match = detectChord(pitches);
    // The detected name, or the same without its added notes or bass if that doesn't read back.
    const names = match ? [
      match.symbol,
      `${match.rootName}${match.quality.displayName}${match.bassName ? `/${match.bassName}` : ""}`,
      `${match.rootName}${match.quality.displayName}`,
    ].map((x) => prettyChordText(x)) : [];
    const symbol = names.find((x) => tryChord(x)) ?? "";
    const parsed = symbol ? tryChord(symbol) : null;
    if (!match || !parsed) { this.message = "Heard a chord on the chord channel that I couldn't name."; return; }
    const slots = this.memorySlots();
    const sets = new Set([mask, pcsMask(parsed.pcs), pcsMask(match.templatePcs)]);
    const full = slots.length >= SLOTS;
    // The same chord by name or notes; with all eight pads full, also a memorized chord on the same root that the heard one contains (Dm7 for Dm9).
    const same = slots.find((s) => s.chord === symbol) ?? slots.find((s) => sets.has(chordMask(s.chord)))
      ?? (full ? slots.find((s) => {
        const c = tryChord(s.chord);
        if (!c || c.rootPc !== parsed.rootPc) return false;
        const m = pcsMask(c.pcs);
        return (m & mask) === m;
      }) : undefined);
    const heardAs = (chord: string) => mask === chordMask(chord) ? this.ui.heardAs
      : [...this.ui.heardAs.filter((h) => h.mask !== mask), { mask, chord }].slice(-HEARD_AS);
    if (same) {
      this.setUi({ heardAs: heardAs(same.chord) }, { retake: false });
      this.message = `Heard ${symbol} on the chord channel: it plays as ${same.chord}.`;
      return;
    }
    const memory = [...this.ui.memory];
    let slot = memory.findIndex((c) => !c.trim());
    if (slot < 0 && memory.length < SLOTS) slot = memory.length;
    let replaced = "";
    if (slot < 0) {
      const playing = this.transport.slot;
      slot = 0;
      let oldest = Infinity;
      for (let i = 0; i < SLOTS; i++) {
        const when = this.slotUsed[i] ?? 0;
        if (i !== playing && when < oldest) { oldest = when; slot = i; }
      }
      replaced = memory[slot];
    }
    memory[slot] = symbol;
    this.slotUsed[slot] = ++this.useClock;
    this.setUi({ memory, heardAs: heardAs(symbol) });
    this.message = replaced
      ? `Heard ${symbol} on the chord channel: it takes ${replaced}'s pad.`
      : `Heard ${symbol} on the chord channel: added it to the chords to tap.`;
  }

  private followedText(): string {
    return followedProgression(this.chordBars.slice(-this.ui.bars)).text;
  }

  private saveLive(): void {
    this.host.send("gloriarpLive", { ...this.session.state(), heard: this.heard });
  }
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** What a library entry is; an entry without kind and format (an older plugin's listing) was a model. */
function entryKind(e: LibraryEntry): "model" | "style" | "take" | null {
  return e.kind === undefined && e.format === undefined ? "model" : learnerSaveKind(e);
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** A short fingerprint of a model's text (FNV-1a), to tell a changed model from one saved already. */
function signature(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${text.length}:${(h >>> 0).toString(16)}`;
}

/**
 * A GloriArp style from a file's or a library item's text: a library item
 * (`kind: style-model`, GloriArp's format) or a bare StyleModel. Null for
 * anything else, a GloriArp model included.
 */
export function readStyleText(text: string): { title: string; model: StyleModel } | null {
  let x: any;
  try { x = JSON.parse(text); } catch { return null; }
  const item = x && typeof x === "object" && x.envelope === "enkerli-library-item";
  const model = item ? x.payload : x;
  if (!looksLikeModel(model) || !validateModel(model).ok) return null;
  return { title: item && typeof x.title === "string" ? x.title : "", model: model as StyleModel };
}

/** A pitch-class set as a mask (bit 0 is C). */
export function pcsMask(pcs: number[]): number {
  let m = 0;
  for (const pc of pcs) m |= 1 << (((pc % 12) + 12) % 12);
  return m;
}

/** A chord symbol's pitch-class set as a mask, or 0 when it can't be read. */
export function chordMask(symbol: string): number {
  const c = tryChord(symbol);
  return c ? pcsMask(c.pcs) : 0;
}

/** How rhythmProblem's sentence starts, so a fixed rhythm takes its word off the page. */
const RHYTHM_PROBLEM = "The rhythm “";

/**
 * A take's slides as standard MIDI portamento for a .mid file: CC65 on and
 * CC5 for the time before a note that slides in, CC65 off before one that
 * doesn't, as the plugin sends them. Nothing when the notes carry no slides.
 */
export function portamentoOf(notes: ShapedNote[]): Array<{ tick: number; controller: number; value: number }> {
  const out: Array<{ tick: number; controller: number; value: number }> = [];
  for (const n of notes) {
    if (n.glide === undefined) continue;
    out.push({ tick: n.start, controller: 65, value: n.glide > 0 ? 127 : 0 });
    if (n.glide > 0) out.push({ tick: n.start, controller: 5, value: Math.max(0, Math.min(127, Math.round((n.glide / 2000) * 127))) });
  }
  return out;
}
