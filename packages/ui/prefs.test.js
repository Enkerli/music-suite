// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFS,
  PREFS_KEY,
  applyPrefs,
  getPrefs,
  initPrefs,
  migratePrefs,
  motionLevel,
  onPrefsChange,
  resetPrefs,
  resolvedColorScheme,
  setPrefs,
} from "./prefs.js";
import { getTheme, initTheme, setTheme, toggleTheme } from "./theme.js";

const html = () => document.documentElement;
const record = () => JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");

afterEach(() => {
  localStorage.clear();
  for (const a of ["data-theme", "data-es-text-size", "data-es-spacing", "data-es-motion"]) html().removeAttribute(a);
});

describe("Display and play preferences", () => {
  it("start on System (Comfortable for spacing) and put nothing on the page", () => {
    expect(getPrefs()).toEqual({ colorScheme: "system", textSize: "system", spacing: "comfortable", motion: "system" });
    expect(DEFAULT_PREFS).toEqual(getPrefs());
    applyPrefs();
    for (const a of ["data-theme", "data-es-text-size", "data-es-spacing", "data-es-motion"]) {
      expect(html().hasAttribute(a)).toBe(false);
    }
  });

  it("keep each choice in enkerli.prefs.v1 and apply it as a data attribute", () => {
    setPrefs({ textSize: "larger", spacing: "spacious", motion: "still", colorScheme: "dark" });
    expect(record()).toMatchObject({ textSize: "larger", spacing: "spacious", motion: "still", colorScheme: "dark" });
    expect(html().getAttribute("data-es-text-size")).toBe("larger");
    expect(html().getAttribute("data-es-spacing")).toBe("spacious");
    expect(html().getAttribute("data-es-motion")).toBe("still");
    expect(html().getAttribute("data-theme")).toBe("dark");
  });

  it("change one dimension at a time", () => {
    setPrefs({ textSize: "large" });
    expect(getPrefs()).toEqual({ ...DEFAULT_PREFS, textSize: "large" });
    setPrefs({ motion: "reduced" });
    expect(getPrefs()).toEqual({ ...DEFAULT_PREFS, textSize: "large", motion: "reduced" });
  });

  it("ignore unknown choices and damaged records", () => {
    setPrefs({ textSize: "huge", spacing: 3, nonsense: "yes" });
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    localStorage.setItem(PREFS_KEY, "{not json");
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    localStorage.setItem(PREFS_KEY, JSON.stringify(["dark"]));
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it("leave other fields of the shared record alone (single-key shortcuts)", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ singleKeyShortcuts: false }));
    setPrefs({ spacing: "compact" });
    expect(record()).toEqual({ singleKeyShortcuts: false, spacing: "compact" });
    resetPrefs();
    expect(record().singleKeyShortcuts).toBe(false);
  });

  it("Reset returns every option to System and clears the attributes", () => {
    setPrefs({ textSize: "large", spacing: "compact", motion: "reduced", colorScheme: "light" });
    resetPrefs();
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    expect(html().hasAttribute("data-theme")).toBe(false);
    expect(html().hasAttribute("data-es-spacing")).toBe(false);
    expect(localStorage.getItem("enkerli.theme")).toBeNull();
  });

  it("tell listeners what changed", () => {
    const seen = vi.fn();
    const stop = onPrefsChange(seen);
    setPrefs({ motion: "still" });
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({ motion: "still" }));
    stop();
    setPrefs({ motion: "reduced" });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("resolve System against the device", () => {
    let device = (q) => ({ matches: /dark|reduce/.test(q) });
    vi.stubGlobal("matchMedia", (q) => device(q));
    expect(resolvedColorScheme()).toBe("dark");
    expect(motionLevel()).toBe("reduced");
    setPrefs({ colorScheme: "light", motion: "still" });
    expect(resolvedColorScheme()).toBe("light");
    expect(motionLevel()).toBe("still");
    device = () => ({ matches: false });
    setPrefs({ colorScheme: "system", motion: "system" });
    expect(resolvedColorScheme()).toBe("light");
    expect(motionLevel()).toBe("full");
    vi.unstubAllGlobals();
  });
});

describe("the older theme key (enkerli.theme) is migrated, not dropped", () => {
  it("a theme saved before the panel existed carries over", () => {
    localStorage.setItem("enkerli.theme", "dark");
    expect(getPrefs().colorScheme).toBe("dark");
    expect(migratePrefs()).toBe(true);
    expect(record().colorScheme).toBe("dark");
    expect(migratePrefs()).toBe(false); // once only
  });

  it("initTheme applies it, with the other options", () => {
    localStorage.setItem("enkerli.theme", "light");
    localStorage.setItem(PREFS_KEY, JSON.stringify({ textSize: "large" }));
    initTheme();
    expect(html().getAttribute("data-theme")).toBe("light");
    expect(html().getAttribute("data-es-text-size")).toBe("large");
    initPrefs(); // safe to call again
    expect(record()).toMatchObject({ colorScheme: "light", textSize: "large" });
  });

  it("the panel keeps the old key in step for Vane, Twirl and DrawnQurve", () => {
    setPrefs({ colorScheme: "dark" });
    expect(localStorage.getItem("enkerli.theme")).toBe("dark");
    setPrefs({ colorScheme: "system" });
    expect(localStorage.getItem("enkerli.theme")).toBeNull();
  });

  it("a page that still writes only the old key wins over the record", () => {
    setPrefs({ colorScheme: "light" });
    localStorage.setItem("enkerli.theme", "dark"); // e.g. Vane's own toggle
    expect(getPrefs().colorScheme).toBe("dark");
  });

  it("theme.js keeps its API on top of the record", () => {
    expect(getTheme()).toBe("auto");
    setTheme("dark");
    expect(getTheme()).toBe("dark");
    expect(record().colorScheme).toBe("dark");
    expect(toggleTheme()).toBe("light");
    setTheme("auto");
    expect(getPrefs().colorScheme).toBe("system");
  });
});

describe("with no working storage", () => {
  it("a choice still holds for as long as the page is open (GloriArp's built page lost its theme)", () => {
    const spy = vi.spyOn(globalThis, "localStorage", "get").mockImplementation(() => { throw new Error("SecurityError"); });
    try {
      setTheme("light");
      expect(html().getAttribute("data-theme")).toBe("light");
      expect(getTheme()).toBe("light");
      setPrefs({ colorScheme: "dark", textSize: "large" });
      expect(html().getAttribute("data-theme")).toBe("dark");
      expect(getPrefs()).toMatchObject({ colorScheme: "dark", textSize: "large" });
    } finally {
      spy.mockRestore();
    }
  });
});
