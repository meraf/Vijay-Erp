import type { BlobSummary, OutboxItem, OutboxSummary } from '../client/types';
import type { ConnectivityStatus } from '../client/connectivity';
import type { HeadOfficeState, SaveState } from './save-state';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** Colour is never the only signal: every tone is also carried by an icon and a translated label. */
export const saveStateTone: Record<SaveState, Tone> = {
  device: 'warning',
  server: 'info',
  head_office: 'success',
  attention: 'danger',
};

export type ChipLevel = 'ok' | 'pending' | 'failed' | 'offline' | 'unreachable';

/** What the header chip shows. A problem with an item outranks the connection state; the connection outranks "waiting". */
export function chipLevel(status: ConnectivityStatus, summary: Pick<OutboxSummary, 'pending' | 'failed' | 'held'> | null): ChipLevel {
  if (summary && summary.failed > 0) return 'failed';
  if (status === 'offline') return 'offline';
  if (status === 'server_unreachable') return 'unreachable';
  if (summary && summary.pending + summary.held > 0) return 'pending';
  return 'ok';
}

export const chipTone: Record<ChipLevel, Tone> = {
  ok: 'success', pending: 'info', failed: 'danger', offline: 'warning', unreachable: 'warning',
};

export const headOfficeTone: Record<HeadOfficeState, Tone> = {
  not_configured: 'neutral', synced: 'success', pending: 'info', error: 'danger', unreachable: 'warning',
};

/** Count shown on the chip: everything that still lives only on this device. */
export const chipCount = (summary: Pick<OutboxSummary, 'unsent'> | null) => summary?.unsent ?? 0;

export interface OutboxRow {
  id: string;
  kind: 'record' | 'file';
  label: string;
  status: 'held' | 'pending' | 'sending' | 'failed';
  errorCode: string | null;
  errorParams: Record<string, unknown>;
  attempts: number;
  createdAt: number;
  nextAttemptAt: number;
  route: string;
  method: string | null;
  body: unknown;
  fileName: string | null;
  size: number | null;
  /** The user who created it is somebody else; it is sent when that user signs in. */
  foreign: boolean;
  parentId: string | null;
}

const statusRank = { failed: 0, sending: 1, pending: 2, held: 3 } as const;

/** One list for records and files: problems first, then in the order they were made. */
export function buildRows(view: { records: OutboxItem[]; blobs: BlobSummary[] }, userId: string | null): OutboxRow[] {
  const foreign = (ownerId: string | null) => ownerId !== null && ownerId !== userId;
  const records = view.records.map<OutboxRow>((item) => ({
    id: item.id, kind: 'record', label: item.label, status: item.status,
    errorCode: item.error?.code ?? null, errorParams: item.error?.params ?? {}, attempts: item.attempts,
    createdAt: item.createdAt, nextAttemptAt: item.nextAttemptAt, route: item.route, method: item.method, body: item.body,
    fileName: null, size: null, foreign: foreign(item.ownerId), parentId: null,
  }));
  const files = view.blobs.map<OutboxRow>((item) => ({
    id: item.id, kind: 'file', label: item.label, status: item.status,
    errorCode: item.error?.code ?? null, errorParams: item.error?.params ?? {}, attempts: item.attempts,
    createdAt: item.createdAt, nextAttemptAt: item.nextAttemptAt, route: item.route, method: null, body: null,
    fileName: item.fileName, size: item.size, foreign: foreign(item.ownerId), parentId: item.parentId,
  }));
  return [...records, ...files].sort((a, b) => statusRank[a.status] - statusRank[b.status] || a.createdAt - b.createdAt);
}

export const canRetry = (row: OutboxRow) => !row.foreign && (row.status === 'failed' || row.status === 'pending');
/** Only a record that the server rejected has a body worth correcting. */
export const canEdit = (row: OutboxRow) => !row.foreign && row.kind === 'record' && row.status === 'failed';
export const canDiscard = (row: OutboxRow) => !row.foreign && row.status !== 'sending';

/** Translation key under `offline.errors`; unknown server codes fall back to the generic rejection text. */
export function errorKey(code: string | null, known: (key: string) => boolean): string | null {
  if (!code) return null;
  return known(code) ? code : 'rejected';
}

/** The sign-in banner: sending is paused, or an item is waiting for a session. */
export const needsSignIn = (summary: Pick<OutboxSummary, 'paused'> | null, rows: readonly OutboxRow[]) =>
  Boolean(summary?.paused) || rows.some((row) => row.errorCode === 'auth_required');

export type JsonParse = { ok: true; value: unknown } | { ok: false };
export function parseBody(text: string): JsonParse {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

export const exportFileName = (now: Date) => `outbox-failed-${now.toISOString().replace(/[:.]/g, '-')}.json`;

/** Whole percent, never above 100, for the upload bar. */
export const percent = (fraction: number | undefined) => Math.max(0, Math.min(100, Math.round((fraction ?? 0) * 100)));
