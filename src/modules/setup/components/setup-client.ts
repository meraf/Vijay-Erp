import { apiFetch } from '@/lib/api/client';
import type { SetupStatus } from '../lib/steps';

export const setupKey = ['setup'] as const;
export const fetchSetup = () => apiFetch<SetupStatus>('/api/setup');
export const confirmSetupStep = (step: string) => apiFetch<SetupStatus>('/api/setup/confirm', { method: 'POST', body: { step }, mutationId: true });
