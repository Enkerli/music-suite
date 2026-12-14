import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  learn as learnerLearn, spansFromBars, serializeItem, wrapLearnerModel, toStyleModel, wrapGloriArpStyle,
  wrapLearnerTake,
} from '@enkerli/learner';
import { createSMF } from '@enkerli/midi';
import {
  summarize, suiteUse, usableItems, describeItem, alreadyKept, takeFromText, takeFileName, loopChords,
  bridgeSuiteLibrary, folderSuiteLibrary, filesSuiteLibrary, type DirHandle, type PickedFile,
} from '../suite-library';
import { importStyleFromJson, allStyleNames } from '../gloriarp-clip';
import { parseLeadsheet } from '../leadsheet-parser';

// ── Items the way the GloriArp plugin writes them ─────────────────────────────────────

const four = { numerator: 4, denominator: 4 };
const notes = [0, 1, 2, 3].flatMap((k) => [
  { pitch: 46, start: k * 1920, dur: 1900, vel: 96 },
  { pitch: 58, start: k * 1920 + 480, dur: 120, vel: 80 },
]);
const model = learnerLearn([{
  source: 'perf', notes, lengthTicks: 4 * 1920,
  context: { ticksPerBeat: 480, meter: four, chords: spansFromBars('Dm7 | G7', 480, four, 4), chordSource: 'given' },
}], { id: 'vamp', mode: 'comping' });

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const smf = createSMF([{ pitch: 60, startTick: 0, durationTicks: 480, velocity: 90 }]);

const styleText = serializeItem(wrapGloriArpStyle(toStyleModel(model, { id: 'vamp' }), { name: 'Vamp style', savedAt: '2026-12-12T10:00:00Z' }));
const modelText = serializeItem(wrapLearnerModel(model, { name: 'Vamp model', savedAt: '2026-12-12T09:00:00Z' }));
const takeText = serializeItem(wrapLearnerTake({
  mode: 'comping', source: 'learned', notes, ticksPerBeat: 480, bars: 4, meter: four, bpm: 100,
  chords: 'Dm7 | G7', seed: 7, smf: b64(smf),
}, { name: 'Vamp take 1', savedAt: '2026-12-12T11:00:00Z' }));
const otherText = JSON.stringify({ envelope: 'enkerli-library-item', id: 'x', kind: 'preset', format: 'consort', title: 'A sound', savedAt: '2026-12-12T12:00:00Z' });

describe('summarize and suiteUse', () => {
  it('reads what the GloriArp plugin writes and knows what each item is for', () => {
    const s = summarize('vamp-style.json', styleText)!;
    expect(s).toMatchObject({ file: 'vamp-style.json', kind: 'style-model', format: 'gloriarp-style-model', title: 'Vamp style' });
    expect(suiteUse(s)).toBe('style');
    expect(suiteUse(summarize('m.json', modelText)!)).toBe('style');
    expect(suiteUse(summarize('t.json', takeText)!)).toBe('take');
    expect(suiteUse(summarize('o.json', otherText)!)).toBeNull();
  });

  it('skips files that are not library items', () => {
    expect(summarize('a.json', 'not json')).toBeNull();
    expect(summarize('b.json', '{"kind":"clip"}')).toBeNull();
  });

  it('keeps the usable items, newest first, and describes them', () => {
    const items = [['s.json', styleText], ['m.json', modelText], ['t.json', takeText], ['o.json', otherText]]
      .map(([f, t]) => summarize(f!, t!)!);
    expect(usableItems(items).map((e) => e.file)).toEqual(['t.json', 's.json', 'm.json']);
    const take = items[2]!;
    expect(describeItem(take)).toContain('take');
    expect(describeItem(take)).toContain('4 bars');
    expect(describeItem(items[1]!)).toContain('GloriArp model');
  });

  it('lists a style kept twice once, newest, and says it was kept twice', () => {
    const older = { ...summarize('s1.json', styleText)!, savedAt: '2026-12-13T01:00:00Z' };
    const newer = { ...summarize('s2.json', styleText)!, savedAt: '2026-12-13T02:00:00Z' };
    const out = usableItems([older, newer]);
    expect(out.map((e) => e.file)).toEqual(['s2.json']);
    expect(describeItem(out[0]!)).toContain('kept 2 times');
    expect(describeItem(summarize('s.json', styleText)!)).not.toContain('kept');
  });

  it('finds a style already kept, by its title and the style inside', async () => {
    const listed = [summarize('s.json', styleText)!];
    const read = async () => styleText;
    const o = JSON.parse(styleText);
    expect(await alreadyKept(listed, o.title, styleText, read)).toMatchObject({ file: 's.json' });
    const changed = JSON.stringify({ ...o, payload: { ...o.payload, changed: true } });
    expect(await alreadyKept(listed, o.title, changed, read)).toBeNull();
    expect(await alreadyKept(listed, 'Another name', styleText, read)).toBeNull();
    expect(await alreadyKept(null, o.title, styleText, read)).toBeNull();
  });
});

