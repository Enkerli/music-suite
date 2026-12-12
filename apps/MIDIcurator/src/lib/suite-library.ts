/**
 * The suite library folder, read from MIDIcurator (docs/LIBRARY_SPEC.md §3,
 * docs/SUITE_MAP.md §6). Every desktop plugin of the suite keeps its saves in
 * one folder, one envelope file per item in `items/`. The GloriArp plugin
 * (formerly Learner) writes models,
 * GloriArp styles and takes there; MIDIcurator now reads them:
 *
 *  - a GloriArp style, or a GloriArp model (folded into one), goes to the
 *    GloriArp panel's style list;
 *  - a GloriArp take goes into the clip library, as the MIDI file it carries,
 *    with its chords as the leadsheet.
 *
 * Reading only: nothing here writes to the folder, so the folder stays the
 * plugins' own and nothing in it is ever replaced from here.
 *
 * Two ways in, behind one small interface:
 *  - the plugin answers `suiteLibraryList` / `suiteLibraryLoad` over the
 *    bridge (its C++ reads the folder);
 *  - a browser with the File System Access API (Chromium) reads a folder
 *    the musicker picks: the library folder, or its `items/`.
 */
import { b64ToBytes } from './juce-bridge';

/** One item in the folder, without its payload. */
export interface SuiteItemSummary {
  file: string;
  id: string;
  kind: string;
  format: string;
  title: string;
  savedAt: string;
  app?: string;
  facets?: Record<string, unknown>;
}

/** What MIDIcurator does with an item: a style for GloriArp, or a clip. */
export type SuiteUse = 'style' | 'take';

export interface SuiteListing {
  /** Where the folder is, for the musicker to see ("" when unknown). */
  dir: string;
  items: SuiteItemSummary[];
}

export interface SuiteLibrary {
  list(): Promise<SuiteListing>;
  read(file: string): Promise<string>;
}

/** What MIDIcurator can take from an item, or null when it has no use for it yet. */
export function suiteUse(e: Pick<SuiteItemSummary, 'kind' | 'format'>): SuiteUse | null {
  if (e.kind === 'style-model' && (e.format === 'gloriarp-style-model' || e.format === 'enkerli.learner')) return 'style';
  if (e.kind === 'clip' && e.format === 'learner-take') return 'take';
  return null;
}

