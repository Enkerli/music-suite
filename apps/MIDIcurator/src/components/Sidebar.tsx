import { type RefObject, useState, useMemo } from 'react';
import type { Clip } from '../types/clip';
import type { VoicingShape } from '../lib/progressions';
import type { createLibraryBrowser } from '@enkerli/ui/library-browser';
import { getEffectiveBarChords } from '../lib/gesture';
import { parseChordSymbol } from '../lib/chord-parser';
import { DropZone } from './DropZone';
import { IN_PLUGIN, IS_PLUGIN_BUILD, bridge } from '../lib/juce-bridge';
import { GlobalClusterMount, type ClusterMidi } from './SharedFrame';
import { ClipBrowser } from './ClipBrowser';
import { ProgressionGenerator } from './ProgressionGenerator';
import { GrooveGenerator } from './GrooveGenerator';
import { SuiteLibraryPanel } from './SuiteLibraryPanel';
import type { GrooveClipRequest } from '../lib/gloriarp-clip';

interface SidebarProps {
  clips: Clip[];
  /** All clips (unfiltered), used for cross-library panels. */
  allClips: Clip[];
  selectedClipId: string | null;
  filterTag: string;
  onFilterChange: (value: string) => void;
  onSelectClip: (clip: Clip) => void;
  onDeleteClip: (clip: Clip) => void;
  registerClipBrowser: (h: ReturnType<typeof createLibraryBrowser> | null) => void;
  onDownloadAll: () => void;
  onDownloadFlagged?: () => void;
  onClearAll: () => void;
  onFilesDropped: (files: File[]) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onLoadSamples?: () => void;
  loadingSamples?: boolean;
  onGenerateProgression?: (progressionIndex: number, keyOffset: number, voicing: VoicingShape) => void;
  /** Suite library: add a Learner take (its MIDI file and loop chords) as a clip. */
  onAddSuiteTake?: (smf: Uint8Array, filename: string, leadsheet: string, tags: string[]) => Promise<void>;
  /** GloriArp: build an accompaniment clip from a progression (bar notation). */
  onGenerateGroove?: (req: GrooveClipRequest) => void;
  /** Learn the selected clip as a GloriArp style; returns the saved name. */
  onLearnGrooveStyle?: (name: string) => string;
  /** Learn the selected clip's WHOLE variant family as one style model;
   *  returns the saved name (docs/KNOWLEDGE_TRANSFER.md item 4). */
  onLearnFamilyStyle?: (name: string) => string;
  /** Size of the selected clip's variant family (1 = no siblings yet). */
  familySize?: number;
  /** Generate a density family from a style model, saved as sibling clips;
   *  resolves to a summary, throws with a reason (e.g. not a model). */
  onGenerateGrooveVariants?: (req: GrooveClipRequest) => Promise<string>;
  /** Leadsheet text of the selected clip, offered as the groove's progression. */
  selectedLeadsheet?: string;
  /** Called when the user picks a loop DB file (.db). */
  onLoadLoopDb?: (file: File) => void;
  /** Filename of the currently-loaded loop DB, or null. */
  loopDbFileName?: string | null;
  /** Loading / result status of the DB operation. */
  loopDbStatus?: 'idle' | 'loading' | 'ok' | 'error';
  /** Number of existing clips that were enriched with loop metadata. */
  loopDbEnriched?: number;
  /**
   * Apply a chord symbol as the leadsheet for all currently-filtered clips.
   * Shown when provided and there are filtered clips in the list.
   */
  onBulkLeadsheetUpdate?: (symbol: string) => void;
  /** Cluster slot 2 — the shared MIDI chip's state (null omits the slot). */
  clusterMidi: ClusterMidi | null;
}


/**
 * Build tag — which bundle, and which binary carrying it. The UI half has been
 * here a while; the `bin` half arrived 2026-07-30, because the UI stamp alone is
 * ambiguous in the case that matters. A bundle newer than the binary means it was
 * rebuilt but never embedded and relinked, so what is running is not what was
 * built — that shipped a two-day-old Serpe UI on 2026-07-29, and nothing on
 * screen could say so.
 */
