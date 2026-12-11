/**
 * The version stage's pieces (docs/CONSORT_DESIGN_ANSWERS.md §6): the lineage line (what was picked, each
 * segment bringing its kind back on the stage), a card's meters (same order on every card, a text value
 * beside each bar, a faint tick at the Texture slider's target), the trace grouped by phrase (§7.3), and
 * the badge of a version held for its edits (§2).
 */
import React from "react";
import { traceGroups } from "./words.js";

/** "Chords: B (plain) → Melody: the tune → Arrangement: 1 · 2 · 3": each a button bringing that kind back. */
export function Lineage({ items, stage, onStage }) {
  return (
    <nav className="ar-lineage" aria-label="What was picked">
      {items.map((it, k) => (
        <React.Fragment key={it.kind}>
          {k > 0 && <span className="ar-lineage-arrow" aria-hidden="true">→</span>}
          <button type="button" className="ar-lineage-step" aria-current={stage === it.kind ? "step" : undefined}
            disabled={!it.available} onClick={() => onStage(it.kind)} title={it.available ? `Show the ${it.label.toLowerCase()} versions` : undefined}>
            <span className="ar-lineage-kind">{it.label}:</span> {it.value}
            {it.stale && <span className="ar-stale-mark" title="Picked before a later change"> (earlier)</span>}
          </button>
        </React.Fragment>
      ))}
    </nav>
  );
}

/** A card's meters: bars with their values in words, and the control's target as a tick. */
export function Meters({ meters }) {
  return (
    <dl className="ar-meters">
      {meters.map((m) => (
        <div key={m.id} className="ar-meter">
          <dt>{m.label}</dt>
          <dd>
            <span className="ar-meter-bar" aria-hidden="true">
              <span className="ar-meter-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, m.value)) * 100)}%` }} />
              {m.target !== undefined && <span className="ar-meter-target" style={{ left: `${Math.round(Math.max(0, Math.min(1, m.target)) * 100)}%` }} />}
            </span>
            <span className="ar-meter-text">{m.text}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A version held for its edits: made before the last change, with a remake that keeps the edits that still fit. */
export function HeldBadge({ count, onRemake }) {
  return (
    <p className="ar-held" role="note">
      <span className="es-badge">held</span> Made before your last change, kept for its {count} edit{count === 1 ? "" : "s"}.{" "}
      <button type="button" className="es-btn es-small" onClick={onRemake}>Remake (keeps the edits that still fit)</button>
    </p>
  );
}

/**
 * A version's trace beside it, grouped by four bars, a sentence first, the rows on demand. `row(t, i)` renders
 * one row (as the page did); `bar(tick)` gives a tick's bar.
 */
export function Trace({ trace, bar, row, title }) {
  const groups = traceGroups(trace, bar);
  return (
    <div className="ar-trace-groups">
      <p className="ar-note">{title} Click a row to jump to its note.</p>
      {groups.map((g) => (
        <details key={g.start} className="ar-trace-group">
          <summary><strong>Bars {g.first}{g.last !== g.first ? `–${g.last}` : ""}.</strong> {g.sentence} <span className="ar-note">({g.rows.length} chord{g.rows.length === 1 ? "" : "s"}, one by one)</span></summary>
          <ol className="ar-trace">{g.rows.map((i) => row(trace[i], i))}</ol>
        </details>
      ))}
    </div>
  );
}

/**
 * The version in view while a layer is open (experience review, rank 3).
 *
 * At narrow and medium widths an open layer covers the versions: on a phone the layer sheet sits over the
 * stage, and at medium width the aside pushes the cards out of sight. Moving a slider then remade versions
 * nobody could see. This strip sits at the top of the open layer and keeps one version in view: its number,
 * its headline, its meters against the layers' targets, Play, and (narrow) ◀ ▶ to step through the others.
 * The meters are the cards' own, so what the strip says is what the card says.
 *
 * @param {object} p
 * @param {number} p.index              the version shown (0-based)
 * @param {number} p.count              how many versions there are
 * @param {string} [p.headline]         the card's headline
 * @param {Array} [p.meters]            the card's meters (metersOf), or null
 * @param {boolean} p.playing           this version is playing
 * @param {boolean} [p.stale]           made before the last change, held for its edits
 * @param {() => void} p.onPlay         play or stop it
 * @param {(i: number) => void} [p.onStep]  show another version (narrow only)
 */
export function InView({ index, count, headline, meters, playing, stale = false, onPlay, onStep }) {
  return (
    <section className="ar-inview" aria-label={`In view: version ${index + 1} of ${count}`}>
      <div className="ar-inview-head">
        <span className="es-eyebrow">In view</span>
        <span className="es-num">{index + 1}</span>
        <span className="ar-headline">{headline}</span>
        {stale && <span className="es-badge" title="Made before your last change, kept for its edits">held</span>}
        <span className="ar-inview-tools">
          {onStep && <button type="button" className="es-btn es-small" aria-label="The version before" disabled={index === 0} onClick={() => onStep(index - 1)}>◀</button>}
          {onStep && <span className="ar-note">{index + 1} of {count}</span>}
          {onStep && <button type="button" className="es-btn es-small" aria-label="The next version" disabled={index >= count - 1} onClick={() => onStep(index + 1)}>▶</button>}
          <button type="button" className="es-btn es-small" aria-pressed={playing} onClick={onPlay}>{playing ? "Stop" : "Play"}</button>
        </span>
      </div>
      {meters && <Meters meters={meters} />}
    </section>
  );
}
