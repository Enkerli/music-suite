// CurveCanvas — interactive drawing surface with playhead, ghost lanes, axis labels
// Supports v1 "Sketchbook" (ruled paper) and v2 "Studio" (scale banding) modes.

function CurveCanvas({
  width,
  height,
  lanes,
  focus,
  phase,
  lanePhases = null,   // optional array indexed by lane.id for per-lane playheads
  qurvePhases = null,  // optional array (by lane.id) of per-qurve phase arrays
  activeQurve = 0,     // focused lane's selected qurve (draw target, emphasized)
  setCurve,
  gridX = 8,
  gridY = 8,
  variant = 'sketchbook',
  showScaleBanding = false,
  showAxisNotes = false,
  paper = window.PAPER,
  onDraw,
  quantizeY = false,
  quantizeX = false,
  useFlats = false,
}) {
  const ref = React.useRef(null);
  const [drawing, setDrawing] = React.useState(false);
  const ptsRef = React.useRef([]);
  const [liveStroke, setLiveStroke] = React.useState(null);

  const focusLane = lanes.find(l => l.id === focus);

  // ── Keyboard drawing ─────────────────────────────────────────────────────
  // A curve can be shaped without a pointer. The canvas holds one point per
  // vertical grid line (gridX + 1 of them); each is a vertical slider. Tab
  // lands on the point you were last on, Left/Right (Home/End) move between
  // points, Up/Down nudge the point a quarter of a grid row, Shift or Page
  // Up/Down move it a whole row. The curve between points is straight, so
  // the points sit exactly on what you hear. The points show only while one
  // has keyboard focus, so drawing by hand looks as it always has.
  const kbN = Math.max(2, gridX + 1);
  const kbValues = React.useRef(null);   // number[kbN]
  const kbSource = React.useRef(null);   // the curve those values describe
  const kbRefs = React.useRef([]);
  const [kbIndex, setKbIndex] = React.useState(0);
  const [kbFocused, setKbFocused] = React.useState(false);
  const hintId = (React.useId ? React.useId() : 'dq-curve') + '-hint';
  const kbCurve = focusLane
    ? ((focusLane.curves && focusLane.curves[activeQurve]) || focusLane.curve || null)
    : null;
  if (kbSource.current !== kbCurve || !kbValues.current || kbValues.current.length !== kbN) {
    // Resample from the curve as it stands (drawn, loaded, or edited here).
    kbValues.current = Array.from({ length: kbN }, (_, i) =>
      kbCurve ? sampleCurve(kbCurve, i / (kbN - 1)) : 0.5);
    kbSource.current = kbCurve;
  }
  const kbIdx = Math.min(kbIndex, kbN - 1);
  const kbStep = 1 / (Math.max(1, gridY) * 4);
  const kbSpoken = (v) => {
    if (focusLane?.target === 'Note') {
      const lo = focusLane.rangeMin ?? 0, hi = focusLane.rangeMax ?? 1;
      const midi = Math.round((lo + v * (hi - lo)) * 127);
      return window.pitchName(((midi % 12) + 12) % 12, useFlats) + (Math.floor(midi / 12) - 1);
    }
    return `${Math.round(v * 100)}%`;
  };
  const kbCommit = (values) => {
    // Straight lines between the points, at the engine's table size.
    const n = 256, out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * (kbN - 1);
      const a = Math.floor(t), b = Math.min(kbN - 1, a + 1), f = t - a;
      out[i] = values[a] + (values[b] - values[a]) * f;
    }
    kbValues.current = values;
    kbSource.current = out;
    setCurve(focus, out);
  };
  const kbMove = (i) => { setKbIndex(i); kbRefs.current[i]?.focus(); };
  const onPointKey = (e, i) => {
    let v = null;
    const val = kbValues.current[i];
    const big = 1 / Math.max(1, gridY);
    switch (e.key) {
      case 'ArrowLeft':  e.preventDefault(); kbMove(Math.max(0, i - 1)); return;
      case 'ArrowRight': e.preventDefault(); kbMove(Math.min(kbN - 1, i + 1)); return;
      case 'Home': e.preventDefault(); kbMove(0); return;
      case 'End':  e.preventDefault(); kbMove(kbN - 1); return;
      case 'ArrowUp':   v = val + (e.shiftKey ? big : kbStep); break;
      case 'ArrowDown': v = val - (e.shiftKey ? big : kbStep); break;
      case 'PageUp':   v = val + big; break;
      case 'PageDown': v = val - big; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    const next = kbValues.current.slice();
    next[i] = Math.max(0, Math.min(1, v));
    kbCommit(next);
  };

  const toCanvasXY = (e) => {
    const r = ref.current.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width;
    let y = 1 - (e.clientY - r.top) / r.height;
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    // Drawing is always free-flowing.  Quantization is a PLAYBACK property —
    // the C++ engine snaps phase / output to ticks at sample time.  Snapping
    // the captured curve here would bake quantization into the data and lose
    // the underlying smooth curve, which is the opposite of what we want
    // (e.g. "draw smooth, play quantized" is the whole point).  A future
    // "quantize-this-segment" tool can opt-in to snapping drawn points.
    return { x, y };
  };

  const onPointerDown = (e) => {
    // Only treat the gesture as a drawing stroke when it actually originates
    // on the canvas surface — not on an overlay control (corner buttons,
    // shape-well tab, etc.) that happens to be a descendant of an absolute-
    // positioned sibling.  Without this guard, fast re-renders during
    // playback can occasionally route a button-targeted pointerdown through
    // the canvas's listener and cause setPointerCapture to swallow the
    // subsequent click on the button.
    if (e.target !== ref.current) return;
    e.preventDefault();
    // Capture keeps the stroke alive when the pointer leaves the canvas.
    // Some environments (synthetic pointers, certain WKWebView edge cases)
    // throw NotFoundError here — drawing still works without capture, so a
    // failed capture must not abort the stroke.
    try { ref.current.setPointerCapture(e.pointerId); } catch {}
    setDrawing(true);
    ptsRef.current = [toCanvasXY(e)];
    setLiveStroke([...ptsRef.current]);
  };
  const onPointerMove = (e) => {
    if (!drawing) return;
    const p = toCanvasXY(e);
    const last = ptsRef.current[ptsRef.current.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.003) {
      ptsRef.current.push(p);
      setLiveStroke([...ptsRef.current]);
      onDraw?.(p);
    }
  };
  const onPointerUp = () => {
    if (!drawing) return;
    setDrawing(false);
    const curve = smoothCurvePoints(ptsRef.current);
    if (curve) setCurve(focus, curve);
    setLiveStroke(null);
  };

  // Scale banding for v2 Note mode.
  //
  // The canvas Y axis maps 0..1 to value 0..1, which the engine multiplies by
  // 127 for Note mode (full MIDI range C-1..G9).  Bands are drawn for every
  // semitone over the lane's *active* output range — not the whole MIDI
  // range — so the visible band density tracks what the user has remapped
  // to.  When the lane's range is narrow (e.g. 2 octaves) the bands are
  // legible; when wide they get dense, which is the honest view.
  const scaleBands = React.useMemo(() => {
    if (!showScaleBanding || !focusLane || focusLane.target !== 'Note') return null;
    const mask = focusLane.scaleMask, root = focusLane.scaleRoot;
    const lo = Math.round((focusLane.rangeMin ?? 0)   * 127);
    const hi = Math.round((focusLane.rangeMax ?? 1)   * 127);
    const span = Math.max(1, hi - lo);
    const bands = [];
    for (let s = lo; s <= hi; s++) {
      const rel = ((s - root) % 12 + 12) % 12;
      const active = pcActive(mask, rel);
      const y = (s - lo) / span;  // bottom = rangeMin, top = rangeMax
      bands.push({ semi: s, y, active, pc: rel });
    }
    return bands;
  }, [showScaleBanding, focusLane]);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`Curve${focusLane ? ` for lane ${focusLane.name}` : ''}`}
      aria-describedby={hintId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        width, height,
        position: 'relative',
        background: variant === 'studio' ? paper.bg : paper.card,
        cursor: 'crosshair',
        userSelect: 'none',
        touchAction: 'none',
        overflow: 'hidden',
        // No border on the studio variant: the surrounding gutters draw the
        // visual edge.  Keeping a 1px border + global box-sizing:border-box
        // shrank the inner content area by 2 px, so the SVG (rendered at
        // exactly width × height) overflowed by 1 px on the right and
        // bottom and got clipped by overflow:hidden — the visible
        // "canvas cut off" symptom.
        border: 'none',
        borderRadius: variant === 'studio' ? 2 : 0,
      }}
    >
      <svg
        width={width} height={height}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {/* Active output range bracket — subtle shaded zone */}
        {focusLane && (() => {
          const lo = focusLane.rangeMin, hi = focusLane.rangeMax;
          const y1 = height * (1 - hi), y2 = height * (1 - lo);
          return (
            <>
              {/* WKWebView's SVG fill parser drops the alpha pair from 8-digit
                  hex (#RRGGBBAA) and renders the rect opaque — so split fill +
                  fillOpacity here.  Browser-only previews would tolerate either. */}
              <rect x={0} y={y1} width={width} height={y2 - y1}
                fill={focusLane.color} fillOpacity={0.07} />
              <line x1={0} x2={width} y1={y1} y2={y1}
                stroke={focusLane.color} strokeWidth={1} strokeDasharray="3 4" opacity={0.4} />
              <line x1={0} x2={width} y1={y2} y2={y2}
                stroke={focusLane.color} strokeWidth={1} strokeDasharray="3 4" opacity={0.4} />
            </>
          );
        })()}

        {/* Scale bands (v2 Note mode) — full canvas height */}
        {scaleBands && scaleBands.map((b, i) => {
          const prev = scaleBands[i - 1];
          const y1 = height * (1 - b.y);
          const y2 = prev ? height * (1 - prev.y) : y1;
          return (
            <rect key={i}
              x={0} y={Math.min(y1, y2)} width={width} height={Math.max(1, Math.abs(y2 - y1))}
              fill={b.active ? 'rgba(196,98,74,0.15)' : 'transparent'}
            />
          );
        })}

        {/* Grid — Y lines */}
        {Array.from({ length: gridY + 1 }).map((_, i) => {
          const isLocked = quantizeY;
          const isMid = i === gridY / 2;
          return (
            <line key={'h' + i}
              x1={0} x2={width}
              y1={(i / gridY) * height} y2={(i / gridY) * height}
              stroke={isLocked ? paper.amberInk : (isMid ? paper.rule : '#C8BEA8')}
              strokeWidth={isLocked ? (isMid ? 1.5 : 1) : (isMid ? 1 : 0.5)}
              strokeDasharray={isLocked ? '0' : (i % (gridY / 4) === 0 ? '0' : '3 4')}
              opacity={isLocked ? 0.6 : 1}
            />
          );
        })}
        {/* Grid — X lines */}
        {Array.from({ length: gridX + 1 }).map((_, i) => {
          const isLocked = quantizeX;
          return (
            <line key={'v' + i}
              x1={(i / gridX) * width} x2={(i / gridX) * width}
              y1={0} y2={height}
              stroke={isLocked ? paper.amberInk : '#C8BEA8'}
              strokeWidth={isLocked ? 1 : 0.5}
              strokeDasharray={isLocked ? '0' : '3 4'}
              opacity={isLocked ? 0.5 : 1}
            />
          );
        })}

        {/* Ghost lanes (inactive or unfocused) — every qurve, faint */}
        {lanes.flatMap(l => {
          if (l.id === focus || !l.enabled || l.visible === false) return [];
          const curves = (l.curves && l.curves.length) ? l.curves : [l.curve];
          return curves.map((c, q) => c
            ? <CurvePath key={'g' + l.id + 'q' + q} curve={c} w={width} h={height} stroke={l.color} opacity={0.25} width={1.5} dash={l.dash} phaseOffset={l.phaseOffset} />
            : null);
        })}

        {/* Focused lane's OTHER qurves — mid-weight companions so the whole
            polyphonic texture of the lane is visible while the selected qurve
            (drawn below, full strength) stays clearly the edit target. */}
        {focusLane?.curves && focusLane.curves.map((c, q) => {
          if (!c || q === activeQurve) return null;
          return <CurvePath key={'fq' + q} curve={c} w={width} h={height} stroke={focusLane.color} opacity={0.45} width={1.8} dash={focusLane.dash} phaseOffset={focusLane.phaseOffset} />;
        })}

        {/* Focused lane's selected qurve — drawn with phaseOffset rotation so
            the curve shape matches what the engine actually samples.  The
            playhead dot (using sampleLaneQuantized which also applies
            phaseOffset) will then sit correctly ON the displayed curve at the
            raw playback phase. */}
        {focusLane?.curve && (
          <CurvePath curve={focusLane.curve} w={width} h={height} stroke={focusLane.color} opacity={0.95} width={2.5} dash={focusLane.dash} phaseOffset={focusLane.phaseOffset} />
        )}

        {/* Staircase overlay — shows the *actual* emitted playback curve when
            either axis is quantize-locked.  Step function: phase steps in
            xDivisions chunks, value steps in yDivisions levels.  This is the
            visible analogue of the C++ engine's S&H output. */}
        {focusLane?.curve && (focusLane.quantizeX || focusLane.quantizeY) && (() => {
          const xDiv = (focusLane.quantizeX && focusLane.xDivisions >= 2) ? focusLane.xDivisions : null;
          const N = xDiv ?? 256;            // when xQ off, draw at curve resolution
          let d = '';
          for (let i = 0; i < N; i++) {
            const p0 = i / N;
            const p1 = (i + 1) / N;
            // Sample at the start of the tick (the held value across [p0, p1])
            // through the lane's full quantize logic so yQuantize is honoured.
            const v = sampleLaneQuantized(focusLane, p0);
            const x0 = p0 * width;
            const x1 = p1 * width;
            const y  = (1 - v) * height;
            d += (i === 0 ? `M${x0.toFixed(1)},${y.toFixed(1)}` : `L${x0.toFixed(1)},${y.toFixed(1)}`);
            d += `L${x1.toFixed(1)},${y.toFixed(1)}`;
          }
          return (
            <path d={d} fill="none"
              stroke={focusLane.color}
              strokeWidth={1.6}
              strokeOpacity={0.85}
              strokeDasharray="5 3"
            />
          );
        })()}

        {/* Live stroke while drawing */}
        {liveStroke && liveStroke.length > 1 && (
          <polyline
            points={liveStroke.map(p => `${p.x * width},${(1 - p.y) * height}`).join(' ')}
            fill="none"
            stroke={focusLane?.color || paper.ink}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.75}
            strokeDasharray={focusLane?.dash ?? '0'}
          />
        )}

        {/* Per-qurve playheads — one dot per sounding curve.  Each qurve
            loops at its own natural duration, so each dot advances at its
            own rate (per-qurve phases from C++; demo mode shares phase). */}
        {lanes.flatMap(l => {
          if (!l.enabled || (l.id !== focus && l.visible === false)) return [];
          const curves = (l.curves && l.curves.length) ? l.curves : [l.curve];
          return curves.map((c, q) => {
            if (!c) return null;
            // Phase priority: per-qurve (JUCE) → per-lane → shared global.
            const qp = qurvePhases?.[l.id]?.[q];
            const lPhase = (qp != null) ? qp
                         : (lanePhases && lanePhases[l.id] != null) ? lanePhases[l.id] : phase;
            // Show the playhead at the actual playback X (snapped if quantizeX)
            // and the quantized Y, so the dot tracks what's emitted via MIDI.
            let xPhase = lPhase;
            if (l.quantizeX && l.xDivisions >= 2) {
              const tickWidth = 1 / l.xDivisions;
              xPhase = Math.floor(xPhase / tickWidth) * tickWidth;
            }
            const x = xPhase * width;
            const v = sampleLaneQuantized({ ...l, curve: c }, lPhase);
            const y = (1 - v) * height;
            const isMain = l.id === focus && q === activeQurve;
            return (
              <g key={'p' + l.id + 'q' + q}>
                {isMain && (
                  <line x1={x} x2={x} y1={0} y2={height} stroke={l.color} strokeWidth={1} strokeDasharray="3 3" opacity={0.5} />
                )}
                <circle cx={x} cy={y} r={isMain ? 6 : 4} fill={l.color}
                        fillOpacity={l.id === focus && !isMain ? 0.7 : 1}
                        stroke={paper.bg} strokeWidth={2} />
              </g>
            );
          });
        })}
      </svg>

      {/* Axis labels — note names on Y when showAxisNotes + Note mode.
          When the active range spans many octaves (chromatic / wide), labels
          for every active pitch class would overlap.  Filter to keep one
          label per ~14 vertical pixels: walk top→bottom and skip any label
          that would collide with the previously-kept one.  When skipping,
          prefer keeping root pcs where possible by ordering them first. */}
      {showAxisNotes && focusLane?.target === 'Note' && scaleBands && (() => {
        const minSpacing = 14;          // px between kept labels
        const labelH     = 14;          // approx height of a label glyph
        const active = scaleBands.filter(b => b.active);
        // Walk top→bottom (highest semi first because y is small at the top)
        const ordered = [...active].sort((a, b) => b.semi - a.semi);
        const kept = [];
        let lastY = -Infinity;
        for (const b of ordered) {
          const yMid = height * (1 - b.y);
          // Always keep root pcs; otherwise enforce min spacing.
          const isRoot = b.pc === focusLane.scaleRoot;
          if (isRoot || (yMid - lastY) >= minSpacing) {
            // Clamp the LABEL's top so it stays fully inside the canvas.
            // Without this, the bottommost band's label (yMid ≈ canvasH)
            // had its lower half outside overflow:hidden — the user saw
            // the C-1 / C♯-1 row "cut off" even though the band itself was
            // technically rendered.
            const top = Math.max(0, Math.min(height - labelH, yMid - labelH / 2));
            kept.push({ ...b, top });
            lastY = yMid;
          }
        }
        return (
          <div style={{
            position: 'absolute', left: 0, top: 0, bottom: 0, width: 36,
            pointerEvents: 'none',
          }}>
            {kept.map(b => (
              <div key={b.semi} style={{
                position: 'absolute', left: 4, top: b.top,
                fontFamily: '"Instrument Serif", Georgia, serif',
                fontSize: 12, fontStyle: 'italic', lineHeight: '14px',
                color: b.pc === focusLane.scaleRoot ? paper.amberInk : paper.ink70,
                fontWeight: b.pc === focusLane.scaleRoot ? 600 : 400,
              }}>
                {window.pitchName(b.pc, useFlats)}
              </div>
            ))}
          </div>
        );
      })()}

      {/* Keyboard points (see "Keyboard drawing" above). Invisible until one
          has focus; pointer events pass through them to the canvas. */}
      <span id={hintId} className="es-sr-only">
        Left and Right pick a point in time, Up and Down move it, Shift moves it a whole grid row.
      </span>
      {focusLane && kbValues.current.map((v, i) => {
        const off = (focusLane.phaseOffset || 0) / 100;
        const sx = (((i / (kbN - 1)) - off) % 1 + 1) % 1;
        const x = (off ? sx : i / (kbN - 1)) * width;
        const y = (1 - v) * height;
        const here = kbFocused && i === kbIdx;
        return (
          <div key={'kb' + i}
            ref={(el) => { kbRefs.current[i] = el; }}
            role="slider"
            aria-orientation="vertical"
            tabIndex={i === kbIdx ? 0 : -1}
            aria-label={`Point ${i + 1} of ${kbN}`}
            aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(v * 100)}
            aria-valuetext={kbSpoken(v)}
            onKeyDown={(e) => onPointKey(e, i)}
            onFocus={() => { setKbIndex(i); setKbFocused(true); }}
            onBlur={() => setKbFocused(false)}
            style={{
              position: 'absolute',
              left: x - (here ? 9 : 6), top: y - (here ? 9 : 6),
              width: here ? 18 : 12, height: here ? 18 : 12,
              borderRadius: '50%',
              background: here ? (focusLane.color || paper.ink) : paper.card,
              border: `2px solid ${focusLane.color || paper.ink}`,
              boxShadow: here ? `0 0 0 2px ${paper.card}, 0 0 0 4px ${paper.ink}` : 'none',
              opacity: kbFocused ? 1 : 0,
              outline: 'none',
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* Empty hint */}
      {!focusLane?.curve && !liveStroke && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: paper.ink30, pointerEvents: 'none',
          fontFamily: '"Caveat", cursive', fontSize: variant === 'studio' ? 42 : 28,
          letterSpacing: 0.5,
        }}>
          draw a curve →
        </div>
      )}
    </div>
  );
}

