// Copied from enkerli-juce/web/enkerli-bridge.js (the suite's one JS<->C++ contract).
// Keep in step with that file; the Consort plugin's own events (consortFreeRun,
// consortRecord, consortCapture) go through send()/on() and are listed in
// plugins/arranger/README.md.

/**
 * enkerli-bridge.js — one UI codebase, four environments (CONVENTIONS F7):
 *
 *   - JUCE WebView (plugin): window.__JUCE__ native integration
 *   - DPF shell (plugin):    window.__ENKERLI__, set up by the shell before the
 *                            page's own scripts (enkerli-dpf; Consort Next).
 *                            One string channel each way, see DPF wire below.
 *   - Chromium browser:      real WebMIDI for output
 *   - WebKit browser:        no MIDI — UI still fully works (progressive
 *                            enhancement; file export and WebAudio remain)
 *
 * Contract with the C++ side (EnkerliWebView.h):
 *   send(id, payload)  → C++ withEventListener(id, …)
 *   on(id, cb)         ← C++ emitEventIfBrowserIsVisible(id, …)
 */

const HAS_JUCE = typeof window !== "undefined"
  && typeof window.__JUCE__ !== "undefined"
  && !!window.__JUCE__.backend;

/**
 * DPF wire (Consort Next refactor brief §4). The shell injects, before the page loads:
 *   window.__ENKERLI__ = { framework: "dpf", post(string) { …native… } }
 * Page → shell: post("enkerli " + JSON.stringify({ id, payload })).
 * Shell → page: it evaluates window.__ENKERLI__.receive(id, payload), which
 * this file installs. Same ids and payloads as the JUCE events: the shell,
 * not the page, knows which framework it is.
 */
export const DPF_PREFIX = "enkerli ";

function dpfHost() {
  if (typeof window === "undefined") return null;
  const h = window.__ENKERLI__;
  return h && typeof h.post === "function" ? h : null;
}

export function createBridge() {
  const listeners = new Map();
  const dpf = HAS_JUCE ? null : dpfHost();
  const native = HAS_JUCE || !!dpf;

  if (dpf) {
    // The shell calls this; a throwing listener must not stop the others.
    dpf.receive = (id, payload) => {
      for (const cb of listeners.get(id) ?? []) {
        try { cb(payload); } catch (e) { console.error(`bridge: listener for "${id}" threw`, e); }
      }
    };
  }

  const bridge = {
    /** "juce" | "dpf" | "webmidi" | "none" — which backend; prefer inPlugin for behaviour. */
    kind: HAS_JUCE ? "juce" : dpf ? "dpf" : "none",

    /** In a plugin shell (any framework): host playback, native files, session state. */
    inPlugin: native,

    send(id, payload) {
      if (HAS_JUCE) window.__JUCE__.backend.emitEvent(id, payload ?? {});
      else if (dpf) dpf.post(DPF_PREFIX + JSON.stringify({ id, payload: payload ?? {} }));
    },

    on(id, callback) {
      if (!listeners.has(id)) {
        listeners.set(id, new Set());
        if (HAS_JUCE) {
          window.__JUCE__.backend.addEventListener(id, (data) => {
            for (const cb of listeners.get(id)) cb(data);
          });
        }
      }
      listeners.get(id).add(callback);
      return () => listeners.get(id)?.delete(callback);
    },

    /**
     * MIDI clip output. In the plugin, the C++ MidiClipScheduler plays it
     * host-synced; in Chromium, a best-effort WebMIDI fallback could be
     * layered on by the app; elsewhere it reports false.
     * notes: [{ startBeat, lengthBeats, pitch, velocity, channel }]
     */
    setClip(notes, lengthBeats, { loop = true } = {}) {
      if (!native) return false;
      bridge.send("enkerliSetClip", { notes, lengthBeats, loop });
      return true;
    },

    clearClip() {
      if (native) bridge.send("enkerliClearClip", {});
    },

    /**
     * Incoming MIDI notes (chord input). The processor collects host MIDI
     * in on the audio thread (enkerli::MidiInputCollector) and the editor
     * timer emits batches as "midiNotes": { notes: [{ note, velocity, on }] }.
     * Use trackHeldNotes() to maintain the held-note set robustly (a
     * dropped note-off under overload would otherwise stick). In Chromium a
     * WebMIDI fallback could feed the same shape; elsewhere it's silent.
     */
    onMidiNotes(callback) {
      return bridge.on("midiNotes", (data) => callback(data?.notes ?? []));
    },

    /**
     * Save bytes through native UI (enkerli::exportBytes — FileChooser on
     * desktop, share sheet on iPadOS). Returns false outside the plugin so
     * callers can fall back to a browser download. NEVER use blob:/data:
     * anchor downloads in the plugin: WKWebView has no download manager
     * under the juce:// scheme and kills the page ("Frame load
     * interrupted"). bytes: Uint8Array.
     */
    saveFile(filename, bytes) {
      if (!native) return false;
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      bridge.send("enkerliSaveFile", { name: filename, b64: btoa(bin) });
      return true;
    },

    /**
     * Open a file through native UI (enkerli::importFile — FileChooser on
     * desktop, document picker on iPadOS). The chosen file arrives via
     * on("fileOpened", ({ name, b64 }) => …); nothing fires on cancel.
     * Returns false outside the plugin so callers can use <input type=file>.
     */
    openFile(patterns = "*") {
      if (!native) return false;
      bridge.send("enkerliOpenFile", { patterns });
      return true;
    },

    /** Tell C++ the page is alive; C++ answers with initial state. */
    ready() {
      if (native) bridge.send("uiReady", {});
    },
  };

  if (!native && typeof navigator !== "undefined" && navigator.requestMIDIAccess) {
    bridge.kind = "webmidi";
  }

  return bridge;
}
