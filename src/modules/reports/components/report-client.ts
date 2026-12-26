import { apiFetch } from '@/lib/api/client';
import type { FilterField } from '../lib/filter-fields';
import type { ReportView } from '../server/run';

export type { FilterField, ReportView };
export interface ReportPage { report: { id: string; titleKey: string; group: string }; fields: FilterField[]; view: ReportView }
export interface Preset { id: string; name: string; filters: Record<string, string> }
export interface ReportListItem { id: string; titleKey: string; group: string }

export const reportKeys = {
  list: ['reports', 'list'] as const,
  view: (id: string, query: unknown) => ['reports', id, 'view', query] as const,
  presets: (id: string) => ['reports', id, 'presets'] as const,
};

export const fetchReports = () => apiFetch<ReportListItem[]>('/api/reports');
export const fetchReport = (id: string, query: Record<string, string>) => apiFetch<ReportPage>(`/api/reports/${encodeURIComponent(id)}`, { query });
export const fetchPresets = (id: string) => apiFetch<Preset[]>(`/api/reports/${encodeURIComponent(id)}/presets`);
export const savePreset = (id: string, name: string, filters: Record<string, string>) =>
  apiFetch<Preset>(`/api/reports/${encodeURIComponent(id)}/presets`, { method: 'POST', body: { name, filters } });
export const deletePreset = (id: string, presetId: string) =>
  apiFetch<{ id: string }>(`/api/reports/${encodeURIComponent(id)}/presets`, { method: 'DELETE', query: { id: presetId } });

/** Where the names of a `lookup` filter come from. */
const LOOKUPS: Record<string, { url: string; list: 'parties' | 'items' | 'operators' }> = {
  party: { url: '/api/weighbridge/history/options', list: 'parties' },
  material: { url: '/api/weighbridge/history/options', list: 'items' },
  operator: { url: '/api/weighbridge/history/options', list: 'operators' },
};
export interface LookupRow { id: string; code: string | null; names: Record<string, string> | null; name: string | null }

export async function fetchLookup(lookup: string): Promise<LookupRow[]> {
  const source = LOOKUPS[lookup];
  return source ? (await apiFetch<Record<string, LookupRow[]>>(source.url))[source.list] ?? [] : [];
}

/** Download/print address of one export with the applied filters. */
export const exportUrl = (id: string, format: 'xlsx' | 'csv' | 'pdf', filters: Record<string, string>) =>
  `/api/reports/${encodeURIComponent(id)}/export?${new URLSearchParams({ ...filters, format }).toString()}`;
