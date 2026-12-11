/**
 * IdbKv — an IndexedDB key–value backend for EnvelopeClipStore.
 *
 * A database of its own ("MidiCurator-library"), so the old "MidiCurator"
 * database is never upgraded: an older build can still open it, which is
 * what makes turning the pilot off safe. One object store, out-of-line keys
 * (clip ids), values are envelopes as plain JSON-compatible objects.
 */
import type { KvBackend } from './envelope-store';

export class IdbKv implements KvBackend {
  private db: IDBDatabase | null = null;

  constructor(private dbName = 'MidiCurator-library', private storeName = 'items') {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) db.createObjectStore(this.storeName);
      };
      request.onsuccess = () => { this.db = request.result; resolve(); };
    });
  }

  entries(): Promise<Array<[string, unknown]>> {
    return new Promise((resolve, reject) => {
      const out: Array<[string, unknown]> = [];
      const tx = this.db!.transaction([this.storeName], 'readonly');
      const cursor = tx.objectStore(this.storeName).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (c) { out.push([String(c.key), c.value]); c.continue(); }
      };
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
    });
  }

  put(key: string, value: unknown): Promise<void> {
    return this.write((s) => s.put(value, key));
  }

  delete(key: string): Promise<void> {
    return this.write((s) => s.delete(key));
  }

  private write(op: (store: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db!.transaction([this.storeName], 'readwrite');
      op(tx.objectStore(this.storeName));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
