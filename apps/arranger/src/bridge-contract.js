/**
 * The page ↔ shell contract for Consort, as data (Consort Next refactor brief §4).
 *
 * Frozen for P0: the JUCE shell (plugins/arranger, retired 2026-12-07) and the DPF shell
 * (plugins/consort-dpf) had to honour exactly these messages; the DPF shell still does. Read from
 * PluginEditor.h, PluginProcessor.h, ExpressionLane.h and this app on
 * 2026-12-06 (music-suite cf3e946). Add messages only with a new entry here;
 * never change a payload's meaning in place.
 *
 * Channel conventions, kept exactly as they are today:
 *   - notes[].channel is 1–16 (the page's convention; shells convert once);
 *   - events[][1] and setup[][0] are raw MIDI status bytes, so their channel
 *     is the low nibble, 0–15.
 */

const num = (v) => typeof v === "number" && Number.isFinite(v);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const bool = (v) => typeof v === "boolean";
const str = (v) => typeof v === "string";
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Each check returns a list of problems ([] = fine). `optional` fields may be absent. */
function fields(spec) {
  return (p) => {
    if (!obj(p)) return ["payload must be an object"];
    const errs = [];
    for (const [k, [test, what, optional]] of Object.entries(spec)) {
      if (!(k in p)) { if (!optional) errs.push(`missing ${k}`); continue; }
      if (!test(p[k])) errs.push(`${k} must be ${what}`);
    }
    return errs;
  };
}

const onBpm = fields({ on: [bool, "a boolean"], bpm: [num, "a number", true] });

function rawMessage(a, from) {
  if (!Array.isArray(a) || a.length - from < 2) return false;
  if (!int(a[from], 0x80, 0xef)) return false;
  for (let i = from + 1; i < a.length; i++) if (!int(a[i], 0, 127)) return false;
  return true;
}

function clip(p) {
  const errs = fields({
    notes: [Array.isArray, "an array"],
    lengthBeats: [(v) => num(v) && v >= 0, "a number ≥ 0"],
    loop: [bool, "a boolean", true],
    keep: [bool, "a boolean", true],
    events: [Array.isArray, "an array of [beat, status, data1(, data2)]", true],
    setup: [Array.isArray, "an array of [status, data1(, data2)]", true],
  })(p);
  if (errs.length) return errs;
  p.notes.forEach((n, i) => {
    const e = fields({
      startBeat: [(v) => num(v) && v >= 0, "a number ≥ 0"],
      lengthBeats: [(v) => num(v) && v > 0, "a number > 0"],
      pitch: [(v) => int(v, 0, 127), "an integer 0–127"],
      velocity: [(v) => int(v, 1, 127), "an integer 1–127"],
      channel: [(v) => int(v, 1, 16), "an integer 1–16 (page convention)"],
    })(n);
    for (const m of e) errs.push(`notes[${i}].${m}`);
  });
  (p.events ?? []).forEach((e, i) => {
    if (!Array.isArray(e) || !num(e[0]) || e[0] < 0 || !rawMessage(e, 1)) errs.push(`events[${i}] must be [beat ≥ 0, status 0x80–0xEF, data…]`);
  });
  (p.setup ?? []).forEach((e, i) => { if (!rawMessage(e, 0)) errs.push(`setup[${i}] must be [status 0x80–0xEF, data…]`); });
  return errs;
}

