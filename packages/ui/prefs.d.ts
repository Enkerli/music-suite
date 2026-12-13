export type ColorScheme = "system" | "light" | "dark";
export type TextSize = "system" | "large" | "larger";
export type Spacing = "comfortable" | "compact" | "spacious";
export type Motion = "system" | "reduced" | "still";

export interface DisplayPrefs {
  colorScheme: ColorScheme;
  textSize: TextSize;
  spacing: Spacing;
  motion: Motion;
}

export const PREFS_KEY: "enkerli.prefs.v1";
export const PREF_CHOICES: {
  readonly colorScheme: readonly ColorScheme[];
  readonly textSize: readonly TextSize[];
  readonly spacing: readonly Spacing[];
  readonly motion: readonly Motion[];
};
export const DEFAULT_PREFS: Readonly<DisplayPrefs>;

export function getPrefs(): DisplayPrefs;
export function setPrefs(changes?: Partial<DisplayPrefs>): DisplayPrefs;
export function resetPrefs(): DisplayPrefs;
export function migratePrefs(): boolean;
export function resolvedColorScheme(prefs?: DisplayPrefs): "light" | "dark";
export function motionLevel(prefs?: DisplayPrefs): "full" | "reduced" | "still";
export function applyPrefs(prefs?: DisplayPrefs, root?: Element): void;
export function initPrefs(): void;
export function onPrefsChange(fn: (prefs: DisplayPrefs) => void): () => void;
