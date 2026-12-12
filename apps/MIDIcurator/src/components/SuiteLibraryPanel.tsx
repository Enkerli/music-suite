/**
 * Suite library: what the suite's plugins keep in their shared folder
 * (lib/suite-library.ts). GloriArp styles and Learner models go to the
 * GloriArp panel's style list; Learner takes come in as clips.
 *
 * In the plugin the folder is read for you. In a browser that can open a
 * folder (Chromium), you pick it once per visit; elsewhere the panel says
 * the browser can't, and the GloriArp panel's file import still works.
 */
import { useState } from 'react';
import { importStyleFromJson } from '../lib/gloriarp-clip';
import { bridge, IN_PLUGIN } from '../lib/juce-bridge';
import {
  bridgeSuiteLibrary, canPickFolder, loopChords, STYLES_CHANGED, describeItem, pickSuiteFolder, suiteUse, takeFileName, takeFromText,
  usableItems, type SuiteItemSummary, type SuiteLibrary,
} from '../lib/suite-library';

interface SuiteLibraryPanelProps {
  /** Adds a take's MIDI file as a clip, with its chords as the leadsheet. */
  onAddTake: (smf: Uint8Array, filename: string, leadsheet: string, tags: string[]) => Promise<void>;
}

export function SuiteLibraryPanel({ onAddTake }: SuiteLibraryPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [lib, setLib] = useState<SuiteLibrary | null>(() => (IN_PLUGIN ? bridgeSuiteLibrary(bridge) : null));
  const [items, setItems] = useState<SuiteItemSummary[] | null>(null);
  const [dir, setDir] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async (from: SuiteLibrary | null = lib) => {
    if (!from) return;
    setBusy(true);
    try {
      const listing = await from.list();
      setDir(listing.dir);
      setItems(usableItems(listing.items));
      setMsg('');
    } catch (e) {
      setItems(null);
      setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  const pickFolder = async () => {
    try {
      const picked = await pickSuiteFolder();
      setLib(picked);
      await refresh(picked);
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') setMsg(`✗ ${e instanceof Error ? e.message : e}`);
    }
  };

  const use = async (e: SuiteItemSummary) => {
    if (!lib) return;
    setBusy(true);
    try {
      const text = await lib.read(e.file);
      if (suiteUse(e) === 'style') {
        importStyleFromJson(text, e.title);
        window.dispatchEvent(new CustomEvent(STYLES_CHANGED, { detail: { name: e.title } }));
        setMsg(`✓ “${e.title}” is in the GloriArp styles`);
      } else {
        const t = takeFromText(text);
        await onAddTake(t.smf, takeFileName(t.title), t.chords ? loopChords(t.chords, t.bars) : '',
          ['suite-library', 'learner', ...(t.mode ? [t.mode] : [])]);
        setMsg(`✓ “${t.title}” added to the clips`);
      }
    } catch (err) {
      setMsg(`✗ “${e.title}”: ${err instanceof Error ? err.message : err}`);
    } finally {
      setBusy(false);
    }
  };

  if (!expanded) {
    return (
      <button className="mc-btn--gen-toggle" onClick={() => { setExpanded(true); if (lib && items === null) void refresh(); }}>
        + Suite library
      </button>
    );
  }

  const styles = items?.filter((e) => suiteUse(e) === 'style') ?? [];
  const takes = items?.filter((e) => suiteUse(e) === 'take') ?? [];
  const row = (e: SuiteItemSummary) => (
    <li key={e.file} className="mc-suite-lib__item">
      <span className="mc-suite-lib__title">{e.title}</span>
      <span className="mc-suite-lib__what">{describeItem(e)}</span>
      <button className="mc-groove-gen__from-clip" disabled={busy} onClick={() => void use(e)}
        aria-label={`${suiteUse(e) === 'style' ? 'Use in GloriArp' : 'Add to clips'}: ${e.title}`}>
        {suiteUse(e) === 'style' ? 'Use in GloriArp' : 'Add to clips'}
      </button>
    </li>
  );

  return (
    <section className="mc-progression-gen mc-suite-lib" aria-label="Suite library">
      <div className="mc-progression-gen__row">
        <button className="mc-btn--gen-toggle" onClick={() => setExpanded(false)} aria-expanded="true">− Suite library</button>
        {lib && <button className="mc-groove-gen__from-clip" disabled={busy} onClick={() => void refresh()}>Refresh</button>}
        {!IN_PLUGIN && canPickFolder() && (
          <button className="mc-groove-gen__from-clip" disabled={busy} onClick={() => void pickFolder()}
            title="The suite library folder: ~/Library/Application Support/Enkerli/Library on a Mac, ~/.local/share/enkerli/library on Linux">
            {lib ? 'Another folder…' : 'Open the library folder…'}
          </button>
        )}
      </div>
      {!lib && !IN_PLUGIN && !canPickFolder() && (
        <p className="mc-groove-gen__msg">
          This browser can't open the suite library folder. The plugin reads it, and so does a Chromium browser;
          a style file still imports in the GloriArp panel.
        </p>
      )}
      {items && items.length === 0 && (
        <p className="mc-groove-gen__msg">Nothing to use here yet. Learner's Save as style and its takes appear here.</p>
      )}
      {styles.length > 0 && (
        <>
          <h3 className="mc-suite-lib__head">Styles</h3>
          <ul className="mc-suite-lib__list">{styles.map(row)}</ul>
        </>
      )}
      {takes.length > 0 && (
        <>
          <h3 className="mc-suite-lib__head">Takes</h3>
          <ul className="mc-suite-lib__list">{takes.map(row)}</ul>
        </>
      )}
      {dir && <p className="mc-suite-lib__dir">{dir}</p>}
      {msg && <div className="mc-groove-gen__msg" role="status">{msg}</div>}
    </section>
  );
}
