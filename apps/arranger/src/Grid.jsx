/**
 * Lines on a pitch-by-time grid: no staff, every note where it sounds.
 * Each part keeps a colour (the suite's dimension colours), always paired
 * with its name in the legend. Chord symbols run along the top. With
 * `degrees`, a lane per part runs underneath: each note's degree over its
 * chord, and the kind of non-chord tone it is (PT, NT, SUS…), whose notes
 * are also outlined in the grid.
 */
import React from "react";
import { NCT_SHORT, NCT_WORDS } from "@enkerli/arrange";

export const PART_COLORS = [
  "var(--es-dim-breath)", "var(--es-dim-expr)", "var(--es-dim-pressure)", "var(--es-dim-slide)", "var(--es-dim-bend)",
];
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const noteName = (n) => `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;

/**
 * @param {{ parts: { name: string, notes: {pitch,startTick,durationTicks}[] }[],
 *           frames: {start,end,chord:{symbol}}[], ticksPerBeat?: number,
 *           beatsPerBar?: number, barTicks?: number, pickup?: number, height?: number, label: string,
 *           highlight?: number|null, onPick?: (tick:number)=>void,
 *           degrees?: ({degree,chordTone,nct,chord}|null)[][] }} props   (labelLine's, a list per part)
 */
export default function Grid({ parts, frames, ticksPerBeat = 480, beatsPerBar = 4, barTicks, pickup = 0, height = 180, label, highlight = null, onPick, degrees }) {
  const all = parts.flatMap((p) => p.notes);
  if (!all.length) return null;
  const end = Math.max(frames[frames.length - 1]?.end ?? 0, ...all.map((n) => n.startTick + n.durationTicks));
  const lo = Math.min(...all.map((n) => n.pitch)) - 1;
  const hi = Math.max(...all.map((n) => n.pitch)) + 1;
  const W = 1000, top = 18, left = 34;
  const LANE = 13;
  const lanes = degrees ? parts.length * LANE + 4 : 0;
  const gridH = height;
  height = gridH + lanes;
  const x = (t) => left + (t / end) * (W - left - 4);
  const row = (gridH - top - 4) / (hi - lo + 1);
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
      {bars.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={top - 4} y2={gridH} className="ar-grid-bar" />)}
      {frames.map((f, i) => (
        <text key={i} x={x(f.start) + 3} y={12} className="ar-grid-chord">{f.chord.symbol}</text>
      ))}
      {highlight !== null && (
        <rect x={x(highlight)} y={top - 4} width={6} height={gridH - top + 4} className="ar-grid-now" />
      )}
      {parts.map((p, pi) => p.notes.map((n, i) => {
        const d = degrees?.[pi]?.[i];
        return (
          <rect
            key={`${pi}-${i}`}
            x={x(n.startTick)} y={y(n.pitch)} width={Math.max(3, x(n.startTick + n.durationTicks) - x(n.startTick) - 2)} height={Math.max(3, row - 1)}
            rx={2} style={{ fill: PART_COLORS[pi % PART_COLORS.length] }} className={d?.nct ? "ar-grid-nct-note" : undefined}
            onClick={onPick ? () => onPick(n.startTick) : undefined}
          >
            <title>{`${p.name}: ${noteName(n.pitch)}${describe(d)}`}</title>
          </rect>
        );
      }))}
      {degrees && parts.map((p, pi) => <Lane key={pi} part={p} labels={degrees[pi] ?? []} y={gridH + 4 + pi * LANE} x={x} color={PART_COLORS[pi % PART_COLORS.length]} />)}
    </svg>
    </div>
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
function Lane({ part, labels, y, x, color }) {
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
        {text}<title>{`${part.name}: ${noteName(n.pitch)}${describe(d)}`}</title>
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

export function Legend({ names }) {
  return (
    <ul className="ar-legend" aria-label="Parts">
      {names.map((n, i) => (
        <li key={n}><span className="ar-swatch" style={{ background: PART_COLORS[i % PART_COLORS.length] }} aria-hidden="true" />{n}</li>
      ))}
    </ul>
  );
}