/** The summary of an item from its file's text; null when it isn't a library item. */
export function summarize(file: string, text: string): SuiteItemSummary | null {
  let o: Record<string, unknown>;
  try { o = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (!o || typeof o !== 'object' || o.envelope !== 'enkerli-library-item') return null;
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  return {
    file,
    id: str('id'),
    kind: str('kind'),
    format: str('format'),
    title: str('title') || file.replace(/\.json$/i, ''),
    savedAt: str('savedAt'),
    ...(str('app') ? { app: str('app') } : {}),
    ...(o.facets && typeof o.facets === 'object' ? { facets: o.facets as Record<string, unknown> } : {}),
  };
}

/** The items MIDIcurator can use, newest first. */
export function usableItems(items: SuiteItemSummary[]): SuiteItemSummary[] {
  return items.filter((e) => suiteUse(e) !== null)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

/** A few words on an item for its row: what it is and what it was made of. */
export function describeItem(e: SuiteItemSummary): string {
  const f = e.facets ?? {};
  const what = e.kind === 'clip' ? 'take'
    : e.format === 'enkerli.learner' ? 'GloriArp model' : 'GloriArp style';
  const role = typeof f.mode === 'string' ? f.mode : typeof f.role === 'string' ? f.role : '';
  const bars = typeof f.bars === 'number' ? `${f.bars} bar${f.bars === 1 ? '' : 's'}` : '';
  const chords = typeof f.chords === 'string' && f.chords ? `over ${f.chords}` : '';
  return [what, role, bars, chords].filter(Boolean).join(', ');
}

/** A GloriArp take's MIDI file, chords and bars, from its item's text. */
export function takeFromText(text: string): { title: string; smf: Uint8Array; chords: string; bars: number; mode: string } {
  let o: { title?: unknown; kind?: unknown; format?: unknown; payload?: Record<string, unknown> };
  try { o = JSON.parse(text); } catch { throw new Error('not JSON'); }
  if (o?.kind !== 'clip' || o?.format !== 'learner-take' || !o.payload) throw new Error('not a GloriArp take');
  const p = o.payload;
  if (typeof p.smf !== 'string' || !p.smf) throw new Error('this take carries no MIDI file');
  const smf = b64ToBytes(p.smf);
  if (String.fromCharCode(...smf.slice(0, 4)) !== 'MThd') throw new Error('its MIDI file is unreadable');
  return {
    title: typeof o.title === 'string' && o.title ? o.title : 'GloriArp take',
    smf,
    chords: typeof p.chords === 'string' ? p.chords : '',
    bars: typeof p.bars === 'number' ? p.bars : 0,
    mode: typeof p.mode === 'string' ? p.mode : '',
  };
}

/** A file name that is safe to use as a clip's name: the title, plainly. */
export function takeFileName(title: string): string {
  return `${title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'GloriArp take'}.mid`;
}

// ── The plugin: the C++ reads the folder ───────────────────────────────────

interface BridgeLike {
  send(id: string, payload?: unknown): void;
  on(id: string, cb: (data: unknown) => void): () => void;
}

/**
 * The folder through the plugin. A host that doesn't answer (an older
 * MIDIcurator plugin, or the page embedded somewhere else) times out with a
 * plain message instead of hanging.
 */
export function bridgeSuiteLibrary(bridge: BridgeLike, timeoutMs = 4000): SuiteLibrary {
  const ask = <T>(sendId: string, payload: unknown, answerId: string, accept: (d: Record<string, unknown>) => T | undefined): Promise<T> =>
    new Promise((resolve, reject) => {
      let off = () => {};
      const timer = setTimeout(() => { off(); reject(new Error("this plugin doesn't share the suite library yet")); }, timeoutMs);
      off = bridge.on(answerId, (data) => {
        const d = (data ?? {}) as Record<string, unknown>;
        let v: T | undefined;
        try { v = accept(d); } catch (e) { clearTimeout(timer); off(); reject(e); return; }
        if (v === undefined) return;
        clearTimeout(timer);
        off();
        resolve(v);
      });
      bridge.send(sendId, payload);
    });
  return {
    list: () => ask('suiteLibraryList', {}, 'suiteLibrary', (d) => ({
      dir: typeof d.dir === 'string' ? d.dir : '',
      items: (Array.isArray(d.items) ? d.items : []).filter((e): e is SuiteItemSummary =>
        !!e && typeof e === 'object' && typeof (e as SuiteItemSummary).file === 'string'),
    })),
    read: (file) => ask('suiteLibraryLoad', { file }, 'suiteLibraryItem', (d) => {
      if (d.file !== file) return undefined; // another item's answer
      if (typeof d.text === 'string') return d.text;
      throw new Error(typeof d.error === 'string' ? d.error : `couldn't read ${file}`);
    }),
  };
}

// ── The browser: a folder the musicker picks ──────────────────────────────

/** The few File System Access calls used here (Chromium has them; Safari and Firefox don't). */
export interface DirHandle {
  name: string;
  values(): AsyncIterable<{ kind: string; name: string }>;
  getDirectoryHandle(name: string): Promise<DirHandle>;
  getFileHandle(name: string): Promise<{ getFile(): Promise<{ text(): Promise<string> }> }>;
}

/** Whether this browser can open a folder at all. */
export function canPickFolder(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** Asks for the folder (the library folder, or its items/). */
export async function pickSuiteFolder(): Promise<SuiteLibrary> {
  const pick = (globalThis as unknown as { showDirectoryPicker: (o?: unknown) => Promise<DirHandle> }).showDirectoryPicker;
  return folderSuiteLibrary(await pick({ id: 'enkerli-library', mode: 'read' }));
}

/** The folder through a directory handle: `items/` inside it, or the folder itself. */
export function folderSuiteLibrary(root: DirHandle): SuiteLibrary {
  let items: DirHandle | null = null;
  const itemsDir = async () => {
    if (items) return items;
    try { items = await root.getDirectoryHandle('items'); } catch { items = root; }
    return items;
  };
  const read = async (file: string) => {
    const dir = await itemsDir();
    return (await (await dir.getFileHandle(file)).getFile()).text();
  };
  return {
    read,
    async list() {
      const dir = await itemsDir();
      const out: SuiteItemSummary[] = [];
      for await (const entry of dir.values()) {
        if (entry.kind !== 'file' || !/\.json$/i.test(entry.name) || entry.name.startsWith('.')) continue;
        const s = summarize(entry.name, await read(entry.name));
        if (s) out.push(s);
      }
      return { dir: dir === root ? root.name : `${root.name}/items`, items: out };
    },
  };
}

/** Fired on window when a style joins the GloriArp list, so its panel can show and pick it. */
export const STYLES_CHANGED = 'mc-styles-changed';

/** Chords written once per cycle ("Dm7 | G7"), repeated over the take's bars. */
export function loopChords(chords: string, bars: number): string {
  const cycle = chords.split('|').map((s) => s.trim()).filter(Boolean);
  if (!cycle.length || bars <= cycle.length) return cycle.join(' | ');
  return Array.from({ length: bars }, (_, i) => cycle[i % cycle.length]).join(' | ');
}
