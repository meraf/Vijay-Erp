import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { NotificationRow, Recipient, Severity } from './index';
import { countUnread } from './index';

export interface NotificationPage { rows: NotificationRow[]; total: number; unread: number }

const visible = (who: Recipient) => sql`(n.user_id = ${who.id}::uuid OR n.role_key IN (SELECT jsonb_array_elements_text(${jsonb(who.roles)})))`;

/** One page of what this person may see, newest first, with the number of matches and the unread total. */
export async function listNotificationPage(tx: Executor, who: Recipient, o: { status: 'all' | 'unread'; severity?: Severity; page: number; pageSize: number }): Promise<NotificationPage> {
  const unreadOnly = o.status === 'unread' ? sql`AND n.read_at IS NULL AND r.notification_id IS NULL` : sql``;
  const severity = o.severity ? sql`AND n.severity = ${o.severity}::text` : sql``;
  const from = sql`FROM notifications n LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ${who.id}::uuid
    WHERE ${visible(who)} ${severity} ${unreadOnly}`;
  const [list, count, unread] = await Promise.all([
    rows<NotificationRow>(tx, sql`
      SELECT n.id::text AS id, n.severity, n.title_key AS "titleKey", n.body_key AS "bodyKey", n.params, n.link,
        to_char(n.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        (n.read_at IS NOT NULL OR r.notification_id IS NOT NULL) AS read
      ${from} ORDER BY n.created_at DESC, n.id DESC LIMIT ${o.pageSize} OFFSET ${(o.page - 1) * o.pageSize}`),
    one<{ n: string }>(tx, sql`SELECT count(*)::text AS n ${from}`),
    countUnread(tx, who),
  ]);
  return { rows: list, total: Number(count?.n ?? 0), unread };
}
