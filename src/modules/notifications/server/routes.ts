import { apiRoute } from '@/lib/api/route';
import { markAllRead, markRead, countUnread } from './index';
import { listNotificationPage } from './query';
import { getPreferences, plantTimeZone, receivedTitleKeys, resetPreferences, savePreferences } from './preferences';
import { markReadBody, notificationListQuery } from '../lib/notification-schemas';
import { preferencesBody } from '../lib/preference-schema';
import { offeredTypes } from '../lib/types';
import { can } from '@/modules/auth/lib/types';
import type { Executor } from '@/modules/inventory/server/sql';

/** Every signed-in user reads only what is addressed to them or to one of their roles; no extra permission. */
const who = async (tx: Executor, user: { id: string; roles: readonly string[] }) =>
  ({ id: user.id, roles: user.roles, muted: (await getPreferences(tx, user.id)).preferences.mutedTypes });

/** GET /api/notifications?status=all|unread&severity=&page=&pageSize= -> `{ rows, total, unread }` */
export const notificationsListRoute = apiRoute({ query: notificationListQuery }, async ({ user, query, tx }) =>
  listNotificationPage(tx, await who(tx, user), query));

/** GET /api/notifications/unread-count -> `{ unread }` (polled by the bell). */
export const notificationsUnreadRoute = apiRoute({}, async ({ user, tx }) => ({ unread: await countUnread(tx, await who(tx, user)) }));

/** POST /api/notifications/read { ids } -> `{ unread }`. Ids that are not the caller's are ignored. */
export const notificationsReadRoute = apiRoute({ body: markReadBody, withTx: true, idempotent: false }, async ({ user, body, tx, now }) => {
  const me = await who(tx, user);
  await markRead(tx, me, body.ids, now);
  return { unread: await countUnread(tx, me) };
});

/** POST /api/notifications/read-all -> `{ unread: 0 }` */
export const notificationsReadAllRoute = apiRoute({ withTx: true, idempotent: false }, async ({ user, tx, now }) => {
  const me = await who(tx, user);
  await markAllRead(tx, me, now);
  return { unread: await countUnread(tx, me) };
});

/** GET /api/notifications/preferences -> the caller's choices (or the plant defaults), offered types, plant time zone. */
export const preferencesGetRoute = apiRoute({}, async ({ user, tx }) => ({
  ...(await getPreferences(tx, user.id)),
  types: offeredTypes((p) => can(user, p), await receivedTitleKeys(tx, user.id, user.roles)).map(({ id, titleKey }) => ({ id, titleKey })),
  timeZone: await plantTimeZone(tx),
}));

/** PUT /api/notifications/preferences: the caller's own row only. */
export const preferencesPutRoute = apiRoute({ body: preferencesBody, withTx: true }, async ({ user, body, tx, actor, now, mutationId }) => {
  await savePreferences(tx, user.id, body, { actor, now, mutationId });
  return { saved: true };
});

/** DELETE /api/notifications/preferences: back to the plant defaults. */
export const preferencesDeleteRoute = apiRoute({ withTx: true }, async ({ user, tx, actor, now, mutationId }) => {
  await resetPreferences(tx, user.id, { actor, now, mutationId });
  return { saved: true };
});
