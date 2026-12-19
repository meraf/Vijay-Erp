import { apiFetch } from '@/lib/api/client';
import type { SettingValues, SettingsSnapshot } from '../lib/registry';

export const settingsKey = ['settings'] as const;
export const fetchSettings = () => apiFetch<SettingsSnapshot>('/api/settings');
export const saveSettingsApi = (values: SettingValues) => apiFetch<SettingsSnapshot & { changed: string[] }>('/api/settings', { method: 'PUT', body: { values }, mutationId: true });
export const resetSettingsApi = (keys: string[]) => apiFetch<SettingsSnapshot & { changed: string[] }>('/api/settings/reset', { method: 'POST', body: { keys }, mutationId: true });
