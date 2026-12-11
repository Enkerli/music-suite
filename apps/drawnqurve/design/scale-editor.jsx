// Scale editors — v1 piano-row style (safe), v2 chromatic wheel (bold).
// Both toggle pitch classes in a lane's scaleMask.
//
// Module-scope helpers shared by both widgets.

// Identify which preset (if any) corresponds to a given interval mask, so
// toggling pitches that happen to land on a known scale shows that scale's
// name instead of "Custom".  Mirrors the C++ pcsRecognise() in ScaleData.h.
function recognizeScaleId(mask) {
  const m = mask & 0xFFF;
  const found = SCALES.find(s => s.mask === m);
  return found ? found.id : 'custom';
}

// Format a 12-bit interval mask for display: "1010 1101 0101" (bit 11 → 0,
// root on the left).  Easy to scan against the standard interval template.
function formatMaskBits(mask) {
  const m = mask & 0xFFF;
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += ((m >> (i)) & 1) ? '1' : '0';
    if (i === 3 || i === 7) out += ' ';
  }
  return out;
}

// ──────────────────────────────────────────────────────────
// v1: Piano-row — 5 black / 7 white layout (established idiom)
// ──────────────────────────────────────────────────────────
// ── Keyboard for the pitch-class pickers (piano row and wheel) ───────────
// Each picker is ONE tab stop; the arrows move round the twelve pitch
// classes (wrapping, as the octave does), Home/End go to C and B, Enter or
// Space toggles the note in or out of the scale, and R makes it the root:
// the keyboard twin of the double tap and the long press, so setting the
// root never depends on timing.
function pcKeyDown(e, pc, { toggle, setRoot, moveTo }) {
  let next = null;
  switch (e.key) {
    case 'Enter': case ' ': e.preventDefault(); toggle(pc); return;
    case 'r': case 'R':
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); setRoot(pc); return;
    case 'ArrowRight': case 'ArrowUp':   next = (pc + 1) % 12; break;
    case 'ArrowLeft':  case 'ArrowDown': next = (pc + 11) % 12; break;
    case 'Home': next = 0; break;
    case 'End':  next = 11; break;
    default: return;
  }
  e.preventDefault();
  moveTo(next);
}
const pcSpoken = (pc, useFlats, active, isRoot) =>
  `${window.pitchName(pc, useFlats)}${isRoot ? ', root' : ''}${active ? '' : ', not in scale'}`;

