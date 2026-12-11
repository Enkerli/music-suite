export interface NextIndexOptions {
  /** Wrap past the ends (default true). */
  wrap?: boolean;
  /** Grid width; Up/Down move a whole row. 0 = a single line. */
  cols?: number;
  /** Which arrow pair moves in a single line (default "both"). */
  axis?: "both" | "horizontal" | "vertical";
}

export function isActivateKey(e: { key: string }): boolean;
export function nextIndex(key: string, i: number, n: number, opts?: NextIndexOptions): number | null;
export function setRovingTabindex(items: ArrayLike<Element>, current: number): void;

export interface RovingGroup {
  current(): number;
  focus(i: number): void;
  /** Call before a render that replaces the items. */
  remember(): void;
  /** Call after each render: restores the tab stop, and focus if it was inside. */
  refresh(): void;
  destroy(): void;
}
export function createRovingGroup(
  container: Element,
  opts: {
    items: () => Element[];
    onActivate?: (i: number, e: KeyboardEvent) => void;
    cols?: number;
    wrap?: boolean;
  },
): RovingGroup;

export function isTypingTarget(target: EventTarget | null): boolean;
export function usesOwnKeys(target: EventTarget | null): boolean;
export function usesArrowKeys(target: EventTarget | null): boolean;
export function hasCommandModifier(e: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): boolean;
export function announce(message: string): void;
export function keyboardProblems(root: Element): string[];
export function singleKeyShortcutsEnabled(): boolean;
export function setSingleKeyShortcuts(on: boolean): void;
export function singleKeyShortcutAllowed(e: KeyboardEvent): boolean;
