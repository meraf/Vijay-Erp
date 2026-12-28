/**
 * The alerts the system raises. A new `notifyRole` / `createNotification` caller adds its title key here, so that
 * people can switch it off. `id` is the short name used in message keys and in the plant default setting.
 */
export const NOTIFICATION_TYPES = [
  { id: 'low_stock', titleKey: 'inventory.alerts.lowStockTitle', permission: 'inventory.view' },
  { id: 'quality_failed', titleKey: 'quality.notify.failedTitle', permission: 'quality.view' },
] as const;

export type NotificationTypeId = (typeof NOTIFICATION_TYPES)[number]['id'];
export type NotificationTitleKey = (typeof NOTIFICATION_TYPES)[number]['titleKey'];
export const TITLE_KEYS = NOTIFICATION_TYPES.map((t) => t.titleKey) as [NotificationTitleKey, ...NotificationTitleKey[]];

/** The types a person is offered: those their role works with, plus any they have actually received. */
export const offeredTypes = (can: (permission: string) => boolean, received: readonly string[]) =>
  NOTIFICATION_TYPES.filter((t) => can(t.permission) || received.includes(t.titleKey));
