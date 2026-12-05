/**
 * Lines on a pitch-by-time grid: no staff, every note where it sounds.
 * Each part keeps a colour (the suite's dimension colours), always paired
 * with its name in the legend. Chord symbols run along the top.
 */
import React from "react";

export const PART_COLORS = [
  "var(--es-dim-breath)", "var(--es-dim-expr)", "var(--es-dim-pressure)", "var(--es-dim-slide)", "var(--es-dim-bend)",
];
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const noteName = (n) => `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;

/**
 * @param {{ parts: { name: string, notes: {pitch,startTick,durationTicks}[] }[],
 *           frames: {start,end,chord:{symbol}}[], ticksPerBeat?: number,
 *           beatsPerBar?: number, barTicks?: number, pickup?: number, height?: number, label: string,
 *           highlight?: number|null, onPick?: (tick:number)=>void }} props
 */
export default function Grid({ parts, frames, ticksPerBeat = 480, beatsPerBar = 4, barTicks, pickup = 0, height = 180, label, highlight = null, onPick }) {
  const all = parts.flatMap((p) => p.notes);
  if (!all.length) return null;
  const end = Math.max(frames[frames.length - 1]?.end ?? 0, ...all.map((n) => n.startTick + n.durationTicks));
  const lo = Math.min(...all.map((n) => n.pitch)) - 1;
  const hi = Math.max(...all.map((n) => n.pitch)) + 1;
  const W = 1000, top = 18, left = 34;
  const x = (t) => left + (t / end) * (W - left - 4);
  const row = (height - top - 4) / (hi - lo + 1);
  const y = (p) => top + (hi - p) * row;
  // Bar lines: a lead sheet's own bar length, after its pickup (if any).
  const bar = barTicks ?? beatsPerBar * ticksPerBeat;
  const bars = pickup ? [0] : [];
  for (let t = pickup; t <= end; t += bar) bars.push(t);
  const cs = [];
  for (let p = Math.ceil(lo / 12) * 12; p <= hi; p += 12) cs.push(p);
  return (
    <div className="ar-grid-wrap">
    <svg className="ar-grid" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} preserveAspectRatio="none">
      <title>{label}</title>
      {cs.map((p) => (
        <g key={p}>
          <line x1={left} x2={W} y1={y(p) + row} y2={y(p) + row} className="ar-grid-c" />
          <text x={2} y={y(p) + row - 1} className="ar-grid-label">{noteName(p)}</text>
        </g>
      ))}
      {bars.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={top - 4} y2={height} className="ar-grid-bar" />)}
      {frames.map((f, i) => (
        <text key={i} x={x(f.start) + 3} y={12} className="ar-grid-chord">{f.chord.symbol}</text>
      ))}
      {highlight !== null && (
        <rect x={x(highlight)} y={top - 4} width={6} height={height - top + 4} className="ar-grid-now" />
      )}
      {parts.map((p, pi) => p.notes.map((n, i) => (
        <rect
          key={`${pi}-${i}`}
          x={x(n.startTick)} y={y(n.pitch)} width={Math.max(3, x(n.startTick + n.durationTicks) - x(n.startTick) - 2)} height={Math.max(3, row - 1)}
          rx={2} style={{ fill: PART_COLORS[pi % PART_COLORS.length] }}
          onClick={onPick ? () => onPick(n.startTick) : undefined}
        >
          <title>{`${p.name}: ${noteName(n.pitch)}`}</title>
        </rect>
      )))}
    </svg>
    </div>
  );
}

export function Legend({ names }) {
  return (
    <ul className="ar-legend" aria-label="Parts">
      {names.map((n, i) => (
        <li key={n}><span className="ar-swatch" style={{ background: PART_COLORS[i % PART_COLORS.length] }} aria-hidden="true" />{n}</li>
      ))}
    </ul>
  );
}
