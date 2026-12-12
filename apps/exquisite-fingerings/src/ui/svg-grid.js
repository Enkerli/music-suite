/**
 * SVG Grid Renderer
 * Handles rendering of the Exquis hex grid
 */

import {
  ROW_COUNT,
  getRowLength,
  getPadIndex,
  getCellCenter,
  getHexPoints,
  getViewBox,
  getMidiNote
} from '../core/grid.js';
import { midiToPitchClass } from '../core/music.js';
import { padColor, padInk } from '@enkerli/ui/pitch-class-colors';
import { debugLog } from '../utils/debug.js';

/**
 * Grid Renderer class
 * Manages SVG rendering of the hex grid
 */
export class GridRenderer {
  constructor(svgElement) {
    this.svg = svgElement;
    this.orientation = 'portrait';
    this.labelMode = 'pc';
    this.spelledNames = null; // Map<pc, properly spelled name> when a key/set context exists
    this.baseMidi = 48;
    this.highlightedPCs = new Set();
    this.fingeringPattern = null;
    this.fingeringMode = false;
    this.onPadClick = null; // Callback for pad clicks
    // Keyboard access: the grid is one tab stop and the arrow keys move
    // between pads. This is the pad that holds the tab stop.
    this.focusRow = 0;
    this.focusCol = 0;
  }

  /**
   * Set orientation
   * @param {string} orientation - 'portrait' or 'landscape'
   */
  setOrientation(orientation) {
    this.orientation = orientation;
  }

  /**
   * Set label mode
   * @param {string} mode - 'pc', 'note', or 'midi'
   */
  setSpelledNames(map) {
    this.spelledNames = map;
  }

  setLabelMode(mode) {
    this.labelMode = mode;
  }

  /**
   * Set base MIDI note
   * @param {number} baseMidi - Base MIDI note number
   */
  setBaseMidi(baseMidi) {
    this.baseMidi = baseMidi;
  }

  /**
   * Set highlighted pitch classes
   * @param {Set<number>} pcs - Set of pitch classes to highlight
   */
  setHighlightedPCs(pcs) {
    this.highlightedPCs = pcs;
  }

  /**
   * Set fingering pattern
   * @param {FingeringPattern} pattern - Fingering pattern to display
   */
  setFingeringPattern(pattern) {
    this.fingeringPattern = pattern;
  }

  /**
   * Set fingering mode
   * @param {boolean} enabled - Enable/disable fingering mode
   */
  setFingeringMode(enabled) {
    this.fingeringMode = enabled;
  }

  /**
   * Set pad click callback
   * @param {Function} callback - Callback function(row, col, midiNote)
   */
  setPadClickHandler(callback) {
    this.onPadClick = callback;
  }

  /**
   * Render the complete grid
   */
  render() {
    debugLog('grid', '[GridRenderer] render() called', {
      svg: this.svg,
      orientation: this.orientation,
      labelMode: this.labelMode
    });

    const vb = getViewBox(this.orientation);
    this.svg.setAttribute('viewBox', vb.viewBox);

    // Remember whether a pad had keyboard focus, so it can get it back
    // after the redraw below replaces every pad.
    const hadFocus = this.svg.contains(document.activeElement);

    // Clear existing content
    this.svg.innerHTML = '';
    this.svg.setAttribute('role', 'group');
    this.svg.setAttribute('aria-label', 'Exquis pads');

    // Create main group
    const gNode = document.createElementNS('http://www.w3.org/2000/svg', 'g');

    // Apply rotation for landscape
    if (this.orientation === 'landscape') {
      gNode.setAttribute('transform', `translate(${vb.width},0) rotate(90)`);
    }

    // Render all pads
    let padCount = 0;
    for (let row = 0; row < ROW_COUNT; row++) {
      const cols = getRowLength(row);
      for (let col = 0; col < cols; col++) {
        this._renderPad(gNode, row, col);
        padCount++;
      }
    }

    debugLog('grid', `[GridRenderer] Rendered ${padCount} pads`);
    this.svg.appendChild(gNode);
    debugLog('grid', '[GridRenderer] Grid appended to SVG');
    if (hadFocus) this._focusPad(this.focusRow, this.focusCol);
  }

