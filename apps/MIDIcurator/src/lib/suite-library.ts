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
 * Writing: in the plugin, a style MIDIcurator learned can be kept in the
 * folder as a new item (enkerliLibrarySave), so the GloriArp plugin finds it
 * without a file step. Nothing in the folder is ever replaced or removed
 * from here. A browser can't write there (a folder input only reads), so it
 * offers the item as a file to put in `items/` instead.
 *
 * Two ways in, behind one small interface:
 *  - the plugin answers the suite's library messages over the bridge
 *    (`enkerliLibraryList` / `enkerliLibraryLoad` / `enkerliLibrarySave`, the
 *    same for every piece; its C++ reads the folder, LIBRARY_SPEC.md §7);
 *  - in a browser, the musicker picks the folder (the library folder, or
 *    its `items/`) with a folder input (filesSuiteLibrary). A directory
 *    handle also works (folderSuiteLibrary), for a page that has one.
 */
import { distinctItems } from '@enkerli/learner';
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
  /** How many items in the folder look just like this one (see usableItems); 1 when it stands alone. */
  copies?: number;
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
  /** Keeps a new item in the folder; only where the folder can be written (the plugin). */
  save?(file: string, text: string): Promise<void>;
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

/**
 * The items MIDIcurator can use, newest first. Items that would read the same
 * (a style kept from GloriArp and again from here) show once, as the newest,
 * with `copies` counting them: on the iPad every GloriArp style was listed
 * twice. The files themselves stay; the library never deletes.
 */
export function usableItems(items: SuiteItemSummary[]): SuiteItemSummary[] {
  return distinctItems(items.filter((e) => suiteUse(e) !== null)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0)));
}

/**
 * The listed style a learned style would repeat: same title, and the same
 * style inside (compared by `sameStyle`, which reads the item). Keeping it
 * again would only add a copy, so the panel says it's there instead.
 */
export async function alreadyKept(
  items: SuiteItemSummary[] | null, title: string, text: string, read: (file: string) => Promise<string>,
): Promise<SuiteItemSummary | null> {
  const payload = stylePayload(text);
  if (payload === null) return null;
  for (const e of items ?? []) {
    if (suiteUse(e) !== 'style' || e.title.trim() !== title.trim()) continue;
    try {
      if (stylePayload(await read(e.file)) === payload) return e;
    } catch { /* unreadable: not a match */ }
  }
  return null;
}

/** A style item's payload as text, to compare two items' styles; null when it isn't one. */
function stylePayload(text: string): string | null {
  try {
    const o = JSON.parse(text) as { payload?: unknown };
    return o && typeof o === 'object' && o.payload !== undefined ? JSON.stringify(o.payload) : null;
  } catch {
    return null;
  }
}

