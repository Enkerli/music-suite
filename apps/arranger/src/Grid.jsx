/**
 * Lines on a pitch-by-time grid: no staff, every note where it sounds.
 * Each part keeps a colour (the suite's dimension colours), always paired
 * with its name in the legend. Chord symbols run along the top. With
 * `degrees`, a lane per part runs underneath: each note's degree over its
 * chord, and the kind of non-chord tone it is (PT, NT, SUS…), whose notes
 * are also outlined in the grid.
 *
 * With `playId`, the playhead runs across it while that version plays, and the
 * cue (where the next Play starts) shows while nothing plays. With `onSeek`,
 * the chord row is a scrub strip: click or drag along it (or focus it and use
 * the arrow keys) to move the playhead.
 *
 * With `moves` (voiceLeading's chord changes), each part's move at every chord
 * change is drawn from its last note in one chord to its first in the next:
 * dotted for a common tone, solid for a step, bold for a leap, and in the
 * warning colour for parallel fifths or octaves and crossings. Named moves
 * (7→3, LT, 3=7) are written beside them. With `span`, a chord's stretch is
 * shaded (the one being edited). With `onChord`, a chord's name and its stretch
 * of the grid can be clicked: the chord's index goes to onChord (the page selects
 * it, or opens it when it is already selected). `selected` outlines a chord; with
 * the grid focused, Enter goes to onOpen, the arrows move the selection
 * (onSelect), and Escape clears it.
 * The rest of the chord row still scrubs; notes keep their own clicks.
 */
import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { playhead } from "./playhead.js";
import { motionLevel } from "@enkerli/ui/playhead";
import { NCT_SHORT, NCT_WORDS, lineDirection, moveShort, moveWords, spellOver } from "@enkerli/arrange";
import { octaveOf } from "@enkerli/theory";

export const PART_COLORS = [
  "var(--es-dim-breath)", "var(--es-dim-expr)", "var(--es-dim-pressure)", "var(--es-dim-slide)", "var(--es-dim-bend)",
];
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const noteName = (n) => `${NAMES[((n % 12) + 12) % 12]}${octaveOf(n)}`;

/**
 * @param {{ parts: { name: string, notes: {pitch,startTick,durationTicks}[] }[],
 *           frames: {start,end,chord:{symbol}}[], ticksPerBeat?: number,
 *           beatsPerBar?: number, barTicks?: number, pickup?: number, height?: number, label: string,
 *           highlight?: number|null, onPick?: (tick:number)=>void,
 *           playId?: string, onSeek?: (tick:number, final:boolean)=>void,
 *           degrees?: ({degree,chordTone,nct,chord}|null)[][] }} props   (labelLine's, a list per part)
 */
