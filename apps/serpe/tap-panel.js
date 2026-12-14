/* ── Tap it in ─────────────────────────────────────────────────────────────
   Play a rhythm in instead of typing it. Tap one cycle, starting on YOUR 1,
   then tap that 1 again to close the loop. Serpe finds the grid, writes the
   pattern into the UPI field, sets the tempo to the speed you tapped, and can
   play the rhythm back with your own push and pull (the per-onset distance
   from the grid), not a generated walk.

   The first tap is the 1 by definition. That is the point, not a limitation:
   two musickers can tap the same ring from different places and both be
   right (MTILT "Same count, different feel").

   Input: pointer (mouse, touch, pen) on the pad, or any key except Enter and
   Escape while the pad has focus, or (web version) notes from the MIDI input
   when "Tap with MIDI notes" is on: main.jsx hands each note-on to
   midiTapRef.current instead of using it for pitch or advance. Enter
   finishes, Escape starts over. Times
   come from the event's own timeStamp, which is on the performance.now()
   timeline and is closer to the physical tap than reading the clock in the
   handler. MIDI notes carry no timestamp through the bridge, so they are
   stamped with performance.now() on arrival: same timeline, a few ms later.

   While Serpe plays, every tap ALSO lands on Serpe's own loop: its phase
   from Serpe's 1 (the scheduler's loopClock), folded onto the playing grid
   across passes. That reading shows as its own lane ON TOP of the pattern's
   lanes on the stage (TapLaneView, below), while it is being recorded, and
   "Keep as lane" adds it to the pattern. The free reading (first tap = your 1) carries on
   beside it.

   Two ways out: "Use this pattern" replaces what is on stage (and sets the
   tempo and the feel); "Add as new lane" keeps it and adds the tap as one
   more poly lane, at the current tempo. */
import { captureTaps, tappedTempo } from '@enkerli/upi';
import { tapNotation, feelKey, loopPhase, foldOnLoop } from './engine/tap-feel.js';

const { useState, useRef, useEffect, createElement: h } = React;

