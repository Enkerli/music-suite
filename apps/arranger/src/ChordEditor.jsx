/**
 * Editing a version by chord (docs/ARRANGING_SPEC.md §4): pick a chord (from the menu, the arrows, or
 * by clicking its name, its bar or a note in the grid), then change what each part plays over it. Every note of the other parts in that
 * chord gets a menu: the chord's degrees, a step away, a passing note between its neighbours, the note
 * before held over (a suspension), or a rest. Each change goes on a list that can be undone, one at a
 * time or all at once. The melody is the tune, so it isn't edited here.
 */
import React from "react";
import { applyEdits, editChoices, editWords, degreeOf, lineDirection, spellOver, NCT_SHORT } from "@enkerli/arrange";
import { PART_COLORS } from "./Grid.jsx";

/** The bar a tick falls in, counted as the grid shows it (a pickup is bar 0). */
export const barOf = (tick, barTicks, pickup = 0) => (pickup ? (tick < pickup ? 0 : Math.floor((tick - pickup) / barTicks) + 1) : Math.floor(tick / barTicks) + 1);

/**
 * @param {{ result: any, written: any, frames: any[], frame: number, onFrame: (k:number)=>void,
 *           edits: any[], onEdits: (e:any[])=>void, barTicks: number, pickup?: number,
 *           labels?: ({degree,nct}|null)[][], spellKey?: {tonicPc:number, mode:string} }} props
 *   result: the version as heard (edits applied); written: before the edits, for the undo list's words.
 */
export default function ChordEditor({ result, written, frames, frame, onFrame, edits, onEdits, barTicks, pickup = 0, labels, spellKey }) {
  const f = frames[frame];
  if (!f) return null;
  const where = (fr) => `bar ${barOf(fr.start, barTicks, pickup)} · ${fr.chord.symbol}`;
  const lead = result.parts.findIndex((p) => p.part.lead);
  const li = lead < 0 ? 0 : lead;
  /** The note an edit changed, as it was just before that edit (after the ones before it). */
  const noteBefore = (k) => {
    const e = edits[k];
    return applyEdits(written, edits.slice(0, k)).parts.find((p) => p.part.id === e.part)?.notes.find((n) => n.startTick === e.tick);
  };
  const frameAt = (tick) => frames.find((fr) => tick >= fr.start && tick < fr.end);
  return (
    <div className="ar-edit" role="group" aria-label={`Edit at ${where(f)}`}>
      <div className="ar-row">
        <button type="button" className="es-btn es-small" disabled={frame <= 0} onClick={() => onFrame(frame - 1)} aria-label="The chord before">◀</button>
        <label className="ar-field"><span>Edit at</span>
          <select className="es-control" value={frame} onChange={(e) => onFrame(Number(e.target.value))}>
            {frames.map((fr, k) => <option key={k} value={k}>{where(fr)}</option>)}
          </select>
        </label>
        <button type="button" className="es-btn es-small" disabled={frame >= frames.length - 1} onClick={() => onFrame(frame + 1)} aria-label="The next chord">▶</button>
        <span className="ar-note">Or click a chord, a bar or a note in the grid.</span>
      </div>
      <ul className="ar-edit-parts">
        {result.parts.map((p, pi) => {
          if (pi === li) return null;
          const here = p.notes.map((n, i) => ({ n, i })).filter(({ n }) => n.startTick >= f.start && n.startTick < f.end);
          return (
            <li key={p.part.id}>
              <span className="ar-swatch" style={{ background: PART_COLORS[pi % PART_COLORS.length] }} aria-hidden="true" />
              <span className="ar-edit-name">{p.part.name}</span>
              {!here.length && <span className="ar-note">rests here (or holds over from before)</span>}
              {here.map(({ n, i }) => {
                const line = [...p.notes].sort((a, b) => a.startTick - b.startTick), k = line.indexOf(n);
                const name = spellOver(n.pitch, f.chord, spellKey, true, lineDirection(line[k - 1]?.pitch, n.pitch, line[k + 1]?.pitch));
                const choices = editChoices(p.notes, i, frames, { low: p.part.range?.[0], high: p.part.range?.[1], key: spellKey });
                const l = labels?.[pi]?.[i];
                const now = `${name} ${l ? `${l.degree}${l.nct ? ` ${NCT_SHORT[l.nct]}` : ""}` : degreeOf(n.pitch, f.chord).degree}`;
                return (
                  <label key={n.startTick} className="ar-edit-note" title={`${p.part.name}, beat at tick ${n.startTick}: ${now}`}>
                    <span className="ar-mono">{now}</span>
                    <select className="es-control" value="" aria-label={`${p.part.name}: change ${name}`}
                      onChange={(e) => {
                        const c = choices[Number(e.target.value)];
                        if (c && !c.current) onEdits([...edits, { part: p.part.id, tick: n.startTick, op: c.op }]);
                      }}>
                      <option value="" disabled>change to…</option>
                      {choices.map((c, k) => <option key={k} value={k} disabled={c.current}>{c.label}</option>)}
                    </select>
                  </label>
                );
              })}
            </li>
          );
        })}
      </ul>
      {edits.length > 0 && (
        <div className="ar-edit-list">
          <div className="ar-row">
            <strong className="ar-field-label">{edits.length} change{edits.length > 1 ? "s" : ""}</strong>
            <button type="button" className="es-btn es-small" onClick={() => onEdits(edits.slice(0, -1))}>Undo the last</button>
            <button type="button" className="es-btn es-small" onClick={() => onEdits([])}>Undo all</button>
          </div>
          <ol>
            {edits.map((e, k) => {
              const p = written.parts.find((x) => x.part.id === e.part);
              const fr = frameAt(e.tick);
              return (
                <li key={k}>
                  <button type="button" className="es-btn es-small ar-link" onClick={() => fr && onFrame(frames.indexOf(fr))}>
                    {editWords(e, p?.part.name ?? e.part, noteBefore(k), fr, fr ? barOf(fr.start, barTicks, pickup) : undefined, spellKey)}
                  </button>
                  <button type="button" className="es-btn es-small" aria-label="Undo this change" onClick={() => onEdits(edits.filter((_, j) => j !== k))}>×</button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
