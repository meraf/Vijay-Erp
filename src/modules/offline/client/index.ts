'use client';

import { offlineRuntime } from './runtime';
import type { BlobMeta, EnqueueInput } from './types';

export const enqueueMutation = (input: EnqueueInput) => offlineRuntime().outbox.enqueue(input);
export const queueBlobUpload = (blob: Blob, meta: BlobMeta) => offlineRuntime().outbox.queueBlob(blob, meta);

export { offlineRuntime, type OutboxView } from './runtime';
export { encodeJpegUnder, IMAGE_TARGET_BYTES } from './encode-jpeg';
export { MAX_BLOB_BYTES } from './outbox';
export {
  useConnectivity, useHeadOfficeStatus, useOfflineMutation, useOutbox, useOutboxSync, useRefData, useSaveState,
  type SavedResult,
} from './hooks';
export type { ConnectivityState, ConnectivityStatus } from './connectivity';
export type { RefKind, Snapshot } from './refdata';
export type { HeadOfficeState, HeadOfficeStatus, SaveState } from '../lib/save-state';
export {
  OfflineError, type BlobMeta, type BlobSummary, type EnqueueInput, type EnqueueResult, type EntityRef,
  type MutationError, type OutboxItem, type OutboxSummary,
} from './types';
export { SaveStateBadge, SaveStateLabel, type SaveStateBadgeProps } from '../components/save-state-badge';
export { SyncStatusChip } from '../components/sync-status-chip';
