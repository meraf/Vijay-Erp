import { newId } from '@/lib/ids';
import type { OfflineDb } from './db';

export type Exclusive = <T>(fn: () => Promise<T>) => Promise<T>;
interface Lease { holder: string; until: number }
const TTL_MS = 90_000; // Generous: hidden tabs have throttled timers.
const POLL_MS = 100;

/** One holder across all tabs: Web Locks, or an atomic IndexedDB lease where they are missing. */
export function createExclusive(name: string, open: () => Promise<OfflineDb>, locks: LockManager | undefined = globalThis.navigator?.locks): Exclusive {
  if (locks) return <T>(fn: () => Promise<T>) => locks.request(name, () => fn()) as Promise<T>;
  const key = `lease:${name}`;
  return async <T>(fn: () => Promise<T>) => {
    const holder = newId();
    const db = await open();
    const claim = async () => {
      const tx = db.transaction('kv', 'readwrite');
      const lease = (await tx.store.get(key)) as Lease | undefined;
      const free = !lease || lease.holder === holder || lease.until <= Date.now();
      if (free) await tx.store.put({ holder, until: Date.now() + TTL_MS }, key);
      await tx.done;
      return free;
    };
    while (!(await claim())) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const heartbeat = setInterval(() => void claim(), TTL_MS / 3);
    try {
      return await fn();
    } finally {
      clearInterval(heartbeat);
      const tx = db.transaction('kv', 'readwrite');
      if (((await tx.store.get(key)) as Lease | undefined)?.holder === holder) await tx.store.delete(key);
      await tx.done;
    }
  };
}
