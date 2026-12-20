import { apiFetch } from '@/lib/api/client';
import type { AlertRuleRow, ItemLedger, LedgerRow, LotRow, MovementDetail, MovementRow, Page, ReasonRow, StockOverview } from '../server/queries';
import type { CountLine, CountSession } from '../server/counts';
import type { PostMovementValues } from '../lib/schema';

export type { AlertRuleRow, ItemLedger, LedgerRow, LotRow, MovementDetail, MovementRow, Page, ReasonRow, StockOverview };

export const invKeys = {
  all: ['inventory'] as const,
  stock: (q: unknown) => ['inventory', 'stock', q] as const,
  ledger: (id: string, q: unknown) => ['inventory', 'ledger', id, q] as const,
  movement: (id: string) => ['inventory', 'movement', id] as const,
  lots: (q: unknown) => ['inventory', 'lots', q] as const,
  reasons: (kind: string) => ['inventory', 'reasons', kind] as const,
  counts: (q: unknown) => ['inventory', 'counts', q] as const,
  count: (id: string) => ['inventory', 'count', id] as const,
  rules: ['inventory', 'rules'] as const,
};

const clean = <T extends object>(q: T) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number | boolean>;

export interface StockParams { q: string; type?: string; level: 'all' | 'ok' | 'low' | 'out' | 'attention'; sort: 'code' | 'name' | 'onHand' | 'level'; dir: 'asc' | 'desc'; page: number; pageSize: number }
export const fetchStock = (q: StockParams) => apiFetch<StockOverview>('/api/inventory/stock', { query: clean(q) });
export const fetchLedger = (itemId: string, q: { from?: string; to?: string; page: number; pageSize: number }) => apiFetch<ItemLedger>(`/api/inventory/items/${itemId}/ledger`, { query: clean(q) });
export const fetchMovement = (id: string) => apiFetch<MovementDetail>(`/api/inventory/movements/${id}`);
export const fetchLots = (q: { itemId: string; onlyOpen: boolean; page: number; pageSize: number }) => apiFetch<Page<LotRow>>('/api/inventory/lots', { query: clean(q) });
export const fetchReasons = (kind: string) => apiFetch<ReasonRow[]>('/api/inventory/reasons', { query: { kind } });
export const reverseMovement = (id: string, body: { reason: string; reasonCodeId?: string }) => apiFetch<MovementRow>(`/api/inventory/movements/${id}/reverse`, { method: 'POST', body, mutationId: true });

export type MovementBody = Omit<PostMovementValues, 'id'>;
export const RECEIVE_ROUTE = '/api/inventory/movements/receive';
export const DISPATCH_ROUTE = '/api/inventory/movements/dispatch';
export const ADJUST_ROUTE = '/api/inventory/movements/adjust';

export interface PostResult { movements: MovementRow[]; warnings: { code: string; params?: Record<string, unknown> }[]; replayed: boolean }

export interface CountParams { status?: string; page: number; pageSize: number }
export const fetchCounts = (q: CountParams) => apiFetch<Page<import('../server/queries').CountListRow>>('/api/inventory/counts', { query: clean(q) });
export interface CountView {
  session: CountSession;
  blindHidden: boolean;
  lines: (CountLine & { item: { code: string; names: Record<string, string>; baseUnit: string } | null })[];
}
export const fetchCount = (id: string) => apiFetch<CountView>(`/api/inventory/counts/${id}`);
export const createCount = (body: { itemIds?: string[]; blind: boolean; note?: string }) => apiFetch<CountSession>('/api/inventory/counts', { method: 'POST', body, mutationId: true });
export const countAction = (id: string, action: 'start' | 'submit' | 'reopen' | 'approve') => apiFetch<unknown>(`/api/inventory/counts/${id}/${action}`, { method: 'POST', mutationId: true });
export const cancelCount = (id: string, reason: string) => apiFetch<unknown>(`/api/inventory/counts/${id}/cancel`, { method: 'POST', body: { reason }, mutationId: true });
export const recordCounts = (id: string, entries: { lineId: string; countedQty: string; note?: string }[]) => apiFetch<unknown>(`/api/inventory/counts/${id}/record`, { method: 'POST', body: entries, mutationId: true });

export const fetchRules = () => apiFetch<AlertRuleRow[]>('/api/inventory/alert-rules');
export const saveRule = (body: { itemId?: string | null; minLevel: string | null; notifyRoles: string[]; isActive: boolean }) => apiFetch<AlertRuleRow>('/api/inventory/alert-rules', { method: 'PUT', body, mutationId: true });
export const deleteRule = (id: string) => apiFetch<{ id: string }>(`/api/inventory/alert-rules/${id}`, { method: 'DELETE', mutationId: true });
