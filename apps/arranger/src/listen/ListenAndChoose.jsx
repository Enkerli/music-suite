/**
 * Listen and choose: the first minute of Consort's redesign, Option A (docs/CONSORT_LISTEN_AND_CHOOSE.md).
 *
 * The page, top to bottom:
 *   1. Your tune: which tune, changed in one tap (or paste your own ABC with chord symbols).
 *   2. Yours so far: the arrangement as your ear has it, one big Play, and the path of your picks
 *      (each pick can be heard again, and gone back to).
 *   3. The pair: two versions that differ in ONE way. Play each, keep the one you prefer, or say neither,
 *      either, or ask for something different.
 *   4. Your ear: what you've chosen so far, in plain words, each with its name in the full workbench.
 *   5. Keep this one: the result, the workbench settings it stands for, and the way into the workbench.
 *
 * All the music comes from Consort's own engine (ear.js → @enkerli/arrange). This page keeps its own ear and
 * changes nothing in the workbench's tastes or settings.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  TUNES, readTune, NEUTRAL_EAR, ENSEMBLES, arrangeFor, notesOf, pairFor, nextPair, choose, forget,
  earLines, pickWords, settingsOf,
} from "./ear.js";
import { createPlayer } from "./player.js";

/**
 * Where "Open the full workbench" goes: the page's own <meta name="consort:workbench">, so a copy hosted
 * elsewhere can point it at its own workbench page. Beside the workbench, that's ./index.html.
 */
const workbenchHref = () => document.querySelector('meta[name="consort:workbench"]')?.content || "./index.html";

/** A cache key for an ear's arrangement: only what changes the music. */
const keyOf = (ear, variant = 0) =>
  [ear.section, ear.tension, ear.independence, ear.space, ear.holds, ear.smooth, variant].join("|");

