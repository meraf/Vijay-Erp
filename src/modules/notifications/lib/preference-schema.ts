import { z } from 'zod';
import type { NotificationPreferences } from './preferences';
import { NOTIFICATION_TYPES, TITLE_KEYS } from './types';

export const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = z.union([z.literal(''), z.string().regex(CLOCK)]);

/** Shared by the form and the route. Error messages are codes: `notifications.errors.<code>`. */
export const preferencesBody = z
  .object({
    mutedTypes: z.array(z.enum(TITLE_KEYS)).max(TITLE_KEYS.length),
    desktop: z.boolean(),
    quietFrom: time,
    quietTo: time,
  })
  .refine((v) => !v.quietFrom === !v.quietTo, { path: ['quietTo'], message: 'quiet_pair' })
  .refine((v) => !v.quietFrom || v.quietFrom !== v.quietTo, { path: ['quietTo'], message: 'quiet_same' });
export type PreferencesInput = z.infer<typeof preferencesBody>;

export const DEFAULT_KEYS = {
  desktop: 'notifications.default_desktop',
  muted: 'notifications.default_muted',
  quietFrom: 'notifications.default_quiet_from',
  quietTo: 'notifications.default_quiet_to',
} as const;

/** What a person gets until they save their own choices. Unknown ids and half a quiet range are dropped. */
export function plantPreferences(values: Record<string, unknown>): NotificationPreferences {
  const ids = String(values[DEFAULT_KEYS.muted] ?? '').split(',').map((s) => s.trim());
  const from = String(values[DEFAULT_KEYS.quietFrom] ?? '');
  const to = String(values[DEFAULT_KEYS.quietTo] ?? '');
  const quiet = CLOCK.test(from) && CLOCK.test(to) && from !== to;
  return {
    desktop: values[DEFAULT_KEYS.desktop] === true,
    mutedTypes: NOTIFICATION_TYPES.filter((t) => ids.includes(t.id)).map((t) => t.titleKey),
    ...(quiet ? { quietFrom: from, quietTo: to } : {}),
  };
}