export default function Grid({ parts, frames, ticksPerBeat = 480, beatsPerBar = 4, barTicks, pickup = 0, height = 180, label, highlight = null, onPick, degrees, playId, onSeek, moves, span, spellKey, onChord, selected = null, onSelect, onOpen, silent = [] }) {
  const all = parts.flatMap((p) => p.notes);
  if (!all.length) return null;
  const end = Math.max(frames[frames.length - 1]?.end ?? 0, ...all.map((n) => n.startTick + n.durationTicks));
  const lo = Math.min(...all.map((n) => n.pitch)) - 1;
  const hi = Math.max(...all.map((n) => n.pitch)) + 1;
  // Past 8 bars a grid keeps 8 bars' width in view and scrolls sideways (UX test P3): the same size per bar,
  // so its notes, chords and degrees stay readable at 24 bars; the scroll follows the playhead.
  const barLen = barTicks ?? beatsPerBar * ticksPerBeat;
  const wide = Math.max(1, (end - pickup) / barLen / 8);
  const W = Math.round(1000 * wide), top = 18, left = 34;
  const LANE = 13;
  const lanes = degrees ? parts.length * LANE + 4 : 0;
  const gridH = height;
  height = gridH + lanes;
  const x = (t) => left + (t / end) * (W - left - 4);
  /** A click on a chord: the grid takes the focus (for Enter and the arrows), the page decides what it means. */
  const chordClick = (e, k) => { e.currentTarget.ownerSVGElement?.parentElement?.focus({ preventScroll: true }); onChord(k); };
  /**
   * A note's name spelled from the chord it starts in (C♯ over Dm7, not D♭), its key, and the way its
   * line goes: a chromatic note takes a sharp going up and a flat going down.
   */
  const lines = new Map();
  const spell = (n, notes) => {
    let line = notes && lines.get(notes);
    if (notes && !line) { line = [...notes].sort((a, b) => a.startTick - b.startTick); lines.set(notes, line); }
    const k = line ? line.indexOf(n) : -1;
    const dir = k >= 0 ? lineDirection(line[k - 1]?.pitch, n.pitch, line[k + 1]?.pitch) : 0;
    return spellOver(n.pitch, frames.find((f) => n.startTick >= f.start && n.startTick < f.end)?.chord, spellKey, true, dir);
  };
  const row = (gridH - top - 4) / (hi - lo + 1);
  const y = (p) => top + (hi - p) * row;
  // Bar lines: a lead sheet's own bar length, after its pickup (if any).
  const bar = barTicks ?? beatsPerBar * ticksPerBeat;
  const bars = pickup ? [0] : [];
  for (let t = pickup; t <= end; t += bar) bars.push(t);
  const cs = [];
  for (let p = Math.ceil(lo / 12) * 12; p <= hi; p += 12) cs.push(p);
  return (
    <div className="ar-grid-wrap" tabIndex={onChord ? -1 : undefined} onKeyDown={onChord ? (e) => {
      if (e.target !== e.currentTarget || selected === null) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(selected); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onSelect?.(Math.max(0, Math.min(frames.length - 1, selected + (e.key === "ArrowLeft" ? -1 : 1)))); }
      else if (e.key === "Escape") onSelect?.(null);
    } : undefined}>
    <svg className="ar-grid" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} preserveAspectRatio="none"
      style={wide > 1 ? { width: `${wide * 100}%`, minWidth: `${Math.round(wide * 640)}px` } : undefined}>
      <title>{label}</title>
      {cs.map((p) => (
        <g key={p}>
          <line x1={left} x2={W} y1={y(p) + row} y2={y(p) + row} className="ar-grid-c" />
          <text x={2} y={y(p) + row - 1} className="ar-grid-label">{noteName(p)}</text>
        </g>
      ))}
      {bars.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={top - 4} y2={gridH} className="ar-grid-bar" />)}
      {frames.map((f, i) => (
        <text key={i} x={x(f.start) + 3} y={12} className="ar-grid-chord">{f.chord.symbol}</text>
      ))}
      {selected !== null && frames[selected] && (
        <rect x={x(frames[selected].start)} y={top - 4} width={Math.max(2, x(frames[selected].end) - x(frames[selected].start))} height={gridH - top + 4} className="ar-grid-sel" />
      )}
      {span && <rect x={x(span.start)} y={top - 4} width={Math.max(2, x(span.end) - x(span.start))} height={gridH - top + 4} className="ar-grid-span" />}
      {onChord && frames.map((f, k) => (
        <rect key={`hit${k}`} x={x(f.start)} y={top - 4} width={Math.max(2, x(f.end) - x(f.start))} height={gridH - top + 4}
          className="ar-grid-chord-area" onClick={(e) => chordClick(e, k)}>
          <title>{`Edit at ${f.chord.symbol}`}</title>
        </rect>
      ))}
      {highlight !== null && (
        <rect x={x(highlight)} y={top - 4} width={6} height={gridH - top + 4} className="ar-grid-now" />
      )}
      {playId && <Playhead id={playId} x={x} y1={top - 4} y2={gridH} end={end} beat={ticksPerBeat} />}
      {onSeek && <Scrub W={W} left={left} top={top} end={end} beat={ticksPerBeat} onSeek={onSeek} label={label} />}
      {onChord && frames.map((f, k) => (
        <rect key={`name${k}`} x={x(f.start) + 1} y={0} width={f.chord.symbol.length * 7 + 6} height={top} rx={3}
          className="ar-grid-chord-hit" onClick={(e) => chordClick(e, k)}>
          <title>{`Edit at ${f.chord.symbol}`}</title>
        </rect>
      ))}
      {parts.map((p, pi) => p.notes.map((n, i) => {
        const d = degrees?.[pi]?.[i];
        return (
          <rect
            key={`${pi}-${i}`}
            x={x(n.startTick)} y={y(n.pitch)} width={Math.max(3, x(n.startTick + n.durationTicks) - x(n.startTick) - 2)} height={Math.max(3, row - 1)}
            rx={2} style={{ fill: PART_COLORS[pi % PART_COLORS.length], opacity: silent.includes(p.part?.name ?? p.name) ? 0.35 : undefined }} className={d?.nct ? "ar-grid-nct-note" : undefined}
            onClick={onPick ? () => onPick(n.startTick) : onChord ? (e) => { const k = frames.findIndex((f) => n.startTick >= f.start && n.startTick < f.end); if (k >= 0) chordClick(e, k); } : undefined}
          >
            <title>{`${p.name}: ${spell(n, p.notes)}${describe(d)}`}</title>
          </rect>
        );
      }))}
      {moves && <Moves changes={moves} x={x} y={(p) => y(p) + row / 2} />}
      {degrees && parts.map((p, pi) => <Lane key={pi} spell={spell} part={p} labels={degrees[pi] ?? []} y={gridH + 4 + pi * LANE} x={x} color={PART_COLORS[pi % PART_COLORS.length]} />)}
    </svg>
    </div>
  );
}