/** A few words on an item for its row: what it is and what it was made of. */
export function describeItem(e: SuiteItemSummary): string {
  const f = e.facets ?? {};
  const what = e.kind === 'clip' ? 'take'
    : e.format === 'enkerli.learner' ? 'GloriArp model' : 'GloriArp style';
  const role = typeof f.mode === 'string' ? f.mode : typeof f.role === 'string' ? f.role : '';
  const bars = typeof f.bars === 'number' ? `${f.bars} bar${f.bars === 1 ? '' : 's'}` : '';
  const chords = typeof f.chords === 'string' && f.chords ? `over ${f.chords}` : '';
  const copies = (e.copies ?? 1) > 1 ? `kept ${e.copies} times` : '';
  return [what, role, bars, chords, copies].filter(Boolean).join(', ');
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
  // Each answer is listened for by its own name, written out, so the suite's
  // bridge audit (tools/bridge-audit.mjs) sees that the page receives it.
  type Listen = (cb: (data: unknown) => void) => () => void;
  const ask = <T>(sendId: string, payload: unknown, listen: Listen, accept: (d: Record<string, unknown>) => T | undefined): Promise<T> =>
    new Promise((resolve, reject) => {
      let off = () => {};
      const timer = setTimeout(() => { off(); reject(new Error("this plugin doesn't share the suite library yet")); }, timeoutMs);
      off = listen((data) => {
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
    list: () => ask('enkerliLibraryList', {}, (cb) => bridge.on('enkerliLibrary', cb), (d) => ({
      dir: typeof d.dir === 'string' ? d.dir : '',
      items: (Array.isArray(d.items) ? d.items : []).filter((e): e is SuiteItemSummary =>
        !!e && typeof e === 'object' && typeof (e as SuiteItemSummary).file === 'string'),
    })),
    read: (file) => ask('enkerliLibraryLoad', { file }, (cb) => bridge.on('enkerliLibraryItem', cb), (d) => {
      if (d.file !== file) return undefined; // another item's answer
      if (typeof d.text === 'string') return d.text;
      throw new Error(typeof d.error === 'string' ? d.error : `couldn't read ${file}`);
    }),
    save: (file, text) => ask<true>('enkerliLibrarySave', { file, text }, (cb) => bridge.on('enkerliLibrarySaved', cb), (d) => {
      if (d.file !== file) return undefined; // another item's answer
      if (d.ok === true) return true;
      throw new Error(typeof d.error === 'string' ? d.error : `couldn't keep ${file}`);
    }).then(() => undefined),
  };
}

// ── The browser: a folder the musicker picks ──────────────────────────────

/** The few File System Access calls folderSuiteLibrary uses (Chromium has them; Safari and Firefox don't). */
export interface DirHandle {
  name: string;
  values(): AsyncIterable<{ kind: string; name: string }>;
  getDirectoryHandle(name: string): Promise<DirHandle>;
  getFileHandle(name: string): Promise<{ getFile(): Promise<{ text(): Promise<string> }> }>;
}

/**
 * Whether this browser can take a whole folder through a file input. Every desktop browser can; iPad and
 * iPhone browsers have the attribute but can't pick a folder, so they are left out.
 */
export function canOpenFolder(): boolean {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;   // an iPad asking for the desktop site
  if (/iPad|iPhone|iPod/.test(ua) || touchMac) return false;
  return 'webkitdirectory' in document.createElement('input');
}

/** A file as a folder input gives it: its name, its path inside the folder picked, and its text. */
export interface PickedFile {
  name: string;
  webkitRelativePath?: string;
  text(): Promise<string>;
}

/**
 * The folder through a folder input (`<input type="file" webkitdirectory>`): the library folder, or its
 * `items/`. This is the way in for every desktop browser. Chromium's own folder picker
 * (showDirectoryPicker) refuses anything under ~/Library on macOS and %APPDATA% on Windows, calling them
 * system folders, and that is exactly where the library lives; a plain file input has no such rule.
 * The input reads the folder as it was when picked, so seeing new items means picking it again.
 */
export function filesSuiteLibrary(files: ArrayLike<PickedFile>): SuiteLibrary {
  const all = Array.from(files);
  const parts = (f: PickedFile) => (f.webkitRelativePath || f.name).split('/').filter(Boolean);
  const isJson = (f: PickedFile) => /\.json$/i.test(f.name) && !f.name.startsWith('.');
  // The items are the .json files in items/ when the folder has one, else those right in the folder picked
  // (when that was items/ itself).
  const inItems = all.filter((f) => { const p = parts(f); return isJson(f) && p.length >= 3 && p[p.length - 2] === 'items'; });
  const chosen = inItems.length ? inItems : all.filter((f) => isJson(f) && parts(f).length <= 2);
  const byName = new Map(chosen.map((f) => [f.name, f]));
  const root = all.length ? parts(all[0])[0] ?? '' : '';
  const read = async (file: string) => {
    const f = byName.get(file);
    if (!f) throw new Error(`${file} isn't in the folder you picked`);
    return f.text();
  };
  return {
    read,
    async list() {
      const out: SuiteItemSummary[] = [];
      for (const f of chosen) {
        const s = summarize(f.name, await f.text());
        if (s) out.push(s);
      }
      return { dir: inItems.length ? `${root}/items` : root, items: out };
    },
  };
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
