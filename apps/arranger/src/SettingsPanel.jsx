/**
 * The settings the engines take, shown where they act: the melody's in step
 * 2, the section's or the lines' in step 3. And named setups, to keep a set
 * of them and come back to it.
 */
import React, { useState } from "react";
import { SECTIONS, sectionStyle } from "@enkerli/arrange";
import { noteName } from "./Grid.jsx";
import { TECHNIQUE_CHOICES, FORM_CHOICES, DEFAULT_SETTINGS } from "./settings.js";

const pct = (x) => `${Math.round(x * 100)}%`;

function Pitch({ label, value, onChange, min = 24, max = 96 }) {
  return (
    <label className="ar-field ar-narrow">
      <span>{label} <span className="ar-mono">{noteName(value)}</span></span>
      <input className="es-control es-num" type="number" min={min} max={max} value={value}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Math.round(v)))); }} />
    </label>
  );
}

function Slider({ label, value, min, max, step, onChange, show = (v) => v }) {
  return (
    <label className="ar-field ar-slider">
      <span>{label}: <span className="ar-mono">{show(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function MelodySettings({ settings, edit }) {
  const m = settings.melody;
  return (
    <details className="ar-settings">
      <summary>Melody settings</summary>
      <div className="ar-row">
        <label className="ar-field"><span>Form</span>
          <select className="es-control" value={m.form} onChange={(e) => edit((s) => { s.melody.form = e.target.value; })}>
            {Object.entries(FORM_CHOICES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <Slider label="Notes per bar" value={m.density} min={1} max={8} step={0.5} onChange={(v) => edit((s) => { s.melody.density = v; })} />
        <Slider label="Chromatic approaches" value={m.chromatic} min={0} max={1} step={0.05} show={pct}
          onChange={(v) => edit((s) => { s.melody.chromatic = v; })} />
        <Pitch label="Lowest" value={m.low} onChange={(v) => edit((s) => { s.melody.low = Math.min(v, s.melody.high - 7); })} />
        <Pitch label="Highest" value={m.high} onChange={(v) => edit((s) => { s.melody.high = Math.max(v, s.melody.low + 7); })} />
      </div>
      <p className="ar-note">They apply to the next melodies written.</p>
    </details>
  );
}

export function ArrangeSettings({ sectionId, lines, settings, edit }) {
  const v = settings.voicing;
  if (lines) {
    const custom = sectionId === "counter-custom";
    return (
      <details className="ar-settings">
        <summary>Line settings</summary>
        {custom ? (
          <div className="ar-row">
            {settings.counter.lines.map((l, i) => (
              <label key={i} className="ar-field"><span>Line {i + 1}</span>
                <span className="ar-row">
                  <select className="es-control" value={l.position}
                    onChange={(e) => edit((s) => { s.counter.lines[i].position = e.target.value; })}>
                    <option value="above">above the melody</option>
                    <option value="below">below the melody</option>
                  </select>
                  {settings.counter.lines.length > 1 && (
                    <button className="es-btn es-small" onClick={() => edit((s) => { s.counter.lines.splice(i, 1); })} aria-label={`Remove line ${i + 1}`}>Remove</button>
                  )}
                </span>
              </label>
            ))}
            {settings.counter.lines.length < 3 && (
              <button className="es-btn" onClick={() => edit((s) => { s.counter.lines.push({ position: "below" }); })}>Add a line</button>
            )}
          </div>
        ) : (
          <p className="ar-note">To choose how many lines and where each goes, pick “Lines you set up”.</p>
        )}
        <div className="ar-row">
          <label className="ar-field"><span>Search width</span>
            <select className="es-control" value={settings.counter.beam} onChange={(e) => edit((s) => { s.counter.beam = Number(e.target.value); })}>
              {[32, 64, 96, 160, 256].map((b) => <option key={b} value={b}>{b}{b === 96 ? " (default)" : b > 96 ? " (slower, more thorough)" : " (faster)"}</option>)}
            </select>
          </label>
        </div>
        <p className="ar-note">They apply to the next versions.</p>
      </details>
    );
  }

  const parts = SECTIONS[sectionId];
  const style = sectionStyle(parts);
  const ranges = settings.ranges[sectionId] ?? {};
  const out = new Set(settings.leaveOut[sectionId] ?? []);
  const techniques = TECHNIQUE_CHOICES[style];
  const kept = techniques.filter(([t]) => !v.exclude.includes(t)).length;
  return (
    <details className="ar-settings">
      <summary>Voicing settings</summary>
      <fieldset className="ar-fieldset">
        <legend>Voicings it may use</legend>
        <div className="ar-row">
          {techniques.map(([t, label]) => {
            const on = !v.exclude.includes(t);
            return (
              <label key={t} className="ar-check">
                <input type="checkbox" checked={on} disabled={on && kept <= 1}
                  onChange={(e) => edit((s) => {
                    s.voicing.exclude = e.target.checked ? s.voicing.exclude.filter((x) => x !== t) : [...s.voicing.exclude, t];
                  })} /> {label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="ar-row">
        <Slider label="Keep low notes apart (Hz)" value={v.minHz} min={10} max={80} step={5} onChange={(x) => edit((s) => { s.voicing.minHz = x; })} />
        <Slider label="Smooth lower parts" value={v.smooth} min={0} max={3} step={0.25} show={(x) => `×${x}`} onChange={(x) => edit((s) => { s.voicing.smooth = x; })} />
        <Slider label="Stay in comfortable ranges" value={v.comfort} min={0} max={3} step={0.25} show={(x) => `×${x}`} onChange={(x) => edit((s) => { s.voicing.comfort = x; })} />
        <Slider label="Avoid low crowding" value={v.spacing} min={0} max={3} step={0.25} show={(x) => `×${x}`} onChange={(x) => edit((s) => { s.voicing.spacing = x; })} />
      </div>
      <div className="ar-row">
        {style === "soli" && (
          <label className="ar-check"><input type="checkbox" checked={v.quartalDiatonic}
            onChange={(e) => edit((s) => { s.voicing.quartalDiatonic = e.target.checked; })} /> fourths may include augmented ones (diatonic)</label>
        )}
        <label className="ar-field"><span>Ring (upper notes on the bass's harmonics)</span>
          <select className="es-control" value={v.ring} onChange={(e) => edit((s) => { s.voicing.ring = e.target.value; })}>
            <option value="auto">barbershop only</option><option value="on">always</option><option value="off">never</option>
          </select>
        </label>
        <label className="ar-check"><input type="checkbox" checked={v.fitLead}
          onChange={(e) => edit((s) => { s.voicing.fitLead = e.target.checked; })} /> move the melody into the lead's range</label>
        <label className="ar-check"><input type="checkbox" checked={v.anticipation}
          onChange={(e) => edit((s) => { s.voicing.anticipation = e.target.checked; })} /> a note just before a chord change takes the new chord</label>
      </div>
      <fieldset className="ar-fieldset">
        <legend>The section: comfortable ranges{style === "soli" ? ", and who plays" : ""} (MIDI note numbers, sounding)</legend>
        <div className="ar-parts">
          {parts.map((p, i) => {
            const r = ranges[p.id] ?? p.comfortable;
            const isLead = p.lead || (i === 0 && !parts.some((q) => q.lead));
            const setRange = (k, x) => edit((s) => {
              const cur = [...(s.ranges[sectionId]?.[p.id] ?? p.comfortable)];
              cur[k] = x;
              s.ranges[sectionId] = { ...(s.ranges[sectionId] ?? {}), [p.id]: cur };
            });
            return (
              <div key={p.id} className="ar-row ar-part">
                <span className="ar-part-name">{p.name}{isLead ? " (melody)" : ""}</span>
                {style === "soli" && !isLead && (
                  <label className="ar-check"><input type="checkbox" checked={!out.has(p.id)}
                    disabled={!out.has(p.id) && parts.length - out.size <= 3}
                    onChange={(e) => edit((s) => {
                      const now = new Set(s.leaveOut[sectionId] ?? []);
                      if (e.target.checked) now.delete(p.id); else now.add(p.id);
                      s.leaveOut[sectionId] = [...now];
                    })} /> plays</label>
                )}
                <Pitch label="from" value={r[0]} min={p.range[0] - 12} max={p.range[1]} onChange={(x) => setRange(0, x)} />
                <Pitch label="to" value={r[1]} min={p.range[0]} max={p.range[1] + 12} onChange={(x) => setRange(1, x)} />
              </div>
            );
          })}
        </div>
        <button className="es-btn es-small" onClick={() => edit((s) => { delete s.ranges[sectionId]; delete s.leaveOut[sectionId]; })}>
          The section as it comes
        </button>
      </fieldset>
      <p className="ar-note">They apply to the next versions. The taste you've taught still counts; these weigh on top of it.</p>
    </details>
  );
}

/** Named setups: the settings plus the page's choices that shape a result. */
export function Setups({ setups, onSave, onUse, onDelete, versions, onVersions, onReset }) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState("");
  const [armed, setArmed] = useState(false);
  const chosen = setups.find((s) => s.name === picked);
  return (
    <div className="ar-row" role="group" aria-label="Setups">
      <label className="ar-field"><span>Setups</span>
        <select className="es-control" value={picked} onChange={(e) => { setPicked(e.target.value); setArmed(false); }}>
          <option value="">{setups.length ? "Choose one…" : "None saved yet"}</option>
          {setups.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
        </select>
      </label>
      <button className="es-btn" disabled={!chosen} onClick={() => chosen && onUse(chosen)}>Use</button>
      <button className={`es-btn${armed ? " ar-armed" : ""}`} disabled={!chosen}
        onClick={() => {
          if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 4000); return; }
          onDelete(picked); setPicked(""); setArmed(false);
        }}>{armed ? "Tap again to delete" : "Delete"}</button>
      <label className="ar-field"><span>Name</span>
        <input className="es-control" value={name} placeholder="e.g. Wide saxes, slow" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="es-btn" disabled={!name.trim()} onClick={() => { onSave(name.trim()); setPicked(name.trim()); setName(""); }}>
        {setups.some((s) => s.name === name.trim()) ? "Replace setup" : "Save setup"}
      </button>
      <label className="ar-field"><span>Versions each time</span>
        <select className="es-control" value={versions} onChange={(e) => onVersions(Number(e.target.value))}>
          {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}{n === DEFAULT_SETTINGS.versions ? " (default)" : ""}</option>)}
        </select>
      </label>
      <button className="es-btn" onClick={onReset}>Default settings</button>
    </div>
  );
}
