/** Head-office states. Chapter 15 reports them from /api/sync/status. */
export type HeadOfficeState = 'not_configured' | 'synced' | 'pending' | 'error' | 'unreachable';
export interface HeadOfficeStatus {
  headOffice: HeadOfficeState;
  /** Everything saved on the plant server up to this instant has reached head office. */
  lastSyncedAt: string | null;
  pending: number;
}
export type LocalState = 'failed' | 'unsent' | 'none';
export type SaveState = 'device' | 'server' | 'head_office' | 'attention';

/** Never claims more than is known: without proof of sync a record is only "on the server". */
export function deriveSaveState(local: LocalState, savedAt: number | null, head: HeadOfficeStatus | null): SaveState {
  if (local === 'failed') return 'attention';
  if (local === 'unsent') return 'device';
  if (head && head.headOffice !== 'not_configured' && head.lastSyncedAt && savedAt !== null && Date.parse(head.lastSyncedAt) >= savedAt) return 'head_office';
  return 'server';
}
