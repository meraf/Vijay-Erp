export type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** `type` doubles as the first element of the TanStack Query key to invalidate. */
export interface EntityRef { type: string; id?: string }
export interface MutationError { code: string; params?: Record<string, unknown> }

interface Queued {
  /** IndexedDB auto-increment key: the global enqueue order across tabs. */
  seq: number;
  /** Stable identity of the queued item. */
  id: string;
  /** Sent as X-Client-Mutation-Id. Changes only after the server has definitely rejected the item. */
  mutationId: string;
  /** User who created it; null when nobody was registered. */
  ownerId: string | null;
  route: string;
  label: string;
  entity: EntityRef | null;
  attempts: number;
  nextAttemptAt: number;
  error: MutationError | null;
  createdAt: number;
}
export interface OutboxItem extends Queued {
  method: Method;
  body: unknown;
  orderKey: string | null;
  blobIds: string[];
  status: 'pending' | 'sending' | 'failed';
}
export interface BlobItem extends Queued {
  /** 'held' waits for the record that will reference it. */
  status: 'held' | 'pending' | 'sending' | 'failed';
  parentId: string | null;
  /** A Blob, not bytes: browsers load it from disk only when it is read. */
  data: Blob;
  mime: string;
  size: number;
  sha256: string;
  fileName: string;
  fields: Record<string, string>;
}
export type BlobSummary = Omit<BlobItem, 'data'>;

export interface EnqueueInput {
  route: string;
  method: Method;
  body: unknown;
  /** Items sharing a key are delivered strictly in order. */
  orderKey?: string;
  blobIds?: string[];
  /** Already translated description shown in the outbox. */
  label: string;
  entity?: EntityRef;
  /** false: a rejection during this call is returned to the caller and not kept (forms). Default true. */
  keepRejected?: boolean;
}
export type EnqueueResult =
  | { status: 'sent'; id: string; data: unknown }
  | { status: 'queued'; id: string }
  | { status: 'rejected'; id: string; error: MutationError };

export interface BlobMeta {
  route: string;
  fileName: string;
  label: string;
  entity?: EntityRef;
  /** Extra multipart fields. `file` and `sha256` are reserved. */
  fields?: Record<string, string>;
  /**
   * true: the file will be listed in a mutation's `blobIds` and uploads after that record.
   * false: a standalone file that uploads at once and must not be listed in `blobIds`.
   */
  holdForRecord: boolean;
}
export interface OutboxSummary {
  pending: number;
  failed: number;
  held: number;
  /** Everything still only on this device. Warn on logout when above zero. */
  unsent: number;
  otherUser: number;
  paused: boolean;
}
export type OutboxEvent =
  | { type: 'changed' }
  | { type: 'delivered'; kind: 'record' | 'blob'; id: string; entity: EntityRef | null; data: unknown }
  | { type: 'progress'; id: string; loaded: number; total: number };

export class OfflineError extends Error {
  constructor(readonly code: string, readonly params: Record<string, unknown> = {}) {
    super(code);
    this.name = 'OfflineError';
  }
}