  /**
   * Render a single pad
   * @private
   */
  _renderPad(parent, row, col) {
    const { x: cx, y: cy } = getCellCenter(row, col);
    const midiNote = getMidiNote(row, col, this.baseMidi);
    const pc = midiToPitchClass(midiNote);

    // Create hexagon. Every pad is painted in its canonical Exquis pad
    // colour (padColor) so the grid matches the hardware LEDs; highlight is
    // a stroke ring drawn on top (see .pad.on in styles.css).
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', getHexPoints(cx, cy, 22));
    poly.setAttribute('class', 'pad');
    poly.setAttribute('fill', padColor(pc));

    // Add highlighted class if this PC is highlighted
    if (this.highlightedPCs.has(pc)) {
      poly.classList.add('on');
    }

    // Add fingering-mode class if enabled
    if (this.fingeringMode) {
      poly.classList.add('fingering-mode');
    }

    // Click handler
    const activate = () => {
      this.focusRow = row;
      this.focusCol = col;
      if (this.onPadClick) {
        this.onPadClick(row, col, midiNote, pc);
      }
    };
    poly.addEventListener('click', activate);

    // Keyboard: Enter or Space acts like a click; arrows move between pads.
    poly.dataset.pad = `${row},${col}`;
    poly.setAttribute('role', 'button');
    poly.setAttribute('tabindex', row === this.focusRow && col === this.focusCol ? '0' : '-1');
    poly.setAttribute('aria-label', this._accessibleName(row, col, midiNote, pc));
    poly.setAttribute('aria-pressed', String(this.highlightedPCs.has(pc)));
    poly.addEventListener('keydown', (e) => this._padKey(e, row, col, activate));

    parent.appendChild(poly);

    // Render label
    this._renderLabel(parent, cx, cy, midiNote, pc);

    // Render fingering if exists
    if (this.fingeringPattern) {
      const fingering = this.fingeringPattern.getFingering(row, col);
      if (fingering) {
        this._renderFingering(parent, cx, cy, fingering);
      }
    }
  }

  /**
   * What a screen reader says for a pad: its note (with octave, C4 = MIDI
   * 60), whether it is lit, and its fingering when there is one.
   * @private
   */
  _accessibleName(row, col, midiNote, pc) {
    const parts = [`${this._midiToNoteName(midiNote)}${Math.floor(midiNote / 12) - 1}`];
    if (this.highlightedPCs.has(pc)) parts.push('lit');
    const f = this.fingeringPattern?.getFingering(row, col);
    if (f) parts.push(`${f.hand} hand finger ${f.finger}`);
    return parts.join(', ');
  }

  /**
   * Arrow keys move on the hex grid. Row 0 is at the bottom, so Up goes to
   * the next row; in landscape the grid is turned a quarter turn, so the
   * arrows turn with it.
   * @private
   */
  _padKey(e, row, col, activate) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate();
      return;
    }
    const portrait = {
      ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
    };
    const landscape = {
      ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    let move = (this.orientation === 'landscape' ? landscape : portrait)[e.key];
    if (e.key === 'Home') move = [-row, -col];
    if (e.key === 'End') move = [ROW_COUNT - 1 - row, 99];
    if (!move) return;
    e.preventDefault();
    const r = Math.max(0, Math.min(ROW_COUNT - 1, row + move[0]));
    const c = Math.max(0, Math.min(getRowLength(r) - 1, col + move[1]));
    this._focusPad(r, c);
  }

  /** @private */
  _focusPad(row, col) {
    const pads = this.svg.querySelectorAll('[data-pad]');
    pads.forEach((p) => p.setAttribute('tabindex', p.dataset.pad === `${row},${col}` ? '0' : '-1'));
    this.focusRow = row;
    this.focusCol = col;
    this.svg.querySelector(`[data-pad="${row},${col}"]`)?.focus();
  }

  /**
   * Render pad label
   * @private
   */
  _renderLabel(parent, cx, cy, midiNote, pc) {
    const labelText = this._getLabelText(midiNote, pc);

    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', cx);
    text.setAttribute('y', cy + 4);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('class', 'label');
    text.setAttribute('aria-hidden', 'true'); // the pad's own label says it
    // Per-pad ink (black/white) chosen for legibility on the pad colour,
    // exactly as the Exquis labels its keys.
    text.setAttribute('fill', padInk(pc));

    // Keep labels horizontal in landscape mode
    if (this.orientation === 'landscape') {
      text.setAttribute('transform', `rotate(-90 ${cx} ${cy})`);
    }

    text.textContent = labelText;
    parent.appendChild(text);
  }

  /**
   * Render fingering number
   * @private
   */
  _renderFingering(parent, cx, cy, fingering) {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', cx);
    text.setAttribute('y', cy - 8);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('class', `fing ${fingering.hand}`);
    text.setAttribute('aria-hidden', 'true');

    // Keep fingerings horizontal in landscape mode
    if (this.orientation === 'landscape') {
      text.setAttribute('transform', `rotate(-90 ${cx} ${cy})`);
    }

    text.textContent = fingering.finger;
    parent.appendChild(text);
  }

  /**
   * Get label text based on label mode
   * @private
   */
  _getLabelText(midiNote, pc) {
    switch (this.labelMode) {
      case 'pc':
        return pc;
      case 'note':
        return this._midiToNoteName(midiNote);
      case 'midi':
        return midiNote;
      default:
        return pc;
    }
  }

  /**
   * Convert MIDI to note name (simple version)
   * @private
   */
  _midiToNoteName(midiNote) {
    const pc = midiToPitchClass(midiNote);
    // Proper structural spelling when a key/set context exists (see
    // music-suite CONVENTIONS.md); chromatic fallback for out-of-set pads
    // and context-free display.
    const spelled = this.spelledNames?.get(pc);
    if (spelled !== undefined) return spelled;
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    return noteNames[pc];
  }
}
