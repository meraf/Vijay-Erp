import { z } from 'zod';
import { SEVERITIES } from './notification-view';

const blank = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

export const NOTIFICATION_PAGE_MAX = 100;

export const notificationListQuery = z.object({
  status: z.preprocess(blank, z.enum(['all', 'unread']).default('all')),
  severity: z.preprocess(blank, z.enum(SEVERITIES).optional()),
  page: z.preprocess(blank, z.coerce.number().int().min(1).max(100000).default(1)),
  pageSize: z.preprocess(blank, z.coerce.number().int().min(1).max(NOTIFICATION_PAGE_MAX).default(25)),
});
export type NotificationListQuery = z.infer<typeof notificationListQuery>;

export const markReadBody = z.object({ ids: z.array(z.uuid()).min(1).max(100) });
