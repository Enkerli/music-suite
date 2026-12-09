/**
 * The settings the engines take, shown where they act: the melody's in step
 * 2, the section's or the lines' in step 3. And named setups, to keep a set
 * of them and come back to it.
 */
import React, { useState } from "react";
import { SECTIONS, sectionStyle, leadIndex, ROLES, ROLE_WORDS, ROLE_LIBRARY, ROLE_MODES, FEELS, SPICES, CHORD_COLOURS } from "@enkerli/arrange";
import { noteName } from "./Grid.jsx";
import { TECHNIQUE_CHOICES, FORM_CHOICES, RHYTHM_CHOICES, SWING_PRESETS, DEFAULT_SETTINGS } from "./settings.js";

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

/**
 * The shape controls, in step 3 (docs/ARRANGING_SPEC.md §2.5, §3.2). Each moves rules of the search, and the
 * numbers under each version say what came of it.
 */
export function ShapeControls({ settings, edit }) {
  const sh = settings.shape;
  const pc = (x) => `${Math.round(x * 100)}%`;
  const tension = (x) => (x === 0.5 ? "as it comes" : x < 0.5 ? `calmer (${pc(1 - 2 * x)})` : `tenser (${pc(2 * x - 1)})`);
  const amount = (x) => (x === 0 ? "off" : pc(x));
  return (
    <fieldset className="ar-shape">
      <legend>Shape</legend>
      <div className="ar-row">
        <Slider label="Tension" value={sh.tension} min={0} max={1} step={0.05} show={tension}
          onChange={(x) => edit((s) => { s.shape.tension = x; })} />
        <Slider label="Space (parts resting)" value={sh.space} min={0} max={1} step={0.05} show={amount}
          onChange={(x) => edit((s) => { s.shape.space = x; })} />
        <Slider label="Independence (against the melody's motion)" value={sh.independence} min={0} max={1} step={0.05} show={amount}
          onChange={(x) => edit((s) => { s.shape.independence = x; })} />
        <Slider label="Held notes" value={sh.holds} min={0} max={1} step={0.05} show={amount}
          onChange={(x) => edit((s) => { s.shape.holds = x; })} />
      </div>
      <p className="ar-note">
        Tension: calmer keeps the parts on chord notes (plain triads on offer), tenser looks for notes outside the chord.
        Space lets parts rest (the saxes; a quartet and a choir always sing in four). Independence makes the parts move
        against the melody or stay put; held notes keep a part on its note, tied. The versions are made again as you move one.
      </p>
    </fieldset>
  );
}

/**
 * The spices, in step 3 (docs/SPICES.md): colour voicings for a soli, each on or off. Several can be on;
 * the search picks among their voicings and the soli's own.
 */
