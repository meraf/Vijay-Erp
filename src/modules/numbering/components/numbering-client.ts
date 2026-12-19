import { apiFetch } from '@/lib/api/client';
import type { NumberFormatInput, NumberFormatRow } from '../lib/formats';

export const numberingKey = ['numbering'] as const;
export interface NumberingState { formats: NumberFormatRow[]; timeZone: string }
export const fetchNumbering = () => apiFetch<NumberingState>('/api/numbering');
export const saveFormat = (key: string, body: NumberFormatInput) => apiFetch<NumberFormatRow>(`/api/numbering/${key}`, { method: 'PUT', body, mutationId: true });
