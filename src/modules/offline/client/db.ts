import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Snapshot } from './refdata';
import type { BlobItem, OutboxItem } from './types';

export interface SnapshotRecord { data: Snapshot; etag: string | null; savedAt: number }
export interface OfflineSchema extends DBSchema {
  outbox: { key: number; value: OutboxItem; indexes: { id: string } };
  blobs: { key: number; value: BlobItem; indexes: { id: string } };
  refdata: { key: string; value: SnapshotRecord };
  kv: { key: string; value: unknown };
}
export type OfflineDb = IDBPDatabase<OfflineSchema>;
export const DB_NAME = 'rebar-erp-offline';

/** Append a step to change the schema; never edit a released one. */
const upgrades: ((db: OfflineDb) => void)[] = [
  (db) => {
    db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true }).createIndex('id', 'id', { unique: true });
    db.createObjectStore('blobs', { keyPath: 'seq', autoIncrement: true }).createIndex('id', 'id', { unique: true });
    db.createObjectStore('refdata');
    db.createObjectStore('kv');
  },
];
export const DB_VERSION = upgrades.length;

export function openOfflineDb(name = DB_NAME) {
  return openDB<OfflineSchema>(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      for (const step of upgrades.slice(oldVersion)) step(db);
    },
    // A newer app version in another tab must be able to upgrade.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
    },
  });
}
