import type { BackupItem } from '../../../../scripts/lib/backup-ops.mjs';

export type BackupState = 'verified' | 'damaged' | 'unchecked';
export const stateOf = (b: Pick<BackupItem, 'damaged' | 'verifiedAt'>): BackupState =>
  b.damaged ? 'damaged' : b.verifiedAt ? 'verified' : 'unchecked';

/** Search matches the file name or the date (YYYY-MM-DD); the state filter is optional. */
export function filterBackups(items: readonly BackupItem[], search: string, state: BackupState | 'all'): BackupItem[] {
  const needle = search.trim().toLowerCase();
  return items.filter((b) =>
    (state === 'all' || stateOf(b) === state) && (!needle || b.name.toLowerCase().includes(needle) || b.createdAt.slice(0, 10).includes(needle)));
}

/** True when the newest good backup is older than a day and a half (a nightly run was missed). */
export function isOverdue(items: readonly BackupItem[], now: number): boolean {
  const newest = items.find((b) => !b.damaged);
  return !newest || now - Date.parse(newest.createdAt) > 36 * 3_600_000;
}
