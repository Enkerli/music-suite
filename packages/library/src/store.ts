/**
 * Index rules — how an app reads and writes a list of library entries
 * without ever losing one (LIBRARY_SPEC §3, "never lose data").
 *
 * ProgGenie's library.js and MIDIcurator's BridgeDB each wrote these rules by
 * hand; this is the shared copy (pilot: MIDIcurator first, 2026-12). It is
 * still storage-free: where the entries live (localStorage, IndexedDB, a
 * bridge-owned file, a directory) stays the app's concern. What is shared is
 * the judgement about each entry:
 *
 *   readIndex   — sort raw entries into values this app understands (from
 *                 valid envelopes of its kind, or bare legacy values) and
 *                 everything else, which is CARRIED: kept verbatim so an
 *                 item written by a newer build survives a round-trip
 *                 through an older one.
 *   toIndexEntry — wrap a value for storage, but store it bare when its
 *                 envelope would not validate: a bare value is still
 *                 readable (readIndex recognises it), a malformed envelope
 *                 or a dropped value is not.
 */
import { validateEnvelope, type Kind, type LibraryItem } from "./index.js";

/** True for anything shaped like an envelope (valid or not). */
export function isEnvelope(x: unknown): x is LibraryItem {
  return !!x && typeof x === "object" &&
    (x as { envelope?: unknown }).envelope === "enkerli-library-item";
}

export interface IndexSpec<T> {
  /** The one kind this reader understands; other kinds are carried. */
  kind: Kind;
  /** Recover the app value from a valid envelope of `kind`. */
  unwrap(item: LibraryItem): T;
  /** Recognise a bare (never wrapped, or stored bare) value. */
  isBare?(x: unknown): x is T;
}

export interface IndexValue<T> {
  value: T;
  /** The envelope it came from; absent for a bare value. */
  item?: LibraryItem;
}

export interface IndexRead<T> {
  values: IndexValue<T>[];
  /** Entries this reader can't use, in their original order, verbatim. */
  carried: unknown[];
}

export function readIndex<T>(entries: readonly unknown[], spec: IndexSpec<T>): IndexRead<T> {
  const values: IndexValue<T>[] = [];
  const carried: unknown[] = [];
  for (const entry of entries) {
    if (isEnvelope(entry) && entry.kind === spec.kind && validateEnvelope(entry).ok) {
      try {
        values.push({ value: spec.unwrap(entry), item: entry });
      } catch {
        carried.push(entry); // a valid envelope we still can't open: keep it
      }
    } else if (!isEnvelope(entry) && spec.isBare?.(entry)) {
      values.push({ value: entry });
    } else {
      carried.push(entry);
    }
  }
  return { values, carried };
}

/** The envelope for `value`, or `value` itself when the envelope would be invalid. */
export function toIndexEntry<T>(value: T, wrap: (v: T) => LibraryItem): LibraryItem | T {
  try {
    const item = wrap(value);
    return validateEnvelope(item).ok ? item : value;
  } catch {
    return value;
  }
}

/** A whole index: every value as an entry, then the carried entries. */
export function writeIndex<T>(
  values: readonly T[], wrap: (v: T) => LibraryItem, carried: readonly unknown[] = [],
): unknown[] {
  return [...values.map((v) => toIndexEntry(v, wrap)), ...carried];
}