export default function ListenAndChoose() {
  // ── The tune ──
  const [tuneId, setTuneId] = useState(TUNES[0].id);
  const [tune, setTune] = useState(() => readTune(TUNES[0].text, TUNES[0].title));
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState("");

  // ── The ear, the question on screen, and the path of picks ──
  const [ear, setEar] = useState(NEUTRAL_EAR);
  const [pair, setPair] = useState(null);
  const [quiet, setQuiet] = useState([]); // questions this tune gives no room to (both sides sound alike)
  const [path, setPath] = useState([]); // [{ ear, words }] in the order chosen
  const [pathSel, setPathSel] = useState(null);
  const [note, setNote] = useState("Press Play to hear your tune arranged. Then pick between two versions.");
  const [kept, setKept] = useState(false);

  // ── Sound ──
  const [playing, setPlaying] = useState(null);
  const player = useMemo(() => createPlayer(setPlaying), []);
  useEffect(() => () => player.stop(), [player]);

  // Arrangements are quick (tens of milliseconds) but are asked for often: keep each one once made.
  const cache = useRef(new Map());
  const arrangement = (e, variant = 0) => {
    const k = `${tune.title}|${keyOf(e, variant)}`;
    if (!cache.current.has(k)) cache.current.set(k, arrangeFor(tune, e, variant));
    return cache.current.get(k);
  };
  const yours = useMemo(() => arrangement(ear), [tune, ear]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new tune: the ear stays (it's about your taste, not the tune), the question starts over.
  useEffect(() => {
    const { pair: p, quiet: q } = nextPair(tune, ear, null, []);
    setPair(p); setQuiet(q);
  }, [tune]); // eslint-disable-line react-hooks/exhaustive-deps

  function hear(id, result) {
    if (playing === id) { player.stop(); return; }
    if (!player.start(id, notesOf(result), tune.bpm)) setNote("This browser can't make sound here. Try another browser, or turn the sound on.");
  }

  // ── Choosing ──
  /** Keep side i of the pair: the ear moves, the pick joins the path, and the next question comes. */
  function pick(i) {
    player.stop();
    const next = choose(ear, pair, i);
    const words = pair.dim === "section" ? ENSEMBLES[pair.options[i].value].name : pair.options[i].headline.split(":")[0];
    setEar(next);
    setPath((p) => [...p, { ear: next, words }]);
    setPathSel(null);
    setNote(`${pickWords(pair, i)} Yours so far has changed: press Play to hear it.`);
    // A new ensemble opens questions that sounded alike before (a sax section has room for tension, say).
    const q = pair.dim === "section" ? [] : quiet;
    const { pair: p, quiet: nq } = nextPair(tune, next, pair.dim, q);
    setPair(p); setQuiet(nq);
  }

  /** Neither: two other versions of the same question (another technique, or another ensemble). */
  function neither() {
    player.stop();
    setPair(pairFor(tune, ear, pair.dim, pair.variant + 1));
    setNote("Here are two others, still differing in the same one way.");
  }

  /** Either is fine: this question doesn't matter to you now, so move on without noting anything. */
  function either() {
    player.stop();
    const q = [...quiet, pair.dim];
    const { pair: p, quiet: nq } = nextPair(tune, ear, pair.dim, q);
    setPair(p); setQuiet(nq);
    setNote("Skipped. Nothing noted, so your ear stays as it was.");
  }

  /** Something different: a wild card, the tune in another ensemble against the one you have. */
  function different() {
    player.stop();
    setPair(pairFor(tune, ear, "section", Math.floor(Math.random() * 2)));
    setNote("A wild card: the same tune for another ensemble.");
  }

  /** Forget one line of your ear: it goes back to neutral, and its question can come again. */
  function forgetDim(id) {
    player.stop();
    const next = forget(ear, id);
    setEar(next);
    const { pair: p, quiet: q } = nextPair(tune, next, null, []);
    setPair(p); setQuiet(q);
    setNote("Forgotten. Yours so far is back to how it was without that choice.");
  }

  /** Go back to an earlier pick: your ear as it was then, kept on the path as a new step. */
  function goBack(k) {
    player.stop();
    const then = path[k];
    setEar(then.ear);
    setPath((p) => [...p, { ear: then.ear, words: `Back to ${k + 1}` }]);
    setPathSel(null);
    const { pair: p, quiet: q } = nextPair(tune, then.ear, null, []);
    setPair(p); setQuiet(q);
    setNote(`Back to pick ${k + 1}. Your ear is as it was then; nothing after it is lost from the path.`);
  }

  // ── The tune ──
  function chooseTune(t) {
    player.stop();
    setTuneId(t.id); setTune(readTune(t.text, t.title)); setPasting(false);
    setNote(`${t.title}, arranged for your ear so far. Press Play.`);
  }
  function usePasted() {
    try {
      const t = readTune(pasteText);
      player.stop();
      setTuneId("pasted"); setTune(t); setPasting(false);
      setNote(`${t.title}, arranged for your ear so far. Press Play.`);
    } catch (e) {
      setNote(`I couldn't use that tune: ${e.message ?? e}.`);
    }
  }

  // ── Keys: 1 and 2 play the pair, Y plays yours, Space stops ──
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("textarea, input")) return;
      if (e.key === "1" && pair) hear("v1", pair.options[0].result);
      else if (e.key === "2" && pair) hear("v2", pair.options[1].result);
      else if (e.key.toLowerCase() === "y") hear("yours", yours);
      else if (e.key === " " && playing) { e.preventDefault(); player.stop(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const lines = earLines(ear);
  const ensemble = ENSEMBLES[ear.section].name.toLowerCase();

  return (
    <main className="lc-app">
      <header className="lc-head">
        <h1 className="lc-title">Consort</h1>
        <p className="lc-sub">Bring a tune. Choose what you like by ear. Consort learns what you like.</p>
        <p className="lc-proto">Prototype of the first minute. It keeps its own ear and changes nothing in the full workbench.</p>
      </header>

      {/* 1. Your tune */}
      <section className="lc-tune" aria-labelledby="lc-tune-h">
        <h2 id="lc-tune-h" className="lc-h">Your tune: {tune.title}</h2>
        <div className="lc-chips" role="group" aria-label="Choose a tune">
          {TUNES.map((t) => (
            <button key={t.id} type="button" className="es-btn es-small" aria-pressed={tuneId === t.id} onClick={() => chooseTune(t)}>{t.title}</button>
          ))}
          <button type="button" className="es-btn es-small" aria-pressed={pasting || tuneId === "pasted"} onClick={() => setPasting((v) => !v)}>Paste your own</button>
        </div>
        {pasting && (
          <div className="lc-paste">
            <label htmlFor="lc-abc" className="lc-note">An ABC tune with chord symbols, like "G" above the notes.</label>
            <textarea id="lc-abc" rows={6} value={pasteText} onChange={(e) => setPasteText(e.target.value)} spellCheck={false} />
            <button type="button" className="es-btn es-primary" disabled={!pasteText.trim()} onClick={usePasted}>Use this tune</button>
          </div>
        )}
      </section>

      {/* 2. Yours so far, and the path of picks */}
      <section className="lc-yours" aria-labelledby="lc-yours-h">
        <h2 id="lc-yours-h" className="lc-h">Yours so far</h2>
        <button type="button" className={`es-btn es-primary lc-play lc-play-big${playing === "yours" ? " lc-playing" : ""}`} onClick={() => hear("yours", yours)}>
          {playing === "yours" ? "■ Stop" : `▶ Play ${tune.title} as a ${ensemble}`}
        </button>
        {path.length > 0 && (
          <div className="lc-path">
            <p className="lc-note">Your picks, in order. Tap one to hear it again.</p>
            <ol className="lc-path-list">
              {path.map((s, k) => (
                <li key={k}>
                  <button type="button" className="es-btn es-small" aria-pressed={pathSel === k}
                    onClick={() => { setPathSel(k); hear(`path${k}`, arrangement(s.ear)); }}>
                    {playing === `path${k}` ? "■" : `${k + 1}.`} {s.words}
                  </button>
                </li>
              ))}
            </ol>
            {pathSel !== null && pathSel < path.length - 1 && (
              <button type="button" className="es-btn es-small" onClick={() => goBack(pathSel)}>Go back to pick {pathSel + 1}</button>
            )}
          </div>
        )}
        <p className="lc-status" role="status" aria-live="polite">{note}</p>
      </section>

      {/* 3. The pair, or the end of the questions */}
      {!kept && (
        <section className="lc-pair" aria-labelledby="lc-pair-h">
          {pair ? (
            <>
              <h2 id="lc-pair-h" className="lc-h">Which do you prefer?</h2>
              <p className="lc-ask">{pair.ask} They differ in this one way only.</p>
              <ol className="lc-options">
                {pair.options.map((o, i) => {
                  const id = `v${i + 1}`;
                  return (
                    <li key={i} className={`lc-option${playing === id ? " lc-on" : ""}`}>
                      <button type="button" className={`es-btn lc-play${playing === id ? " lc-playing" : ""}`} onClick={() => hear(id, o.result)}
                        aria-label={`${playing === id ? "Stop" : "Play"} version ${i + 1}`}>
                        {playing === id ? "■ Stop" : `▶ Version ${i + 1}`}
                      </button>
                      <p className="lc-headline">{o.headline}</p>
                      <button type="button" className="es-btn es-primary" onClick={() => pick(i)}>Keep version {i + 1}</button>
                    </li>
                  );
                })}
              </ol>
              <div className="lc-row">
                <button type="button" className="es-btn es-small" onClick={neither}>Neither: play me others</button>
                <button type="button" className="es-btn es-small" onClick={either}>Either is fine</button>
                <button type="button" className="es-btn es-small" onClick={different}>Something different</button>
              </div>
              <p className="lc-note lc-keys">Keys: 1 and 2 play the versions, Y plays yours, Space stops. Switching while one plays carries on at the same spot.</p>
            </>
          ) : (
            <>
              <h2 id="lc-pair-h" className="lc-h">That's every question this tune leaves room for</h2>
              <p className="lc-note">Keep what you have, try another tune, or forget a line of your ear to be asked again.</p>
              <div className="lc-row">
                <button type="button" className="es-btn es-small" onClick={different}>Something different</button>
              </div>
            </>
          )}
        </section>
      )}

      {/* 4. Your ear */}
      <section className="lc-ear" aria-labelledby="lc-ear-h">
        <h2 id="lc-ear-h" className="lc-h">Your ear</h2>
        {lines.length === 0 ? (
          <p className="lc-note">Nothing yet. Each version you keep adds a line here, in plain words.</p>
        ) : (
          <ul className="lc-ear-list">
            {lines.map((l) => (
              <li key={l.id}>
                <span className="lc-ear-words">{l.words}.</span>
                <span className="lc-ear-name">In the workbench: {l.workbench}.</span>
                <button type="button" className="es-btn es-small" onClick={() => forgetDim(l.id)} aria-label={`Forget: ${l.words}`}>Forget</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 5. Keep this one */}
      <section className="lc-keep" aria-labelledby="lc-keep-h">
        {!kept ? (
          <button type="button" className="es-btn" onClick={() => { player.stop(); setKept(true); setNote("Kept. Tweak shows the workbench settings it stands for."); }}>
            Good enough: keep this one
          </button>
        ) : (
          <>
            <h2 id="lc-keep-h" className="lc-h">Kept</h2>
            <p className="lc-note">{tune.title} as a {ensemble}, shaped by {lines.length} choice{lines.length === 1 ? "" : "s"} you made by ear.</p>
            <details className="lc-tweak">
              <summary>Tweak: the workbench settings this stands for</summary>
              <Tweak ear={ear} />
            </details>
            <p className="lc-note">In this prototype, the workbench opens as it always does: your ear doesn't travel with you yet.</p>
            <div className="lc-row">
              <a className="es-btn" href={workbenchHref()}>Open the full workbench</a>
              <button type="button" className="es-btn es-small" onClick={() => setKept(false)}>Keep listening</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

/** The workbench names and values an ear stands for, read-only: settings as names for what was heard. */
function Tweak({ ear }) {
  const st = settingsOf(ear);
  const rows = [
    ["Section layer", "Ensemble", ENSEMBLES[st.section].name],
    ["Texture layer", "Tension", st.shape.tension.toFixed(2)],
    ["Texture layer", "Independence", st.shape.independence.toFixed(2)],
    ["Texture layer", "Smooth", `× ${st.voicing.smooth}`],
    ["Texture layer", "Space", st.shape.space.toFixed(2)],
    ["Texture layer", "Holds", st.shape.holds.toFixed(2)],
  ];
  return (
    <table className="lc-table">
      <thead><tr><th scope="col">Layer</th><th scope="col">Control</th><th scope="col">Value</th></tr></thead>
      <tbody>{rows.map(([l, c, v]) => <tr key={c}><td>{l}</td><td>{c}</td><td>{v}</td></tr>)}</tbody>
    </table>
  );
}

