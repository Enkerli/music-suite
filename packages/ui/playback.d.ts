export type Direction = "forward" | "reverse" | "pingpong";
export type LoopMode = "free" | "sync";
export interface Loop { mode: LoopMode; seconds?: number; beats?: number }
export interface Clock { ppq?: number; seconds?: number; bpm?: number }
export interface Lane { own?: boolean; direction?: Direction; speed?: number; group?: number; offset?: number }
export interface PlayState { external: boolean; clockRunning: boolean; userPaused: boolean; started: number }
export type PlayEvent =
  | { type: "toggle" }
  | { type: "clock"; running: boolean }
  | { type: "external"; external: boolean };
export type PlayStatus = "playing" | "paused" | "ready";

export const DIRECTIONS: readonly Direction[];
export const FREE_SECONDS: Readonly<{ min: number; max: number; step: number }>;
export const SYNC_BEATS: Readonly<{ min: number; max: number; step: number }>;
export const DIRECTION_NAMES: Readonly<Record<Direction, string>>;
export const STATUS_WORDS: Readonly<Record<PlayStatus, string>>;
export const STATUS_LINES: Readonly<Record<PlayStatus | "pausedHeld", string>>;

export function loopSeconds(loop: Loop, bpm?: number): number;
export function loopsElapsed(clock: Clock, loop: Loop): number;
export function readPhase(t: number, direction: Direction): number;
export function lanePhases(t: number, direction: Direction, lanes: Lane[]): number[];
export function initialPlayState(opts?: { external?: boolean; playing?: boolean }): PlayState;
export function playReducer(s: PlayState, ev: PlayEvent): PlayState;
export function isPlaying(s: PlayState): boolean;
export function playStatus(s: PlayState): PlayStatus;
export function segmentName(dir: Direction, current: Direction, s: PlayState): string;
export function statusLine(s: PlayState): string;
export function loopLengthText(loop: Loop): string;
export interface ClockReport { playing?: boolean; beat?: number; bpm?: number; at?: number }
export function beatAt(report: ClockReport | null, now: number, lengthBeats?: number): number | null;
export function positionText(beat: number | null, beatsPerBar?: number): string;