describe('takes', () => {
  it('gives back the MIDI file, chords and bars', () => {
    const t = takeFromText(takeText);
    expect(t.title).toBe('Vamp take 1');
    expect(Array.from(t.smf)).toEqual(Array.from(smf));
    expect(t.chords).toBe('Dm7 | G7');
    expect(t.bars).toBe(4);
    expect(t.mode).toBe('comping');
  });

  it('refuses what is not a take, or a take with no MIDI file', () => {
    expect(() => takeFromText(styleText)).toThrow(/not a GloriArp take/);
    const bare = JSON.parse(takeText);
    delete bare.payload.smf;
    expect(() => takeFromText(JSON.stringify(bare))).toThrow(/no MIDI file/);
  });

  it('repeats the loop chords over the bars, so each bar gets its own chord', () => {
    expect(loopChords('Dm7 | G7', 4)).toBe('Dm7 | G7 | Dm7 | G7');
    expect(loopChords('C', 1)).toBe('C');
    expect(loopChords('', 4)).toBe('');
    const ls = parseLeadsheet(loopChords('Dm7 | G7', 4), 4);
    expect(ls.bars.map((b) => b.chords[0]?.inputText)).toEqual(['Dm7', 'G7', 'Dm7', 'G7']);
  });

  it('makes a safe clip name', () => {
    expect(takeFileName('Vamp: take/1')).toBe('Vamp- take-1.mid');
    expect(takeFileName('  ')).toBe('GloriArp take.mid');
  });
});

describe('styles from the library join the GloriArp list', () => {
  it('imports a GloriArp style item and a GloriArp model item by their titles', () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    importStyleFromJson(styleText, 'Vamp style', s as never);
    importStyleFromJson(modelText, 'Vamp model', s as never);
    expect(allStyleNames(s as never)).toEqual(expect.arrayContaining(['Vamp style', 'Vamp model']));
  });
});

// ── The plugin's answers ───────────────────────────────────────────────────

function fakeBridge(answer: (id: string, payload: unknown, emit: (id: string, d: unknown) => void) => void) {
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const emit = (id: string, d: unknown) => listeners.get(id)?.forEach((cb) => cb(d));
  return {
    sent: [] as Array<[string, unknown]>,
    send(id: string, payload?: unknown) { this.sent.push([id, payload]); answer(id, payload, emit); },
    on(id: string, cb: (d: unknown) => void) {
      if (!listeners.has(id)) listeners.set(id, new Set());
      listeners.get(id)!.add(cb);
      return () => { listeners.get(id)!.delete(cb); };
    },
    count: (id: string) => listeners.get(id)?.size ?? 0,
  };
}