/**
 * The playhead while this grid's version plays; the cue (dashed) while nothing plays.
 * It moves as the person's motion setting says (the suite's shared playhead): every frame,
 * once a beat (reduced), or not at all (still: the position shows in words in the header).
 */
function Playhead({ id, x, y1, y2, end, beat = 480 }) {
  const s = useSyncExternalStore(playhead.subscribe, playhead.get);
  const motion = motionLevel();
  const here = s.id === id && s.tick !== null && motion !== "still";
  const moving = here && motion === "reduced" ? Math.floor(s.tick / beat + 1e-9) * beat : s.tick;
  const t = here ? moving : s.id === null && s.cue > 0 ? s.cue : null;
  const ref = useRef(null);
  // While it plays, the scroll keeps the playhead in view, a quarter of the way in.
  useEffect(() => {
    const line = ref.current, box = line?.closest(".ar-grid-wrap");
    if (!here || !box || box.scrollWidth <= box.clientWidth) return;
    const lx = line.getBoundingClientRect().left - box.getBoundingClientRect().left;
    if (lx < box.clientWidth * 0.1 || lx > box.clientWidth * 0.85) box.scrollLeft += lx - box.clientWidth * 0.25;
  });
  // Past the grid's end (a clip padded to whole bars plays a little silence there), the playing line
  // waits at the end rather than vanishing; the cue alone is hidden past it.
  if (t === null || (!here && t > end)) return null;
  const at = Math.min(t, end);
  return <line ref={ref} x1={x(at)} x2={x(at)} y1={y1} y2={y2} className={here ? "ar-grid-playhead" : "ar-grid-cue"} />;
}