export function SpiceControls({ settings, edit }) {
  const on = new Set(settings.spices ?? []);
  const toggle = (id) => edit((s) => {
    const next = new Set(s.spices ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    s.spices = SPICES.map((x) => x.id).filter((x) => next.has(x));
  });
  return (
    <fieldset className="ar-shape ar-spices">
      <legend>Spices</legend>
      <div className="ar-row">
        {SPICES.map((sp) => (
          <label key={sp.id} className="ar-field ar-check" title={sp.description}>
            <input type="checkbox" checked={on.has(sp.id)} onChange={() => toggle(sp.id)} /> {sp.name}
          </label>
        ))}
      </div>
      <p className="ar-note">
        Colour voicings over the tune's own chords, moved as blocks where the colour asks for it. Hover a spice for what
        it does. The versions are made again as you turn one on or off.
      </p>
    </fieldset>
  );
}

/**
 * The chord colours, in step 1 (packages/arrange/src/colours.ts): spices that choose chords. They apply on top
 * of the bars as typed; the line above shows the chords as heard, and this lists what changed.
 */
export function ChordColours({ settings, edit, edits, notes = [] }) {
  const on = new Set(settings.chordColours ?? []);
  const toggle = (id) => edit((s) => {
    const next = new Set(s.chordColours ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    s.chordColours = CHORD_COLOURS.map((x) => x.id).filter((x) => next.has(x));
  });
  const byId = Object.fromEntries(CHORD_COLOURS.map((c) => [c.id, c]));
  // Why a colour that is on changed nothing: none of what it looks for, or the melody kept its changes out.
  const why = (n) => n.leftOut
    ? `${byId[n.colour].name}: the melody's long notes wouldn't fit ${n.leftOut === 1 ? "its change" : `its ${n.leftOut} changes`}.`
    : `${byId[n.colour].name}: nothing to change; it looks for ${byId[n.colour].needs}.`;
  // The same change more than once is said once, with how many times.
  const grouped = [];
  for (const e of edits) {
    const g = grouped.find((x) => x.from === e.from && x.to === e.to && x.colour === e.colour);
    if (g) g.n++; else grouped.push({ ...e, n: 1 });
  }
  return (
    <fieldset className="ar-shape ar-colours">
      <legend>Chord colours</legend>
      <div className="ar-row">
        {CHORD_COLOURS.map((c) => (
          <label key={c.id} className="ar-field ar-check" title={c.description}>
            <input type="checkbox" checked={on.has(c.id)} onChange={() => toggle(c.id)} /> {c.name}
          </label>
        ))}
      </div>
      <p className="ar-note">
        {on.size === 0 && "Colours change the chords on top of the bars as typed; turn one off and the chords come back. Hover one for what it does."}
        {grouped.length > 0 && <>Changed: {grouped.map((e, i) => <span key={i}>{i ? "; " : ""}<span className="ar-mono">{e.from} → {e.to}</span>{e.n > 1 ? ` ×${e.n}` : ""} ({byId[e.colour].name.toLowerCase()})</span>)}.</>}
        {notes.map((n) => <span key={n.colour}> {why(n)}</span>)}
      </p>
    </fieldset>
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

export function MelodySettings({ settings, edit, inPlugin }) {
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
        <label className="ar-field"><span>Rhythm</span>
          <select className="es-control" value={m.rhythm} onChange={(e) => edit((s) => { s.melody.rhythm = e.target.value; })}>
            {Object.entries(RHYTHM_CHOICES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="ar-field"><span>{inPlugin ? "Recordings and converted takes snap to" : "Converted takes (SynthV) snap to"}</span>
          <select className="es-control" value={m.recordGrid} onChange={(e) => edit((s) => { s.melody.recordGrid = e.target.value; })}>
            <option value="eighths">eighths</option>
            <option value="sixteenths">sixteenths</option>
            <option value="triplets">sixteenths or triplet eighths</option>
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

/** Sets the performance to a feel (FEELS in perform.ts) and plays it. */
export function applyFeel(s, id) {
  const f = FEELS[id];
  if (!f) return;
  Object.assign(s.perform, { swing: f.swing, lilt: f.lilt, drift: f.drift, timing: f.timing, on: true });
}
const FEEL_WORDS = { turlutte: "turlutte" };
const feelIs = (p, id) => { const f = FEELS[id]; return !!f && p.swing === f.swing && p.lilt === f.lilt && p.drift === f.drift; };

/**
 * How what is written is played (docs/CONSORT_EXPRESSION.md): the A/B switch and the swing
 * presets in the open, everything else under "Expression settings". The written notes don't
 * change: downloads and scores stay as written.
 */
export function PlayedSwitch({ settings, edit }) {
  const p = settings.perform;
  return (
    <div className="ar-row ar-played" role="group" aria-label="How it's played">
      <div className="ar-seg" role="radiogroup" aria-label="Played or as written">
        <button className="es-btn es-small" role="radio" aria-checked={p.on} aria-pressed={p.on}
          onClick={() => edit((s) => { s.perform.on = true; })}>Played</button>
        <button className="es-btn es-small" role="radio" aria-checked={!p.on} aria-pressed={!p.on}
          onClick={() => edit((s) => { s.perform.on = false; })}>As written</button>
      </div>
      <span className="ar-field-label">Swing</span>
      <div className="ar-seg" role="radiogroup" aria-label="Swing">
        {SWING_PRESETS.map(([r, label]) => (
          <button key={r} className="es-btn es-small" role="radio" aria-checked={p.swing === r} aria-pressed={p.swing === r}
            disabled={!p.on} onClick={() => edit((s) => { s.perform.swing = r; })}>{label}</button>
        ))}
      </div>
      <span className="ar-field-label">Feel</span>
      <div className="ar-seg" role="group" aria-label="Feel">
        {Object.keys(FEELS).map((id) => (
          <button key={id} className="es-btn es-small" aria-pressed={feelIs(p, id)} disabled={!p.on}
            title="The singers' lilt: swing at about 1.38:1, moving from beat to beat; the tempo breathing a little; looser timing"
            onClick={() => edit((s) => { applyFeel(s, id); })}>{FEEL_WORDS[id] ?? id}</button>
        ))}
      </div>
      <button className="es-btn es-small" disabled={!p.on} title="The same settings, other microtiming and dynamics"
        onClick={() => edit((s) => { s.perform.take += 1; })}>Another take</button>
    </div>
  );
}

export function ExpressionSettings({ settings, edit, midi, inPlugin }) {
  const p = settings.perform, v = p.vibrato;
  const set = (fn) => edit((s) => { fn(s.perform); });
  const ms = (x) => `${Math.round(x * 1000)} ms`;
  return (
    <details className="ar-settings">
      <summary>Expression settings</summary>
      <div className="ar-row">
        <Slider label="Swing (long:short)" value={p.swing} min={1} max={3} step={0.05} show={(x) => x.toFixed(2)} onChange={(x) => set((q) => { q.swing = x; })} />
        <Slider label="Lilt (swing moving beat to beat)" value={p.lilt} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.lilt = x; })} />
        <Slider label="Tempo drift" value={p.drift} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.drift = x; })} />
        <Slider label="Strong-beat accents" value={p.accents} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.accents = x; })} />
        <Slider label="Jazz accents (top notes, syncopations)" value={p.jazzAccents} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.jazzAccents = x; })} />
        <Slider label="Blend (melody forward)" value={p.blend} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.blend = x; })} />
      </div>
      <div className="ar-row">
        <Slider label="Humanize: timing" value={p.timing} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.timing = x; })} />
        <Slider label="Humanize: dynamics" value={p.dynamics} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.dynamics = x; })} />
        <Slider label="Scoops" value={p.scoop} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.scoop = x; })} />
        <Slider label="Tremolo" value={p.tremolo} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.tremolo = x; })} />
      </div>
      <div className="ar-row">
        <Slider label="Vibrato depth" value={v.depth} min={0} max={60} step={1} show={(x) => `±${x} cents`} onChange={(x) => set((q) => { q.vibrato.depth = x; })} />
        <Slider label="Vibrato rate" value={v.rate} min={2} max={9} step={0.1} show={(x) => `${x.toFixed(1)} Hz`} onChange={(x) => set((q) => { q.vibrato.rate = x; })} />
        <Slider label="Vibrato starts after" value={v.delay} min={0} max={1.5} step={0.02} show={ms} onChange={(x) => set((q) => { q.vibrato.delay = x; })} />
        <Slider label="Vibrato grows over" value={v.grow} min={0.05} max={2} step={0.05} show={ms} onChange={(x) => set((q) => { q.vibrato.grow = x; })} />
        <Slider label="Vibrato rate drift" value={v.drift} min={0} max={1} step={0.05} show={pct} onChange={(x) => set((q) => { q.vibrato.drift = x; })} />
      </div>
      {midi && (
        <div className="ar-row">
          <label className="ar-field"><span>MIDI out</span>
            <select className="es-control" value={p.output} onChange={(e) => set((q) => { q.output = e.target.value; })}>
              <option value="section">a channel per part (section)</option>
              <option value="mpe">a channel per note (MPE, channels 2-15)</option>
            </select>
          </label>
          <label className="ar-field ar-narrow"><span>Bend range</span>
            <input className="es-control es-num" type="number" min="0" max="96" value={p.bendRange || (p.output === "mpe" ? 48 : 2)}
              onChange={(e) => { const x = Number(e.target.value); if (Number.isFinite(x)) set((q) => { q.bendRange = Math.max(1, Math.min(96, Math.round(x))); }); }} />
          </label>
        </div>
      )}
      <p className="ar-note">
        Heard in the previews{midi ? `, and sent as MIDI ${inPlugin ? "to the host (or the Standalone's MIDI output)" : "to the chosen output"}: pitch bend (vibrato, scoops), CC74 and channel pressure on each part's channel, or on each note's in MPE` : ""}.
        The written notes don't change: MIDI files and scores stay as written. {" "}
        <button className="es-btn es-small" onClick={() => edit((s) => { s.perform = { ...structuredClone(DEFAULT_SETTINGS.perform), on: s.perform.on, output: s.perform.output, take: s.perform.take }; })}>Back to the defaults</button>
      </p>
    </details>
  );
}

