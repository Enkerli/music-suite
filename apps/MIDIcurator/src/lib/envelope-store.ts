/**
 * EnvelopeClipStore — the browser's clip library as @enkerli/library
 * envelopes (the shared-library pilot, 2026-12). Each clip is one entry,
 * keyed by clip id, holding its envelope (kind "clip", the Clip verbatim,
 * tags, harmonic facets) — the same entries BridgeDB writes into the
 * plugin's library file, so both builds now describe clips the same way.
 *
 * The move from the old store is built to be safe and reversible:
 *
 *  - The old IndexedDB store (MidiDB, database "MidiCurator" v1) is never
 *    deleted or upgraded. On every start, any clip it has that this store
 *    lacks is copied over, with its tags (a union by id: nothing is lost,
 *    and nothing here is overwritten from the old copy).
 *  - Every change is also written to the old store (a mirror), so the old
 *    store stays complete. Turning the pilot off (localStorage
 *    `midicurator.store = "legacy"`, see useDatabase) goes straight back to
 *    it with every clip, tag and edit in place.
 *  - Entries this build can't read (another kind, a newer format, junk)
 *    are left exactly where they are: read once, never rewritten or deleted.
 *
 * Storage itself is a small key–value backend (IdbKv in the browser,
 * MemoryKv in tests), so the logic here is testable without IndexedDB.
 */
import type { Clip, TagRecord } from '../types/clip';
import type { ClipStore } from './clip-store';
import { clipEntry, readClipIndex, tagsByClip } from './clip-index';

/** Where entries live. Keys are clip ids; values are envelopes (or bare clips). */
export interface KvBackend {
  open(): Promise<void>;
  entries(): Promise<Array<[string, unknown]>>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

/** In-memory backend: tests, and a fallback when IndexedDB is unavailable. */
export class MemoryKv implements KvBackend {
  readonly map = new Map<string, unknown>();
  async open(): Promise<void> {}
  async entries(): Promise<Array<[string, unknown]>> {
    return [...this.map.entries()].map(([k, v]) => [k, structuredClone(v)]);
  }
  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, structuredClone(value));
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

export interface EnvelopeStoreReport {
  /** Clips copied in from the old store on this start. */
  copiedFromLegacy: number;
  /** Entries this build left untouched because it can't read them. */
  carried: number;
  /** Writes to the old store that failed (the new store still has them). */
  mirrorErrors: number;
}

export class EnvelopeClipStore implements ClipStore {
  private clips = new Map<string, Clip>();
  private tags: TagRecord[] = [];
  readonly report: EnvelopeStoreReport = { copiedFromLegacy: 0, carried: 0, mirrorErrors: 0 };

  /**
   * @param kv      where envelopes live
   * @param legacy  the old store: copied from at start, mirrored on every change
   */
  constructor(private kv: KvBackend, private legacy?: ClipStore) {}

  async init(): Promise<void> {
    await this.kv.open();
    for (const [key, value] of await this.kv.entries()) {
      const { clips, tags, carried } = readClipIndex([value]);
      if (carried.length > 0 || clips.length === 0) {
        this.report.carried++; // left in place, untouched
        continue;
      }
      const clip = clips[0]!;
      if (clip.id !== key) { this.report.carried++; continue; } // not ours to manage
      this.clips.set(clip.id, clip);
      this.tags.push(...tags);
    }
    if (this.legacy) await this.copyFromLegacy(this.legacy);
  }

  /** Union by id: every old clip this store lacks comes over, with its tags. */
  private async copyFromLegacy(legacy: ClipStore): Promise<void> {
    let oldClips: Clip[];
    let oldTags: Map<string, string[]>;
    try {
      await legacy.init();
      [oldClips, oldTags] = await Promise.all([legacy.getAllClips(), legacy.getAllTagsByClip()]);
    } catch {
      this.legacy = undefined; // no old store (or it won't open): nothing to copy or mirror
      return;
    }
    for (const clip of oldClips) {
      const known = this.clips.has(clip.id);
      const have = new Set(this.tagsOf(clip.id));
      const missing = (oldTags.get(clip.id) ?? []).filter((t) => !have.has(t));
      if (known && missing.length === 0) continue;
      if (!known) this.clips.set(clip.id, clip);
      for (const tag of missing) this.tags.push({ clipId: clip.id, tag, added_at: Date.now() });
      await this.write(clip.id);
      if (!known) this.report.copiedFromLegacy++;
    }
  }

  private tagsOf(clipId: string): string[] {
    return this.tags.filter((t) => t.clipId === clipId).map((t) => t.tag);
  }

  private async write(clipId: string): Promise<void> {
    const clip = this.clips.get(clipId);
    if (!clip) return;
    const tags = this.tagsOf(clipId);
    await this.kv.put(clipId, clipEntry(clip, tags.length > 0 ? tags : undefined));
  }

  private async mirror(op: (legacy: ClipStore) => Promise<void>): Promise<void> {
    if (!this.legacy) return;
    try {
      await op(this.legacy);
    } catch (e) {
      this.report.mirrorErrors++;
      console.warn('[MIDIcurator] old store mirror write failed', e);
    }
  }

  async addClip(clip: Clip): Promise<void> {
    if (this.clips.has(clip.id)) throw new Error(`clip ${clip.id} already exists`);
    this.clips.set(clip.id, clip);
    await this.write(clip.id);
    await this.mirror(async (l) => {
      try { await l.addClip(clip); } catch { await l.updateClip(clip); }
    });
  }

  async getAllClips(): Promise<Clip[]> {
    return [...this.clips.values()];
  }

  async getClip(id: string): Promise<Clip | undefined> {
    return this.clips.get(id);
  }

  async updateClip(clip: Clip): Promise<void> {
    this.clips.set(clip.id, clip);
    await this.write(clip.id);
    await this.mirror((l) => l.updateClip(clip));
  }

  async deleteClip(id: string): Promise<void> {
    const ours = this.clips.delete(id);
    this.tags = this.tags.filter((t) => t.clipId !== id);
    if (ours) await this.kv.delete(id);
    await this.mirror((l) => l.deleteClip(id));
  }

  async addTag(clipId: string, tag: string): Promise<void> {
    if (this.tags.some((t) => t.clipId === clipId && t.tag === tag)) return;
    this.tags.push({ clipId, tag, added_at: Date.now() });
    await this.write(clipId);
    await this.mirror((l) => l.addTag(clipId, tag));
  }

  /** Removes every clip; entries this build can't read stay. */
  async clearAllClips(): Promise<void> {
    const ids = [...this.clips.keys()];
    this.clips.clear();
    this.tags = [];
    for (const id of ids) await this.kv.delete(id);
    await this.mirror((l) => l.clearAllClips());
  }

  async getClipTags(clipId: string): Promise<string[]> {
    return this.tagsOf(clipId);
  }

  async getAllTagsByClip(): Promise<Map<string, string[]>> {
    return tagsByClip(this.tags);
  }
}
