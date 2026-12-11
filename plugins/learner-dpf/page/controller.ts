/**
 * The Learner page's logic, without the DOM: what to do with each message
 * from the plugin and each change on the page. main.ts draws it; the tests
 * drive it directly.
 *
 * The plugin (core/LearnerCore.hpp) captures bars and loops the take; this
 * side learns (packages/learner's LiveSession) and makes the takes.
 *
 * Messages, plugin → page:
 *   learnerSession { settings, ui, live, pending: [bar], clip }   once the page says uiReady
 *   learnerBars    { bars: [bar] }                                bars heard since
 *   transport      { playing, bar, bpm, beat, hearing }           10 times a second
 *   fileOpened     { name, b64 }                                  after enkerliOpenFile
 * Page → plugin:
 *   uiReady, learnerSettings {listening, playing, patternChannel, chordChannel, thru},
 *   learnerUi {…}, learnerLive {mode, models}, learnerLearned {upTo},
 *   learnerSetClip {notes, lengthQ}, enkerliSaveFile {name, b64}, enkerliOpenFile {patterns}
 */

import {
  LiveSession, followedProgression, clipFromSmf, parseModel, serializeModel, takeToSmf, describeModel,
  MODES, type CapturedBar, type GenerateResult, type LiveState, type Mode,
} from "@enkerli/learner";

export interface Settings {
  listening: boolean;
  playing: boolean;
  /** 0 = every channel but the chord channel. */
  patternChannel: number;
  /** 0 = none. */
  chordChannel: number;
  thru: boolean;
}

export interface UiState {
  /** Chords to play over, bar notation. */
  progression: string;
  /** Play over the chords coming in on the chord channel instead. */
  follow: boolean;
  /** Chords to learn over (blank: the chord channel, else read from the notes). */
  learnOver: string;
  bars: number;
  seed: number;
  variation: number;
  /** 0: the mode's own (10 for drums, 1 otherwise). */
  outChannel: number;
  /** A new take each time a loop's worth of new bars has been learned. */
  evolve: boolean;
}

export const DEFAULT_SETTINGS: Settings = { listening: true, playing: false, patternChannel: 0, chordChannel: 16, thru: true };
export const DEFAULT_UI: UiState = {
  progression: "Dm7 | G7 | Cmaj7 | A7", follow: false, learnOver: "",
  bars: 4, seed: 1, variation: 0.25, outChannel: 0, evolve: true,
};

export interface Host {
  send(id: string, payload?: unknown): void;
}

interface WireBar extends CapturedBar { serial: number }

const FOLLOW_BARS = 16;

export class Controller {
  settings: Settings = { ...DEFAULT_SETTINGS };
  ui: UiState = { ...DEFAULT_UI };
  session = new LiveSession();
  /** The last take, for saving and for the page to show. */
  take: GenerateResult | null = null;
  /** Bars with chord-channel notes, most recent last, for following. */
  private chordBars: CapturedBar[] = [];
  private followed = "";
  private sinceTake = 0;
  transport = { playing: false, bar: -1, bpm: 120, beat: -1, hearing: 0 };
  message = "";
  /** Called after anything the page should redraw. */
  onChange: () => void = () => {};

  constructor(private readonly host: Host) {}

  start(): void {
    this.host.send("uiReady");
  }

  receive(id: string, p: any): void {
    if (id === "learnerSession") this.restore(p);
    else if (id === "learnerBars") this.learnBars(p?.bars ?? []);
    else if (id === "transport") { this.transport = { ...this.transport, ...p }; }
    else if (id === "fileOpened") this.openFile(p?.name ?? "", p?.b64 ?? "");
    this.onChange();
  }

  // ── From the plugin ──────────────────────────────────────────────────────

