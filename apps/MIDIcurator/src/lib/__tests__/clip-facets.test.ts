import { describe, expect, it } from 'vitest';
import { clipFacets, chordCountBucket } from '../clip-facets';
import type { Clip, DetectedChord } from '../../types/clip';

const chord = (symbol: string, root: number, rootName: string, qualityKey: string): DetectedChord =>
  ({ symbol, root, rootName, qualityKey, qualityName: qualityKey });

function clip(over: Partial<Clip> = {}): Clip {
  return {
    id: '00000000-aaaa-bbbb-cccc-000000000009',
    filename: 'ii-V.mid',
    imported_at: 0,
    bpm: 90,
    gesture: {
      onsets: [], durations: [], velocities: [], density: 0, syncopation_score: 0,
      avg_velocity: 0, velocity_variance: 0, avg_duration: 0, num_bars: 2,
      ticks_per_bar: 1920, ticks_per_beat: 480,
    },
    harmonic: {
      pitches: [62, 65, 67, 71], pitchClasses: [2, 5, 7, 11],
      detectedChord: chord('G7', 7, 'G', '7'),
      barChords: [
        { bar: 0, chord: chord('D-7', 2, 'D', 'm7'), pitchClasses: [2, 5, 9, 0] },
        { bar: 1, chord: chord('G7', 7, 'G', '7'), pitchClasses: [7, 11, 2, 5] },
      ],
    },
    rating: null,
    notes: '',
    ...over,
  };
}

describe('clipFacets', () => {
  it('describes harmony as scalar facets', () => {
    expect(clipFacets(clip())).toEqual({
      chord: 'G7', root: 'G', quality: '7',
      pcs: (1 << 2) | (1 << 5) | (1 << 7) | (1 << 11),
      bars: 2, progression: 'D-7 | G7', chordCount: 2, leadsheet: false,
    });
  });

  it('a leadsheet chord overrides the detected one in the progression', () => {
    const f = clipFacets(clip({
      leadsheet: {
        inputText: 'Dm7 | G7alt',
        bars: [
          { bar: 0, isRepeat: false, chords: [] },
          { bar: 1, isRepeat: false, chords: [{ chord: chord('G7alt', 7, 'G', '7alt'), inputText: 'G7alt', position: 0, totalInBar: 1 }] },
        ],
      },
    }));
    expect(f.progression).toBe('D-7 | G7alt');
    expect(f.leadsheet).toBe(true);
  });

  it('reads the loop key from Apple Loops metadata when it has one', () => {
    const loopMeta = { rootPc: 9, keyType: 2 } as Clip['loopMeta'];
    expect(clipFacets(clip({ loopMeta })).key).toBe('A minor');
    expect(clipFacets(clip({ loopMeta: { ...loopMeta!, keyType: 0 } })).key).toBeUndefined();
  });

  it('an old, sparse clip still gets facets without throwing', () => {
    const sparse = { ...clip(), harmonic: { pitches: [], pitchClasses: [] } } as Clip;
    expect(clipFacets(sparse)).toEqual({ bars: 2, leadsheet: false });
  });

  it('buckets the chord count', () => {
    expect([1, 2, 3, 4, 7].map(chordCountBucket)).toEqual(['1', '2', '3', '4+', '4+']);
    expect(chordCountBucket(0)).toBeNull();
    expect(chordCountBucket(undefined)).toBeNull();
  });
});
