import { apiFetch } from '@/lib/api/client';
import type { ImportResult } from '../server/import';
import type { Page } from '../server/items';
import type { CategoryRecord, ItemRecord, ItemType, PartyRecord, PartySlim, PartyType, UnitRecord } from '../lib/types';
import type { ItemPayload, PartyPayload } from '../lib/screen-logic';

export type { ImportResult, Page };

export const mdKeys = {
  items: (q: unknown) => ['masterdata', 'items', q] as const,
  parties: (q: unknown) => ['masterdata', 'parties', q] as const,
  categories: ['masterdata', 'categories'] as const,
  units: ['masterdata', 'units'] as const,
  all: ['masterdata'] as const,
};

export interface ItemQuery { q: string; type?: ItemType; categoryId?: string; status: 'active' | 'inactive' | 'all'; sort: 'code' | 'name' | 'type' | 'updated'; dir: 'asc' | 'desc'; page: number; pageSize: number }
export interface PartyQuery { q: string; type?: PartyType; status: 'active' | 'inactive' | 'all'; sort: 'code' | 'name' | 'type' | 'updated'; dir: 'asc' | 'desc'; page: number; pageSize: number }

const clean = <T extends object>(q: T) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number>;

export const fetchItems = (q: ItemQuery) => apiFetch<Page<ItemRecord>>('/api/masterdata/items', { query: clean(q) });
export const createItem = (body: ItemPayload) => apiFetch<ItemRecord>('/api/masterdata/items', { method: 'POST', body, mutationId: true });
export const patchItem = (id: string, body: Partial<ItemPayload>) => apiFetch<ItemRecord>(`/api/masterdata/items/${id}`, { method: 'PATCH', body, mutationId: true });
export const setItemActive = (id: string, active: boolean) => apiFetch<ItemRecord>(`/api/masterdata/items/${id}/active`, { method: 'PUT', body: { active }, mutationId: true });

export const fetchParties = (q: PartyQuery) => apiFetch<Page<PartyRecord | PartySlim>>('/api/masterdata/parties', { query: clean(q) });
export const createParty = (body: PartyPayload) => apiFetch<PartyRecord>('/api/masterdata/parties', { method: 'POST', body, mutationId: true });
export const patchParty = (id: string, body: Partial<PartyPayload>) => apiFetch<PartyRecord>(`/api/masterdata/parties/${id}`, { method: 'PATCH', body, mutationId: true });
export const setPartyActive = (id: string, active: boolean) => apiFetch<PartyRecord>(`/api/masterdata/parties/${id}/active`, { method: 'PUT', body: { active }, mutationId: true });

export const fetchCategories = () => apiFetch<CategoryRecord[]>('/api/masterdata/categories', { query: { status: 'all' } });
export const createCategory = (names: Record<string, string>) => apiFetch<CategoryRecord>('/api/masterdata/categories', { method: 'POST', body: { names }, mutationId: true });
export const patchCategory = (id: string, names: Record<string, string>) => apiFetch<CategoryRecord>(`/api/masterdata/categories/${id}`, { method: 'PATCH', body: { names }, mutationId: true });
export const setCategoryActive = (id: string, active: boolean) => apiFetch<CategoryRecord>(`/api/masterdata/categories/${id}/active`, { method: 'PUT', body: { active }, mutationId: true });

export const fetchUnits = () => apiFetch<UnitRecord[]>('/api/masterdata/units');
export const createUnit = (body: { code: string; names: Record<string, string>; dimension: string; factor: string }) => apiFetch<UnitRecord>('/api/masterdata/units', { method: 'POST', body, mutationId: true });
export const patchUnit = (code: string, body: { names?: Record<string, string>; factor?: string }) => apiFetch<UnitRecord>(`/api/masterdata/units/${code}`, { method: 'PATCH', body, mutationId: true });

export const importCsv = (body: { kind: 'items' | 'parties'; csv: string; commit: boolean; onExisting: 'update' | 'skip' | 'error' }) =>
  apiFetch<ImportResult>('/api/masterdata/import', { method: 'POST', body, mutationId: body.commit ? true : undefined });
export const templateUrl = (kind: 'items' | 'parties', locale: string) => `/api/masterdata/template?kind=${kind}&locale=${locale}`;
export const exportUrl = (kind: 'items' | 'parties', locale: string) => `/api/masterdata/export?kind=${kind}&locale=${locale}`;