function BuildTag() {
  const ui = typeof __BUILD_TAG__ === 'undefined' ? null : __BUILD_TAG__;
  const bin = typeof __CPP_BUILD_TAG__ === 'undefined' ? undefined : __CPP_BUILD_TAG__;
  if (!ui) return null;
  const stale = !!bin && bin !== 'unknown' && ui.slice(0, 16) > bin.slice(0, 16);
  return (
    <span
      style={{ fontSize: '0.6em', fontWeight: 400, color: 'var(--es-fg-muted)', fontVariantNumeric: 'tabular-nums' }}
      title={bin
        ? `WebUI bundle built ${ui}\nBinary produced ${bin}` +
          (typeof __CPP_COMPILED__ === 'undefined' ? '' : `\nThis TU compiled ${__CPP_COMPILED__}`) +
          (stale ? '\n\nWARNING: the bundle is newer than the binary running it — rebuild and reinstall.' : '')
        : `Build tag — confirms which bundle is running (${ui})`}
    >
      {bin ? `UI ${ui} · bin ${bin}${stale ? ' ⚠' : ''}` : `build ${ui}`}
    </span>
  );
}

export function Sidebar({
  clips,
  allClips,
  clusterMidi,
  selectedClipId,
  filterTag,
  onFilterChange,
  onSelectClip,
  onDeleteClip,
  registerClipBrowser,
  onDownloadAll,
  onDownloadFlagged,
  onClearAll,
  onFilesDropped,
  fileInputRef,
  onLoadSamples,
  loadingSamples,
  onGenerateProgression,
  onAddSuiteTake,
  onGenerateGroove,
  onLearnGrooveStyle,
  onLearnFamilyStyle,
  familySize,
  onGenerateGrooveVariants,
  selectedLeadsheet,
  onLoadLoopDb,
  loopDbFileName,
  loopDbStatus = 'idle',
  loopDbEnriched = 0,
  onBulkLeadsheetUpdate,
}: SidebarProps) {
  const loopDbInputRef = { current: null as HTMLInputElement | null };
  const [unknownOpen, setUnknownOpen] = useState(false);
  const [bulkChordInput, setBulkChordInput] = useState('');
  const parsedBulkChord = useMemo(
    () => (bulkChordInput.trim() ? parseChordSymbol(bulkChordInput.trim()) : null),
    [bulkChordInput],
  );

  /**
   * Collect unrecognized chord symbols from allClips.
   * Returns two views:
   *   bySymbol: symbol → set of filenames (for the panel display, sorted by frequency)
   *   byClip:   filename → sorted list of bar+symbol pairs (for export)
   */
  const unknownChordData = useMemo(() => {
    const hasUnknown = (sym: string) => sym.includes('?') || sym.includes('[');
    const bySymbol = new Map<string, Set<string>>();
    const byClip = new Map<string, Array<{ bar: number; symbol: string }>>();

    for (const clip of allClips) {
      const seen = new Set<string>(); // deduplicate bar+sym within a clip

      // Check leadsheet inputText — covers Apple Loop null-chord unknowns
      if (clip.leadsheet) {
        for (const bar of clip.leadsheet.bars) {
          for (const lc of bar.chords) {
            // Use the chord symbol if matched, otherwise fall back to inputText
            const sym = lc.chord ? lc.chord.symbol : (lc.inputText ?? '');
            if (!sym || !hasUnknown(sym)) continue;
            const key = `${bar.bar}:${sym}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (!bySymbol.has(sym)) bySymbol.set(sym, new Set());
            bySymbol.get(sym)!.add(clip.filename);
            if (!byClip.has(clip.filename)) byClip.set(clip.filename, []);
            byClip.get(clip.filename)!.push({ bar: bar.bar, symbol: sym });
          }
        }
      }

      // Check barChords — covers MIDI-detected unknowns (chord is non-null)
      const bars = getEffectiveBarChords(clip) ?? [];
      for (const b of bars) {
        const sym = b.chord?.symbol ?? '';
        if (!sym || !hasUnknown(sym)) continue;
        const key = `${b.bar}:${sym}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!bySymbol.has(sym)) bySymbol.set(sym, new Set());
        bySymbol.get(sym)!.add(clip.filename);
        if (!byClip.has(clip.filename)) byClip.set(clip.filename, []);
        byClip.get(clip.filename)!.push({ bar: b.bar, symbol: sym });
      }
    }

    return {
      bySymbol: [...bySymbol.entries()].sort((a, b) => b[1].size - a[1].size),
      byClip: [...byClip.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [allClips]);

  const unknownChords = unknownChordData.bySymbol;

  function handleExportUnknownChords() {
    const lines: string[] = ['Unknown Chords Report', '='.repeat(60), ''];
    for (const [filename, entries] of unknownChordData.byClip) {
      const name = filename.replace(/\.mid$/i, '');
      lines.push(`Clip: ${name}`);
      // Sort by bar index, then deduplicate same bar+sym
      const sorted = [...entries].sort((a, b) => a.bar - b.bar);
      for (const { bar, symbol } of sorted) {
        lines.push(`  Bar ${bar + 1}: ${symbol}`);
      }
      lines.push('');
    }
    // Bridge first: blob downloads kill the page in the plugin WebView.
    if (bridge.saveFile('unknown-chords.txt', new TextEncoder().encode(lines.join('\n'))))
      return;
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'unknown-chords.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  const flaggedCount = useMemo(() => allClips.filter(c => c.flagged).length, [allClips]);

  const loopDbLabel = loopDbStatus === 'loading'
    ? '🗄 Loading…'
    : loopDbStatus === 'error'
    ? '🗄 DB Error'
    : loopDbFileName
    ? '🗄 DB ✓'
    : '🗄 Loop DB';

  const loopDbTitle = loopDbStatus === 'error'
    ? 'Failed to load. Select LogicLoopsDatabaseV11.db from ~/Music/Audio Music Apps/Databases/'
    : loopDbStatus === 'loading'
    ? 'Loading loop database…'
    : loopDbFileName
    ? `Loop DB loaded: ${loopDbFileName}. Click to reload.`
    : 'Load LogicLoopsDatabaseV11.db from ~/Music/Audio Music Apps/Databases/';

  return (
    <div className="mc-sidebar">
      <div className="mc-sidebar-header">
        <h2>MIDI Curator <BuildTag /></h2>
        {/* The shared frame's global cluster (Display and play · MIDI) —
            archetype A: it lives in the rail header. No Library slot here:
            the ClipBrowser below IS the library, always visible — a
            drawer toggle would just duplicate it. */}
        <GlobalClusterMount midi={clusterMidi} />
      </div>

      {IN_PLUGIN ? (
        // <input type=file> is as unreliable in the plugin WebView as blob
        // downloads; import goes through the native picker instead
        // (MidiCurator listens for the "fileOpened" answer).
        <div
          className="mc-dropzone"
          role="button"
          tabIndex={0}
          aria-label="Import MIDI files"
          onClick={() => bridge.openFile('*.mid;*.midi')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              bridge.openFile('*.mid;*.midi');
            }
          }}
        >
          <div className="mc-dropzone-main">Import MIDI…</div>
          <div className="mc-dropzone-sub">opens the host file picker</div>
        </div>
      ) : (
        <DropZone onFilesDropped={onFilesDropped} fileInputRef={fileInputRef} />
      )}

      {/* Apple Loops DB stays browser-only: sql.js (WASM) and <input
          type=file> are both non-starters inside the plugin WebView. */}
      {onLoadLoopDb && !IS_PLUGIN_BUILD && (
        <div className="mc-loop-db-row">
          <button
            className={[
              'mc-btn--loop-db',
              loopDbStatus === 'ok' ? 'is-loaded' : '',
              loopDbStatus === 'error' ? 'is-error' : '',
              loopDbStatus === 'loading' ? 'is-loading' : '',
            ].filter(Boolean).join(' ')}
            title={loopDbTitle}
            disabled={loopDbStatus === 'loading'}
            onClick={() => loopDbInputRef.current?.click()}
          >
            {loopDbLabel}
          </button>
          {loopDbStatus === 'ok' && loopDbFileName && (
            <span className="mc-loop-db-name" title={loopDbFileName}>
              {loopDbFileName}
              {loopDbEnriched > 0 && (
                <span className="mc-loop-db-enriched" title={`${loopDbEnriched} existing clip(s) enriched with loop metadata`}>
                  {' '}+{loopDbEnriched}
                </span>
              )}
            </span>
          )}
          {loopDbStatus === 'ok' && loopDbEnriched === 0 && loopDbFileName && (
            <span className="mc-loop-db-name mc-loop-db-name--hint">
              no matches
            </span>
          )}
          <input
            ref={el => { loopDbInputRef.current = el; }}
            type="file"
            accept=".db,.sqlite"
            style={{ display: 'none' }}
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) onLoadLoopDb(f);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {onAddSuiteTake && <SuiteLibraryPanel onAddTake={onAddSuiteTake} />}

      {onGenerateProgression && (
        <ProgressionGenerator onGenerate={onGenerateProgression} />
      )}

      {onGenerateGroove && (
        <GrooveGenerator
          onGenerate={onGenerateGroove}
          {...(selectedLeadsheet !== undefined && { selectedLeadsheet })}
          {...(onLearnGrooveStyle !== undefined && { onLearnStyle: onLearnGrooveStyle })}
          {...(onLearnFamilyStyle !== undefined && { onLearnFamilyStyle })}
          {...(onGenerateGrooveVariants !== undefined && { onGenerateVariants: onGenerateGrooveVariants })}
          familySize={familySize ?? 0}
          hasSelectedClip={selectedClipId !== null}
        />
      )}

      {/* Samples fetch from /samples/ — not served by the plugin's
          resource provider, which only ships the single-page bundle. */}
      {onLoadSamples && clips.length === 0 && (
        <button
          className="mc-btn--load-samples"
          onClick={onLoadSamples}
          disabled={loadingSamples}
        >
          {loadingSamples ? 'Loading samples...' : 'Load sample progressions'}
        </button>
      )}

      {/* Free-text filtering now lives in the ClipBrowser's search box below;
          these quick-filters remain as fast top-level (problem) filters. */}
      {clips.length > 0 && (
        <div className="mc-quick-filters">
          <button
            className={`mc-quick-filter${filterTag === 'problem:metadata' ? ' is-active' : ''}`}
            title="Show clips missing loop metadata (no instrument, genre, or location info)"
            onClick={() => onFilterChange(filterTag === 'problem:metadata' ? '' : 'problem:metadata')}
          >
            ⚠ No metadata
          </button>
          <button
            className={`mc-quick-filter${filterTag === 'problem:chord' ? ' is-active' : ''}`}
            title="Show clips with unrecognised chords (marked with ? in chord bar)"
            onClick={() => onFilterChange(filterTag === 'problem:chord' ? '' : 'problem:chord')}
          >
            ⚠ Unknown chords
          </button>
          <button
            className={`mc-quick-filter${filterTag === 'problem:flagged' ? ' is-active' : ''}`}
            title="Show flagged clips (press x on any clip to flag/unflag)"
            onClick={() => onFilterChange(filterTag === 'problem:flagged' ? '' : 'problem:flagged')}
          >
            ⚑ Flagged
          </button>
        </div>
      )}

      {/* Bulk leadsheet panel */}
      {onBulkLeadsheetUpdate && clips.length > 0 && (
        <div className="mc-bulk-leadsheet">
          <div className="mc-bulk-leadsheet-row">
            <label htmlFor="mc-bulk-chord" className="mc-bulk-leadsheet-label">Leadsheet</label>
            <input
              id="mc-bulk-chord"
              type="text"
              className={[
                'mc-chord-input mc-bulk-chord-input',
                bulkChordInput.trim()
                  ? (parsedBulkChord ? 'mc-chord-input--valid' : 'mc-chord-input--invalid')
                  : '',
              ].filter(Boolean).join(' ')}
              value={bulkChordInput}
              placeholder="e.g. C, Fm7"
              onChange={e => setBulkChordInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && parsedBulkChord) {
                  onBulkLeadsheetUpdate(parsedBulkChord.symbol);
                  setBulkChordInput('');
                }
              }}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              className="mc-bulk-leadsheet-btn"
              disabled={!parsedBulkChord}
              title={`Set leadsheet to "${parsedBulkChord?.symbol ?? ''}" for all ${clips.length} visible clip${clips.length !== 1 ? 's' : ''}`}
              onClick={() => {
                if (parsedBulkChord) {
                  onBulkLeadsheetUpdate(parsedBulkChord.symbol);
                  setBulkChordInput('');
                }
              }}
            >
              Apply to {clips.length}
            </button>
          </div>
        </div>
      )}

      {/* Unknown chords panel */}
      {unknownChords.length > 0 && (
        <div className="mc-unknown-chords">
          <div className="mc-unknown-chords-header">
            <button
              className="mc-unknown-chords-toggle"
              onClick={() => setUnknownOpen(o => !o)}
              aria-expanded={unknownOpen}
            >
              <span>{unknownOpen ? '▾' : '▸'}</span>
              {' '}{unknownChords.length} unknown chord{unknownChords.length !== 1 ? 's' : ''}
            </button>
            <button
              className="mc-btn--export-unknown"
              title="Download a text listing of all clips with unknown chords"
              onClick={handleExportUnknownChords}
            >
              ⬇ Export
            </button>
          </div>
          {unknownOpen && (
            <ul className="mc-unknown-chords-list">
              {unknownChords.map(([sym, files]) => (
                <li key={sym} className="mc-unknown-chord-row">
                  <span
                    className="mc-unknown-chord-sym"
                    title={`Click to filter clips containing ${sym}`}
                    onClick={() => onFilterChange(`problem:chord`)}
                  >
                    {sym}
                  </span>
                  <span className="mc-unknown-chord-files">
                    {[...files].sort().map((fn, i) => (
                      <span key={fn} className="mc-unknown-chord-file"
                        title={fn}
                        onClick={() => onFilterChange(fn.replace(/\.mid$/i, ''))}
                      >
                        {i > 0 && ', '}{fn.replace(/\.mid$/i, '')}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="es-eyebrow" style={{ padding: '10px 12px 0' }}>Library — Clips</div>
      <div className="mc-clip-count">
        <span>{clips.length} clips{flaggedCount > 0 ? ` · ⚑ ${flaggedCount}` : ''}</span>
        <span className="mc-clip-count-actions">
          {clips.length > 0 && (
            <>
              <button
                className="mc-btn--download-all"
                onClick={onDownloadAll}
                aria-label={`Download all ${clips.length} clips as ZIP file`}
              >
                Download All
              </button>
              {onDownloadFlagged && flaggedCount > 0 && (
                <button
                  className="mc-btn--download-flagged"
                  onClick={onDownloadFlagged}
                  aria-label={`Download ${flaggedCount} flagged clips as ZIP file`}
                  title={`Download ${flaggedCount} flagged clip${flaggedCount !== 1 ? 's' : ''} as ZIP`}
                >
                  ⚑ ZIP
                </button>
              )}
              <button
                className="mc-btn--clear-all"
                onClick={onClearAll}
                aria-label={`Clear all ${clips.length} clips from library`}
              >
                Clear All
              </button>
            </>
          )}
        </span>
      </div>

      <ClipBrowser
        clips={clips}
        selectedClipId={selectedClipId}
        onSelectClip={onSelectClip}
        onDeleteClip={onDeleteClip}
        registerHandle={registerClipBrowser}
      />
    </div>
  );
}
