import { describe, it, expect } from 'vitest';
import { getEffectiveBarChords } from '../gesture';
import type { Clip, DetectedChord, LeadsheetBar } from '../../types/clip';

const chord = (symbol: string): DetectedChord =>
  ({ root: 0, rootName: 'C', qualityKey: 'maj', symbol } as DetectedChord);

/** A clip with detected bar chords d0…dN and a lead sheet given bar by bar. */
function clip(n: number, bars: LeadsheetBar[]): Clip {
  return {
    harmonic: { barChords: Array.from({ length: n }, (_, i) => ({ bar: i, chord: chord(`d${i}`), pitchClasses: [] })) },
    leadsheet: { inputText: '', bars },
  } as unknown as Clip;
}
const entry = (bar: number, c: DetectedChord | null, isRepeat = false): LeadsheetBar => ({
  bar, isRepeat, chords: [{ chord: c, inputText: c?.symbol ?? 'NC', position: 0, totalInBar: 1 }],
});
const symbols = (c: Clip) => getEffectiveBarChords(c)!.map((b) => b.chord?.symbol ?? null);

describe('getEffectiveBarChords', () => {
  it('leaves detection alone with no lead sheet', () => {
    const c = clip(2, []);
    expect(getEffectiveBarChords(c)).toBe(c.harmonic.barChords);
  });

  it('carries a lead-sheet chord forward; NC holds one bar, then detection shows again', () => {
    const c = clip(6, [entry(1, chord('A')), entry(3, null), entry(5, chord('B'))]);
    expect(symbols(c)).toEqual(['d0', 'A', 'A', null, 'd4', 'B']);
  });

  it('treats an auto-filled repeat bar as saying nothing', () => {
    const c = clip(3, [entry(0, chord('A')), entry(1, chord('X'), true)]);
    expect(symbols(c)).toEqual(['A', 'A', 'A']);
  });

  it('keeps the detected bar object where the lead sheet says nothing', () => {
    const c = clip(2, [entry(1, chord('A'))]);
    expect(getEffectiveBarChords(c)![0]).toBe(c.harmonic.barChords![0]);
  });
});