  private restore(p: any): void {
    this.settings = { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) };
    this.ui = { ...DEFAULT_UI, ...(p?.ui && typeof p.ui === "object" ? p.ui : {}) };
    const live = p?.live && typeof p.live === "object" ? p.live as Partial<LiveState> : undefined;
    try { this.session = new LiveSession(live); }
    catch { this.session = new LiveSession(); this.message = "The saved models couldn't be read; starting fresh."; }
    const pending: WireBar[] = p?.pending ?? [];
    if (pending.length) this.learnBars(pending, { quiet: true });
    // A session with nothing new keeps its take as it was saved (the plugin already plays it).
    else if (p?.clip && this.session.model()) this.retake({ send: false });
  }

  private learnBars(bars: WireBar[], opts: { quiet?: boolean } = {}): void {
    if (!bars.length) return;
    let learned = 0;
    for (const b of bars) {
      if (b.chordNotes?.length) this.chordBars.push(b);
      if (this.session.learnBar(b, this.ui.learnOver.trim() ? { learnOver: this.ui.learnOver.trim() } : {})) learned++;
    }
    this.chordBars = this.chordBars.slice(-FOLLOW_BARS);
    this.host.send("learnerLearned", { upTo: Math.max(...bars.map((b) => b.serial)) });
    if (learned) this.saveLive();
    this.sinceTake += learned;

    const followChanged = this.ui.follow && this.followedText() !== this.followed;
    const grown = learned > 0 && this.ui.evolve && this.sinceTake >= this.ui.bars;
    const first = learned > 0 && !this.take;
    if (followChanged || grown || first) this.retake();
    if (!opts.quiet && learned) this.message = "";
  }

  private openFile(name: string, b64: string): void {
    const bytes = fromBase64(b64);
    try {
      if (/\.json$/i.test(name)) {
        const m = parseModel(new TextDecoder().decode(bytes));
        this.session.adopt(m);
        this.session.mode = m.mode;
        this.message = `Loaded the ${m.mode} model from ${name}.`;
      } else {
        const lo = this.ui.learnOver.trim();
        const clip = clipFromSmf(bytes, name, { mode: this.session.mode, ...(lo ? { chords: lo } : {}) });
        this.session.learnClip(clip);
        this.message = `Learned ${name}.`;
      }
      this.saveLive();
      this.retake();
    } catch (e) {
      this.message = `Couldn't learn ${name}: ${(e as Error).message}`;
    }
  }

  // ── From the page ────────────────────────────────────────────────────────

  setMode(mode: Mode): void {
    if (!MODES.includes(mode) || mode === this.session.mode) return;
    this.session.mode = mode;
    this.saveLive();
    this.retake();
    this.onChange();
  }

  setSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.host.send("learnerSettings", this.settings);
    this.onChange();
  }

  setUi(patch: Partial<UiState>, opts: { retake?: boolean } = { retake: true }): void {
    this.ui = { ...this.ui, ...patch };
    this.host.send("learnerUi", this.ui);
    if (opts.retake) this.retake();
    this.onChange();
  }

  newTake(): void {
    this.setUi({ seed: (this.ui.seed % 9999) + 1 });
  }

  forget(): void {
    this.session.forget();
    this.take = null;
    this.saveLive();
    this.host.send("learnerSetClip", null);
    this.message = `Forgot what was learned as ${this.session.mode}.`;
    this.onChange();
  }

  openDialog(): void {
    this.host.send("enkerliOpenFile", { patterns: "*.mid *.midi *.json" });
  }

  saveTake(): void {
    if (!this.take) return;
    const bytes = takeToSmf(this.take, { bpm: this.transport.bpm || 120, trackName: `Learner ${this.session.mode}` });
    this.host.send("enkerliSaveFile", { name: `learner-${this.session.mode}-${this.ui.seed}.mid`, b64: toBase64(bytes) });
  }

  saveModel(): void {
    const m = this.session.model();
    if (!m) return;
    this.host.send("enkerliSaveFile", { name: `learner-${m.mode}.json`, b64: toBase64(new TextEncoder().encode(serializeModel(m))) });
  }

  // ── What the page shows ──────────────────────────────────────────────────

  /** The chords a take is played over now, in bar notation. */
  playingOver(): string {
    if (this.session.mode === "drums") return "";
    return this.ui.follow ? (this.followedText() || "(waiting for chords on the chord channel)") : this.ui.progression;
  }

  /** A few lines about the current mode's model. */
  summary(): string {
    const m = this.session.model();
    if (!m) return `Nothing learned as ${this.session.mode} yet. Play a clip into the plugin with Listen on.`;
    return describeModel(m, { cells: 0 }).split("\n").filter((l) => l.trim()).slice(0, 6).join("\n");
  }

  // ── Takes ────────────────────────────────────────────────────────────────

  retake(opts: { send?: boolean } = {}): void {
    this.sinceTake = 0;
    if (!this.session.model()) { this.take = null; return; }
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
        ...(this.ui.outChannel ? { channel: this.ui.outChannel } : {}),
      });
      if (!out) return;
      this.take = out.take;
      if (opts.send !== false) this.host.send("learnerSetClip", out.loop);
    } catch (e) {
      this.message = `No take: ${(e as Error).message}`;
    }
  }

  private followedText(): string {
    return followedProgression(this.chordBars.slice(-this.ui.bars)).text;
  }

  private saveLive(): void {
    this.host.send("learnerLive", this.session.state());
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