export const PAGE_TO_SHELL = {
  uiReady: { check: fields({}), doc: "Page is up; the shell answers with `state`." },
  enkerliState: { check: (p) => (p === null || obj(p) ? [] : ["payload must be the page's state object (or null)"]), doc: "Page state to keep in the session." },
  enkerliSetClip: { check: clip, doc: "A clip to play: notes (channel 1–16), optional expression events and a one-off setup. keep: the chosen version, saved with the session." },
  enkerliClearClip: { check: fields({}), doc: "Stop and drop the clip (and the kept one)." },
  enkerliSaveFile: { check: fields({ name: [str, "a string"], b64: [str, "base64"] }), doc: "Save through the native dialog or share sheet." },
  enkerliOpenFile: { check: fields({ patterns: [str, "a string", true] }), doc: "Open through the native picker; answer comes as `fileOpened`." },
  enkerliLibrarySave: {
    check: fields({ file: [(v) => str(v) && /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(v) && !v.includes(".."), "a plain .json file name"], text: [str, "the item's JSON text"] }),
    doc: "A new item in the suite library folder (docs/LIBRARY_SPEC.md §3), never replacing one: Consort's picks as choice logs (choices.js). Added 2026-12-13; the shell answers enkerliLibrarySaved.",
  },
  consortFreeRun: { check: onBpm, doc: "Run the clip on the shell's own clock (recording over the chords)." },
  consortAudition: { check: onBpm, doc: "Audition on/off: with the host while it plays, else own clock unless waiting." },
  consortSeek: { check: fields({ beat: [(v) => num(v) && v >= 0, "a number ≥ 0 (clip beats)"] }), doc: "Move a free-running audition to this clip beat (scrubbing). Ignored while the host plays." },
  consortDirection: {
    check: fields({ direction: [(v) => ["forward", "reverse", "pingpong"].includes(v), '"forward" | "reverse" | "pingpong"'] }),
    doc: "Which way the clip plays, notes and expression together (DrawnQurve's three). On the own clock a turn keeps its place; with the host it follows the host's position.",
  },
  consortWaitForHost: { check: fields({ on: [bool, "a boolean"] }), doc: "Auditions wait for the host's Play instead of the own clock." },
  consortRecord: { check: onBpm, doc: "Start/stop a recording; the free clock restarts at beat 0." },
};

export const SHELL_TO_PAGE = {
  state: { check: (p) => (p === null || obj(p) ? [] : ["payload must be the stored state or null"]), doc: "Answer to uiReady." },
  transport: {
    check: fields({
      bpm: [num, "a number"], playing: [bool, "a boolean"], beat: [num, "a number (clip beat, -1 when not running)"],
      audition: [(v) => ["off", "host", "free", "waiting"].includes(v), '"off" | "host" | "free" | "waiting"'],
    }),
    doc: "About 10 Hz. The DPF build adds travel (beats played, always forward; over twice the clip in ping-pong) and direction, for the playhead.",
  },
  runtime: { check: (p) => (obj(p) ? [] : ["payload must be an object"]), doc: "Host, format, standalone; DPF adds framework, hasHostTransport, canGenerateHeadless." },
  consortCapture: {
    check: (p) => {
      if (!obj(p) || !Array.isArray(p.events)) return ["events must be an array"];
      const errs = [];
      p.events.forEach((e, i) => {
        const m = fields({ beat: [num, "a number"], note: [(v) => int(v, 0, 127), "0–127"], velocity: [(v) => int(v, 0, 127), "0–127"], on: [bool, "a boolean"] })(e);
        for (const x of m) errs.push(`events[${i}].${x}`);
      });
      return errs;
    },
    doc: "Notes played into the plugin while recording.",
  },
  midiNotes: { check: (p) => (obj(p) && Array.isArray(p.notes) ? [] : ["notes must be an array"]), doc: "Incoming notes (chord input)." },
  enkerliLibrarySaved: {
    check: fields({ file: [str, "a string"], ok: [bool, "a boolean"], error: [str, "a string", true] }),
    doc: "Answer to enkerliLibrarySave: whether the file was written, and why not.",
  },
  fileOpened: { check: fields({ name: [str, "a string"], b64: [str, "base64"] }), doc: "A file chosen in the native picker." },
};

/** Problems with one message, [] when it honours the contract. Unknown ids are problems. */
export function checkMessage(direction, id, payload) {
  const table = direction === "toShell" ? PAGE_TO_SHELL : SHELL_TO_PAGE;
  const entry = table[id];
  if (!entry) return [`unknown ${direction} message "${id}"`];
  return entry.check(payload);
}
