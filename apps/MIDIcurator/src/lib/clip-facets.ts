/**
 * Harmonic facets for a clip — what the shared library can know about a
 * clip's harmony without opening its payload (LIBRARY_SPEC §4, "Harmonic
 * facets", provisional: the MIDIcurator pilot is where they are tried out).
 *
 * One function feeds both places that describe a clip: the envelope written
 * to storage (so another app can browse MIDIcurator clips by chord) and the
 * clip browser's facet rail (so what you filter by is what gets stored).
 *
 * Facet values must be scalars (string | number | boolean) today, so the
 * per-bar chords travel as one searchable string, `chords`, in the spelling
 * the whole suite stores (theory's canonicalChordText): "Cmaj7 | Am7 | Dm7 | G7",
 * however the clip's detection or lead sheet wrote them. ProgGenie's
 * progressions carry the same facet, so one search finds both.
 * Whether the spec should allow arrays instead is an open question the pilot
 * reports on.
 */
import type { FacetValue } from '@enkerli/library';
import { canonicalChordSymbol } from '@enkerli/theory';
import type { Clip } from '../types/clip';
import { getEffectiveBarChords } from './gesture';

const KEY_TYPE = ['', 'major', 'minor', ''] as const;
const PC_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export type ClipFacets = Record<string, FacetValue>;

export function clipFacets(clip: Clip): ClipFacets {
  const f: ClipFacets = {};
  const overall = clip.harmonic?.detectedChord ?? null;
  if (overall) {
    f.chord = overall.symbol;
    f.root = overall.rootName;
    f.quality = overall.qualityKey;
  }

  const pcs = clip.harmonic?.pitchClasses ?? [];
  if (pcs.length > 0) {
    // Suite convention: leftmost = LSB, so pitch class i is bit i.
    f.pcs = pcs.reduce((m, pc) => m | (1 << (((pc % 12) + 12) % 12)), 0);
  }

  const bars = clip.gesture?.num_bars;
  if (typeof bars === 'number' && Number.isFinite(bars) && bars > 0) f.bars = bars;

  const barChords = safeEffectiveBarChords(clip);
  if (barChords && barChords.length > 0) {
    const symbols = barChords.map((b) => b.chord?.symbol ?? 'NC');
    f.chords = symbols.map(canonicalChordSymbol).join(' | ');
    f.chordCount = new Set(symbols.filter((s) => s !== 'NC')).size;
  }

  f.leadsheet = !!clip.leadsheet && clip.leadsheet.bars.length > 0;

  const lm = clip.loopMeta;
  if (lm && lm.rootPc >= 0 && lm.rootPc < 12 && KEY_TYPE[lm.keyType]) {
    f.key = `${PC_NAMES[lm.rootPc]} ${KEY_TYPE[lm.keyType]}`;
  }
  return f;
}

function safeEffectiveBarChords(clip: Clip) {
  try {
    return getEffectiveBarChords(clip);
  } catch {
    return undefined; // a malformed old clip must still be storable
  }
}

/** How many distinct chords, as a browse bucket. */
export function chordCountBucket(n: FacetValue | undefined): string | null {
  if (typeof n !== 'number' || n <= 0) return null;
  return n >= 4 ? '4+' : String(n);
}
