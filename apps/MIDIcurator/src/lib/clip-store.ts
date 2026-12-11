import type { Clip } from '../types/clip';

/** What every clip store offers the app (MidiDB, BridgeDB, EnvelopeClipStore). */
export interface ClipStore {
  init(): Promise<unknown>;
  addClip(clip: Clip): Promise<void>;
  getAllClips(): Promise<Clip[]>;
  getClip(id: string): Promise<Clip | undefined>;
  updateClip(clip: Clip): Promise<void>;
  deleteClip(id: string): Promise<void>;
  addTag(clipId: string, tag: string): Promise<void>;
  clearAllClips(): Promise<void>;
  getClipTags(clipId: string): Promise<string[]>;
  getAllTagsByClip(): Promise<Map<string, string[]>>;
}
