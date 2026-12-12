// @enkerli/ui's global cluster is plain JS; the little the page uses of it.
declare module "@enkerli/ui/global-cluster" {
  export function createGlobalCluster(
    host: HTMLElement,
    opts?: { onThemeChange?: (theme: "light" | "dark") => void; [k: string]: unknown },
  ): { root: HTMLElement; update(next?: Record<string, unknown>): void; destroy(): void };
}
