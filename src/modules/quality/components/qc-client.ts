import { apiFetch } from '@/lib/api/client';
import type { CertificateStatus } from '../lib/certificate';
import type { FrozenParam, InspectionDetail, InspectionRow, InspectionStatus, Overall, ParameterRow, QualitySettings, TemplateRow, TemplateVersionRow } from '../lib/types';
import type { HeldBatchRow } from '../server/held';

export type { HeldBatchRow };
export interface InspectionListRow extends InspectionRow { batchNo: string; productItemId: string }
export interface CertificateListRow {
  id: string; number: string; version: number; status: CertificateStatus; inspectionId: string; batchId: string; customerPartyId: string | null; orderRef: string | null;
  bundlesCovered: string | null; issuedAt: string; verifyToken: string; supersedesId: string | null; revokedReason: string | null; batchNo: string;
}
export interface CertificateDetail { certificate: CertificateListRow & { contentHash: string }; authenticity: 'authentic' | 'altered'; reasons: string[] }
export interface BundleOption { id: string; bundleNo: string; pieces: number; weightKg: string; voidedAt: string | null }

export const qcKeys = {
  all: ['quality'] as const,
  parameters: (q?: unknown) => ['quality', 'parameters', q] as const,
  templates: (q?: unknown) => ['quality', 'templates', q] as const,
  template: (id: string) => ['quality', 'template', id] as const,
  inspections: (q?: unknown) => ['quality', 'inspections', q] as const,
  inspection: (id: string) => ['quality', 'inspection', id] as const,
  awaiting: ['quality', 'awaiting'] as const,
  held: ['quality', 'held'] as const,
  certificates: (q?: unknown) => ['quality', 'certificates', q] as const,
  settings: ['quality', 'settings'] as const,
  bundles: (batchId: string) => ['quality', 'bundles', batchId] as const,
};

export const fetchParameters = () => apiFetch<ParameterRow[]>('/api/quality/parameters');
export const fetchTemplates = () => apiFetch<TemplateRow[]>('/api/quality/templates');
export const fetchTemplate = (id: string) => apiFetch<{ template: TemplateRow; versions: TemplateVersionRow[] }>(`/api/quality/templates/${id}`);
export const fetchInspections = (q: { search: string; status: '' | InspectionStatus; overall: '' | Overall; limit: number; offset: number }) =>
  apiFetch<{ items: InspectionListRow[]; total: number }>('/api/quality/inspections', {
    query: { ...(q.search ? { search: q.search } : {}), ...(q.status ? { status: q.status } : {}), ...(q.overall ? { overall: q.overall } : {}), limit: q.limit, offset: q.offset },
  });
export const fetchInspection = (id: string) => apiFetch<{ inspection: InspectionDetail; certificates: CertificateListRow[] }>(`/api/quality/inspections/${id}`);
export const fetchHeld = () => apiFetch<{ items: HeldBatchRow[]; total: number }>('/api/quality/held');
export const fetchQualitySettings = () => apiFetch<QualitySettings>('/api/quality/settings');
export const fetchCertificates = (q: { search: string; status: '' | CertificateStatus; currentOnly: boolean; limit: number; offset: number }) =>
  apiFetch<{ items: CertificateListRow[]; total: number }>('/api/quality/certificates', {
    query: { ...(q.search ? { search: q.search } : {}), ...(q.status ? { status: q.status } : {}), ...(q.currentOnly ? { currentOnly: 'true' } : {}), limit: q.limit, offset: q.offset },
  });
export const fetchCertificate = (id: string) => apiFetch<CertificateDetail>(`/api/quality/certificates/${id}`);

export const postApprove = (id: string, note?: string) => apiFetch<unknown>(`/api/quality/inspections/${id}/approve`, { method: 'POST', body: note ? { note } : {}, mutationId: true });
export const postDecide = (id: string, body: { decision: 'release' | 'reject' | 'rework'; reason: string }) => apiFetch<unknown>(`/api/quality/inspections/${id}/decide`, { method: 'POST', body, mutationId: true });
export const postSupersede = (id: string, body: Record<string, unknown>) => apiFetch<unknown>(`/api/quality/certificates/${id}/supersede`, { method: 'POST', body, mutationId: true });
export const postRevoke = (id: string, reason: string) => apiFetch<unknown>(`/api/quality/certificates/${id}/revoke`, { method: 'POST', body: { reason }, mutationId: true });
export const postIssue = (body: Record<string, unknown>) => apiFetch<unknown>('/api/quality/certificates', { method: 'POST', body, mutationId: true });
export const postParameter = (body: Record<string, unknown>) => apiFetch<ParameterRow>('/api/quality/parameters', { method: 'POST', body, mutationId: true });
export const patchParameter = (id: string, body: Record<string, unknown>) => apiFetch<ParameterRow>(`/api/quality/parameters/${id}`, { method: 'PATCH', body, mutationId: true });
export const deleteParameter = (id: string) => apiFetch<unknown>(`/api/quality/parameters/${id}`, { method: 'DELETE', mutationId: true });
export const postTemplate = (body: Record<string, unknown>) => apiFetch<TemplateRow>('/api/quality/templates', { method: 'POST', body, mutationId: true });
export const postTemplateVersion = (id: string, body: Record<string, unknown>) => apiFetch<unknown>(`/api/quality/templates/${id}/versions`, { method: 'POST', body, mutationId: true });
export const postTemplateActive = (id: string, active: boolean) => apiFetch<unknown>(`/api/quality/templates/${id}`, { method: 'PATCH', body: { active }, mutationId: true });
export const postExample = (body: Record<string, unknown>) => apiFetch<unknown>('/api/quality/templates/example', { method: 'POST', body, mutationId: true });

export const CREATE_INSPECTION_ROUTE = '/api/quality/inspections';
export const inspectionValuesRoute = (id: string) => `/api/quality/inspections/${id}/values`;
export const inspectionSubmitRoute = (id: string) => `/api/quality/inspections/${id}/submit`;
export const certificatePdfUrl = (id: string, copies?: 1 | 2) => `/api/quality/certificates/${id}/pdf${copies ? `?copies=${copies}` : ''}`;
export type { FrozenParam };