export function TapPanel({ group, onUse, onAddLane, tapFeel, setTapFeel, inPlugin,
                          midiTapRef, midiTaps, setMidiTaps, midiAvailable, midiInName,
                          midiBlocked, midiInChan, multiChan, playing, loopClock, setLoop, onTap }) {
  const [times, setTimes] = useState([]);
  const [result, setResult] = useState(null);
  const [altN, setAltN] = useState(null);       // which grid the musicker picked
  const padRef = useRef(null);

  const tap = (stamp) => {
    const t = Number.isFinite(stamp) && stamp > 0 ? stamp : performance.now();
    setResult(null); setAltN(null);
    const c = playing && loopClock ? loopClock.current : null;
    const ph = loopPhase(t, c);
    if (ph != null) setLoop((prev) => (prev && prev.n === c.n
      ? { ...prev, cycleMs: c.cycleMs, phases: [...prev.phases, ph] }
      : { n: c.n, cycleMs: c.cycleMs, phases: [ph] }));
    setTimes((prev) => {
      // A pause longer than 4 s means a new attempt, not a very slow rhythm.
      if (prev.length && t - prev[prev.length - 1] > 4000) return [t];
      return [...prev, t];
    });
  };
  // While "Tap with MIDI notes" is on, every note-on from the MIDI input is a
  // tap. Set during render, like main.jsx's onMidiNoteRef, so it never calls a
  // stale tap(); cleared when the toggle is off or the panel is not shown.
  if (midiTapRef) midiTapRef.current = (midiAvailable && midiTaps) ? (t) => tap(t) : null;
  useEffect(() => () => { if (midiTapRef) midiTapRef.current = null; }, [midiTapRef]);

  const finish = () => { setResult(captureTaps(times)); setAltN(null); };
  const reset = () => { setTimes([]); setResult(null); setAltN(null); padRef.current?.focus(); };

  // The reading on stage: the best grid, or the alternative the musicker chose.
  const chosen = result && result.ok
    ? (altN == null ? result : (() => {
        const a = result.alternatives.find((x) => x.n === altN);
        return a ? captureTaps(times, { minSteps: a.n, maxSteps: a.n }) : result;
      })())
    : null;

  const use = () => {
    if (!chosen || !chosen.ok) return;
    const bpm = tappedTempo(chosen.cycleMs, chosen.n, group || 4);
    onUse({ upi: tapNotation(chosen.steps), steps: chosen.steps, bpm: bpm == null ? null : Math.round(bpm) });
    setTapFeel({ on: tapFeel ? tapFeel.on : true, key: feelKey(chosen.steps),
                 feelSteps: chosen.feelSteps, feelMs: chosen.feelMs, n: chosen.n });
  };

  const addLane = () => {
    if (!chosen || !chosen.ok || !onAddLane) return;
    onAddLane({ upi: tapNotation(chosen.steps), steps: chosen.steps });
  };

  const span = times.length > 1 ? times[times.length - 1] - times[0] : 0;
  const peak = chosen && chosen.ok ? Math.max(1, ...chosen.feelMs.map(Math.abs)) : 1;

  return h('div', { className: 'tap-panel' },
    h('p', { className: 'note', style: { fontSize: 12, color: 'var(--es-fg-muted)', margin: '0 0 8px' } },
      'Tap one cycle of a rhythm, starting on your 1. Then tap your 1 again to close the loop, and press Done.'),
    h('button', {
      ref: padRef, type: 'button', className: 'tap-pad' + (times.length ? ' live' : ''),
      'aria-label': 'Tap pad: tap your rhythm here',
      onPointerDown: (e) => { e.preventDefault(); padRef.current?.focus(); tap(e.timeStamp); onTap?.(e.timeStamp); },
      onKeyDown: (e) => {
        if (e.repeat) return;
        if (e.key === 'Enter') { e.preventDefault(); finish(); return; }
        if (e.key === 'Escape') { e.preventDefault(); reset(); return; }
        if (e.key === 'Tab' || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault(); tap(e.timeStamp); onTap?.(e.timeStamp);
      },
    },
      times.length === 0 ? 'Tap here' : `${times.length} tap${times.length === 1 ? '' : 's'}`,
      span > 0 && h('span', { className: 'tap-dots', 'aria-hidden': true },
        times.map((t, i) => h('i', { key: i, style: { left: ((t - times[0]) / span * 100) + '%' } })))),
    midiAvailable && h('label', { className: 'tap-feel-toggle' },
      h('input', { type: 'checkbox', checked: !!midiTaps, onChange: (e) => setMidiTaps(e.target.checked) }),
      ' Tap with MIDI notes',
      h('span', { className: 'note', style: { display: 'block', fontSize: 11, color: 'var(--es-fg-muted)' } },
        !midiTaps ? 'Any key or pad on your MIDI input counts as a tap.'
          : midiBlocked ? `${midiInName || 'This input'} is the port Serpe plays to, so its notes are ignored. Choose another input, or turn on "hear the port Serpe plays to" under Timing & output.`
          : midiInName ? `Listening to ${midiInName} on ${midiInChan ? `channel ${midiInChan}` : 'all channels'}. While this is on, notes don't change Serpe's pitch or advance the pattern.`
            + (multiChan ? ' Your input sends each note on several channels at once; Serpe counts it once.' : '')
          : 'Choose a MIDI input with the MIDI button at the top first.')),
    h('div', { className: 'tap-actions' },
      h('button', { type: 'button', className: 'es-btn es-small es-primary', disabled: times.length < 3, onClick: finish }, 'Done'),
      h('button', { type: 'button', className: 'es-btn es-small ghost', disabled: !times.length, onClick: reset }, 'Start over')),

    result && !result.ok && h('p', { className: 'note tap-msg' }, result.reason),

    playing && h('p', { className: 'note tap-msg' },
      "Serpe is playing, so your taps also land on its loop, counted from Serpe's 1. They show above the pattern."),


    chosen && chosen.ok && h('div', { className: 'tap-result' },
      h('p', { className: 'tap-heard' },
        'Heard ', h('b', { className: 'es-num' }, tapNotation(chosen.steps)),
        ` · ${chosen.taps} onsets in ${chosen.n} steps · ${chosen.fit.label} fit · cycle ${Math.round(chosen.cycleMs)} ms`),
      (result.alternatives.length > 0) && h('div', { className: 'upi-chips', role: 'group', 'aria-label': 'Other grids' },
        h('span', { style: { fontSize: 11, color: 'var(--es-fg-muted)' } }, 'Also heard as:'),
        [{ n: result.n, fit: result.fit }, ...result.alternatives].map((a) =>
          h('button', { key: a.n, type: 'button',
            className: 'upi-chip' + ((altN == null ? result.n : altN) === a.n ? ' on' : ''),
            'aria-pressed': (altN == null ? result.n : altN) === a.n,
            onClick: () => setAltN(a.n === result.n ? null : a.n) },
            h('b', null, a.n), ` steps · ${a.fit.label}`))),
      h('p', { className: 'es-eyebrow', style: { margin: '10px 0 4px' } }, 'Your feel: early and late against the grid'),
      h('div', { className: 'pd-lane' }, chosen.onsets.map(({ step, ms }) =>
        h('div', { key: step, className: 'pd-mark' + (ms < -0.5 ? ' early' : ms > 0.5 ? ' late' : ''),
          title: `onset at step ${step}: ${ms >= 0 ? '+' : ''}${ms.toFixed(1)} ms`,
          style: { left: (step / chosen.n * 100) + '%',
                   transform: `translateX(${Math.max(-14, Math.min(14, ms / peak * 14))}px)` } }))),
      h('code', { className: 'ls-durs' },
        chosen.onsets.map(({ ms }) => (ms >= 0 ? '+' : '') + ms.toFixed(0)).join('  ') + ' ms'),
      h('div', { className: 'tap-actions' },
        h('button', { type: 'button', className: 'es-btn es-small es-primary', onClick: use,
          title: 'Replace what is on stage with this pattern, at the tempo you tapped' }, 'Use this pattern'),
        onAddLane && h('button', { type: 'button', className: 'es-btn es-small', onClick: addLane,
          title: 'Keep what is on stage and add this as one more lane, at the current tempo' }, 'Add as new lane')),
      ),

    tapFeel && h('label', { className: 'tap-feel-toggle' },
      h('input', { type: 'checkbox', checked: !!tapFeel.on,
        onChange: (e) => setTapFeel({ ...tapFeel, on: e.target.checked }) }),
      ' Play with my feel',
      h('span', { className: 'note', style: { display: 'block', fontSize: 11, color: 'var(--es-fg-muted)' } },
        inPlugin
          ? 'The plugin plays the pattern straight for now; your feel plays in the web version.'
          : 'Replaces the push/pull walk while the tapped pattern is on stage alone. Change the pattern, or add lanes, and it steps aside.')));
}

/* ── The tap lane on the stage ─────────────────────────────────────────────
   Taps on Serpe's loop, drawn as one more lane ON TOP of the pattern's own
   lanes while they are being recorded: same cells as a poly lane, so with the
   loop's grid it lines up step for step with lane 1, and a thin mark for
   every tap at the exact point it landed. Keep adds it to the pattern. */
export function TapLaneView({ loop, loopX, setLoopX, setLoop, onKeep, playhead }) {
  if (!loop || !loop.phases.length) return null;
  const n = loop.n * loopX;
  const f = foldOnLoop(loop.phases, n, loop.cycleMs);
  const keep = () => { onKeep({ upi: tapNotation(f.steps), steps: f.steps }); setLoop(null); };
  const ph = playhead != null && playhead >= 0 ? (playhead % loop.n) * loopX : -1;
  return h('div', { className: 'viz tap-lane-viz' },
    h('div', { className: 'poly-lane tap-lane' },
      h('div', { className: 'poly-lane-head' },
        h('span', { className: 'tap-rec', 'aria-hidden': true }, '\u25CF'),
        h('span', { className: 'poly-label' }, 'your taps'),
        h('span', { className: 'poly-src es-num' }, tapNotation(f.steps)),
        h('span', { className: 'poly-meta' },
          `${loop.phases.length} tap${loop.phases.length === 1 ? '' : 's'} on Serpe's loop`),
        loop.n * 2 <= 64 && h('div', { className: 'seg', role: 'group', 'aria-label': 'Tap lane grid' },
          [1, 2].map((x) => h('button', { key: x, 'aria-pressed': loopX === x, onClick: () => setLoopX(x),
            title: x === 1 ? 'The loop\u2019s own steps' : 'Twice as fine' }, `${loop.n * x}`))),
        h('button', { type: 'button', className: 'es-btn es-small es-primary', onClick: keep,
          title: 'Add these taps to the pattern as one more lane' }, 'Keep as lane'),
        h('button', { type: 'button', className: 'es-btn es-small ghost', onClick: () => setLoop(null) }, 'Clear')),
      h('div', { className: 'tap-lane-cells', role: 'img',
        'aria-label': `Your taps on Serpe's loop: ${f.steps.map((x) => (x ? 'x' : '.')).join('')} over ${n} steps` },
        h('div', { className: 'poly-cells' },
          f.steps.map((on, k) => h('span', { key: k,
            className: 'poly-cell' + (on ? ' on' : '') + (k === ph ? ' ph' : ''),
            title: on ? `step ${k}: ${f.counts[k]} tap${f.counts[k] === 1 ? '' : 's'}, ${f.feelMs[k] >= 0 ? '+' : ''}${f.feelMs[k].toFixed(0)} ms` : `step ${k}` }))),
        loop.phases.map((p, i) => h('b', { key: i, className: 'loop-tap',
          style: { left: (p * 100).toFixed(3) + '%' } })))));
}