/**
 * Roles: what each part does with the notes it was voiced (the lead keeps the melody).
 * They change the versions as they are, at once: no new versions needed.
 */
/** The modes on the tonic a diatonic role may move in, beside the key's own major or minor. */
const SCALE_MODES = ROLE_MODES.filter((m) => m !== "major" && m !== "minor");

export function RoleSettings({ sectionId, parts, settings, edit, tonic, mode }) {
  if (!parts?.length) return null;
  const roles = settings.roles[sectionId] ?? {};
  const li = leadIndex(parts);
  return (
    <div className="ar-row ar-roles" role="group" aria-label="Roles">
      <span className="ar-note">Roles</span>
      {parts.map((p, i) => (
        <label key={p.id} className="ar-field"><span>{p.name}</span>
          {i === li ? <span className="ar-note">melody</span> : (
            <select className="es-control" value={roles[p.id] ?? "voiced"}
              title={ROLE_LIBRARY.find((r) => r.id === (roles[p.id] ?? "voiced"))?.about}
              onChange={(e) => edit((s) => {
                const r = { ...(s.roles[sectionId] ?? {}) };
                if (e.target.value === "voiced") delete r[p.id]; else r[p.id] = e.target.value;
                if (Object.keys(r).length) s.roles[sectionId] = r; else delete s.roles[sectionId];
                // A role that names a feel brings it: the turlutte roles, the singers' lilt and swing.
                const feel = ROLE_LIBRARY.find((x) => x.id === e.target.value)?.feel;
                if (feel) applyFeel(s, feel);
              })}>
              {ROLES.map((r) => <option key={r} value={r} title={ROLE_LIBRARY.find((x) => x.id === r)?.about}>{ROLE_WORDS[r]}</option>)}
            </select>
          )}
        </label>
      ))}
      <label className="ar-field" title="The scale the diatonic roles (tamdilam thirds, walking) move in: the key's major or minor, or a mode on its tonic, for a modal tune (A mixolydian takes G, not G#)">
        <span>Scale</span>
        <select className="es-control" value={settings.roleScale} onChange={(e) => edit((s) => { s.roleScale = e.target.value; })}>
          <option value="key">the key's ({tonic ? `${tonic} ` : ""}{mode ?? "major"})</option>
          {SCALE_MODES.map((m) => <option key={m} value={m}>{tonic ? `${tonic} ` : ""}{m}</option>)}
        </select>
      </label>
    </div>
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
