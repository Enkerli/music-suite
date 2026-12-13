/**
 * TapToPlay — ProgGenie's tap to play panel (the pure part is tapChords.js).
 *
 * Eight pads hold chords that could come next. Tap one and it sounds, and
 * the pads refill with what could follow it. Where it sounds:
 *
 *   - browser or standalone with a MIDI output chosen: at once, held until
 *     the next tap, on the channels the Channels setting picks (choose
 *     "whole chord on 16" to steer GloriArp on its chord channel);
 *   - in the plugin: as a held, looping one-bar clip, so the host plays it
 *     from the next bar line, the same way it plays the progression;
 *   - otherwise: a short preview through the speakers.
 *
 * GloriArp's Follow at once (with its Tap to play on) switches its groove as
 * soon as a chord arrives on its chord channel, adding chords it hasn't
 * memorized yet. So a tap through a MIDI output reaches it at once; from the
 * plugin, at the bar line where the host starts the clip.
 *
 * The taps can go into the leadsheet ("Use these chords") and be kept as
 * choices ("Keep these choices"), which the small local model learns from.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { padsFor, tapDurations, leadsheetFromTaps, choicesFromTaps, choiceLogItem, PADS } from "./tapChords.js";

const PAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8"];
const REST_KEY = "0";

export default function TapToPlay({
  tapping, onTapping, table, keyObj, tonicPc, curation, openers, bpm, channelMode,
  inPlugin, bridge, midiOut, voicingsToClip, onUse, onKeep,
}) {
  const [taps, setTaps] = useState([]); // { label|null, symbol, notes, bass, offered: [label], at }
  const [idea, setIdea] = useState("");
  const [take, setTake] = useState(1);
  const held = useRef([]); // live MIDI notes sounding: [{ pitch, channel }]
  const audio = useRef(null);

  const last = useMemo(() => [...taps].reverse().find((t) => t.label) ?? null, [taps]);
  const pads = useMemo(
    () => padsFor({ table, key: keyObj, last, curation, openers, count: PADS }),
    [table, keyObj, last, curation, openers],
  );

  // ── Sound ────────────────────────────────────────────────────────────────
  const releaseHeld = useCallback(() => {
    for (const n of held.current) midiOut.sendNoteOff(n.pitch, n.channel);
    held.current = [];
  }, [midiOut]);

  const preview = useCallback((notes) => {
    if (typeof window === "undefined") return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (audio.current ??= new Ctx());
    const t0 = ctx.currentTime + 0.02;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 440 * 2 ** ((n.pitch - 69) / 12);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(n.velocity > 80 ? 0.12 : 0.07, t0 + 0.02);
      gain.gain.setTargetAtTime(0, t0 + 0.9, 0.08);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 1.4);
    }
  }, []);

  /** Sound a pad (or stop, for a rest) wherever this runtime can. */
  const sound = useCallback((pad) => {
    const clip = pad ? voicingsToClip([{ bass: pad.bass, notes: pad.notes, dur: 4, label: pad.label }], channelMode) : null;
    if (inPlugin) {
      if (clip) bridge.setClip(clip.notes, clip.lengthBeats, { loop: true });
      else bridge.clearClip();
      return;
    }
    if (midiOut.midiActive()) {
      releaseHeld();
      if (!clip) return;
      for (const n of clip.notes) midiOut.sendNoteOn(n.pitch, n.velocity, n.channel);
      held.current = clip.notes.map((n) => ({ pitch: n.pitch, channel: n.channel }));
      return;
    }
    if (clip) preview(clip.notes);
  }, [inPlugin, bridge, midiOut, voicingsToClip, channelMode, releaseHeld, preview]);

  // Leaving tap mode lets go of what is held (the plugin's progression clip comes back from the app).
  useEffect(() => {
    if (!tapping) releaseHeld();
    return () => releaseHeld();
  }, [tapping, releaseHeld]);

  // ── Tapping ──────────────────────────────────────────────────────────────
  const tap = useCallback((index) => {
    const pad = index == null ? null : pads[index];
    if (index != null && !pad) return;
    sound(pad);
    setTaps((list) => [...list, {
      label: pad?.label ?? null,
      symbol: pad?.symbol ?? null,
      notes: pad?.notes ?? [],
      bass: pad?.bass ?? null,
      offered: pads.map((p) => p.label),
      at: Date.now(),
    }]);
  }, [pads, sound]);

  // Number keys 1–8 tap the pads, 0 rests, while the panel has focus.
  const onKeyDown = (e) => {
    if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = PAD_KEYS.indexOf(e.key);
    if (i >= 0) { e.preventDefault(); tap(i); }
    else if (e.key === REST_KEY) { e.preventDefault(); tap(null); }
  };

  const chordTaps = taps.filter((t) => t.label);
  const durations = useMemo(() => tapDurations(taps, bpm), [taps, bpm]);

  function writeChords() {
    const text = leadsheetFromTaps(taps, durations);
    if (text) onUse(text);
  }

  function keepChoices() {
    if (!taps.length) return;
    const choices = choicesFromTaps(taps, { tonicPc, mode: keyObj.mode, idea: idea.trim(), take: `take ${take}` });
    onKeep(choiceLogItem(choices, { idea: idea.trim(), take }));
    setTaps([]);
    setTake((n) => n + 1);
    releaseHeld();
  }

  function startOver() {
    setTaps([]);
    sound(null);
  }

  return (
    <details className="es-section" open={tapping} style={{ marginTop: "var(--es-space-3)" }}
      onToggle={(e) => onTapping(e.currentTarget.open)}>
      <summary>Tap to play</summary>
      <div className="es-section-body" tabIndex={-1} onKeyDown={onKeyDown}>
        <p style={{ margin: "0 0 var(--es-space-2)", color: "var(--es-fg-muted)", fontSize: "var(--es-text-sm)" }}>
          Tap a chord to hear it; the pads then offer what could follow it. Keys 1 to 8 tap, 0 rests.
          {channelMode !== "chordChannel" && " To steer GloriArp, set Channels to whole chord on 16."}
          {" "}In GloriArp, turn on Tap to play and Follow at once to change its groove as each chord arrives.
        </p>
        <div role="group" aria-label="Chords on offer"
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(6.5rem, 1fr))", gap: "var(--es-space-2)" }}>
          {pads.map((p, i) => (
            <button key={p.id} type="button" className="es-btn"
              style={{ minHeight: "3.5rem", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", touchAction: "manipulation" }}
              onPointerDown={(e) => { e.preventDefault(); tap(i); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(i); } }}
              aria-label={`${p.symbol}, ${p.label}, key ${i + 1}`}>
              <strong>{p.symbol}</strong>
              <span style={{ fontSize: "var(--es-text-sm)", color: "var(--es-fg-muted)" }}>{p.label} · {i + 1}</span>
            </button>
          ))}
          <button type="button" className="es-btn" style={{ minHeight: "3.5rem", touchAction: "manipulation" }}
            onPointerDown={(e) => { e.preventDefault(); tap(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(null); } }}
            aria-label="Rest, key 0">
            Rest · 0
          </button>
        </div>

        <div style={{ marginTop: "var(--es-space-2)", fontSize: "var(--es-text-sm)" }} aria-live="polite">
          {chordTaps.length
            ? <>Tapped: {chordTaps.slice(-12).map((t) => t.symbol).join(" · ")}{chordTaps.length > 12 ? " …" : ""}</>
            : <span style={{ color: "var(--es-fg-muted)" }}>Nothing tapped yet.</span>}
        </div>

        <div style={{ display: "flex", gap: "var(--es-space-2)", flexWrap: "wrap", alignItems: "center", marginTop: "var(--es-space-2)" }}>
          <label style={{ display: "flex", gap: "var(--es-space-1)", alignItems: "center" }}>
            Idea
            <input className="es-control" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="what these takes share" />
          </label>
          <button type="button" className="es-btn es-small" disabled={!chordTaps.length} onClick={writeChords}
            title="Write the tapped chords into the leadsheet, each held as long as you held it (in half bars)">
            Use these chords
          </button>
          <button type="button" className="es-btn es-small" disabled={!taps.length} onClick={keepChoices}
            title="Save which chord you picked at each tap, and what else was on offer, in your library (it stays on this device)">
            Keep these choices ({taps.length})
          </button>
          <button type="button" className="es-btn es-small" disabled={!taps.length} onClick={startOver}>Start over</button>
        </div>
      </div>
    </details>
  );
}
