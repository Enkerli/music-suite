// @enkerli/ui's global cluster is plain JS; the little the page uses of it.
declare module "@enkerli/ui/global-cluster" {
  export function createGlobalCluster(
    host: HTMLElement,
    opts?: { onThemeChange?: (theme: "light" | "dark") => void; [k: string]: unknown },
  ): { root: HTMLElement; update(next?: Record<string, unknown>): void; destroy(): void };
}

// The suite's shared playback control and playhead (plain JS).
declare module "@enkerli/ui/transport" {
  export interface TransportOptions {
    directions?: string[];
    direction?: string;
    state?: import("@enkerli/ui/playback").PlayState;
    clock?: { source: "host" | "midi" | "own"; bpm?: number };
    position?: number | null;
    beatsPerBar?: number;
    label?: string;
    onToggle?: () => void;
    onDirection?: (dir: string) => void;
    onTempo?: (bpm: number) => void;
    [k: string]: unknown;
  }
  export function createTransport(el: HTMLElement, opts?: TransportOptions): {
    update(partial: Partial<TransportOptions>): void; destroy(): void; root: HTMLElement;
  };
  export function bindPlayKey(onToggle: () => void, opts?: { root?: Document | HTMLElement; onRestart?: () => void }): () => void;
}
declare module "@enkerli/ui/playhead" {
  export interface PlayheadFrame { beat: number | null; drawAt: number | null; text: string }
  export function createPlayhead(opts: {
    read: () => { playing?: boolean; beat?: number; bpm?: number; at?: number; travel?: number; direction?: string } | null;
    onFrame: (frame: PlayheadFrame) => void;
    lengthBeats?: () => number;
    beatsPerBar?: number;
    now?: () => number;
  }): { stop(): void; tick(): void };
}
