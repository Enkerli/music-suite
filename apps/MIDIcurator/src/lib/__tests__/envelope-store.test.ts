/**
 * EnvelopeClipStore — the browser half of the shared-library pilot. The
 * move from the old IndexedDB store has to be safe and reversible: old clips
 * and tags come over, the old store stays complete (mirrored), unreadable
 * entries are never touched, and a second start changes nothing.
 */
import { describe, expect, it } from 'vitest';
import { validateEnvelope, type LibraryItem } from '@enkerli/library';
import { EnvelopeClipStore, MemoryKv } from '../envelope-store';
import type { ClipStore } from '../clip-store';
import type { Clip } from '../../types/clip';

function clip(n: number, over: Partial<Clip> = {}): Clip {
  return {
    id: `00000000-aaaa-bbbb-cccc-00000000000${n}`,
    filename: `clip${n}.mid`,
    imported_at: 1751630400000 + n,
    bpm: 100 + n,
    gesture: {
      onsets: [0], durations: [480], velocities: [90],
      density: 0.25, syncopation_score: 0, avg_velocity: 90,
      velocity_variance: 0, avg_duration: 480, num_bars: 2,
      ticks_per_bar: 1920, ticks_per_beat: 480,
    },
    harmonic: { pitches: [57, 60, 64], pitchClasses: [0, 4, 9] },
    rating: null,
    notes: '',
    ...over,
  };
}

/** The old store, in memory, with MidiDB's behaviour (add rejects a known id). */
class FakeLegacy implements ClipStore {
  clips = new Map<string, Clip>();
  tags: Array<{ clipId: string; tag: string }> = [];
  failWrites = false;
  async init() {}
  private check() { if (this.failWrites) throw new Error('disk full'); }
  async addClip(c: Clip) { this.check(); if (this.clips.has(c.id)) throw new Error('exists'); this.clips.set(c.id, c); }
  async getAllClips() { return [...this.clips.values()]; }
  async getClip(id: string) { return this.clips.get(id); }
  async updateClip(c: Clip) { this.check(); this.clips.set(c.id, c); }
  async deleteClip(id: string) { this.check(); this.clips.delete(id); this.tags = this.tags.filter((t) => t.clipId !== id); }
  async addTag(clipId: string, tag: string) {
    this.check();
    if (!this.tags.some((t) => t.clipId === clipId && t.tag === tag)) this.tags.push({ clipId, tag });
  }
  async clearAllClips() { this.check(); this.clips.clear(); this.tags = []; }
  async getClipTags(id: string) { return this.tags.filter((t) => t.clipId === id).map((t) => t.tag); }
  async getAllTagsByClip() {
    const m = new Map<string, string[]>();
    for (const t of this.tags) m.set(t.clipId, [...(m.get(t.clipId) ?? []), t.tag]);
    return m;
  }
}