function PianoScaleRow({ lane, updateLane, paper = window.PAPER, useFlats = false }) {
  const { scaleMask, scaleRoot, scaleId } = lane;

  const white = [0, 2, 4, 5, 7, 9, 11];
  const black = [1, 3, 6, 8, 10];

  // Mask is interval-based (see ChromaticWheel) — convert pc → rel before
  // any pcActive/togglePc lookup so the row transposes with scaleRoot.
  const relOf = (pc) => ((pc - scaleRoot) % 12 + 12) % 12;

  const toggle = (pc) => {
    const newMask = togglePc(scaleMask, relOf(pc));
    updateLane(lane.id, { scaleMask: newMask, scaleId: recognizeScaleId(newMask) });
  };
  const setRoot = (pc) => updateLane(lane.id, { scaleRoot: pc });
  // The key that holds the row's one tab stop, and refs to move focus.
  const [stopPc, setStopPc] = React.useState(scaleRoot);
  const keyRefs = React.useRef([]);
  const moveTo = (pc) => { setStopPc(pc); keyRefs.current[pc]?.focus(); };

  // Called as a function, not as <Key/>: a component defined inside render
  // is a new type every render, so React would remount every key on each
  // toggle and the keyboard focus would be lost.
  const Key = ({ pc, kind }) => {
    const active = !!pcActive(scaleMask, relOf(pc));
    const isRoot = pc === scaleRoot;
    const bg = kind === 'white'
      ? (active ? paper.card : 'oklch(92% 0.015 75)')
      : (active ? paper.ink : 'oklch(40% 0.008 60)');
    const fg = kind === 'white' ? paper.ink : 'oklch(92% 0.012 80)';
    return (
      <div
        ref={(el) => { keyRefs.current[pc] = el; }}
        role="button"
        tabIndex={pc === stopPc ? 0 : -1}
        aria-pressed={active}
        aria-label={pcSpoken(pc, useFlats, active, isRoot)}
        onClick={() => { setStopPc(pc); toggle(pc); }}
        onDoubleClick={() => setRoot(pc)}
        onKeyDown={(e) => pcKeyDown(e, pc, { toggle, setRoot, moveTo })}
        style={{
          width: kind === 'white' ? 42 : 28,
          height: kind === 'white' ? 82 : 54,
          background: bg,
          border: `1px solid ${paper.ink}`,
          borderRadius: 3,
          color: active ? fg : 'transparent',
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          paddingBottom: 6,
          fontFamily: '"Instrument Serif", Georgia, serif',
          fontSize: 16, fontStyle: 'italic',
          cursor: 'pointer',
          position: kind === 'black' ? 'absolute' : 'relative',
          boxSizing: 'border-box',
          boxShadow: active ? 'inset 0 -2px 0 rgba(0,0,0,0.1)' : 'none',
          transition: 'background 120ms',
        }}
      >
        {active && <>
          {window.pitchName(pc, useFlats)}
          {isRoot && (
            <div style={{
              position: 'absolute', top: 6, left: '50%', transform: 'translateX(-50%)',
              width: 6, height: 6, borderRadius: '50%',
              background: paper.amberInk,
            }} />
          )}
        </>}
      </div>
    );
  };

  // black key offsets relative to white keys — 5 blacks within 7 whites
  const blackOffsets = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {SCALES.map(s => (
          <button
            key={s.id}
            onClick={() => updateLane(lane.id, { scaleId: s.id, scaleMask: s.mask })}
            style={{
              padding: '4px 10px', borderRadius: 2,
              border: `1px solid ${scaleId === s.id ? paper.ink : paper.rule}`,
              background: scaleId === s.id ? paper.ink : 'transparent',
              color: scaleId === s.id ? paper.bg : paper.ink70,
              fontFamily: '"Instrument Serif", Georgia, serif',
              fontSize: 14, fontStyle: 'italic',
              cursor: 'pointer',
            }}
          >{s.name}</button>
        ))}
      </div>

      <div role="group" aria-label="Scale notes" style={{ position: 'relative', width: 42 * 7, height: 82 }}>
        {white.map((pc, i) => (
          <div key={pc} style={{ position: 'absolute', left: i * 42, top: 0 }}>
            {Key({ pc, kind: 'white' })}
          </div>
        ))}
        {black.map(pc => (
          <div key={pc} style={{
            position: 'absolute',
            left: blackOffsets[pc] * 42 + 42 - 14,
            top: 0, zIndex: 2,
          }}>
            {Key({ pc, kind: 'black' })}
          </div>
        ))}
      </div>

      <div style={{
        display: 'flex', gap: 10, alignItems: 'baseline',
        fontFamily: 'Inter Tight, Inter, system-ui, sans-serif',
        fontSize: 11, color: paper.ink50, letterSpacing: 0.2,
      }}>
        <span>double-tap a key → set root</span>
        <span>•</span>
        <span>tap → toggle</span>
        <span>•</span>
        <span>keys: arrows move, Space toggles, R sets root</span>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// v2: Chromatic wheel — 12 pitch classes around a circle.
//
// CRITICAL: scaleMask is INTERVAL-based (bit i = interval i semitones from
// root).  The audio engine resolves a chromatic pc → interval via
// rel = (pc - scaleRoot) % 12 before looking up pcActive(mask, rel).
// The wheel must do the same conversion or it will display inactive notes
// as active (and vice versa) whenever scaleRoot ≠ 0.  The previous version
// of this widget didn't, which broke transposition: changing the root
// shifted nothing on screen even though the audio output really had moved.
// ──────────────────────────────────────────────────────────
// ChromaticWheel renders just the SVG with the 12 pitch nodes, scale shape
// polygon, and centre labels.  The family/scale picker lives in the parent
// (juce-ipad.jsx scale panel) so it shares the layout with the All / Invert /
// None action row and the editable mask input.  Standalone callers that want
// the wheel + its own picker can wrap it; design previews in the bundle
// kept the inline picker, but the JUCE Studio uses just the wheel here.
function ChromaticWheel({ lane, updateLane, paper = window.PAPER, size = 240, useFlats = false }) {
  const { scaleMask, scaleRoot, scaleId } = lane;
  const r = size / 2;
  const inner = r * 0.45;
  const mid   = r * 0.72;

  const pcs = Array.from({ length: 12 }, (_, i) => i);
  const pos = (pc, rad) => {
    // C at top, clockwise
    const a = (pc / 12) * Math.PI * 2 - Math.PI / 2;
    return { x: r + rad * Math.cos(a), y: r + rad * Math.sin(a) };
  };

  // Convert an absolute pitch class to its interval relative to the current root.
  const relOf = (pc) => ((pc - scaleRoot) % 12 + 12) % 12;
  const isActive = (pc) => !!pcActive(scaleMask, relOf(pc));

  const toggle = (pc) => {
    const newMask = togglePc(scaleMask, relOf(pc));
    updateLane(lane.id, { scaleMask: newMask, scaleId: recognizeScaleId(newMask) });
  };
  const setRoot = (pc) => updateLane(lane.id, { scaleRoot: pc });
  // One tab stop for the wheel; focusedPc draws the focus ring, because
  // browsers draw none on SVG shapes reliably.
  const [stopPc, setStopPc] = React.useState(scaleRoot);
  const [focusedPc, setFocusedPc] = React.useState(null);
  const nodeRefs = React.useRef([]);
  const moveTo = (pc) => { setStopPc(pc); nodeRefs.current[pc]?.focus(); };

  // Long-press alternative for setting root (helpful on touch devices where
  // double-tap is awkward).
  const longPressRef = React.useRef(null);
  const startLongPress = (pc) => {
    longPressRef.current = setTimeout(() => {
      updateLane(lane.id, { scaleRoot: pc });
    }, 500);
  };
  const cancelLongPress = () => {
    if (longPressRef.current) { clearTimeout(longPressRef.current); longPressRef.current = null; }
  };

  // "Bracelet polygon" — connect every active pitch class in chromatic order.
  // Active is computed in interval space (so the polygon transposes with the
  // root), but drawn at the absolute pc position on the wheel — which is what
  // makes the geometry visibly rotate when the user picks a new root.
  const activePcs = pcs.filter(isActive);
  const shapePath = activePcs.length > 1
    ? activePcs.map((pc, i) => {
        const p = pos(pc, mid);
        return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ',' + p.y.toFixed(1);
      }).join(' ') + ' Z'
    : null;

  // Family-grouped scale picker (Diatonic / Pentatonic / Symmetric / Harmonic).
  // Wheel is now SVG-only — picker logic moved to juce-ipad.jsx scale panel.

  return (
      <svg width={size} height={size} role="group" aria-label="Scale wheel" style={{
        flexShrink: 0, overflow: 'visible',
        // Suppress the iOS double-tap-to-zoom 300 ms delay, so onDoubleClick
        // fires immediately when setting the scale root (audit F-18).
        touchAction: 'manipulation',
      }}>
        {/* outer ruled circle */}
        <circle cx={r} cy={r} r={r - 4} fill="none" stroke={paper.rule} strokeWidth={0.5} strokeDasharray="2 3" />
        <circle cx={r} cy={r} r={mid} fill="none" stroke={paper.ruleFaint} strokeWidth={0.5} />
        <circle cx={r} cy={r} r={inner} fill="none" stroke={paper.ruleFaint} strokeWidth={0.5} />

        {/* spoke lines */}
        {pcs.map(pc => {
          const a = (pc / 12) * Math.PI * 2 - Math.PI / 2;
          return (
            <line key={pc}
              x1={r + inner * Math.cos(a)} y1={r + inner * Math.sin(a)}
              x2={r + (r - 18) * Math.cos(a)} y2={r + (r - 18) * Math.sin(a)}
              stroke={paper.ruleFaint} strokeWidth={0.5}
            />
          );
        })}

        {/* scale shape polygon */}
        {shapePath && (
          <path d={shapePath}
            fill={'rgba(196,135,58,0.18)'}
            stroke={paper.amberInk} strokeWidth={1.5}
            strokeLinejoin="round"
          />
        )}

        {/* pitch nodes — tap toggles, double-tap or long-press sets root */}
        {pcs.map(pc => {
          const p = pos(pc, mid);
          const active = isActive(pc);
          const isRoot = pc === scaleRoot;
          return (
            <g key={pc}
               ref={(el) => { nodeRefs.current[pc] = el; }}
               role="button"
               tabIndex={pc === stopPc ? 0 : -1}
               aria-pressed={active}
               aria-label={pcSpoken(pc, useFlats, active, isRoot)}
               onFocus={() => { setFocusedPc(pc); setStopPc(pc); }}
               onBlur={() => setFocusedPc((f) => (f === pc ? null : f))}
               onKeyDown={(e) => pcKeyDown(e, pc, { toggle, setRoot, moveTo })}
               onClick={() => toggle(pc)}
               onDoubleClick={() => setRoot(pc)}
               onPointerDown={(e) => { e.stopPropagation(); startLongPress(pc); }}
               onPointerUp={cancelLongPress}
               onPointerLeave={cancelLongPress}
               style={{ cursor: 'pointer', outline: 'none' }}
            >
              {focusedPc === pc && (
                <circle cx={p.x} cy={p.y} r={22} fill="none"
                  stroke={paper.ink} strokeWidth={2} strokeDasharray="3 2" />
              )}
              <circle cx={p.x} cy={p.y} r={active ? 12 : 8}
                fill={active ? paper.ink : paper.card}
                stroke={isRoot ? paper.amberInk : paper.ink}
                strokeWidth={isRoot ? 2.5 : 1}
              />
              {isRoot && (
                <circle cx={p.x} cy={p.y} r={active ? 18 : 14}
                  fill="none" stroke={paper.amberInk} strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}
            </g>
          );
        })}

        {/* pitch labels */}
        {pcs.map(pc => {
          const p = pos(pc, r - 8);
          const active = isActive(pc);
          return (
            <text key={'t' + pc}
              x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle"
              style={{
                fontFamily: '"Instrument Serif", Georgia, serif',
                fontSize: 14, fontStyle: 'italic',
                fill: active ? paper.ink : paper.ink30,
              }}
            >{window.pitchName(pc, useFlats)}</text>
          );
        })}

        {/* center label — scale name, root, interval bitmask */}
        <text x={r} y={r - 12} textAnchor="middle" style={{
          fontFamily: '"Instrument Serif", Georgia, serif',
          fontSize: 16, fontStyle: 'italic', fill: paper.ink,
        }}>{(SCALES.find(s => s.id === scaleId) || { name: 'Custom' }).name}</text>
        <text x={r} y={r + 4} textAnchor="middle" style={{
          fontFamily: 'Inter Tight, Inter, system-ui, sans-serif',
          fontSize: 10, fill: paper.ink50, letterSpacing: 1.2,
        }}>{window.pitchName(scaleRoot, useFlats)} ROOT</text>
        {/* Interval bitmask — decimal value, left-to-right, matching the
            native editor's display (e.g. 2741 = C Ionian; 2773 is Lydian).  The
            same value
            is editable in the scale panel's mask input field. */}
        <text x={r} y={r + 22} textAnchor="middle" style={{
          fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
          fontSize: 14, fill: paper.ink70, letterSpacing: 0.5,
          fontVariantNumeric: 'tabular-nums',
        }}>{scaleMask & 0xFFF}</text>
      </svg>
  );
}

// Stand-alone family-grouped scale picker.  Used by the JUCE Studio's scale
// panel; a sibling of ChromaticWheel rather than a child, so layout decisions
// (column widths, scrolling, action rows) stay in the parent.
function ScalePicker({ lane, updateLane, paper = window.PAPER }) {
  const { scaleId } = lane;
  // Family list — derived from SCALES so adding scales/families in tokens.jsx
  // automatically shows up.  Order matches Source/ScaleData.h.
  const families = React.useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const s of SCALES) if (!seen.has(s.family)) { seen.add(s.family); out.push(s.family); }
    return out;
  }, []);
  const currentScale = SCALES.find(s => s.id === scaleId);
  const [selectedFamily, setSelectedFamily] = React.useState(
    () => currentScale?.family || families[0] || 'Diatonic');
  // Re-sync the family tab when the lane moves to a scale in a different
  // family (e.g. after All/Invert/None or a numeric mask edit lands on
  // something outside the current family).
  React.useEffect(() => {
    if (currentScale && currentScale.family !== selectedFamily) {
      setSelectedFamily(currentScale.family);
    }
  }, [currentScale?.family]);
  const familyScales = SCALES.filter(s => s.family === selectedFamily);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flexShrink: 0 }}>
        {families.map(f => (
          <button key={f}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); setSelectedFamily(f); }}
            style={{
              padding: '4px 10px', borderRadius: 2,
              border: `1px solid ${selectedFamily === f ? paper.ink : paper.rule}`,
              background: selectedFamily === f ? paper.ink : 'transparent',
              color: selectedFamily === f ? paper.bg : paper.ink50,
              fontFamily: 'Inter Tight', fontSize: 10, letterSpacing: 1,
              textTransform: 'uppercase', cursor: 'pointer',
              position: 'relative', zIndex: 5,
            }}>{f}</button>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto', minHeight: 0 }}>
        {familyScales.map(s => (
          <button key={s.id}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation();
              updateLane(lane.id, { scaleId: s.id, scaleMask: s.mask }); }}
            style={{
              padding: '5px 10px', borderRadius: 2,
              border: `1px solid ${scaleId === s.id ? paper.amberInk : paper.rule}`,
              background: scaleId === s.id ? paper.amberInk : 'transparent',
              color: scaleId === s.id ? paper.bg : paper.ink70,
              fontFamily: '"Instrument Serif", Georgia, serif',
              fontSize: 15, fontStyle: 'italic',
              cursor: 'pointer', textAlign: 'left',
              position: 'relative', zIndex: 5,
            }}>{s.name}</button>
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { PianoScaleRow, ChromaticWheel, ScalePicker, recognizeScaleId });
