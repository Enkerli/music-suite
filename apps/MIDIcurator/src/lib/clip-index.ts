/**
 * MIDIcurator's clips as @enkerli/library index entries — the one place both
 * clip stores (BridgeDB in the plugin, EnvelopeClipStore in the browser)
 * turn a Clip plus its tags into an envelope and back.
 *
 * The never-lose rules themselves are shared (readIndex / writeIndex in
 * @enkerli/library); this file only says what a clip is: kind "clip", the
 * Clip carried verbatim, tags as envelope tags, harmonic facets alongside
 * bpm / rating / flagged.
 */
import {
  readIndex, writeIndex, toIndexEntry, unwrapClip, wrapClip,
  type ClipLike, type IndexSpec, type LibraryItem,
} from '@enkerli/library';
import type { Clip, TagRecord } from '../types/clip';
import { clipFacets } from './clip-facets';

/** A Clip stored without an envelope (legacy, or a wrap that failed validation). */
export function isBareClip(x: unknown): x is Clip {
  const c = x as Partial<Clip> | null;
  return !!c && typeof c === 'object' &&
    typeof c.id === 'string' && typeof c.filename === 'string' && !!c.gesture;
}

export const CLIP_INDEX: IndexSpec<Clip> = {
  kind: 'clip',
  unwrap: (item) => unwrapClip(item) as unknown as Clip,
  isBare: isBareClip,
};

export function wrapClipItem(clip: Clip, tags?: string[]): LibraryItem {
  return wrapClip(clip as unknown as ClipLike, {
    ...(tags !== undefined && { tags }),
    facets: clipFacets(clip),
  });
}

/** One clip as one entry: its envelope, or the bare Clip if the envelope would be invalid. */
export function clipEntry(clip: Clip, tags?: string[]): LibraryItem | Clip {
  return toIndexEntry(clip, (c) => wrapClipItem(c, tags));
}

export interface ClipIndex {
  clips: Clip[];
  tags: TagRecord[];
  /** Entries that aren't clips this build can read — kept verbatim. */
  carried: unknown[];
}

export function readClipIndex(entries: readonly unknown[]): ClipIndex {
  const { values, carried } = readIndex(entries, CLIP_INDEX);
  const byId = new Map<string, Clip>();
  const tags: TagRecord[] = [];
  for (const { value, item } of values) {
    byId.set(value.id, value); // a repeated id: the later entry wins
    if (item) {
      const at = Date.parse(item.savedAt) || Date.now();
      for (const tag of item.tags ?? []) tags.push({ clipId: value.id, tag, added_at: at });
    }
  }
  return { clips: [...byId.values()], tags, carried };
}

export function tagsByClip(tags: readonly TagRecord[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const t of tags) {
    if (!map.has(t.clipId)) map.set(t.clipId, []);
    map.get(t.clipId)!.push(t.tag);
  }
  return map;
}

export function writeClipIndex(
  clips: readonly Clip[], tags: readonly TagRecord[], carried: readonly unknown[] = [],
): unknown[] {
  const byClip = tagsByClip(tags);
  return writeIndex(clips, (c) => wrapClipItem(c, byClip.get(c.id)), carried);
}
