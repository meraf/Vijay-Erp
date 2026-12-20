import { apiFetch } from '@/lib/api/client';
import type { BatchSettingsValues } from '../lib/schema';
import type { BatchStatus, BatchWithProduct, BundleRow, ConsumptionRow, OutputRow, StatusEventRow } from '../lib/types';
import type { BatchTrace, LotTrace } from '../lib/trace-types';

/** What JSON does to the engine types: dates arrive as ISO strings. */
export type Wire<T> = T extends Date ? string : T extends readonly (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;

export type BatchView = Wire<BatchWithProduct>;
export interface BatchListPage { rows: BatchView[]; total: number; page: number; pageSize: number }
export interface BatchDetail {
  batch: BatchView;
  events: Wire<StatusEventRow>[];
  consumptions: Wire<ConsumptionRow>[];
  outputs: Wire<OutputRow>[];
  bundles: Wire<BundleRow>[];
  allowedStatuses: BatchStatus[];
  canOverride: boolean;
}
export type ScanResult = BatchView;
export type BatchSettingsView = BatchSettingsValues;

export interface ListParams { search: string; status: BatchStatus[]; productItemId: string; from: string; to: string; sort: 'production_date' | 'batch_no' | 'created_at'; dir: 'asc' | 'desc'; page: number; pageSize: number }

export const batKeys = {
  all: ['batches'] as const,
  list: (q: unknown) => ['batches', 'list', q] as const,
  detail: (id: string) => ['batches', 'detail', id] as const,
  settings: ['batches', 'settings'] as const,
  trace: (q: unknown) => ['batches', 'trace', q] as const,
  lots: (itemId: string) => ['batches', 'lots', itemId] as const,
};

export const fetchBatches = (q: ListParams) => apiFetch<BatchListPage>('/api/batches', {
  query: {
    ...(q.search ? { search: q.search } : {}), ...(q.status.length ? { status: q.status.join(',') } : {}), ...(q.productItemId ? { productItemId: q.productItemId } : {}),
    ...(q.from ? { from: q.from } : {}), ...(q.to ? { to: q.to } : {}), sort: q.sort, dir: q.dir, page: q.page, pageSize: q.pageSize,
  },
});
export const fetchBatch = (id: string) => apiFetch<BatchDetail>(`/api/batches/${id}`);
export const fetchBatchSettings = () => apiFetch<BatchSettingsView>('/api/batches/settings');
export const fetchBatchTrace = (id: string) => apiFetch<Wire<BatchTrace>>(`/api/batches/${id}/trace`);
export const fetchLotTrace = (q: { lotId?: string; lotNo?: string }) => apiFetch<Wire<LotTrace>>('/api/batches/trace/lot', { query: q });
export const fetchWeighbridgeTrace = (id: string) => apiFetch<Wire<LotTrace>>(`/api/batches/trace/weighbridge/${id}`);
export const scanCode = (code: string) => apiFetch<ScanResult>('/api/batches/scan', { query: { code } });

export const CREATE_ROUTE = '/api/batches';
export const issueRoute = (id: string) => `/api/batches/${id}/issue`;
export const outputRoute = (id: string) => `/api/batches/${id}/output`;
export const statusRoute = (id: string) => `/api/batches/${id}/status`;
export const postStatus = (id: string, body: { to: BatchStatus; reason?: string }) => apiFetch<unknown>(statusRoute(id), { method: 'POST', body, mutationId: true });
export const postReverseConsumption = (id: string, reason: string) => apiFetch<unknown>(`/api/batches/consumptions/${id}/reverse`, { method: 'POST', body: { reason }, mutationId: true });
export const postReverseOutput = (id: string, reason: string) => apiFetch<unknown>(`/api/batches/outputs/${id}/reverse`, { method: 'POST', body: { reason }, mutationId: true });
export const postLabelsPrinted = (id: string, body: { batch: boolean; bundleIds: string[] }) => apiFetch<unknown>(`/api/batches/${id}/labels/printed`, { method: 'POST', body, mutationId: true });
export const patchBatch = (id: string, body: Record<string, unknown>) => apiFetch<unknown>(`/api/batches/${id}`, { method: 'PATCH', body, mutationId: true });
export interface LotOption { id: string; lotNo: string; receivedAt: string; qtyRemaining: string; closed: boolean; supplierLotNo: string | null; supplierCode: string | null }
/** Open lots of an item (up to 200) for the FIFO suggestion and manual picks. */
export const fetchOpenLots = async (itemId: string): Promise<LotOption[]> => {
  const page = await apiFetch<{ rows: LotOption[] }>('/api/inventory/lots', { query: { itemId, onlyOpen: true, page: 1, pageSize: 200 } });
  return page.rows;
};
export const labelsUrl = (id: string, q: { format: 'pdf' | 'zpl'; batch: boolean; bundles?: string }) => {
  const p = new URLSearchParams({ format: q.format });
  if (q.batch) p.set('batch', '1');
  if (q.bundles) p.set('bundles', q.bundles);
  return `/api/batches/${id}/labels?${p.toString()}`;
};
