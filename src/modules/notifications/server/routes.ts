import { apiRoute } from '@/lib/api/route';
import { markAllRead, markRead, countUnread } from './index';
import { listNotificationPage } from './query';
import { markReadBody, notificationListQuery } from '../lib/notification-schemas';

/** Every signed-in user reads only what is addressed to them or to one of their roles; no extra permission. */
const who = (user: { id: string; roles: readonly string[] }) => ({ id: user.id, roles: user.roles });

/** GET /api/notifications?status=all|unread&severity=&page=&pageSize= -> `{ rows, total, unread }` */
export const notificationsListRoute = apiRoute({ query: notificationListQuery }, async ({ user, query, tx }) =>
  listNotificationPage(tx, who(user), query));

/** GET /api/notifications/unread-count -> `{ unread }` (polled by the bell). */
export const notificationsUnreadRoute = apiRoute({}, async ({ user, tx }) => ({ unread: await countUnread(tx, who(user)) }));

/** POST /api/notifications/read { ids } -> `{ unread }`. Ids that are not the caller's are ignored. */
export const notificationsReadRoute = apiRoute({ body: markReadBody, withTx: true, idempotent: false }, async ({ user, body, tx, now }) => {
  await markRead(tx, who(user), body.ids, now);
  return { unread: await countUnread(tx, who(user)) };
});

/** POST /api/notifications/read-all -> `{ unread: 0 }` */
export const notificationsReadAllRoute = apiRoute({ withTx: true, idempotent: false }, async ({ user, tx, now }) => {
  await markAllRead(tx, who(user), now);
  return { unread: await countUnread(tx, who(user)) };
});
