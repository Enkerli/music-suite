/**
 * The start strip: the page's first words to someone who has made nothing yet (experience review, rank 1).
 *
 * A newcomer met four layers of settings before they had heard a note. The strip puts three ways in above
 * the Tune strip instead, each one short and each one a button:
 *
 *   1. Bring a tune       → Open… (MIDI, MusicXML, ABC, SynthV; or drop a file on the page)
 *   2. Type or make up chords → the Bars field already holds a ii–V–I; Make up chords, then Write a melody
 *   3. Start from a profile  → opens the profile picker, which says what each profile would change
 *
 * and one line on what comes after. It goes away by itself once anything is made (chords, melodies or
 * arrangements to choose from, or a tune opened), and Hide puts it away for good on this device.
 *
 * The strip holds no state of its own: App passes the buttons' actions in, so the strip and the Tune strip
 * below it always do the same thing.
 */
import React from "react";

/** Where "hidden for good" is kept on this device (next to consort.settings and consort.preferences). */
export const START_HIDDEN = "consort.start-hidden";

export function loadStartHidden() {
  try { return localStorage.getItem(START_HIDDEN) === "1"; } catch { return false; }
}

export function saveStartHidden() {
  try { localStorage.setItem(START_HIDDEN, "1"); } catch { /* storage blocked: hidden for this visit only */ }
}

/**
 * @param {object} p
 * @param {import("react").ReactNode} p.openButton   the Open… file button (App's FileButton, so the plugin's dialog works too)
 * @param {() => void} p.onMakeChords                 Make up chords (Harmony's language)
 * @param {() => void} p.onWriteMelody                Write a melody over the bars
 * @param {boolean} p.canWrite                        the bars read as chords
 * @param {() => void} p.onProfiles                   open the profile picker in the header
 * @param {() => void} p.onHide                       put the strip away for good
 */
export function StartStrip({ openButton, onMakeChords, onWriteMelody, canWrite, onProfiles, onHide }) {
  return (
    <section className="es-panel ar-start" aria-labelledby="start-h">
      <div className="ar-start-head">
        <h2 id="start-h" className="es-eyebrow">Start here</h2>
        <button type="button" className="es-btn es-small ar-start-hide" onClick={onHide} title="Hide this for good on this device">Hide</button>
      </div>
      <ol className="ar-start-ways">
        <li className="ar-start-way">
          <h3>Bring a tune</h3>
          <p className="ar-note">A MIDI, MusicXML, ABC or SynthV file. You can also drop one anywhere on the page.</p>
          <div className="ar-row">{openButton}</div>
        </li>
        <li className="ar-start-way">
          <h3>Type or make up chords</h3>
          <p className="ar-note">The Bars field below holds a ii–V–I to start. Type your own over it, or make some up.</p>
          <div className="ar-row">
            <button type="button" className="es-btn" onClick={onMakeChords}>Make up chords</button>
            <button type="button" className="es-btn es-primary" onClick={onWriteMelody} disabled={!canWrite}>Write a melody</button>
          </div>
        </li>
        <li className="ar-start-way">
          <h3>Start from a profile</h3>
          <p className="ar-note">A profile sets the four layers for a style, like a barbershop tag or a plain hymn. Each one is a first guess you can change.</p>
          <div className="ar-row"><button type="button" className="es-btn" onClick={onProfiles}>Choose a profile</button></div>
        </li>
      </ol>
      <p className="ar-note ar-start-then">
        <strong>Then:</strong> play the melodies and pick one, and Consort voices it for the section. The layers
        (Harmony, Section, Texture, Feel) shape the next versions you make.
      </p>
    </section>
  );
}
