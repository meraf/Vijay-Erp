import { apiFetch } from '@/lib/api/client';
import type { NotificationPage } from '../server/query';

export type { NotificationPage } from '../server/query';
export type { NotificationRow } from '../server/index';

export const notificationKeys = {
  unread: ['notifications', 'unread'] as const,
  latest: ['notifications', 'latest'] as const,
  list: (f: unknown) => ['notifications', 'list', f] as const,
  all: ['notifications'] as const,
};

export interface NotificationFilters { status: 'all' | 'unread'; severity: 'all' | 'info' | 'success' | 'warning' | 'critical'; page: number; pageSize: number }

export const fetchPage = (f: NotificationFilters) =>
  apiFetch<NotificationPage>('/api/notifications', { query: { status: f.status, severity: f.severity === 'all' ? undefined : f.severity, page: f.page, pageSize: f.pageSize } });
export const fetchLatest = () => apiFetch<NotificationPage>('/api/notifications', { query: { page: 1, pageSize: 8 } });
export const fetchUnread = () => apiFetch<{ unread: number }>('/api/notifications/unread-count');
export const markRead = (ids: string[]) => apiFetch<{ unread: number }>('/api/notifications/read', { method: 'POST', body: { ids } });
export const markAllRead = () => apiFetch<{ unread: number }>('/api/notifications/read-all', { method: 'POST', body: {} });

/** Polling interval of the bell (also refreshed when the window gets focus). */
export const POLL_MS = 30_000;