describe('EnvelopeClipStore', () => {
  it('copies old clips and tags in as valid clip envelopes with harmonic facets', async () => {
    const legacy = new FakeLegacy();
    legacy.clips.set(clip(1).id, clip(1));
    legacy.clips.set(clip(2).id, clip(2));
    legacy.tags.push({ clipId: clip(1).id, tag: 'keeper' });
    const kv = new MemoryKv();
    const db = new EnvelopeClipStore(kv, legacy);
    await db.init();

    expect(db.report.copiedFromLegacy).toBe(2);
    expect((await db.getAllClips()).map((c) => c.id).sort()).toEqual([clip(1).id, clip(2).id]);
    expect(await db.getClipTags(clip(1).id)).toEqual(['keeper']);

    const item = kv.map.get(clip(1).id) as LibraryItem;
    expect(validateEnvelope(item).ok).toBe(true);
    expect(item.kind).toBe('clip');
    expect(item.tags).toEqual(['keeper']);
    expect(item.payload).toEqual(clip(1)); // verbatim
    // A, C, E → bits 0, 4, 9 → 1 + 16 + 512
    expect(item.facets).toMatchObject({ bpm: 101, pcs: 529, bars: 2, leadsheet: false });
  });

  it('a second start copies nothing and changes nothing', async () => {
    const legacy = new FakeLegacy();
    legacy.clips.set(clip(1).id, clip(1));
    const kv = new MemoryKv();
    await new EnvelopeClipStore(kv, legacy).init();
    const before = structuredClone([...kv.map.entries()]);

    const again = new EnvelopeClipStore(kv, legacy);
    await again.init();
    expect(again.report.copiedFromLegacy).toBe(0);
    expect([...kv.map.entries()]).toEqual(before);
  });

  it('mirrors every change into the old store, so going back loses nothing', async () => {
    const legacy = new FakeLegacy();
    const db = new EnvelopeClipStore(new MemoryKv(), legacy);
    await db.init();

    await db.addClip(clip(1));
    await db.addClip(clip(2));
    await db.updateClip({ ...clip(1), rating: 5 });
    await db.addTag(clip(1).id, 'jazz');
    await db.deleteClip(clip(2).id);

    expect(await legacy.getAllClips()).toEqual([{ ...clip(1), rating: 5 }]);
    expect(await legacy.getClipTags(clip(1).id)).toEqual(['jazz']);
    expect(db.report.mirrorErrors).toBe(0);
  });

  it('keeps working when the old store fails, and catches up on the next start', async () => {
    const legacy = new FakeLegacy();
    const kv = new MemoryKv();
    const db = new EnvelopeClipStore(kv, legacy);
    await db.init();
    legacy.failWrites = true;
    await db.addClip(clip(1));
    expect(db.report.mirrorErrors).toBe(1);
    expect((await db.getAllClips()).map((c) => c.id)).toEqual([clip(1).id]);

    // Next start: the new store still has it, and the old one never lost anything it had.
    legacy.failWrites = false;
    const next = new EnvelopeClipStore(kv, legacy);
    await next.init();
    expect((await next.getAllClips()).map((c) => c.id)).toEqual([clip(1).id]);
  });

  it('merges tags added in the old store while the pilot was off', async () => {
    const legacy = new FakeLegacy();
    const kv = new MemoryKv();
    const db = new EnvelopeClipStore(kv, legacy);
    await db.init();
    await db.addClip(clip(1));
    await db.addTag(clip(1).id, 'a');

    // Pilot off: someone tags and adds in the old store directly.
    legacy.tags.push({ clipId: clip(1).id, tag: 'b' });
    legacy.clips.set(clip(3).id, clip(3));

    const back = new EnvelopeClipStore(kv, legacy);
    await back.init();
    expect((await back.getClipTags(clip(1).id)).sort()).toEqual(['a', 'b']);
    expect(back.report.copiedFromLegacy).toBe(1);
    expect((kv.map.get(clip(1).id) as LibraryItem).tags?.sort()).toEqual(['a', 'b']);
  });

  it('never touches entries it cannot read, even on clear', async () => {
    const kv = new MemoryKv();
    const future = { envelope: 'enkerli-library-item', kind: 'phrase', id: 'from-a-newer-build' };
    kv.map.set('future', future);
    kv.map.set('junk', 42);
    const db = new EnvelopeClipStore(kv);
    await db.init();
    expect(db.report.carried).toBe(2);
    expect(await db.getAllClips()).toEqual([]);

    await db.addClip(clip(1));
    await db.clearAllClips();
    expect([...kv.map.keys()].sort()).toEqual(['future', 'junk']);
    expect(kv.map.get('future')).toEqual(future);
  });

  it('works with no old store at all', async () => {
    class Broken extends FakeLegacy { override async init() { throw new Error('no IndexedDB'); } }
    const broken = new Broken();
    const db = new EnvelopeClipStore(new MemoryKv(), broken);
    await db.init();
    await db.addClip(clip(1));
    expect((await db.getAllClips()).length).toBe(1);
    expect(db.report.mirrorErrors).toBe(0);
  });
});
