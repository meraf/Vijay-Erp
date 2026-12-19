import { apiFetch } from '@/lib/api/client';
import type { AuditFacets, AuditPage } from '../server/query';

export type { AuditFacets, AuditPage, AuditRow } from '../server/query';

export interface AuditFilters { q: string; from: string | null; to: string | null; user: string; action: string; entityType: string; entityId: string }
export const emptyFilters: AuditFilters = { q: '', from: null, to: null, user: 'all', action: 'all', entityType: 'all', entityId: '' };

export interface VerifyResult { ok: boolean; checked: number; brokenId: string | null; brokenSeq: string | null; verifiedAt: string }

export const auditKeys = { list: (f: unknown) => ['audit', 'list', f] as const, facets: ['audit', 'facets'] as const };

/** Filters as API query values; `all` and empty text are left out. `from`/`to` are already ISO instants. */
export function filterQuery(f: AuditFilters, range: { from?: string; to?: string }) {
  const q: Record<string, string> = {};
  if (f.q.trim()) q.q = f.q.trim();
  if (range.from) q.from = range.from;
  if (range.to) q.to = range.to;
  if (f.user !== 'all') q.user = f.user;
  if (f.action !== 'all') q.action = f.action;
  if (f.entityType !== 'all') q.entityType = f.entityType;
  if (f.entityId.trim()) q.entityId = f.entityId.trim();
  return q;
}

export const fetchAudit = (query: Record<string, string>, cursor: string | null) => apiFetch<AuditPage>('/api/audit', { query: { ...query, ...(cursor ? { cursor } : {}), limit: 50 } });
export const fetchFacets = () => apiFetch<AuditFacets>('/api/audit/facets');
export const verifyAudit = () => apiFetch<VerifyResult>('/api/audit/verify', { method: 'POST', body: {} });
export const exportUrl = (query: Record<string, string>) => `/api/audit/export${Object.keys(query).length ? `?${new URLSearchParams(query).toString()}` : ''}`;