describe('bridgeSuiteLibrary', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('lists through the plugin and reads the item asked for', async () => {
    const files: Record<string, string> = { 't.json': takeText, 's.json': styleText };
    const b = fakeBridge((id, p, emit) => {
      if (id === 'enkerliLibraryList') {
        emit('enkerliLibrary', { dir: '/lib', items: Object.entries(files).map(([f, t]) => summarize(f, t)) });
      } else if (id === 'enkerliLibraryLoad') {
        const file = (p as { file: string }).file;
        emit('enkerliLibraryItem', { file: 'other.json', text: 'wrong one' }); // another request's answer
        emit('enkerliLibraryItem', { file, text: files[file] });
      }
    });
    const lib = bridgeSuiteLibrary(b);
    const listing = await lib.list();
    expect(listing.dir).toBe('/lib');
    expect(listing.items.map((e) => e.file)).toEqual(['t.json', 's.json']);
    expect(await lib.read('s.json')).toBe(styleText);
    expect(b.count('enkerliLibraryItem')).toBe(0);
  });

  it('keeps a new item through the plugin, and passes on a refusal', async () => {
    const kept: Record<string, string> = {};
    const b = fakeBridge((id, p, emit) => {
      if (id !== 'enkerliLibrarySave') return;
      const { file, text } = p as { file: string; text: string };
      emit('enkerliLibrarySaved', { file: 'other.json', ok: true });   // another save's answer
      if (kept[file]) emit('enkerliLibrarySaved', { file, ok: false, error: `the library already has ${file}` });
      else { kept[file] = text; emit('enkerliLibrarySaved', { file, ok: true }); }
    });
    const lib = bridgeSuiteLibrary(b);
    await lib.save!('s.json', styleText);
    expect(kept['s.json']).toBe(styleText);
    await expect(lib.save!('s.json', styleText)).rejects.toThrow('already has s.json');
    expect(b.count('enkerliLibrarySaved')).toBe(0);
  });

  it('passes on the plugin\'s reason when a file cannot be read', async () => {
    const b = fakeBridge((id, p, emit) => {
      if (id === 'enkerliLibraryLoad') emit('enkerliLibraryItem', { file: (p as { file: string }).file, error: 'no such item' });
    });
    await expect(bridgeSuiteLibrary(b).read('gone.json')).rejects.toThrow('no such item');
  });

  it('gives up with a plain message when the host does not answer', async () => {
    vi.useFakeTimers();
    const b = fakeBridge(() => {});
    const p = bridgeSuiteLibrary(b, 1000).list();
    vi.advanceTimersByTime(1001);
    await expect(p).rejects.toThrow("doesn't share the suite library");
    expect(b.count('enkerliLibrary')).toBe(0);
  });
});

// ── A folder picked in the browser ─────────────────────────────────────────

function fakeDir(name: string, files: Record<string, string>, dirs: Record<string, DirHandle> = {}): DirHandle {
  return {
    name,
    async *values() {
      for (const f of Object.keys(files)) yield { kind: 'file', name: f };
      for (const d of Object.keys(dirs)) yield { kind: 'directory', name: d };
    },
    async getDirectoryHandle(n: string) {
      const d = dirs[n];
      if (!d) throw new Error('NotFoundError');
      return d;
    },
    async getFileHandle(n: string) {
      const t = files[n];
      if (t === undefined) throw new Error('NotFoundError');
      return { getFile: async () => ({ text: async () => t }) };
    },
  };
}

describe('folderSuiteLibrary', () => {
  it('reads items/ inside the library folder and skips what is not an item', async () => {
    const items = fakeDir('items', { 't.json': takeText, 'notes.txt': 'hi', '.tmp.json': '{}', 'o.json': otherText });
    const lib = folderSuiteLibrary(fakeDir('Library', {}, { items }));
    const listing = await lib.list();
    expect(listing.dir).toBe('Library/items');
    expect(listing.items.map((e) => e.file)).toEqual(['t.json', 'o.json']);
    expect(await lib.read('t.json')).toBe(takeText);
  });

  it('reads the folder itself when it is items/', async () => {
    const lib = folderSuiteLibrary(fakeDir('items', { 's.json': styleText }));
    const listing = await lib.list();
    expect(listing.dir).toBe('items');
    expect(listing.items).toHaveLength(1);
  });
});

// A file as a folder input gives it (<input webkitdirectory>): its path inside the folder picked.
const picked = (path: string, text: string): PickedFile => ({ name: path.split('/').pop()!, webkitRelativePath: path, text: async () => text });

describe('filesSuiteLibrary (a folder input, the way in for every desktop browser)', () => {
  it('reads items/ inside the library folder and skips what is not an item', async () => {
    const lib = filesSuiteLibrary([
      picked('Library/items/t.json', takeText), picked('Library/items/o.json', otherText),
      picked('Library/items/notes.txt', 'hi'), picked('Library/items/.tmp.json', '{}'),
      picked('Library/settings.json', '{}'),   // beside items/, not an item
    ]);
    const listing = await lib.list();
    expect(listing.dir).toBe('Library/items');
    expect(listing.items.map((e) => e.file)).toEqual(['t.json', 'o.json']);
    expect(await lib.read('t.json')).toBe(takeText);
    await expect(lib.read('gone.json')).rejects.toThrow(/isn't in the folder you picked/);
  });

  it('reads the folder itself when it is items/', async () => {
    const listing = await filesSuiteLibrary([picked('items/s.json', styleText)]).list();
    expect(listing.dir).toBe('items');
    expect(listing.items).toHaveLength(1);
  });

  it('lists nothing for an empty or unrelated folder', async () => {
    expect((await filesSuiteLibrary([]).list()).items).toEqual([]);
    expect((await filesSuiteLibrary([picked('Music/song.json', '{"a":1}')]).list()).items).toEqual([]);
  });
});

