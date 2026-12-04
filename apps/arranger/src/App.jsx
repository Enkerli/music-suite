/**
 * Arranger: chords, then a melody, then a sax soli, a barbershop quartet or
 * counterlines (docs/ARRANGE.md §15-17). One voicing taste serves both
 * sections: their techniques have separate weights, and the shared ones
 * (motion, crowding) mean the same thing in either. Counterpoint has a
 * taste of its own: its features are about lines, not chords.
 *
 * Each step offers versions. Picking one teaches a taste (melody, voicing),
 * kept on this device and exportable as the same JSON files `msuite melody`
 * and `msuite arrange` read with --model. Nothing leaves the page.
 *
 * Personas served (docs/personas.md): the theory explorer (each voicing
 * says why), the producer (MIDI out, a track per horn), the systematic maker
 * (taste files, the same engine as the CLI), the curious newcomer (a whole
 * chain from one button).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createGlobalCluster } from "@enkerli/ui/global-cluster";
import table from "@enkerli/proggen/data/transitions.json";
import { generateLabels, realizeLabel } from "@enkerli/proggen";
import { createSMF, readSmfNotes } from "@enkerli/midi";
import {
  framesFromLeadsheet, arrangeVersions, learnFromChoice, arrangementSmf, defaultWeights, monophonic, lineAndChords,
  createPreferenceModel, parsePreferenceModel, serializePreferenceModel, effectiveWeights, SECTIONS,
  counterVersions, learnCounterChoice, counterpointSmf, defaultCounterWeights,
} from "@enkerli/arrange";
import { melodyVersions, learnMelodyChoice, learnFromExample, defaultMelodyWeights } from "@enkerli/melody";
import Grid, { Legend, noteName } from "./Grid.jsx";
import { play, padNotes } from "./audio.js";

const TPB = 480;
const TONICS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const ASCII_TONIC = (t) => t.replace("♭", "b");
const STORE = { melody: "arranger.melody-taste", arrange: "arranger.arrange-taste", counter: "arranger.counter-taste" };
// What step 3 can do with the melody: voice it for a section, or write lines against it.
const TEXTURES = {
  "sax-soli": { label: "Five saxes", file: "soli.mid", names: SECTIONS["sax-soli"].map((p) => p.name),
    note: "The melody on top, in the first alto." },
  barbershop: { label: "Barbershop quartet", file: "quartet.mid", names: SECTIONS.barbershop.map((p) => p.name),
    note: "The melody in the lead, under the tenor; the baritone fills in above or below it, the bass on roots and fifths." },
  satb: { label: "Choir (SATB)", file: "choir.mid", names: SECTIONS.satb.map((p) => p.name),
    note: "The melody in the soprano; chorale voice leading: complete chords, leading tones up, sevenths down, no parallel fifths or octaves, voices held under passing notes." },
  "counter-below": { label: "A countermelody below", file: "duo.mid", lines: [{ position: "below" }], names: ["Melody", "Counterline"],
    note: "A second line under the melody with its own rhythm: it tends to move while the melody holds." },
  "counter-above": { label: "A descant above", file: "duo.mid", lines: [{ position: "above" }], names: ["Melody", "Counterline"],
    note: "A second line over the melody, with its own rhythm." },
  "counter-two": { label: "Two countermelodies", file: "trio.mid", lines: [{ position: "above" }, { position: "below" }],
    names: ["Melody", "Counterline 1", "Counterline 2"],
    note: "A descant and a lower line, each written against the melody and the other." },
};

// Taste models live in localStorage: a per-device convenience, exportable as files.
function loadModel(kind) {
  try {
    const raw = localStorage.getItem(STORE[kind]);
    if (raw) return parsePreferenceModel(raw, kind);
  } catch { /* storage blocked or a bad file: start fresh */ }
  return createPreferenceModel(kind);
}
function saveModel(kind, m) {
  try { localStorage.setItem(STORE[kind], serializePreferenceModel(m)); } catch { /* storage blocked: the taste lasts this visit */ }
}
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Cluster({ densityTarget }) {
  const host = useRef(null);
  useEffect(() => {
    const c = createGlobalCluster(host.current, { midi: null, densityTarget: densityTarget.current, library: null });
    return () => c.destroy();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mounts once
  return <div ref={host} />;
}

export default function App() {
  const appRef = useRef(null);
  const [tonic, setTonic] = useState("C");
  const [mode, setMode] = useState("major");
  const [chords, setChords] = useState("Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj7");
  const [bpm, setBpm] = useState(132);
  const [sectionId, setSectionId] = useState("sax-soli");
  const [busy, setBusy] = useState(false);
  const [counterModel, setCounterModel] = useState(() => loadModel("counter"));
  const [withPad, setWithPad] = useState(true);
  const [progSeed, setProgSeed] = useState(1);
  const [seed, setSeed] = useState(1);
  const [melodyModel, setMelodyModel] = useState(() => loadModel("melody"));
  const [arrangeModel, setArrangeModel] = useState(() => loadModel("arrange"));
  const [mVersions, setMVersions] = useState([]);
  const [mPick, setMPick] = useState(null);
  const [mLearned, setMLearned] = useState(false);
  const [aVersions, setAVersions] = useState([]);
  const [aPick, setAPick] = useState(null);
  const [aLearned, setALearned] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [note, setNote] = useState(null);
  const [message, setMessage] = useState("");
  const [armedReset, setArmedReset] = useState(false);
  const player = useRef(null);

  const parsed = useMemo(() => {
    try { return { frames: framesFromLeadsheet(chords, { ticksPerBeat: TPB, tonic: ASCII_TONIC(tonic), mode }) }; }
    catch (e) { return { error: String(e.message ?? e) }; }
  }, [chords, tonic, mode]);
  const frames = parsed.frames ?? [];

  const melody = mPick !== null ? mVersions[mPick]?.melody.notes : null;
  const arrangement = aPick !== null ? aVersions[aPick]?.result : null;

  const stop = () => { player.current?.stop(); player.current = null; setPlaying(null); };
  const start = (id, notes) => {
    stop();
    const h = play([...notes, ...(withPad ? padNotes(frames) : [])], { bpm, ticksPerBeat: TPB });
    player.current = h;
    setPlaying(id);
    h.done.then(() => { if (player.current === h) { player.current = null; setPlaying(null); } });
  };
  const toggle = (id, notes) => (playing === id ? stop() : start(id, notes));

  function newProgression() {
    const s = progSeed + 1;
    setProgSeed(s);
    const labels = generateLabels(table[mode], mode, { length: 8, seed: s, method: "markov-cadence", variety: "faithful" });
    const key = { tonic: ASCII_TONIC(tonic), mode };
    const symbols = labels.map((l) => realizeLabel(l, key)?.symbol ?? l);
    // Prefer chord symbols; fall back to the Roman labels if the symbols don't parse.
    let text = symbols.join(" | ");
    try { framesFromLeadsheet(text, { tonic: key.tonic, mode }); } catch { text = labels.join(" | "); }
    setChords(text);
    setMVersions([]); setMPick(null); setAVersions([]); setAPick(null);
  }

  function writeMelodies() {
    if (!frames.length) return;
    const s = seed + 1;
    setSeed(s);
    const vs = melodyVersions(frames, { count: 3, seed: s, ticksPerBeat: TPB, weights: effectiveWeights(melodyModel, defaultMelodyWeights()) });
    setMVersions(vs); setMPick(null); setMLearned(false); setAVersions([]); setAPick(null);
    setMessage("");
  }

  const texture = TEXTURES[sectionId];
  function voice(notes, s = seed, id = sectionId, eighths = busy) {
    const tx = TEXTURES[id];
    const vs = tx.lines
      ? counterVersions(notes, frames, {
        count: 3, seed: s, ticksPerBeat: TPB, lines: tx.lines, grid: eighths ? 0.5 : 1,
        weights: effectiveWeights(counterModel, defaultCounterWeights()),
      })
      : arrangeVersions(notes, frames, {
        count: 3, seed: s, ticksPerBeat: TPB, section: SECTIONS[id], weights: effectiveWeights(arrangeModel, defaultWeights()),
      });
    setAVersions(vs); setAPick(null); setALearned(false); setNote(null);
  }

  function pickMelody(i) {
    if (!mLearned && mVersions.length > 1) {
      const m = learnMelodyChoice(melodyModel, mVersions, i);
      setMelodyModel(m); saveModel("melody", m); setMLearned(true);
    }
    setMPick(i);
    voice(mVersions[i].melody.notes);
  }

  function pickArrangement(i) {
    if (!aLearned && aVersions.length > 1) {
      if (texture.lines) {
        const m = learnCounterChoice(counterModel, aVersions, i);
        setCounterModel(m); saveModel("counter", m);
      } else {
        const m = learnFromChoice(arrangeModel, aVersions, i);
        setArrangeModel(m); saveModel("arrange", m);
      }
      setALearned(true);
    }
    setAPick(i);
  }

  async function bringLine(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = monophonic(smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) })));
    if (!notes.length) { setMessage(`${file.name} has no notes.`); return; }
    setMVersions([{ index: 0, lean: `your line (${file.name})`, melody: { notes, form: "yours", roles: [], features: {}, cost: 0 } }]);
    setMPick(0); setMLearned(true);
    voice(notes);
    setMessage(`Using the top line of ${file.name}.`);
  }

  async function learnFromTune(file) {
    const smf = readSmfNotes(new Uint8Array(await file.arrayBuffer()));
    const k = TPB / smf.ticksPerBeat;
    const notes = smf.notes.map((n) => ({ pitch: n.pitch, startTick: Math.round(n.startTick * k), durationTicks: Math.round(n.durationTicks * k) }));
    const { line, frames: found } = lineAndChords(notes, { ticksPerBeat: TPB });
    if (!found) { setMessage(`${file.name}: no chords under the tune to detect, so nothing learned. A file with its accompaniment works best.`); return; }
    const m = learnFromExample(melodyModel, line, found, { ticksPerBeat: TPB });
    setMelodyModel(m); saveModel("melody", m);
    setMessage(`Learned from ${file.name}: ${line.length} notes over ${found.length} chords. Only its features are kept.`);
  }

  async function importTaste(kind, file) {
    try {
      const m = parsePreferenceModel(await file.text(), kind);
      if (kind === "melody") setMelodyModel(m); else if (kind === "counter") setCounterModel(m); else setArrangeModel(m);
      saveModel(kind, m);
      setMessage(`Loaded the ${kind} taste from ${file.name} (${m.choices} choices).`);
    } catch (e) { setMessage(`${file.name}: ${e.message}`); }
  }

  function resetTastes() {
    if (!armedReset) { setArmedReset(true); setTimeout(() => setArmedReset(false), 4000); return; }
    const m = createPreferenceModel("melody"), a = createPreferenceModel("arrange"), c = createPreferenceModel("counter");
    setMelodyModel(m); setArrangeModel(a); setCounterModel(c);
    saveModel("melody", m); saveModel("arrange", a); saveModel("counter", c);
    setArmedReset(false);
    setMessage("All three tastes are back to their defaults.");
  }

  const trace = arrangement?.trace.notes ?? [];
  const current = note !== null ? trace.find((t) => t.tick === note) : null;
  const melodyAsPart = (notes) => [{ name: "Melody", notes }];
  const partsOf = (r) => r.parts.map((p) => ({ name: p.part.name, notes: p.notes }));
  const allNotes = (r) => r.parts.flatMap((p, i) => p.notes.map((n) => ({ ...n, pan: (i - (r.parts.length - 1) / 2) * 0.3 })));

  return (
    <div className="es-app ar-app" ref={appRef}>
      <header className="ar-head">
        <div>
          <p className="es-eyebrow">Music suite</p>
          <h2 className="ar-title">Arranger</h2>
          <p className="ar-sub">Chords, then a melody, then saxes, a barbershop quartet, a choir, or lines against it. Pick the version you like at each step: the picks teach it your taste.</p>
        </div>
        <Cluster densityTarget={appRef} />
      </header>

      <section className="es-panel ar-step" aria-labelledby="s1">
        <h3 id="s1" className="es-eyebrow">1 · Chords</h3>
        <div className="ar-row">
          <label className="ar-field ar-grow">
            <span>Bars</span>
            <input className="es-control ar-mono" value={chords} onChange={(e) => { setChords(e.target.value); setMVersions([]); setMPick(null); setAVersions([]); setAPick(null); }} />
          </label>
          <label className="ar-field">
            <span>Key</span>
            <select className="es-control" value={tonic} onChange={(e) => setTonic(e.target.value)}>
              {TONICS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="ar-field">
            <span>Mode</span>
            <select className="es-control" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="major">major</option><option value="minor">minor</option>
            </select>
          </label>
          <button className="es-btn" onClick={newProgression}>New progression</button>
        </div>
        {parsed.error && <p className="ar-error" role="alert">{parsed.error}</p>}
        {!parsed.error && <p className="ar-note ar-mono">{frames.map((f) => f.chord.symbol).join("  ·  ")}</p>}
      </section>

      <section className="es-panel ar-step" aria-labelledby="s2">
        <h3 id="s2" className="es-eyebrow">2 · Melody</h3>
        <div className="ar-row">
          <button className="es-btn es-primary" onClick={writeMelodies} disabled={!frames.length}>
            {mVersions.length ? "Three more" : "Write three melodies"}
          </button>
          <label className="es-btn ar-file">Bring your own line (MIDI)
            <input type="file" accept=".mid,.midi,audio/midi" onChange={(e) => e.target.files?.[0] && bringLine(e.target.files[0])} />
          </label>
          <label className="ar-check"><input type="checkbox" checked={withPad} onChange={(e) => setWithPad(e.target.checked)} /> chords under it</label>
          <label className="ar-field ar-narrow"><span>Tempo</span>
            <input className="es-control es-num" type="number" min="40" max="260" value={bpm} onChange={(e) => setBpm(Number(e.target.value) || 120)} />
          </label>
        </div>
        <ol className="ar-versions">
          {mVersions.map((v, i) => (
            <li key={i} className={`ar-version${mPick === i ? " ar-picked" : ""}`}>
              <div className="ar-version-head">
                <span className="es-num">{String.fromCharCode(65 + i)}</span>
                <span className="ar-note">{v.melody.form !== "yours" ? `${v.melody.form} · ${v.melody.notes.length} notes` : v.lean}</span>
                <button className="es-btn es-small" onClick={() => toggle(`m${i}`, v.melody.notes)} aria-pressed={playing === `m${i}`}>
                  {playing === `m${i}` ? "Stop" : "Play"}
                </button>
                <button className="es-btn es-small" onClick={() => pickMelody(i)} disabled={mPick === i}>
                  {mPick === i ? "Chosen" : "This one"}
                </button>
              </div>
              <Grid parts={melodyAsPart(v.melody.notes)} frames={frames} height={110}
                label={`Melody ${String.fromCharCode(65 + i)}: ${v.melody.notes.map((n) => noteName(n.pitch)).join(" ")}`} />
            </li>
          ))}
        </ol>
      </section>

      <section className="es-panel ar-step" aria-labelledby="s3">
        <h3 id="s3" className="es-eyebrow">3 · Arrange</h3>
        <div className="ar-row">
          <label className="ar-field">
            <span>With the melody</span>
            <select className="es-control" value={sectionId}
              onChange={(e) => { const id = e.target.value; setSectionId(id); if (melody) voice(melody, seed, id); }}>
              <optgroup label="Voice it for a section">
                {["sax-soli", "barbershop", "satb"].map((id) => <option key={id} value={id}>{TEXTURES[id].label}</option>)}
              </optgroup>
              <optgroup label="Write lines against it">
                {["counter-below", "counter-above", "counter-two"].map((id) => <option key={id} value={id}>{TEXTURES[id].label}</option>)}
              </optgroup>
            </select>
          </label>
          {texture.lines && (
            <label className="ar-check"><input type="checkbox" checked={busy}
              onChange={(e) => { setBusy(e.target.checked); if (melody) voice(melody, seed, sectionId, e.target.checked); }} /> busier (eighths)</label>
          )}
          {melody && <button className="es-btn" onClick={() => { const s = seed + 1; setSeed(s); voice(melody, s); }}>Three more versions</button>}
          <Legend names={texture.names} />
        </div>
        <p className="ar-note">{texture.note}</p>
        {!melody && <p className="ar-note">Choose a melody first.</p>}
        {melody && aVersions[0]?.result.trace.header.options.leadShift
          ? <p className="ar-note">The melody moved {Math.abs(aVersions[0].result.trace.header.options.leadShift) / 12} octave{Math.abs(aVersions[0].result.trace.header.options.leadShift) === 12 ? "" : "s"} {aVersions[0].result.trace.header.options.leadShift < 0 ? "down" : "up"} to sit in the lead's range.</p>
          : null}
        {melody && (
          <>
            <ol className="ar-versions">
              {aVersions.map((v, i) => (
                <li key={i} className={`ar-version${aPick === i ? " ar-picked" : ""}`}>
                  <div className="ar-version-head">
                    <span className="es-num">{i + 1}</span>
                    <span className="ar-note">{Object.entries(v.result.trace.summary.techniques).map(([k, n]) => `${k} ${n}`).join(", ")}</span>
                    <button className="es-btn es-small" onClick={() => toggle(`a${i}`, allNotes(v.result))} aria-pressed={playing === `a${i}`}>
                      {playing === `a${i}` ? "Stop" : "Play"}
                    </button>
                    <button className="es-btn es-small" onClick={() => pickArrangement(i)} disabled={aPick === i}>
                      {aPick === i ? "Chosen" : "This one"}
                    </button>
                  </div>
                  <Grid parts={partsOf(v.result)} frames={frames} height={200} label={`Voicing ${i + 1}`}
                    highlight={aPick === i ? note : null} onPick={aPick === i ? setNote : undefined} />
                </li>
              ))}
            </ol>
            {arrangement && (
              <details className="ar-why" open>
                <summary>{texture.lines ? "Why each note of the lines is where it is" : "Why each chord sounds the way it does"}</summary>
                <p className="ar-note">Click a note in the chosen version to jump to it.</p>
                <ol className="ar-trace">
                  {trace.map((t) => (
                    <li key={t.index} className={current === t ? "ar-current" : ""} onClick={() => setNote(t.tick)}>
                      <span className="ar-mono">{t.chord} · {t.lead >= 0 ? noteName(t.lead) : "rest"}</span>
                      <strong>{t.technique}</strong>
                      <span className="ar-mono">{t.notes.map((n) => (n === null ? "rest" : noteName(n))).join(" ")}</span>
                      <span>{t.why}{t.runnerUp ? `; chosen over ${t.runnerUp.technique} because it ${t.runnerUp.decidedBy}` : ""}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
      </section>

      <section className="es-panel ar-step" aria-labelledby="s4">
        <h3 id="s4" className="es-eyebrow">4 · Take it with you</h3>
        <div className="ar-row">
          <button className="es-btn" disabled={!melody}
            onClick={() => download("line.mid", createSMF(melody, { ticksPerBeat: TPB, bpm, trackName: "Melody", markers: frames.map((f) => ({ tick: f.start, text: f.chord.symbol })) }), "audio/midi")}>
            Melody (MIDI)
          </button>
          <button className="es-btn" disabled={!arrangement}
            onClick={() => download(texture.file, (texture.lines ? counterpointSmf : arrangementSmf)(arrangement, frames, { ticksPerBeat: TPB, bpm }), "audio/midi")}>
            {texture.lines ? "Lines" : "Section"} (MIDI, a track per part)
          </button>
        </div>
        <h4 className="es-eyebrow">Your taste</h4>
        <p className="ar-note">
          Melody: {melodyModel.choices} lesson{melodyModel.choices === 1 ? "" : "s"} · Voicing: {arrangeModel.choices} lesson{arrangeModel.choices === 1 ? "" : "s"}
          {" "}· Counterpoint: {counterModel.choices} lesson{counterModel.choices === 1 ? "" : "s"}.
          Kept on this device. The files work with <code>msuite melody</code>, <code>msuite arrange</code> and <code>msuite counter</code> (<code>--model</code>).
        </p>
        <div className="ar-row">
          <button className="es-btn" onClick={() => download("melody-taste.json", serializePreferenceModel(melodyModel), "application/json")}>Export melody taste</button>
          <button className="es-btn" onClick={() => download("arrange-taste.json", serializePreferenceModel(arrangeModel), "application/json")}>Export voicing taste</button>
          <button className="es-btn" onClick={() => download("counter-taste.json", serializePreferenceModel(counterModel), "application/json")}>Export counterpoint taste</button>
          <label className="es-btn ar-file">Import a taste
            <input type="file" accept=".json,application/json" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const k = JSON.parse(await f.text()).kind;
              const kind = k === "arrange" || k === "counter" ? k : "melody";
              importTaste(kind, f);
            }} />
          </label>
          <label className="es-btn ar-file">Learn from a tune (MIDI with its chords)
            <input type="file" accept=".mid,.midi,audio/midi" onChange={(e) => e.target.files?.[0] && learnFromTune(e.target.files[0])} />
          </label>
          <button className={`es-btn${armedReset ? " ar-armed" : ""}`} onClick={resetTastes}>
            {armedReset ? "Tap again to reset all three tastes" : "Reset tastes"}
          </button>
        </div>
        {message && <p className="ar-note" role="status">{message}</p>}
      </section>
    </div>
  );
}
