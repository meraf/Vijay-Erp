import { apiFetch } from '@/lib/api/client';
import type { CompanyData } from '../lib/company';

export const companyKey = ['company'] as const;
export interface CompanyState { company: CompanyData; version: number }
export const fetchCompany = () => apiFetch<CompanyState>('/api/company');
export const saveCompanyApi = (company: CompanyData, version: number) =>
  apiFetch<CompanyState & { changed: boolean }>('/api/company', { method: 'PUT', body: { company, version }, mutationId: true });