/** The chord row as a strip to scrub along: pointer, or arrow keys (a beat; Shift: a bar's worth of 4). */
function Scrub({ W, left, top, end, beat, onSeek, label }) {
  const s = useSyncExternalStore(playhead.subscribe, playhead.get);
  const at = (e) => {
    const r = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    return Math.round(Math.max(0, Math.min(end, ((vx - left) / (W - left - 4)) * end)));
  };
  const now = s.tick ?? s.cue ?? 0;
  return (
    <rect
      x={left} y={0} width={W - left} height={top} className="ar-grid-scrub" tabIndex={0}
      role="slider" aria-label={`Playhead, ${label}`} aria-valuemin={0} aria-valuemax={Math.round(end / beat)}
      aria-valuenow={Math.round(now / beat)} aria-valuetext={`beat ${Math.floor(now / beat) + 1}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onSeek(at(e), false); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(at(e), false); }}
      onPointerUp={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(at(e), true); }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 4 * beat : beat;
        const k = { ArrowLeft: now - step, ArrowRight: now + step, Home: 0, End: end }[e.key];
        if (k === undefined) return;
        e.preventDefault();
        onSeek(Math.max(0, Math.min(end, Math.round(k / beat) * beat)), true);
      }}
    >
      <title>Click or drag along the chords to move the playhead</title>
    </rect>
  );
}

/** Each part's move at each chord change, as a connector; held notes sound across, so they get a tick mark only. */
function Moves({ changes, x, y }) {
  return (
    <g className="ar-vl" aria-hidden="true">
      {changes.flatMap((c, ci) => {
        const warned = new Set(c.warnings.flatMap((w) => w.parts));
        return c.moves.map((m) => {
          const x1 = x(Math.min(m.from.end, c.tick)), x2 = x(m.to.tick);
          const y1 = y(m.from.pitch), y2 = y(m.to.pitch);
          const cls = `ar-vl-${m.kind}${warned.has(m.part) ? " ar-vl-warn" : ""}`;
          const tip = moveWords(m) + c.warnings.filter((w) => w.parts.includes(m.part)).map((w) => `; ${w.kind.replace("-", " ")}`).join("");
          return (
            <g key={`${ci}-${m.part}`}>
              {m.kind === "held"
                ? <line x1={x(c.tick)} x2={x(c.tick)} y1={y1 - 4} y2={y1 + 4} className={cls} />
                : <line x1={x1} x2={Math.max(x1 + 2, x2)} y1={y1} y2={y2} className={cls} />}
              {m.tag && <text x={x(c.tick) + 2} y={Math.min(y1, y2) - 3} className="ar-vl-tag">{moveShort(m)}</text>}
              <title>{tip}</title>
            </g>
          );
        });
      })}
    </g>
  );
}

/** " — 3 over C7", " — 11 over C, passing tone", or "" without a label. */
function describe(d) {
  if (!d) return "";
  return ` — ${d.degree} over ${d.chord}${d.nct ? `, ${NCT_WORDS[d.nct]}` : d.chordTone ? "" : " (a tension)"}`;
}

/** "Alto 1" → "A1", "Baritone" → "Bari": short enough for the lane's margin, still telling parts apart. */
const shortName = (name) => { const m = /^(\S)\S*\s+(\d+)$/.exec(name); return m ? m[1] + m[2] : name.slice(0, 4); };

const CHAR = 6.2; // a character's width at the lanes' font size, in viewBox units

/**
 * One part's labels, left to right: the full label ("11 PT") where it fits
 * before the next one, the short one ("PT", or the degree) where only that
 * fits, nothing where neither does (the note's own tooltip still says it).
 */
function Lane({ part, labels, y, x, color, spell }) {
  const items = part.notes.map((n, i) => ({ n, d: labels[i] })).filter((o) => o.d).sort((a, b) => a.n.startTick - b.n.startTick);
  const out = [];
  let free = -Infinity;
  items.forEach(({ n, d }, k) => {
    const at = x(n.startTick) + 1;
    if (at < free) return;
    const nextAt = k + 1 < items.length ? x(items[k + 1].n.startTick) + 1 : Infinity;
    const full = d.nct ? `${d.degree} ${NCT_SHORT[d.nct]}` : d.degree;
    const short = d.nct ? NCT_SHORT[d.nct] : d.degree;
    const text = at + full.length * CHAR <= nextAt ? full : short;
    out.push(
      <text key={k} x={at} y={y + 9} className={d.nct ? "ar-grid-deg ar-grid-deg-nct" : d.chordTone ? "ar-grid-deg" : "ar-grid-deg ar-grid-deg-tension"}>
        {text}<title>{`${part.name}: ${spell(n, part.notes)}${describe(d)}`}</title>
      </text>,
    );
    free = at + text.length * CHAR + 2;
  });
  return (
    <g aria-label={`${part.name}: degrees`}>
      <rect x={0} y={y} width={3} height={11} rx={1} style={{ fill: color }} />
      <text x={6} y={y + 9} className="ar-grid-label">{shortName(part.name)}</text>
      {out}
    </g>
  );
}

/** The parts' colours and names; with onState, a mute (M) and a solo (S) button for each part. */
export function Legend({ names, states = {}, onState }) {
  const soloing = Object.values(states).includes("solo");
  return (
    <ul className="ar-legend" aria-label="Parts">
      {names.map((n, i) => {
        const st = states[n];
        const silent = soloing ? st !== "solo" : st === "mute";
        return (
          <li key={n} className={silent ? "ar-silent" : undefined}>
            <span className="ar-swatch" style={{ background: PART_COLORS[i % PART_COLORS.length] }} aria-hidden="true" />{n}
            {onState && (
              <span className="ar-ms">
                <button type="button" className="es-btn es-small" aria-pressed={st === "mute"} onClick={() => onState(n, "mute")}
                  aria-label={`Mute ${n}`} title={`Mute ${n} (heard only: no notes change)`}>M</button>
                <button type="button" className="es-btn es-small" aria-pressed={st === "solo"} onClick={() => onState(n, "solo")}
                  aria-label={`Solo ${n}`} title={`Solo ${n}: only soloed parts are heard`}>S</button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
