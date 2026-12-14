'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { deriveSaveState, type HeadOfficeStatus, type LocalState } from '../lib/save-state';
import type { ConnectivityState } from './connectivity';
import type { RefKind, RefResult, Snapshot } from './refdata';
import { offlineRuntime } from './runtime';
import { OfflineError, type EnqueueInput, type EnqueueResult } from './types';

const SERVER_CONNECTIVITY: ConnectivityState = { status: 'online', lastSuccessAt: null };
const watchConnectivity = (notify: () => void) => offlineRuntime().connectivity.subscribe(notify);
const readConnectivity = () => offlineRuntime().connectivity.get();
export const useConnectivity = () => useSyncExternalStore(watchConnectivity, readConnectivity, () => SERVER_CONNECTIVITY);

const watchView = (notify: () => void) => offlineRuntime().view.subscribe(notify);
const readView = () => offlineRuntime().view.get();
/** The device queue; null until IndexedDB has been read. */
export const useOutbox = () => useSyncExternalStore(watchView, readView, () => null);

/** Mount once in the signed-in layout: starts delivery and refreshes queries when items arrive. */
export function useOutboxSync() {
  const client = useQueryClient();
  useEffect(() => offlineRuntime().subscribe((event) => {
    if (event.type === 'delivered' && event.entity) void client.invalidateQueries({ queryKey: [event.entity.type] });
  }), [client]);
}

export type SavedResult = Extract<EnqueueResult, { status: 'sent' | 'queued' }>;
/** For forms. A rejection arrives as `error` (an OfflineError with the server's code). */
export function useOfflineMutation<V>(options: {
  request: (variables: V) => Omit<EnqueueInput, 'keepRejected'>;
  onSaved?: (result: SavedResult, variables: V) => void;
}) {
  return useMutation<SavedResult, OfflineError, V>({
    networkMode: 'always', // TanStack Query would otherwise pause while offline.
    mutationFn: async (variables) => {
      const result = await offlineRuntime().outbox.enqueue({ ...options.request(variables), keepRejected: false });
      if (result.status === 'rejected') throw new OfflineError(result.error.code, result.error.params);
      return result;
    },
    onSuccess: (result, variables) => options.onSaved?.(result, variables),
  });
}

/** Cached reference data first, then a silent refresh. */
export function useRefData<K extends RefKind>(kind: K) {
  const client = useQueryClient();
  const { status } = useConnectivity();
  const [result, setResult] = useState<RefResult | null>(null);
  const query = useQuery({
    queryKey: ['refdata'],
    queryFn: () => offlineRuntime().refData.read(),
    networkMode: 'always',
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const refresh = useCallback(async () => {
    const next = await offlineRuntime().refData.refresh();
    setResult(next);
    if (next !== 'unavailable') await client.invalidateQueries({ queryKey: ['refdata'] });
    return next;
  }, [client]);
  useEffect(() => { void refresh().catch(reportError); }, [refresh, status]);

  const cached = query.data ?? null;
  return {
    data: cached?.data[kind] as Snapshot[K] | undefined,
    savedAt: cached?.savedAt ?? null,
    isLoading: query.isPending || (!cached && result === null),
    /** Set only when there is nothing to show. */
    error: !cached && result === 'unavailable' ? new OfflineError('network_error') : null,
    refresh,
  };
}

async function fetchHeadOffice(): Promise<HeadOfficeStatus> {
  const response = await fetch('/api/sync/status', { cache: 'no-store' });
  const body = (await response.json()) as { ok: boolean; data: HeadOfficeStatus };
  if (!response.ok || !body.ok) throw new OfflineError('server_error');
  return body.data;
}
export const useHeadOfficeStatus = () =>
  useQuery({ queryKey: ['sync-status'], queryFn: fetchHeadOffice, refetchInterval: 60_000 });

/**
 * State for one record. `recordId` is the id returned by enqueue; `savedAt` is when the
 * server stored it. Returns null while the device queue is still loading.
 */
export function useSaveState(recordId: string | null, savedAt: number | null) {
  const view = useOutbox();
  const head = useHeadOfficeStatus().data ?? null;
  if (!view) return null;
  const mine = recordId
    ? [...view.records.filter((r) => r.id === recordId), ...view.blobs.filter((b) => b.parentId === recordId)]
    : [];
  const local: LocalState = mine.some((item) => item.status === 'failed') ? 'failed' : mine.length ? 'unsent' : 'none';
  return deriveSaveState(local, savedAt, head);
}