// CurvePath renders the curve table as an SVG polyline.
//
// phaseOffset (0–100, matching lane.phaseOffset) rotates the displayed curve
// so the shape matches what the C++ engine actually samples.  At canvas X=t,
// the curve is drawn at curve[(t + phaseOffset/100) % 1] — the same formula
// the engine uses.  This makes the playhead dot (at raw phase X, Y from
// sampleLaneQuantized which also applies phaseOffset) sit correctly ON the
// displayed curve instead of floating above or below it.
//
// When phaseOffset is non-zero there will be a small "stitch" discontinuity
// in the path at x = (1 − phaseOffset/100) × w where the sampling wraps.
// This is visually informative (marks the rotation boundary) and acceptable.
function CurvePath({ curve, w, h, stroke, opacity = 1, width = 2, dash = '0', phaseOffset = 0 }) {
  const n = curve.length;
  let d = '';
  const offsetFrac = (phaseOffset || 0) / 100;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * w;
    // Rotate sampling by phaseOffset so the displayed curve matches C++ sampling.
    const sampleFrac = offsetFrac ? ((i / (n - 1) + offsetFrac) % 1) : i / (n - 1);
    // Map fraction → table index with linear interpolation at the boundary.
    const rawIdx = sampleFrac * (n - 1);
    const i0 = Math.floor(rawIdx);
    const i1 = Math.min(n - 1, i0 + 1);
    const frac = rawIdx - i0;
    const y = (1 - (curve[i0] + frac * (curve[i1] - curve[i0]))) * h;
    d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
  }
  return <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} strokeDasharray={dash} />;
}

Object.assign(window, { CurveCanvas, CurvePath });
